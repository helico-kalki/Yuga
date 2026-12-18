/**
 * Math maths engine: a small, dependency-free expression language.
 *
 *   + - * / % ^ !  unary +/-  parentheses  implicit multiplication
 *   constants: pi, e, tau, ans
 *   variables: `x = 3` (top level), reused in later expressions
 *   functions: sin cos tan asin acos atan sqrt cbrt abs ln log log2 exp
 *              floor ceil round sign min max pow hypot factorial
 *              mod logb npr ncr random mean mad stdev stdevp
 */

import type { MathView } from './types';

export class MathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MathError';
  }
}

type TokenType = 'num' | 'ident' | 'op' | 'lparen' | 'rparen' | 'comma' | 'eq';

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

const normalize = (src: string) =>
  src
    .replace(/[×·]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt');

function tokenize(raw: string): Token[] {
  const src = normalize(raw);
  const tokens: Token[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      const start = i;
      let seenDot = false;
      while (i < src.length && /[0-9.]/.test(src[i])) {
        if (src[i] === '.') {
          if (seenDot) throw new MathError('Zahl mit zwei Dezimalpunkten');
          seenDot = true;
        }
        i += 1;
      }
      // Scientific notation: 1e-3
      if (i < src.length && /[eE]/.test(src[i]) && /[-+0-9]/.test(src[i + 1] ?? '')) {
        i += 1;
        if (/[-+]/.test(src[i])) i += 1;
        while (i < src.length && /[0-9]/.test(src[i])) i += 1;
      }
      const text = src.slice(start, i);
      if (text === '.' || Number.isNaN(Number(text))) {
        throw new MathError(`Ungültige Zahl „${text}“`);
      }
      tokens.push({ type: 'num', value: text, pos: start });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) i += 1;
      tokens.push({ type: 'ident', value: src.slice(start, i), pos: start });
      continue;
    }

    if ('+-*/%^!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '°') {
      tokens.push({ type: 'op', value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '=') {
      tokens.push({ type: 'eq', value: ch, pos: i });
      i += 1;
      continue;
    }

    throw new MathError(`Unbekanntes Zeichen „${ch}“`);
  }

  return tokens;
}

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

interface FnDef {
  arity: number | 'variadic';
  fn: (args: number[]) => number;
}

const fromRad = (v: number, degrees: boolean) => (degrees ? (v * Math.PI) / 180 : v);
const toRad = (v: number, degrees: boolean) => (degrees ? (v * Math.PI) / 180 : v);
const fromRadResult = (v: number, degrees: boolean) => (degrees ? (v * 180) / Math.PI : v);

const factorialOf = (value: number) => {
  if (!Number.isInteger(value) || value < 0) {
    throw new MathError('Fakultät braucht eine ganze Zahl ab 0');
  }
  if (value > 170) return Infinity;
  let result = 1;
  for (let i = 2; i <= value; i += 1) result *= i;
  return result;
};

const checkCounts = (n: number, r: number, name: string) => {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) {
    throw new MathError(`${name} braucht ganze Zahlen mit n ≥ r ≥ 0`);
  }
};

const permutationsOf = (n: number, r: number) => {
  checkCounts(n, r, 'nPr');
  let result = 1;
  for (let i = 0; i < r; i += 1) result *= n - i;
  return result;
};

const combinationsOf = (n: number, r: number) => {
  checkCounts(n, r, 'nCr');
  const k = Math.min(r, n - r);
  let result = 1;
  for (let i = 1; i <= k; i += 1) result = (result * (n - k + i)) / i;
  return result;
};

const meanOf = (args: number[]) =>
  args.reduce((sum, value) => sum + value, 0) / args.length;

const meanAbsDeviation = (args: number[]) => {
  const mean = meanOf(args);
  return args.reduce((sum, value) => sum + Math.abs(value - mean), 0) / args.length;
};

const standardDeviation = (args: number[], sample: boolean) => {
  if (sample && args.length < 2) {
    throw new MathError('stdev braucht mindestens zwei Werte');
  }
  const mean = meanOf(args);
  const variance =
    args.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (args.length - (sample ? 1 : 0));
  return Math.sqrt(variance);
};

const FUNCTIONS: Record<string, FnDef> = {
  sin: { arity: 1, fn: ([v]) => Math.sin(v) },
  cos: { arity: 1, fn: ([v]) => Math.cos(v) },
  tan: { arity: 1, fn: ([v]) => Math.tan(v) },
  asin: { arity: 1, fn: ([v]) => Math.asin(v) },
  acos: { arity: 1, fn: ([v]) => Math.acos(v) },
  atan: { arity: 1, fn: ([v]) => Math.atan(v) },
  sinh: { arity: 1, fn: ([v]) => Math.sinh(v) },
  cosh: { arity: 1, fn: ([v]) => Math.cosh(v) },
  tanh: { arity: 1, fn: ([v]) => Math.tanh(v) },
  sqrt: { arity: 1, fn: ([v]) => Math.sqrt(v) },
  cbrt: { arity: 1, fn: ([v]) => Math.cbrt(v) },
  abs: { arity: 1, fn: ([v]) => Math.abs(v) },
  ln: { arity: 1, fn: ([v]) => Math.log(v) },
  log: { arity: 1, fn: ([v]) => Math.log10(v) },
  log2: { arity: 1, fn: ([v]) => Math.log2(v) },
  factorial: { arity: 1, fn: ([v]) => factorialOf(v) },
  exp: { arity: 1, fn: ([v]) => Math.exp(v) },
  floor: { arity: 1, fn: ([v]) => Math.floor(v) },
  ceil: { arity: 1, fn: ([v]) => Math.ceil(v) },
  round: { arity: 1, fn: ([v]) => Math.round(v) },
  sign: { arity: 1, fn: ([v]) => Math.sign(v) },
  min: { arity: 'variadic', fn: (args) => Math.min(...args) },
  max: { arity: 'variadic', fn: (args) => Math.max(...args) },
  pow: { arity: 2, fn: ([a, b]) => a ** b },
  hypot: { arity: 'variadic', fn: (args) => Math.hypot(...args) },
  mod: { arity: 2, fn: ([a, b]) => a % b },
  logb: { arity: 2, fn: ([a, b]) => Math.log(b) / Math.log(a) },
  npr: { arity: 2, fn: ([n, r]) => permutationsOf(n, r) },
  ncr: { arity: 2, fn: ([n, r]) => combinationsOf(n, r) },
  random: { arity: 0, fn: () => Math.random() },
  mean: { arity: 'variadic', fn: (args) => meanOf(args) },
  mad: { arity: 'variadic', fn: (args) => meanAbsDeviation(args) },
  stdev: { arity: 'variadic', fn: (args) => standardDeviation(args, true) },
  stdevp: { arity: 'variadic', fn: (args) => standardDeviation(args, false) },
};

export interface EvalContext {
  vars: Record<string, number>;
  degrees?: boolean;
}

export interface EvalResult {
  value: number;
  assigned?: { name: string; value: number };
}

interface Parsed {
  value: number;
  assigned?: { name: string; value: number };
}

class Parser {
  private index = 0;

  constructor(
    private tokens: Token[],
    private ctx: EvalContext,
  ) {}

  parse(): Parsed {
    if (this.tokens.length === 0) throw new MathError('Empty expression');

    // Top-level assignment: name = expression
    if (this.tokens[0].type === 'ident' && this.tokens[1]?.type === 'eq') {
      const name = this.tokens[0].value;
      if (FUNCTIONS[name] || CONSTANTS[name]) {
        throw new MathError(`„${name}“ ist reserviert`);
      }
      this.index = 2;
      const value = this.expression();
      this.expectEnd();
      return { value, assigned: { name, value } };
    }

    const value = this.expression();
    this.expectEnd();
    return { value };
  }

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.index + offset];
  }

  private expectEnd() {
    if (this.index < this.tokens.length) {
      const token = this.tokens[this.index];
      throw new MathError(
        token.type === 'rparen'
          ? 'Schließende Klammer ohne öffnende'
          : `Unerwartetes Zeichen „${token.value}“`,
      );
    }
  }

  private expression(): number {
    let value = this.term();
    for (;;) {
      const token = this.peek();
      if (token?.type === 'op' && (token.value === '+' || token.value === '-')) {
        this.index += 1;
        const right = this.term();
        value = token.value === '+' ? value + right : value - right;
      } else break;
    }
    return value;
  }

  private term(): number {
    let value = this.unary();
    for (;;) {
      const token = this.peek();
      if (token?.type === 'op' && ['*', '/', '%'].includes(token.value)) {
        this.index += 1;
        const right = this.unary();
        if (token.value === '*') value *= right;
        else if (token.value === '/') {
          if (right === 0) throw new MathError('Division durch 0');
          value /= right;
        } else {
          if (right === 0) throw new MathError('Modulo durch 0');
          value %= right;
        }
        continue;
      }
      // Implicit multiplication: 2x, 3(x+1), 2sin(x)
      if (token && (token.type === 'ident' || token.type === 'num' || token.type === 'lparen')) {
        const next = this.unary();
        value *= next;
        continue;
      }
      break;
    }
    return value;
  }

  private unary(): number {
    const token = this.peek();
    if (token?.type === 'op' && (token.value === '-' || token.value === '+')) {
      this.index += 1;
      const value = this.unary();
      return token.value === '-' ? -value : value;
    }
    return this.power();
  }

  private power(): number {
    let base = this.primary();
    while (this.peek()?.type === 'op' && this.peek()?.value === '!') {
      this.index += 1;
      base = factorialOf(base);
    }
    while (this.peek()?.type === 'op' && this.peek()?.value === '°') {
      this.index += 1;
      base = this.ctx.degrees ? base : (base * Math.PI) / 180;
    }
    const token = this.peek();
    if (token?.type === 'op' && token.value === '^') {
      this.index += 1;
      const exponent = this.unary();
      return base ** exponent;
    }
    return base;
  }

  private primary(): number {
    const token = this.peek();
    if (!token) throw new MathError('Ausdruck endet zu früh');

    if (token.type === 'num') {
      this.index += 1;
      return Number(token.value);
    }

    if (token.type === 'lparen') {
      this.index += 1;
      const value = this.expression();
      if (this.peek()?.type !== 'rparen') throw new MathError('Schließende Klammer fehlt');
      this.index += 1;
      return value;
    }

    if (token.type === 'ident') {
      this.index += 1;
      const name = token.value;
      const lower = name.toLowerCase();
      const degrees = this.ctx.degrees ?? false;

      if (this.peek()?.type === 'lparen') {
        const def = FUNCTIONS[lower];
        if (!def) throw new MathError(`Unbekannte Funktion „${name}“`);
        this.index += 1;
        const args: number[] = [];
        if (this.peek()?.type !== 'rparen') {
          for (;;) {
            args.push(this.expression());
            if (this.peek()?.type === 'comma') {
              this.index += 1;
              continue;
            }
            break;
          }
        }
        if (this.peek()?.type !== 'rparen') throw new MathError('Schließende Klammer fehlt');
        this.index += 1;

        if (def.arity !== 'variadic' && args.length !== def.arity) {
          throw new MathError(
            `${lower} erwartet ${def.arity} Argument${def.arity === 1 ? '' : 'e'}`,
          );
        }
        if (def.arity === 'variadic' && args.length === 0) {
          throw new MathError(`${lower} erwartet mindestens ein Argument`);
        }

        if (['sin', 'cos', 'tan'].includes(lower)) {
          return def.fn([toRad(args[0], degrees)]);
        }
        if (['asin', 'acos', 'atan'].includes(lower)) {
          return fromRadResult(def.fn([args[0]]), degrees);
        }
        return def.fn(args);
      }

      if (lower === 'ans') {
        const ans = this.ctx.vars.ans;
        if (ans === undefined) throw new MathError('Noch kein Ergebnis für ans');
        return ans;
      }
      if (lower in CONSTANTS) return CONSTANTS[lower];
      const variable = this.ctx.vars[name] ?? this.ctx.vars[lower];
      if (variable === undefined) throw new MathError(`Unbekannte Variable „${name}“`);
      return variable;
    }

    if (token.type === 'rparen') throw new MathError('Klammer ohne Inhalt');
    if (token.type === 'eq') throw new MathError('„=“ nur für Zuweisungen am Anfang');
    throw new MathError(`Unerwartetes Zeichen „${token.value}“`);
  }
}

export function evaluate(raw: string, ctx: EvalContext): EvalResult {
  const tokens = tokenize(raw);
  const parsed = new Parser(tokens, ctx).parse();
  if (!Number.isFinite(parsed.value)) {
    throw new MathError(
      Number.isNaN(parsed.value) ? 'Ergebnis ist nicht definiert' : 'The result is infinite',
    );
  }
  return parsed;
}

/** Evaluate quietly: returns null instead of throwing (used by the plotter). */
export function evaluateQuiet(raw: string, ctx: EvalContext): number | null {
  try {
    const { value } = evaluate(raw, ctx);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function formatNumber(value: number, maxFractionDigits = 10): string {
  if (!Number.isFinite(value)) return Number.isNaN(value) ? 'n. def.' : '∞';
  if (Object.is(value, -0)) return '0';
  const digits = Math.min(100, Math.max(0, Math.floor(maxFractionDigits)));
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e12 || abs < 1e-7)) {
    return value.toExponential(6).replace(/\.?0+e/, 'e');
  }
  if (digits > 12) {
    const parts = fractionParts(value, 1e-12);
    if (parts) {
      const exact = formatRationalDecimal(parts, digits);
      if (exact !== null) return exact;
    }
    const fixed = value.toFixed(digits);
    const [intPart, fracPart] = fixed.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return fracPart ? `${grouped},${fracPart}` : grouped;
  }
  const rounded = Number(value.toPrecision(12));
  return new Intl.NumberFormat('de-DE', {
    maximumFractionDigits: digits,
    useGrouping: Math.abs(rounded) >= 10000,
  }).format(rounded);
}

export interface FractionParts {
  num: number;
  den: number;
}

/** Returns a reduced fraction when the value is close to a simple rational. */
export function fractionParts(value: number, tolerance = 1e-9): FractionParts | null {
  if (!Number.isFinite(value)) return null;
  if (Object.is(value, -0) || value === 0) return { num: 0, den: 1 };
  if (Number.isInteger(value)) return { num: value, den: 1 };
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  let hPrev2 = 0;
  let hPrev1 = 1;
  let kPrev2 = 1;
  let kPrev1 = 0;
  let x = abs;
  for (let i = 0; i < 40; i += 1) {
    const a = Math.floor(x);
    const h = a * hPrev1 + hPrev2;
    const k = a * kPrev1 + kPrev2;
    if (k > 10000) break;
    if (Math.abs(abs - h / k) < tolerance) return { num: sign * h, den: k };
    hPrev2 = hPrev1;
    hPrev1 = h;
    kPrev2 = kPrev1;
    kPrev1 = k;
    const rem = x - a;
    if (rem < 1e-12) break;
    x = 1 / rem;
  }
  return null;
}

/** Expands a simple rational to many decimal places without using floats. */
function formatRationalDecimal(
  parts: FractionParts,
  maxFractionDigits: number,
): string | null {
  if (!Number.isSafeInteger(parts.num) || !Number.isSafeInteger(parts.den) || parts.den <= 0) {
    return null;
  }
  const negative = parts.num < 0;
  const numerator = BigInt(Math.abs(parts.num));
  const denominator = BigInt(parts.den);
  let integer = numerator / denominator;
  let remainder = numerator % denominator;
  const group = (text: string) => text.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const digits: number[] = [];
  for (let i = 0; i < maxFractionDigits + 1 && remainder !== 0n; i += 1) {
    remainder *= 10n;
    digits.push(Number(remainder / denominator));
    remainder %= denominator;
  }
  let roundUp = false;
  if (digits.length > maxFractionDigits) {
    roundUp = digits[maxFractionDigits] >= 5;
    digits.length = maxFractionDigits;
  }
  if (roundUp) {
    let i = digits.length - 1;
    while (i >= 0 && digits[i] === 9) {
      digits[i] = 0;
      i -= 1;
    }
    if (i >= 0) digits[i] += 1;
    else integer += 1n;
  }
  while (digits.length < maxFractionDigits) digits.push(0);
  return `${negative ? '-' : ''}${group(integer.toString())},${digits.join('')}`;
}

/** Formats a number as a reduced fraction when it is close to a simple rational. */
export function formatFraction(value: number): string {
  if (!Number.isFinite(value)) return formatNumber(value);
  const parts = fractionParts(value);
  if (!parts) return formatNumber(value);
  return parts.den === 1 ? `${parts.num}` : `${parts.num}/${parts.den}`;
}

export interface PlotSegment {
  points: { x: number; y: number }[];
}

/**
 * Sample a function of x into segments, breaking at undefined points and
 * vertical asymptotes so the curve does not connect across a pole.
 */
export function sampleFunction(
  expression: string,
  view: MathView,
  vars: Record<string, number>,
  degrees = false,
  samples = 700,
): PlotSegment[] {
  if (!expression.trim()) return [];
  const segments: PlotSegment[] = [];
  let current: PlotSegment['points'] = [];
  const spanY = Math.max(1e-9, view.ymax - view.ymin);
  let previous: number | null = null;

  for (let i = 0; i < samples; i += 1) {
    const x = view.xmin + ((view.xmax - view.xmin) * i) / (samples - 1);
    const y = evaluateQuiet(expression, { vars: { ...vars, x }, degrees });

    if (y === null) {
      if (current.length > 1) segments.push({ points: current });
      current = [];
      previous = null;
      continue;
    }

    const jump = previous !== null && Math.abs(y - previous) > spanY * 1.6;
    if (jump) {
      if (current.length > 1) segments.push({ points: current });
      current = [];
    }

    // Clamp to keep SVG paths sane near steep slopes.
    const clamped = Math.max(view.ymin - spanY * 2, Math.min(view.ymax + spanY * 2, y));
    current.push({ x, y: clamped });
    previous = y;
  }

  if (current.length > 1) segments.push({ points: current });
  return segments;
}

/** 1/2/5 × 10^n steps for readable axes. */
export function niceStep(range: number, target = 8): number {
  if (!Number.isFinite(range) || range <= 0) return 1;
  const rough = range / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  const nice = fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10;
  return nice * power;
}

export const FUNCTION_HINTS = Object.keys(FUNCTIONS).sort();
