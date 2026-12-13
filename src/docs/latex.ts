/**
 * LaTeX bridge for the math widgets.
 *
 * The expression language stays plain text; these helpers translate it to a
 * LaTeX script for display and accept the common LaTeX forms back as input.
 */

const GREEK: Record<string, string> = {
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  epsilon: '\\epsilon',
  theta: '\\theta',
  lambda: '\\lambda',
  mu: '\\mu',
  sigma: '\\sigma',
  phi: '\\phi',
  omega: '\\omega',
  pi: '\\pi',
};

const FUNCTION_NAMES =
  'asin|acos|atan|sinh|cosh|tanh|sin|cos|tan|sqrt|cbrt|abs|ln|log2|log|exp|floor|ceil|round|sign|min|max|pow|hypot';

function group(src: string, start: number) {
  if (src[start] !== '{') return null;
  let depth = 0;
  for (let i = start; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return { inner: src.slice(start + 1, i), end: i + 1 };
    }
  }
  return null;
}

function skipSpace(src: string, index: number) {
  let next = index;
  while (next < src.length && src[next] === ' ') next += 1;
  return next;
}

/** Replace `\frac{a}{b}`, `\sqrt{a}` and throws the rest of the script back. */
function unwrapCommands(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    if (input.startsWith('\\frac', i) && !/[A-Za-z]/.test(input[i - 1] ?? '')) {
      const aStart = skipSpace(input, i + 5);
      const a = group(input, aStart);
      const bStart = a ? skipSpace(input, a.end) : -1;
      const b = a ? group(input, bStart) : null;
      if (a && b) {
        out += `((${unwrapCommands(a.inner)})/(${unwrapCommands(b.inner)}))`;
        i = b.end;
        continue;
      }
    }
    if (input.startsWith('\\sqrt', i) && !/[A-Za-z]/.test(input[i - 1] ?? '')) {
      let start = skipSpace(input, i + 5);
      let index: string | null = null;
      if (input[start] === '[') {
        const close = input.indexOf(']', start);
        if (close > start) {
          index = input.slice(start + 1, close);
          start = skipSpace(input, close + 1);
        }
      }
      const body = group(input, start);
      if (body) {
        const inner = unwrapCommands(body.inner);
        out += index ? `(${inner})^(1/(${unwrapCommands(index)}))` : `sqrt(${inner})`;
        i = body.end;
        continue;
      }
    }
    out += input[i];
    i += 1;
  }
  return out;
}

/** Normalise the common LaTeX spellings into the widget expression syntax. */
export function fromLatex(input: string): string {
  let text = input ?? '';
  if (!text.includes('\\') && !text.includes('{')) return text;
  text = text
    .replace(/\\left|\\right|\\,|\\!|\\;|\\quad/g, '')
    .replace(/\\cdot|\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\pm/g, '+')
    .replace(/\\pi/g, 'pi');
  text = unwrapCommands(text);
  text = text
    .replace(/\\(alpha|beta|gamma|delta|epsilon|theta|lambda|mu|sigma|phi|omega)\b/g, '$1')
    .replace(
      /\\(asin|acos|atan|sinh|cosh|tanh|sin|cos|tan|sqrt|cbrt|abs|ln|log2|log|exp|floor|ceil|round|sign|min|max|pow|hypot)\b/g,
      '$1',
    )
    .replace(/\^\s*\{([^{}]*)\}/g, '^($1)')
    .replace(/[_]\s*\{([^{}]*)\}/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\\[a-zA-Z]+/g, '');
  return text.trim();
}

function latexBody(input: string): string {
  if (!input.trim()) return '';
  let text = input.trim();
  // Roots and absolute values first, so their parentheses do not get wrapped twice.
  const replaceCalls = (name: string, wrap: (arg: string) => string) => {
    let out = '';
    let i = 0;
    while (i < text.length) {
      const at = text.indexOf(name, i);
      if (at < 0 || /[A-Za-z]/.test(text[at - 1] ?? '')) {
        out += text.slice(i);
        break;
      }
      const paren = text.indexOf('(', at + name.length);
      if (paren < 0 || text.slice(at + name.length, paren).trim()) {
        out += text.slice(i, at + name.length);
        i = at + name.length;
        continue;
      }
      let depth = 0;
      let close = -1;
      for (let j = paren; j < text.length; j += 1) {
        if (text[j] === '(') depth += 1;
        else if (text[j] === ')') {
          depth -= 1;
          if (depth === 0) {
            close = j;
            break;
          }
        }
      }
      if (close < 0) {
        out += text.slice(i, at + name.length);
        i = at + name.length;
        continue;
      }
      out += text.slice(i, at) + wrap(latexBody(text.slice(paren + 1, close)));
      i = close + 1;
    }
    return out;
  };
  text = replaceCalls('sqrt', (arg) => `\\sqrt{${arg}}`);
  text = replaceCalls('abs', (arg) => `\\left|${arg}\\right|`);
  text = replaceCalls('cbrt', (arg) => `\\sqrt[3]{${arg}}`);

  // Fractions before the parentheses become \left( \right).
  text = text
    .replace(/\(([^()]*)\)\s*\/\s*\(([^()]*)\)/g, (_, a: string, b: string) => `\\frac{${latexBody(a)}}{${latexBody(b)}}`)
    .replace(/([A-Za-z0-9.]+)\s*\/\s*([A-Za-z0-9.]+)/g, (_, a: string, b: string) => `\\frac{${latexBody(a)}}{${latexBody(b)}}`);

  const greek = Object.keys(GREEK)
    .sort((a, b) => b.length - a.length)
    .join('|');
  text = text.replace(
    new RegExp(`\\b(?:${greek})\\b`, 'gi'),
    (name) => GREEK[name.toLowerCase()] ?? name,
  );
  text = text.replace(
    new RegExp(`(?<!\\\\)\\b(${FUNCTION_NAMES})\\b`, 'gi'),
    (name) => `\\${name.toLowerCase()}`,
  );
  text = text
    .replace(/\^\s*\(([^()]*)\)/g, '^{$1}')
    .replace(/\^\s*([A-Za-z0-9.]+)/g, '^{$1}')
    .replace(/\*/g, '\\cdot ')
    .replace(/>=/g, '\\ge ')
    .replace(/<=/g, '\\le ')
    .replace(/!=/g, '\\ne ')
    .replace(/\(/g, '\\left(')
    .replace(/\)/g, '\\right)')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

/** Human-readable LaTeX script for an expression, e.g. `x^2/2` → `\frac{x^{2}}{2}`. */
export function toLatex(input: string): string {
  return latexBody(input);
}
