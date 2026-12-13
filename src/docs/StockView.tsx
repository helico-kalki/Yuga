/**
 * Stock widget: current quote and a sparkline from Yahoo Finance.
 *
 * The symbol lives in `text`, the selected period in `stockRange`. Prices
 * refresh every minute while the card is on screen.
 */
import { useEffect, useMemo, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { tr } from '../lib/i18n';
import {
  STOCK_RANGES,
  fetchStockQuote,
  formatStockChange,
  formatStockPrice,
  type StockQuote,
  type StockRange,
} from '../lib/stocks';
import { useDocStore } from './store';
import type { WidgetElement } from './types';

const patchWidget = (id: string, patch: Partial<WidgetElement>, record = false) =>
  useDocStore.getState().updateElement(id, patch, record);

const cleanSymbol = (value: string) =>
  value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 24);

function Sparkline({
  points,
  width,
  height,
  accent,
  up,
}: {
  points: { t: number; c: number }[];
  width: number;
  height: number;
  accent: string;
  up: boolean;
}) {
  const path = useMemo(() => {
    if (points.length < 2) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const point of points) {
      min = Math.min(min, point.c);
      max = Math.max(max, point.c);
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    if (max - min < 1e-9) {
      min -= 1;
      max += 1;
    }
    const pad = (max - min) * 0.12;
    min -= pad;
    max += pad;
    const sx = (index: number) => (index / (points.length - 1)) * width;
    const sy = (value: number) => height - ((value - min) / (max - min)) * height;
    const line = points
      .map((point, index) => `${index ? 'L' : 'M'} ${sx(index).toFixed(2)} ${sy(point.c).toFixed(2)}`)
      .join(' ');
    const area = `${line} L ${width.toFixed(2)} ${height.toFixed(2)} L 0 ${height.toFixed(2)} Z`;
    return { line, area };
  }, [points, width, height]);

  if (!path) return null;
  const color = up ? '#2E7D5B' : '#B4453A';
  const id = `stock-fill-${accent.replace(/[^a-zA-Z0-9]/g, '')}-${up ? 'u' : 'd'}`;
  return (
    <svg
      className="w-stock-chart"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path.area} fill={`url(#${id})`} />
      <path d={path.line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function StockView({ el }: { el: WidgetElement }) {
  const symbol = cleanSymbol(el.text || 'AAPL') || 'AAPL';
  const range: StockRange = el.stockRange ?? '1mo';
  const [draft, setDraft] = useState(el.text || 'AAPL');
  const [quote, setQuote] = useState<StockQuote | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => setDraft(el.text || 'AAPL'), [el.text]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchStockQuote(symbol, range)
      .then((data) => {
        if (alive) setQuote(data);
      })
      .catch((reason: unknown) => {
        if (alive) {
          setQuote(null);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [symbol, range, tick]);

  const commit = () => {
    const next = cleanSymbol(draft);
    if (!next) {
      setDraft(el.text || 'AAPL');
      return;
    }
    setDraft(next);
    if (next !== el.text) patchWidget(el.id, { text: next }, true);
  };

  const change = quote
    ? formatStockChange(quote.change, quote.currency, quote.changePercent)
    : { amount: '—', percent: '' };
  const up = (quote?.change ?? 0) >= 0;
  const width = Math.max(60, el.w - 28);
  const height = Math.max(30, el.h - 146);
  const stamp = quote
    ? new Date(quote.marketTime).toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div className="w-stock" data-widget-hit>
      <div className="w-stock-head">
        <input
          className="w-stock-symbol mono"
          value={draft}
          spellCheck={false}
          data-widget-hit
          aria-label={tr('Symbol')}
          onChange={(event) => setDraft(event.target.value.toUpperCase())}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              setDraft(el.text || 'AAPL');
              event.currentTarget.blur();
            }
          }}
        />
        <button
          className="w-stock-refresh"
          title={tr('Aktualisieren')}
          aria-label={tr('Aktualisieren')}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setTick((value) => value + 1)}
        >
          <RotateCw size={11} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      <div className="w-stock-name truncate" title={quote?.name || ''}>
        {quote?.name || symbol}
        {quote?.exchange ? ` · ${quote.exchange}` : ''}
      </div>

      {error ? (
        <div className="w-stock-state">{error}</div>
      ) : (
        <>
          <div className="w-stock-main">
            <span className="w-stock-price mono">
              {formatStockPrice(quote?.price ?? null, quote?.currency ?? '')}
            </span>
            <span className={`w-stock-change ${up ? 'up' : 'down'}`}>
              {change.amount} {change.percent}
            </span>
          </div>
          <Sparkline
            points={quote?.points ?? []}
            width={width}
            height={height}
            accent={el.accent}
            up={up}
          />
        </>
      )}

      <div className="w-stock-foot">
        <div className="w-stock-ranges">
          {STOCK_RANGES.map((item) => (
            <button
              key={item.key}
              className={`w-stock-range ${item.key === range ? 'on' : ''}`}
              onClick={() => patchWidget(el.id, { stockRange: item.key }, true)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="w-muted mono">
          {loading && !quote ? tr('lädt …') : stamp ? `${stamp} · Yahoo` : 'Yahoo'}
        </span>
      </div>
    </div>
  );
}
