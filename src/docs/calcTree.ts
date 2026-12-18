/**
 * Visual calculator expressions: a small tree of numbers, operators and 2D
 * structures (fractions, roots, powers). No text syntax and no LaTeX is stored
 * for the calculator widget; the tree converts to an engine expression only
 * for evaluation.
 */

import { fractionParts } from '../math/engine';

export type CalcOp = '+' | '-' | '*' | '/' | '^' | '%';
export type CalcSlot =
  | 'num'
  | 'den'
  | 'body'
  | 'base'
  | 'exp'
  | 'arg'
  | 'arg2'
  | 'degree'
  | `arg${number}`;

export interface CalcPathStep {
  index: number;
  slot: CalcSlot;
}

export type CalcPath = CalcPathStep[];

export interface CalcOpItem {
  kind: 'op';
  op: CalcOp;
}

export interface CalcNum {
  kind: 'num';
  value: string;
}

export interface CalcConst {
  kind: 'const';
  name: 'pi' | 'e' | 'tau';
}

export interface CalcIdent {
  kind: 'ident';
  name: string;
}

export interface CalcFrac {
  kind: 'frac';
  num: CalcSeq;
  den: CalcSeq;
}

export interface CalcSqrt {
  kind: 'sqrt';
  body: CalcSeq;
  /** Root index: undefined is the square root; a sequence is 3 or x. */
  degree?: CalcSeq;
}

export interface CalcPower {
  kind: 'power';
  base: CalcSeq;
  exp: CalcSeq;
}

export interface CalcParen {
  kind: 'paren';
  body: CalcSeq;
}

export interface CalcFunc {
  kind: 'func';
  name: string;
  arg: CalcSeq;
  /** Optional editable base for logarithms. */
  base?: CalcSeq;
  /** Optional second argument for binary functions such as mod. */
  arg2?: CalcSeq;
  /** Extra arguments for variadic functions, after arg and arg2. */
  rest?: CalcSeq[];
}

export interface CalcDeg {
  kind: 'deg';
}

export interface CalcPercent {
  kind: 'percent';
}

export interface CalcFact {
  kind: 'fact';
  body: CalcSeq;
}

export type CalcAtom =
  | CalcNum
  | CalcConst
  | CalcIdent
  | CalcFrac
  | CalcSqrt
  | CalcPower
  | CalcParen
  | CalcFunc
  | CalcFact
  | CalcDeg
  | CalcPercent;

export type CalcItem = CalcAtom | CalcOpItem;
export type CalcSeq = CalcItem[];

export const isCalcOp = (item: CalcItem): item is CalcOpItem => item.kind === 'op';

export const argSlotIndex = (slot: CalcSlot): number | null => {
  if (slot === 'arg') return 0;
  if (/^arg\d+$/.test(slot)) return Number(slot.slice(3)) - 1;
  return null;
};

export const childSeq = (atom: CalcAtom, slot: CalcSlot): CalcSeq | null => {
  switch (atom.kind) {
    case 'frac':
      if (slot === 'num') return atom.num;
      if (slot === 'den') return atom.den;
      return null;
    case 'sqrt':
      if (slot === 'body') return atom.body;
      if (slot === 'degree') return atom.degree ?? [];
      return null;
    case 'power':
      if (slot === 'base') return atom.base;
      if (slot === 'exp') return atom.exp;
      return null;
    case 'paren':
      return slot === 'body' ? atom.body : null;
    case 'func': {
      if (slot === 'base') return atom.base ?? [];
      const index = argSlotIndex(slot);
      if (index === null) return null;
      if (index === 0) return atom.arg;
      if (index === 1) return atom.arg2 ?? [];
      return atom.rest?.[index - 2] ?? [];
    }
    case 'fact':
      return slot === 'body' ? atom.body : null;
    default:
      return null;
  }
};

const replaceChild = (atom: CalcAtom, slot: CalcSlot, next: CalcSeq): CalcAtom => {
  switch (atom.kind) {
    case 'frac':
      if (slot === 'num') return { ...atom, num: next };
      if (slot === 'den') return { ...atom, den: next };
      return atom;
    case 'sqrt':
      if (slot === 'body') return { ...atom, body: next };
      if (slot === 'degree') return { ...atom, degree: next };
      return atom;
    case 'power':
      if (slot === 'base') return { ...atom, base: next };
      if (slot === 'exp') return { ...atom, exp: next };
      return atom;
    case 'paren':
      return slot === 'body' ? { ...atom, body: next } : atom;
    case 'func': {
      if (slot === 'base') return { ...atom, base: next };
      const index = argSlotIndex(slot);
      if (index === null) return atom;
      if (index === 0) return { ...atom, arg: next };
      if (index === 1) return { ...atom, arg2: next };
      const rest = atom.rest ? atom.rest.slice() : [];
      rest[index - 2] = next;
      return { ...atom, rest };
    }
    case 'fact':
      return slot === 'body' ? { ...atom, body: next } : atom;
    default:
      return atom;
  }
};

export const getCalcSeq = (tree: CalcSeq, path: CalcPath): CalcSeq => {
  let seq = tree;
  for (const step of path) {
    const item = seq[step.index];
    if (!item || isCalcOp(item)) return [];
    const next = childSeq(item, step.slot);
    if (!next) return [];
    seq = next;
  }
  return seq;
};

export const updateCalcSeq = (
  tree: CalcSeq,
  path: CalcPath,
  fn: (seq: CalcSeq) => CalcSeq,
): CalcSeq => {
  if (!path.length) return fn(tree);
  const [step, ...rest] = path;
  return tree.map((item, index) => {
    if (index !== step.index || isCalcOp(item)) return item;
    const child = childSeq(item, step.slot);
    if (!child) return item;
    return replaceChild(item, step.slot, updateCalcSeq(child, rest, fn));
  });
};

const seqToExpression = (seq: CalcSeq): string =>
  seq
    .map((item) => {
      if (isCalcOp(item)) return item.op;
      switch (item.kind) {
        case 'num':
          return item.value || '0';
        case 'const':
          return item.name;
        case 'ident':
          return item.name;
        case 'frac':
          return `(${seqToExpression(item.num)})/(${seqToExpression(item.den)})`;
        case 'sqrt': {
          const body = seqToExpression(item.body);
          const degree = item.degree ? seqToExpression(item.degree).trim() : '';
          if (!degree || degree === '2') return `sqrt(${body})`;
          if (degree === '3') return `cbrt(${body})`;
          return `pow(${body}, (1)/(${degree}))`;
        }
        case 'power':
          return `(${seqToExpression(item.base)})^(${seqToExpression(item.exp)})`;
        case 'paren':
          return `(${seqToExpression(item.body)})`;
        case 'func': {
          if (item.name === 'logb') {
            return `logb(${seqToExpression(item.base ?? [])}, ${seqToExpression(item.arg)})`;
          }
          const args = [
            item.arg,
            ...(item.arg2 !== undefined ? [item.arg2] : []),
            ...(item.rest ?? []),
          ];
          return `${item.name}(${args.map(seqToExpression).join(', ')})`;
        }
        case 'fact':
          return `factorial(${seqToExpression(item.body)})`;
        case 'deg':
          return '°';
        case 'percent':
          return '* (1)/(100)';
      }
    })
    .join(' ');

/** Converts the visual tree to the math engine's plain expression syntax. */
export const calcToExpression = (tree: CalcSeq): string => seqToExpression(tree);

/** Old visual trees could carry a literal `^` operator; turn it into a power. */
export const normalizeCalcTree = (tree: CalcSeq): CalcSeq => {
  const normalizeSeq = (seq: CalcSeq): CalcSeq => {
    const items = seq.map((item) =>
      isCalcOp(item) ? item : normalizeAtom(item),
    );
    let caret = -1;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      if (isCalcOp(item) && (item.op as string) === '^') {
        caret = i;
        break;
      }
    }
    if (caret < 0) return items;
    const base = items[caret - 1];
    const exp = items[caret + 1];
    if (!base || !exp || isCalcOp(base) || isCalcOp(exp)) {
      return normalizeSeq(items.filter((_, i) => i !== caret));
    }
    return normalizeSeq([
      ...items.slice(0, caret - 1),
      { kind: 'power', base: [base], exp: [exp] },
      ...items.slice(caret + 2),
    ]);
  };
  const normalizeAtom = (atom: CalcAtom): CalcAtom => {
    switch (atom.kind) {
      case 'frac':
        return { ...atom, num: normalizeSeq(atom.num), den: normalizeSeq(atom.den) };
      case 'sqrt':
        return {
          ...atom,
          body: normalizeSeq(atom.body),
          ...(atom.degree !== undefined ? { degree: normalizeSeq(atom.degree) } : {}),
        };
      case 'power':
        return { ...atom, base: normalizeSeq(atom.base), exp: normalizeSeq(atom.exp) };
      case 'paren':
        return { ...atom, body: normalizeSeq(atom.body) };
      case 'func':
        return {
          ...atom,
          arg: normalizeSeq(atom.arg),
          ...(atom.base !== undefined ? { base: normalizeSeq(atom.base) } : {}),
          ...(atom.arg2 !== undefined ? { arg2: normalizeSeq(atom.arg2) } : {}),
          ...(atom.rest !== undefined ? { rest: atom.rest.map(normalizeSeq) } : {}),
        };
      case 'fact':
        return { ...atom, body: normalizeSeq(atom.body) };
      default:
        return atom;
    }
  };
  return normalizeSeq(tree);
};

/** Reads a legacy plain expression into the visual tree. */
export const parsePlainExpression = (text: string): CalcSeq => {
  const root: CalcSeq = [];
  const stack: CalcSeq[] = [root];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const start = i;
      let dot = false;
      while (i < text.length && /[0-9.]/.test(text[i])) {
        if (text[i] === '.') {
          if (dot) break;
          dot = true;
        }
        i += 1;
      }
      stack[stack.length - 1].push({ kind: 'num', value: text.slice(start, i) });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < text.length && /[A-Za-z0-9_]/.test(text[i])) i += 1;
      const name = text.slice(start, i);
      const lower = name.toLowerCase();
      if (lower === 'pi' || lower === 'e' || lower === 'tau') {
        stack[stack.length - 1].push({ kind: 'const', name: lower });
      } else {
        stack[stack.length - 1].push({ kind: 'ident', name });
      }
      continue;
    }
    if (ch === '(') {
      const body: CalcSeq = [];
      stack[stack.length - 1].push({ kind: 'paren', body });
      stack.push(body);
      i += 1;
      continue;
    }
    if (ch === ')') {
      if (stack.length > 1) stack.pop();
      i += 1;
      continue;
    }
    if (ch === '°') {
      stack[stack.length - 1].push({ kind: 'deg' });
      i += 1;
      continue;
    }
    if (ch === '%') {
      stack[stack.length - 1].push({ kind: 'percent' });
      i += 1;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      stack[stack.length - 1].push({ kind: 'op', op: ch as CalcOp });
      i += 1;
      continue;
    }
    i += 1;
  }
  return normalizeCalcTree(root);
};

const numItem = (value: number): CalcNum => ({ kind: 'num', value: String(value) });

const coefficientTree = (num: number, den: number, unit: CalcSeq): CalcSeq => {
  const numerator: CalcSeq = [];
  if (num < 0) numerator.push({ kind: 'op', op: '-' });
  const absNum = Math.abs(num);
  if (absNum !== 1) numerator.push(numItem(absNum));
  numerator.push(...unit);
  if (den === 1) return numerator;
  return [{ kind: 'frac', num: numerator, den: [numItem(den)] }];
};

/**
 * Keeps simple irrational results symbolic in fraction mode: square roots,
 * multiples of pi and multiples of e.
 */
export const symbolicCalcTree = (value: number): CalcSeq | null => {
  if (!Number.isFinite(value)) return null;
  if (fractionParts(value)) return null;
  const tolerance = 1e-10;

  const square = fractionParts(value * value, tolerance);
  if (square && square.num > 0) {
    let squareFactor = 1;
    let rest = square.num * square.den;
    for (let i = 2; i * i <= rest; i += 1) {
      while (rest % (i * i) === 0) {
        squareFactor *= i;
        rest /= i * i;
      }
    }
    if (rest > 1) {
      const coeff = fractionParts(
        ((value < 0 ? -1 : 1) * squareFactor) / square.den,
        tolerance,
      );
      if (coeff) {
        return coefficientTree(coeff.num, coeff.den, [
          { kind: 'sqrt', body: [numItem(rest)] },
        ]);
      }
    }
  }

  const piRatio = fractionParts(value / Math.PI, tolerance);
  if (piRatio) {
    return coefficientTree(piRatio.num, piRatio.den, [{ kind: 'const', name: 'pi' }]);
  }

  const eRatio = fractionParts(value / Math.E, tolerance);
  if (eRatio) {
    return coefficientTree(eRatio.num, eRatio.den, [{ kind: 'const', name: 'e' }]);
  }

  return null;
};
