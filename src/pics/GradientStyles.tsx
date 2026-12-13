import { useEffect, useRef } from 'react';
import { GRADIENT_STYLES, fillGradient, type GradientStyle } from './gradients';
import { tr } from '../lib/i18n';

/** Row of gradient samples for the gradient tool; a flat fill is no gradient. */
export function GradientStyles({
  value,
  onChange,
}: {
  value: GradientStyle;
  onChange: (style: GradientStyle) => void;
}) {
  return (
    <div className="pics-gradients">
      {GRADIENT_STYLES.filter((item) => item.id !== 'solid').map((item) => (
        <button
          key={item.id}
          type="button"
          className={`pics-gradient-chip${value === item.id ? ' on' : ''}`}
          title={tr(item.label)}
          aria-label={tr(item.label)}
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
        >
          <GradientChip style={item.id} />
        </button>
      ))}
    </div>
  );
}

function GradientChip({ style }: { style: GradientStyle }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    fillGradient(
      ctx,
      style,
      { x: 0, y: h / 2 },
      { x: w, y: h / 2 },
      '#e6e6e6',
      '#3b3b3b',
      0,
      0,
      w,
      h,
    );
  }, [style]);
  return <canvas ref={ref} width={26} height={18} aria-hidden="true" />;
}
