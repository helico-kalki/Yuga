import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ClipboardPaste, Copy, Delete, Scissors, Trash2 } from 'lucide-react';
import { copyText, readClipboard } from '../lib/clipboard';
import { tr } from '../lib/i18n';
import {
  calcToExpression,
  childSeq,
  getCalcSeq,
  isCalcOp,
  parsePlainExpression,
  updateCalcSeq,
  type CalcAtom,
  type CalcItem,
  type CalcOp,
  type CalcPath,
  type CalcSeq,
  type CalcSlot,
} from './calcTree';

const samePath = (a: CalcPath, b: CalcPath) =>
  a.length === b.length &&
  a.every((step, index) => step.index === b[index].index && step.slot === b[index].slot);

const opGlyph = (op: CalcOp) =>
  op === '*' ? '·' : op === '/' ? '÷' : op === '-' ? '−' : op;

const constGlyph = (name: 'pi' | 'e' | 'tau') =>
  name === 'pi' ? 'π' : name === 'tau' ? 'τ' : 'e';

function CalcSeqView({
  seq,
  path,
  active,
  caret,
  onActivate,
  onAddArg,
  readOnly = false,
}: {
  seq: CalcSeq;
  path: CalcPath;
  active: CalcPath;
  caret: number;
  onActivate: (path: CalcPath, position?: number) => void;
  onAddArg?: (path: CalcPath, index: number) => void;
  readOnly?: boolean;
}) {
  const isActive = !readOnly && samePath(active, path);
  const needsValue = !readOnly && (!seq.length || isCalcOp(seq[seq.length - 1]));
  const caretAt = Math.max(0, Math.min(caret, seq.length));
  return (
    <span
      className={`calc-seq${isActive ? ' is-active' : ''}${readOnly ? ' calc-static' : ''}`}
      onClick={
        readOnly
          ? undefined
          : (event) => {
              event.stopPropagation();
              onActivate(path);
            }
      }
    >
      {seq.map((item, index) => (
        <Fragment key={index}>
          {isActive && caretAt === index && (
            <span
              className="calc-caret"
              aria-hidden="true"
              onClick={(event) => event.stopPropagation()}
            />
          )}
          <span
            className="calc-item-hit"
            onClick={
              readOnly
                ? undefined
                : (event) => {
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    if (!isCalcOp(item)) {
                      const slots = atomSlots(item);
                      if (slots.length) {
                        let slot = slots[0];
                        if (item.kind === 'frac') {
                          slot = event.clientY < rect.top + rect.height / 2 ? 'num' : 'den';
                        } else if (item.kind === 'power') {
                          slot = event.clientX < rect.left + rect.width / 2 ? 'base' : 'exp';
                        } else if (item.kind === 'sqrt') {
                          slot = 'body';
                        } else if (item.kind === 'func' && item.name === 'logb') {
                          const target = event.target as Element | null;
                          slot = target?.closest?.('.calc-log-base') ? 'base' : 'arg';
                        } else if (item.kind === 'func' && item.name === 'mod') {
                          const target = event.target as Element | null;
                          slot = target?.closest?.('.calc-mod-arg2') ? 'arg2' : 'arg';
                        }
                        const child = childSeq(item, slot) ?? [];
                        onActivate([...path, { index, slot }], child.length);
                        return;
                      }
                    }
                    const after = event.clientX >= rect.left + rect.width / 2;
                    onActivate(path, after ? index + 1 : index);
                  }
            }
          >
            <CalcItemView
              item={item}
              index={index}
              path={path}
              active={active}
              caret={caret}
              onActivate={onActivate}
              onAddArg={onAddArg}
              readOnly={readOnly}
            />
          </span>
        </Fragment>
      ))}
      {isActive && caretAt >= seq.length && (
        <span
          className="calc-caret"
          aria-hidden="true"
          onClick={(event) => event.stopPropagation()}
        />
      )}
      {needsValue && (
        <button
          type="button"
          className={`calc-tail${isActive ? ' on' : ''}`}
          aria-label={tr('Einfügen')}
          title={tr('Einfügen')}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onActivate(path);
          }}
        >
          ?
        </button>
      )}
    </span>
  );
}

function CalcItemView({
  item,
  index,
  path,
  active,
  caret,
  onActivate,
  onAddArg,
  readOnly = false,
}: {
  item: CalcItem;
  index: number;
  path: CalcPath;
  active: CalcPath;
  caret: number;
  onActivate: (path: CalcPath, position?: number) => void;
  onAddArg?: (path: CalcPath, index: number) => void;
  readOnly?: boolean;
}) {
  if (isCalcOp(item)) {
    return <span className="calc-op">{opGlyph(item.op)}</span>;
  }
  const atom = item as CalcAtom;
  const child = (slot: CalcSlot) => (
    <CalcSeqView
      seq={childSeq(atom, slot) ?? []}
      path={[...path, { index, slot }]}
      active={active}
      caret={caret}
      onActivate={onActivate}
      onAddArg={onAddArg}
      readOnly={readOnly}
    />
  );
  switch (atom.kind) {
    case 'num':
      return <span className="calc-num">{atom.value}</span>;
    case 'const':
      return <span className="calc-const">{constGlyph(atom.name)}</span>;
    case 'ident':
      return <span className="calc-const">{atom.name}</span>;
    case 'frac':
      return (
        <span className="calc-frac">
          <span className="calc-frac-part calc-frac-num">{child('num')}</span>
          <span className="calc-frac-bar" />
          <span className="calc-frac-part calc-frac-den">{child('den')}</span>
        </span>
      );
    case 'sqrt':
      return (
        <span className={`calc-sqrt${atom.degree !== undefined ? ' has-degree' : ''}`}>
          {atom.degree !== undefined && (
            <span className="calc-root-degree">{child('degree')}</span>
          )}
          <span className="calc-radical" aria-hidden="true">
            <svg viewBox="0 0 10 20" preserveAspectRatio="none">
              <path
                d="M0.6 11.5 L3.1 17.5 L6.8 0.4 H10"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </span>
          <span className="calc-radicand">{child('body')}</span>
        </span>
      );
    case 'power':
      return (
        <span className="calc-power">
          {child('base')}
          <span className="calc-exp">{child('exp')}</span>
        </span>
      );
    case 'paren':
      return (
        <span className="calc-paren">
          <span className="calc-paren-mark">(</span>
          {child('body')}
          <span className="calc-paren-mark">)</span>
        </span>
      );
    case 'func': {
      if (atom.name === 'abs') {
        return (
          <span className="calc-func calc-abs">
            <span className="calc-paren-mark">|</span>
            {child('arg')}
            <span className="calc-paren-mark">|</span>
          </span>
        );
      }
      if (atom.name === 'random') {
        return (
          <span className="calc-func">
            <span className="calc-func-name">random</span>
            <span className="calc-paren-mark">()</span>
          </span>
        );
      }
      if (atom.name === 'npr' || atom.name === 'ncr') {
        return (
          <span className="calc-func calc-perm">
            <span className="calc-perm-n">{child('arg')}</span>
            <span className="calc-perm-letter">{atom.name === 'npr' ? 'P' : 'C'}</span>
            <span className="calc-perm-r">{child('arg2')}</span>
          </span>
        );
      }
      if (VARIADIC_FUNCS.has(atom.name)) {
        const slots: CalcSlot[] = [
          'arg',
          'arg2',
          ...(atom.rest?.map((_, index) => `arg${index + 3}` as CalcSlot) ?? []),
        ];
        return (
          <span className="calc-func">
            <span className="calc-func-name">{atom.name}</span>
            <span className="calc-paren-mark">(</span>
            {slots.map((slot, index) => (
              <Fragment key={slot}>
                {index > 0 && <span className="calc-paren-mark">, </span>}
                {child(slot)}
              </Fragment>
            ))}
            {!readOnly && onAddArg && (
              <button
                type="button"
                className="calc-arg-add"
                title={tr('Argument hinzufügen')}
                aria-label={tr('Argument hinzufügen')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onAddArg(path, index);
                }}
              >
                +
              </button>
            )}
            <span className="calc-paren-mark">)</span>
          </span>
        );
      }
      return (
        <span className={`calc-func${atom.name === 'logb' ? ' calc-log' : ''}`}>
          <span className="calc-func-name">{atom.name === 'logb' ? 'log' : atom.name}</span>
          {atom.name === 'logb' && (
            <span className="calc-log-base">{child('base')}</span>
          )}
          <span className="calc-paren-mark">(</span>
          {child('arg')}
          {atom.name === 'mod' && (
            <>
              <span className="calc-paren-mark">, </span>
              <span className="calc-mod-arg2">{child('arg2')}</span>
            </>
          )}
          <span className="calc-paren-mark">)</span>
        </span>
      );
    }
    case 'fact':
      return (
        <span className="calc-fact">
          {child('body')}
          <span className="calc-bang">!</span>
        </span>
      );
    case 'deg':
      return <span className="calc-deg">°</span>;
    case 'percent':
      return <span className="calc-percent">%</span>;
  }
}

export function CalcStaticView({ tree }: { tree: CalcSeq }) {
  return (
    <CalcSeqView
      seq={tree}
      path={[]}
      active={[]}
      caret={0}
      onActivate={() => undefined}
      readOnly
    />
  );
}

const BINARY_FUNCS = new Set(['mod', 'npr', 'ncr']);
const VARIADIC_FUNCS = new Set(['mean', 'mad', 'stdev', 'stdevp']);

const TRIG_FUNCTIONS: { key: string; label: string }[] = [
  { key: 'sin', label: 'sin' },
  { key: 'cos', label: 'cos' },
  { key: 'tan', label: 'tan' },
  { key: 'asin', label: 'asin' },
  { key: 'acos', label: 'acos' },
  { key: 'atan', label: 'atan' },
];

const VISUAL_FUNCTIONS: { key: string; label: string }[] = [
  { key: 'npr', label: 'nPr' },
  { key: 'ncr', label: 'nCr' },
  { key: 'random', label: 'random' },
  { key: 'mean', label: 'mean' },
  { key: 'mad', label: 'mad' },
  { key: 'stdev', label: 'stdev' },
  { key: 'stdevp', label: 'stdevp' },
  { key: 'round', label: 'Zahl runden' },
  { key: 'ceil', label: 'Zahl aufrunden' },
  { key: 'floor', label: 'Zahl abrunden' },
  { key: 'ln', label: 'ln' },
  { key: 'log', label: 'lg' },
  { key: 'mod', label: 'mod' },
  { key: 'abs', label: 'abs' },
];

const atomSlots = (atom: CalcAtom): CalcSlot[] => {
  switch (atom.kind) {
    case 'frac':
      return ['num', 'den'];
    case 'sqrt':
      return atom.degree !== undefined ? ['degree', 'body'] : ['body'];
    case 'power':
      return ['base', 'exp'];
    case 'paren':
    case 'fact':
      return ['body'];
    case 'func':
      if (atom.name === 'logb') return ['base', 'arg'];
      if (atom.name === 'random') return [];
      if (BINARY_FUNCS.has(atom.name)) return ['arg', 'arg2'];
      if (VARIADIC_FUNCS.has(atom.name)) {
        return [
          'arg',
          'arg2',
          ...(atom.rest?.map((_, index) => `arg${index + 3}` as CalcSlot) ?? []),
        ];
      }
      return ['arg'];
    default:
      return [];
  }
};

export function CalcVisualEditor({
  tree,
  onChange,
  result,
}: {
  tree: CalcSeq;
  onChange: (next: CalcSeq) => void;
  result?: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<{ text: string; tree: CalcSeq } | null>(null);
  const [active, setActive] = useState<CalcPath>([]);
  const [caret, setCaret] = useState(0);
  const [menu, setMenu] = useState<{
    kind: 'fx' | 'trig';
    top: number;
    left: number;
  } | null>(null);
  const seq = getCalcSeq(tree, active);

  useEffect(() => {
    setCaret((current) => Math.min(current, seq.length));
  }, [seq.length]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('.calc-more-menu, .calc-more-btn, .calc-trig-key')) {
        setMenu(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);
  const activate = (path: CalcPath, position?: number) => {
    const target = getCalcSeq(tree, path);
    setActive(path);
    setCaret(
      position === undefined
        ? target.length
        : Math.max(0, Math.min(position, target.length)),
    );
  };

  const atCaret = () => {
    const current = getCalcSeq(tree, active);
    return { current, at: Math.max(0, Math.min(caret, current.length)) };
  };

  const updateAtCaret = (
    fn: (current: CalcSeq, at: number) => { seq: CalcSeq; at: number },
  ) => {
    const { current, at } = atCaret();
    const result = fn(current, at);
    onChange(updateCalcSeq(tree, active, () => result.seq));
    setCaret(Math.max(0, Math.min(result.at, result.seq.length)));
  };

  const insertDigit = (digit: string) => {
    updateAtCaret((current, at) => {
      const prev = current[at - 1];
      if (prev && !isCalcOp(prev) && prev.kind === 'num') {
        const value = prev.value === '0' ? digit : prev.value + digit;
        return {
          seq: [...current.slice(0, at - 1), { ...prev, value }, ...current.slice(at)],
          at,
        };
      }
      return {
        seq: [...current.slice(0, at), { kind: 'num', value: digit }, ...current.slice(at)],
        at: at + 1,
      };
    });
  };

  const insertDecimal = () => {
    updateAtCaret((current, at) => {
      const prev = current[at - 1];
      if (prev && !isCalcOp(prev) && prev.kind === 'num') {
        if (prev.value.includes('.')) return { seq: current, at };
        return {
          seq: [
            ...current.slice(0, at - 1),
            { ...prev, value: `${prev.value}.` },
            ...current.slice(at),
          ],
          at,
        };
      }
      return {
        seq: [...current.slice(0, at), { kind: 'num', value: '0.' }, ...current.slice(at)],
        at: at + 1,
      };
    });
  };

  const insertConst = (name: 'pi' | 'e') => {
    updateAtCaret((current, at) => ({
      seq: [...current.slice(0, at), { kind: 'const', name }, ...current.slice(at)],
      at: at + 1,
    }));
  };

  const insertOp = (op: CalcOp) => {
    updateAtCaret((current, at) => {
      const prev = current[at - 1];
      if (prev && isCalcOp(prev)) {
        return {
          seq: [...current.slice(0, at - 1), { kind: 'op', op }, ...current.slice(at)],
          at,
        };
      }
      if (!current.length && op !== '-') return { seq: current, at };
      if (at === 0 && op !== '-') return { seq: current, at };
      return {
        seq: [...current.slice(0, at), { kind: 'op', op }, ...current.slice(at)],
        at: at + 1,
      };
    });
  };

  const insertFrac = () => {
    const { current, at } = atCaret();
    const prev = current[at - 1];
    if (prev && !isCalcOp(prev)) {
      const index = at - 1;
      onChange(
        updateCalcSeq(tree, active, () => [
          ...current.slice(0, index),
          { kind: 'frac', num: [prev], den: [] },
          ...current.slice(at),
        ]),
      );
      setActive([...active, { index, slot: 'den' }]);
      setCaret(0);
      return;
    }
    const index = at;
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        { kind: 'frac', num: [], den: [] },
        ...current.slice(index),
      ]),
    );
    setActive([...active, { index, slot: 'num' }]);
    setCaret(0);
  };

  const insertPower = () => {
    const { current, at } = atCaret();
    const prev = current[at - 1];
    if (prev && !isCalcOp(prev)) {
      const index = at - 1;
      onChange(
        updateCalcSeq(tree, active, () => [
          ...current.slice(0, index),
          { kind: 'power', base: [prev], exp: [] },
          ...current.slice(at),
        ]),
      );
      setActive([...active, { index, slot: 'exp' }]);
      setCaret(0);
      return;
    }
    const index = at;
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        { kind: 'power', base: [], exp: [] },
        ...current.slice(index),
      ]),
    );
    setActive([...active, { index, slot: 'base' }]);
    setCaret(0);
  };

  const insertSqrt = (degree?: CalcSeq) => {
    const { current, at } = atCaret();
    const index = at;
    const atom: CalcAtom = {
      kind: 'sqrt',
      body: [],
      ...(degree !== undefined ? { degree } : {}),
    };
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        atom,
        ...current.slice(index),
      ]),
    );
    setActive([
      ...active,
      { index, slot: degree !== undefined && degree.length === 0 ? 'degree' : 'body' },
    ]);
    setCaret(0);
  };

  const insertParen = () => {
    const { current, at } = atCaret();
    const index = at;
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        { kind: 'paren', body: [] },
        ...current.slice(index),
      ]),
    );
    setActive([...active, { index, slot: 'body' }]);
    setCaret(0);
  };

  const insertFact = () => {
    const { current, at } = atCaret();
    const prev = current[at - 1];
    if (prev && !isCalcOp(prev)) {
      const index = at - 1;
      onChange(
        updateCalcSeq(tree, active, () => [
          ...current.slice(0, index),
          { kind: 'fact', body: [prev] },
          ...current.slice(at),
        ]),
      );
      setCaret(at);
      return;
    }
    const index = at;
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        { kind: 'fact', body: [] },
        ...current.slice(index),
      ]),
    );
    setActive([...active, { index, slot: 'body' }]);
    setCaret(0);
  };

  const insertFunc = (name: string) => {
    const { current, at } = atCaret();
    const index = at;
    const atom: CalcAtom = VARIADIC_FUNCS.has(name)
      ? { kind: 'func', name, arg: [], arg2: [], rest: [] }
      : BINARY_FUNCS.has(name)
        ? { kind: 'func', name, arg: [], arg2: [] }
        : { kind: 'func', name, arg: [] };
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        atom,
        ...current.slice(index),
      ]),
    );
    if (name === 'random') {
      setCaret(index + 1);
      return;
    }
    setActive([...active, { index, slot: 'arg' }]);
    setCaret(0);
  };

  const addArg = (path: CalcPath, index: number) => {
    const seq = getCalcSeq(tree, path);
    const item = seq[index];
    if (!item || isCalcOp(item) || item.kind !== 'func') return;
    const rest = item.rest ?? [];
    const nextItem: CalcAtom = { ...item, rest: [...rest, []] };
    onChange(
      updateCalcSeq(tree, path, (current) =>
        current.map((entry, i) => (i === index ? nextItem : entry)),
      ),
    );
    setActive([...path, { index, slot: `arg${rest.length + 3}` as CalcSlot }]);
    setCaret(0);
  };

  const insertLog = () => {
    const { current, at } = atCaret();
    const index = at;
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, index),
        { kind: 'func', name: 'logb', base: [], arg: [] },
        ...current.slice(index),
      ]),
    );
    setActive([...active, { index, slot: 'base' }]);
    setCaret(0);
  };

  const insertPercent = () => {
    updateAtCaret((current, at) => ({
      seq: [...current.slice(0, at), { kind: 'percent' }, ...current.slice(at)],
      at: at + 1,
    }));
  };

  const backspace = () => {
    const { current, at } = atCaret();
    if (at === 0) {
      if (active.length) {
        const step = active[active.length - 1];
        const parentPath = active.slice(0, -1);
        const parentSeq = getCalcSeq(tree, parentPath);
        const parentItem = parentSeq[step.index];
        if (
          parentItem &&
          !isCalcOp(parentItem) &&
          parentItem.kind === 'sqrt' &&
          current.length === 0 &&
          (step.slot === 'body' ||
            (step.slot === 'degree' && parentItem.body.length === 0))
        ) {
          onChange(
            updateCalcSeq(tree, parentPath, () =>
              parentSeq.filter((_, index) => index !== step.index),
            ),
          );
          setActive(parentPath);
          setCaret(step.index);
          return;
        }
        setActive(parentPath);
        setCaret(step.index);
      }
      return;
    }
    const prev = current[at - 1];
    if (prev && !isCalcOp(prev) && prev.kind === 'num' && prev.value.length > 1) {
      onChange(
        updateCalcSeq(tree, active, () => [
          ...current.slice(0, at - 1),
          { ...prev, value: prev.value.slice(0, -1) },
          ...current.slice(at),
        ]),
      );
      setCaret(at);
      return;
    }
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, at - 1),
        ...current.slice(at),
      ]),
    );
    setCaret(at - 1);
  };

  const clear = () => {
    onChange([]);
    setActive([]);
    setCaret(0);
  };

  const copyInput = () => {
    const text = calcToExpression(tree);
    clipRef.current = { text, tree };
    void copyText(text);
  };

  const cutInput = async () => {
    const text = calcToExpression(tree);
    clipRef.current = { text, tree };
    const ok = await copyText(text);
    if (ok) clear();
  };

  const pasteInput = async () => {
    let text = await readClipboard();
    if (!text) text = clipRef.current?.text ?? '';
    if (!text) return;
    const pasted =
      clipRef.current && clipRef.current.text === text
        ? clipRef.current.tree
        : parsePlainExpression(text);
    if (!pasted.length) return;
    const { current, at } = atCaret();
    onChange(
      updateCalcSeq(tree, active, () => [
        ...current.slice(0, at),
        ...pasted,
        ...current.slice(at),
      ]),
    );
    setCaret(at + pasted.length);
    requestAnimationFrame(() => rootRef.current?.focus());
  };

  const moveTo = (path: CalcPath, position: number) => {
    const target = getCalcSeq(tree, path);
    setActive(path);
    setCaret(Math.max(0, Math.min(position, target.length)));
  };

  const moveLeft = () => {
    const current = getCalcSeq(tree, active);
    const at = Math.max(0, Math.min(caret, current.length));
    if (at > 0) {
      const item = current[at - 1];
      if (!isCalcOp(item)) {
        const slots = atomSlots(item);
        if (slots.length) {
          const slot = slots[slots.length - 1];
          const child = childSeq(item, slot) ?? [];
          moveTo([...active, { index: at - 1, slot }], child.length);
          return;
        }
      }
      setCaret(at - 1);
      return;
    }
    if (!active.length) return;
    const step = active[active.length - 1];
    const parentPath = active.slice(0, -1);
    const parentSeq = getCalcSeq(tree, parentPath);
    const parentItem = parentSeq[step.index];
    if (parentItem && !isCalcOp(parentItem)) {
      const slots = atomSlots(parentItem);
      const pos = slots.indexOf(step.slot);
      if (pos > 0) {
        const slot = slots[pos - 1];
        const child = childSeq(parentItem, slot) ?? [];
        moveTo([...parentPath, { index: step.index, slot }], child.length);
        return;
      }
    }
    moveTo(parentPath, step.index);
  };

  const moveRight = () => {
    const current = getCalcSeq(tree, active);
    const at = Math.max(0, Math.min(caret, current.length));
    if (at < current.length) {
      const item = current[at];
      if (!isCalcOp(item)) {
        const slots = atomSlots(item);
        if (slots.length) {
          const slot = slots[0];
          moveTo([...active, { index: at, slot }], 0);
          return;
        }
      }
      setCaret(at + 1);
      return;
    }
    if (!active.length) return;
    const step = active[active.length - 1];
    const parentPath = active.slice(0, -1);
    const parentSeq = getCalcSeq(tree, parentPath);
    const parentItem = parentSeq[step.index];
    if (parentItem && !isCalcOp(parentItem)) {
      const slots = atomSlots(parentItem);
      const pos = slots.indexOf(step.slot);
      if (pos >= 0 && pos < slots.length - 1) {
        const slot = slots[pos + 1];
        moveTo([...parentPath, { index: step.index, slot }], 0);
        return;
      }
    }
    moveTo(parentPath, step.index + 1);
  };

  const moveSlot = (delta: number) => {
    if (!active.length) return;
    const step = active[active.length - 1];
    const parentPath = active.slice(0, -1);
    const parentSeq = getCalcSeq(tree, parentPath);
    const parentItem = parentSeq[step.index];
    if (!parentItem || isCalcOp(parentItem)) return;
    const slots = atomSlots(parentItem);
    const pos = slots.indexOf(step.slot);
    const nextPos = pos + delta;
    if (pos < 0 || nextPos < 0 || nextPos >= slots.length) return;
    const slot = slots[nextPos];
    const child = childSeq(parentItem, slot) ?? [];
    const current = getCalcSeq(tree, active);
    const at = Math.max(0, Math.min(caret, current.length));
    moveTo([...parentPath, { index: step.index, slot }], Math.min(at, child.length));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      insertDigit(event.key);
    } else if (event.key === '.' || event.key === ',') {
      event.preventDefault();
      insertDecimal();
    } else if (event.key === '+') {
      event.preventDefault();
      insertOp('+');
    } else if (event.key === '-') {
      event.preventDefault();
      insertOp('-');
    } else if (event.key === '*') {
      event.preventDefault();
      insertOp('*');
    } else if (event.key === '/') {
      event.preventDefault();
      insertOp('/');
    } else if (event.key === '%') {
      event.preventDefault();
      insertPercent();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveLeft();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveRight();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveSlot(-1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveSlot(1);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      backspace();
    }
  };

  const padKeys: ({
    label: string;
    title?: string;
    className?: string;
    run?: () => void;
    menu?: 'trig';
  } | null)[] = [
    { label: '7', run: () => insertDigit('7') },
    { label: '8', run: () => insertDigit('8') },
    { label: '9', run: () => insertDigit('9') },
    { label: 'trig', title: tr('Trigonometrie'), className: 'calc-trig-key', menu: 'trig' },
    { label: '÷', className: 'op', run: () => insertOp('/') },
    { label: '4', run: () => insertDigit('4') },
    { label: '5', run: () => insertDigit('5') },
    { label: '6', run: () => insertDigit('6') },
    { label: 'x!', title: tr('Fakultät'), run: insertFact },
    { label: '×', className: 'op', run: () => insertOp('*') },
    { label: '1', run: () => insertDigit('1') },
    { label: '2', run: () => insertDigit('2') },
    { label: '3', run: () => insertDigit('3') },
    { label: 'π', className: 'const', run: () => insertConst('pi') },
    { label: '−', className: 'op', run: () => insertOp('-') },
    { label: '0', run: () => insertDigit('0') },
    { label: '.', run: insertDecimal },
    { label: '()', title: tr('Klammern'), className: 'const', run: insertParen },
    { label: 'e', className: 'const', run: () => insertConst('e') },
    { label: '+', className: 'op', run: () => insertOp('+') },
  ];

  const moreFunctions = VISUAL_FUNCTIONS;

  const toggleMenu = (
    kind: 'fx' | 'trig',
    event: React.MouseEvent<HTMLButtonElement>,
    count: number,
  ) => {
    if (menu?.kind === kind) {
      setMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
    const parsed = Number.parseFloat(raw);
    const scale = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const viewportW = window.innerWidth / scale;
    const viewportH = window.innerHeight / scale;
    const rows = Math.ceil(count / 3);
    const menuH = rows * 24 + (rows - 1) * 2 + 6;
    let top = rect.bottom / scale + 4;
    if (top + menuH > viewportH) top = Math.max(8, rect.top / scale - menuH - 4);
    setMenu({
      kind,
      top,
      left: Math.max(8, Math.min(viewportW - 224, rect.left / scale)),
    });
  };

  const toggleMore = (event: React.MouseEvent<HTMLButtonElement>) =>
    toggleMenu('fx', event, moreFunctions.length);

  const toggleTrig = (event: React.MouseEvent<HTMLButtonElement>) =>
    toggleMenu('trig', event, TRIG_FUNCTIONS.length);

  const focusCalc = () => {
    requestAnimationFrame(() => rootRef.current?.focus());
  };

  return (
    <div
      ref={rootRef}
      className="calc-visual"
      tabIndex={0}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.currentTarget.focus();
      }}
      onKeyDown={onKeyDown}
    >
      <div
        className="calc-display"
        onClick={(event) => {
          if (event.target === event.currentTarget) activate([]);
        }}
      >
        <div className="calc-input-tools">
          <button
            type="button"
            className="calc-tool-btn"
            title={tr('Kopieren')}
            aria-label={tr('Kopieren')}
            onClick={() => void copyInput()}
          >
            <Copy size={10} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="calc-tool-btn"
            title={tr('Ausschneiden')}
            aria-label={tr('Ausschneiden')}
            onClick={() => void cutInput()}
          >
            <Scissors size={10} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="calc-tool-btn"
            title={tr('Einfügen (Zwischenablage)')}
            aria-label={tr('Einfügen (Zwischenablage)')}
            onClick={() => void pasteInput()}
          >
            <ClipboardPaste size={10} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="calc-tool-btn calc-clear-btn"
            title={tr('Löschen')}
            aria-label={tr('Löschen')}
            onClick={() => {
              backspace();
              focusCalc();
            }}
          >
            <Delete size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="calc-tool-btn calc-clear-btn"
            title={tr('Leeren')}
            aria-label={tr('Leeren')}
            onClick={() => {
              clear();
              focusCalc();
            }}
          >
            <Trash2 size={12} aria-hidden="true" />
          </button>
        </div>
        <div
          className="calc-display-body"
          onClick={(event) => {
            if (event.target === event.currentTarget) activate([]);
          }}
        >
          <CalcSeqView
            seq={tree}
            path={[]}
            active={active}
            caret={caret}
            onActivate={activate}
            onAddArg={addArg}
          />
        </div>
      </div>
      <div className="calc-output-row">
        <button
          type="button"
          className={`calc-struct-btn calc-more-btn${menu?.kind === 'fx' ? ' on' : ''}`}
          title={tr('Weitere Funktionen')}
          aria-label={tr('Funktionen')}
          aria-expanded={menu?.kind === 'fx'}
          onClick={toggleMore}
        >
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {result}
      </div>
      <div className="calc-structures">
        <button
          type="button"
          className="calc-struct-btn"
          title={tr('Bruch')}
          aria-label={tr('Bruch')}
          onClick={insertFrac}
        >
          <span className="calc-btn-frac" aria-hidden="true">
            <span className="calc-btn-frac-top">x</span>
            <span className="calc-btn-frac-line" />
            <span className="calc-btn-frac-bottom">y</span>
          </span>
        </button>
        <button
          type="button"
          className="calc-struct-btn"
          title={tr('Wurzel')}
          aria-label={tr('Wurzel')}
          onClick={() => insertSqrt()}
        >
          √
        </button>
        <button
          type="button"
          className="calc-struct-btn"
          title={tr('x-Wurzel')}
          aria-label={tr('x-Wurzel')}
          onClick={() => insertSqrt([])}
        >
          <span className="calc-root-choice" aria-hidden="true">
            <sup>x</sup>√
          </span>
        </button>
        <button
          type="button"
          className="calc-struct-btn"
          title={tr('Potenz')}
          aria-label={tr('Potenz')}
          onClick={insertPower}
        >
          <span className="calc-btn-power" aria-hidden="true">
            <span className="calc-btn-power-base">x</span>
            <span className="calc-btn-power-exp">y</span>
          </span>
        </button>
        <button
          type="button"
          className="calc-struct-btn"
          title={tr('Logarithmus')}
          aria-label={tr('Logarithmus')}
          onClick={insertLog}
        >
          log
        </button>
      </div>
      <div className="calc-pad">
        {padKeys.map((key, index) =>
          key ? (
            <button
              key={key.label}
              type="button"
              className={`calc-key${key.className ? ` ${key.className}` : ''}`}
              title={key.title}
              aria-label={key.title ?? key.label}
              aria-haspopup={key.menu === 'trig' ? 'menu' : undefined}
              aria-expanded={key.menu === 'trig' ? menu?.kind === 'trig' : undefined}
              onClick={(event) => {
                if (key.menu === 'trig') toggleTrig(event);
                else key.run?.();
              }}
            >
              {key.label}
            </button>
          ) : (
            <span key={`gap-${index}`} className="calc-key-gap" aria-hidden="true" />
          ),
        )}
      </div>
      {menu &&
        createPortal(
          <div
            className={`calc-more-menu ${menu.kind === 'fx' ? 'calc-fx-menu' : 'calc-trig-menu'}`}
            style={{ top: menu.top, left: menu.left }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {(menu.kind === 'fx' ? moreFunctions : TRIG_FUNCTIONS).map((fn) => (
              <button
                key={fn.key}
                type="button"
                onClick={() => {
                  insertFunc(fn.key);
                  setMenu(null);
                  focusCalc();
                }}
              >
                <span>{tr(fn.label)}</span>
              </button>
            ))}
          </div>,
          document.getElementById('root') ?? document.body,
        )}
    </div>
  );
}
