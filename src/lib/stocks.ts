/**
 * Stock quotes from Yahoo Finance.
 *
 * Browsers cannot call Yahoo's chart endpoint directly (no CORS headers), so
 * the Vite dev/preview server proxies it under `/api/stocks`. Static builds
 * fall back to a public CORS bridge and then a direct request; if all fail,
 * the widget shows a short error instead of a broken card.
 */

export type StockRange = '1d' | '5d' | '1mo' | '3mo' | '6mo' | '1y' | '5y';

export interface StockRangeMeta {
  key: StockRange;
  label: string;
}

export const STOCK_RANGES: StockRangeMeta[] = [
  { key: '1d', label: '1T' },
  { key: '5d', label: '5T' },
  { key: '1mo', label: '1M' },
  { key: '3mo', label: '3M' },
  { key: '6mo', label: '6M' },
  { key: '1y', label: '1J' },
  { key: '5y', label: '5J' },
];

export const stockRangeLabel = (range: StockRange) =>
  STOCK_RANGES.find((item) => item.key === range)?.label ?? '1M';

export interface StockPoint {
  t: number;
  c: number;
}

export interface StockQuote {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  price: number | null;
  previous: number | null;
  change: number | null;
  changePercent: number | null;
  marketTime: number;
  points: StockPoint[];
}

const cache = new Map<string, { at: number; promise: Promise<StockQuote> }>();
const TTL = 30_000;

const round = (value: unknown, digits = 2) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const normalise = (payload: unknown, symbol: string): StockQuote => {
  const chart = (payload as {
    chart?: {
      result?: {
        meta?: Record<string, unknown>;
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }[];
      error?: { description?: string };
    };
  })?.chart;
  const result = chart?.result?.[0];
  if (!result?.meta) throw new Error(chart?.error?.description || 'Keine Kursdaten');
  const meta = result.meta as {
    symbol?: string;
    longName?: string;
    shortName?: string;
    currency?: string;
    fullExchangeName?: string;
    exchangeName?: string;
    regularMarketPrice?: number;
    regularMarketChangePercent?: number;
    chartPreviousClose?: number;
    previousClose?: number;
    regularMarketTime?: number;
  };
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const stamps = result.timestamp ?? [];
  const points: StockPoint[] = [];
  stamps.forEach((time, index) => {
    const close = closes[index];
    if (typeof close === 'number' && Number.isFinite(close)) points.push({ t: time, c: close });
  });
  const price =
    round(meta.regularMarketPrice) ?? (points.length ? round(points[points.length - 1].c) : null);
  const previous =
    round(meta.chartPreviousClose ?? meta.previousClose) ??
    (points.length > 1 ? round(points[points.length - 2].c) : null);
  const change = price !== null && previous !== null ? round(price - previous) : null;
  return {
    symbol: (meta.symbol || symbol).toUpperCase(),
    name: meta.longName || meta.shortName || meta.symbol || symbol,
    currency: meta.currency || '',
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    price,
    previous,
    change,
    changePercent:
      change !== null && previous
        ? round((change / previous) * 100, 3)
        : round(meta.regularMarketChangePercent, 3),
    marketTime: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
    points,
  };
};

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/';
/** Public CORS bridge for static builds where the local /api proxy is absent. */
const CORS_PROXY = 'https://proxy.cors.dev/';

const directUrl = (symbol: string, range: StockRange) => {
  const interval =
    range === '1d' ? '5m' : range === '5d' ? '30m' : range === '1y' ? '1wk' : range === '5y' ? '1mo' : '1d';
  return `${YAHOO}${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
};

const load = async (symbol: string, range: StockRange): Promise<StockQuote> => {
  let proxyError = '';
  try {
    const response = await fetch(`/api/stocks?symbol=${encodeURIComponent(symbol)}&range=${range}`);
    const type = response.headers.get('content-type') ?? '';
    if (response.ok && type.includes('application/json')) {
      return normalise(await response.json(), symbol);
    }
    if (type.includes('application/json')) {
      const body = (await response.json()) as { error?: string };
      proxyError = body.error || `HTTP ${response.status}`;
    }
  } catch {
    /* no bridge (static build) — fall through to Yahoo directly */
  }
  try {
    const response = await fetch(`${CORS_PROXY}${directUrl(symbol, range)}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return normalise(await response.json(), symbol);
  } catch {
    /* Last resort for environments that allow Yahoo's chart endpoint directly. */
    try {
      const response = await fetch(directUrl(symbol, range));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return normalise(await response.json(), symbol);
    } catch {
      throw new Error(proxyError || 'Kurs nicht erreichbar');
    }
  }
};

/** Cached quote; a repeated call within 30 seconds reuses the last request. */
export function fetchStockQuote(symbol: string, range: StockRange): Promise<StockQuote> {
  const key = `${symbol.toUpperCase()}|${range}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = load(symbol.toUpperCase(), range);
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => cache.delete(key));
  return promise;
}

const currencyFormatters = new Map<string, Intl.NumberFormat>();

/** `344,71 $` in the quote's currency, or a plain number for unknown codes. */
export function formatStockPrice(value: number | null, currency: string, digits = 2) {
  if (value === null) return '—';
  if (currency) {
    let formatter = currencyFormatters.get(currency);
    if (!formatter) {
      try {
        formatter = new Intl.NumberFormat('de-DE', {
          style: 'currency',
          currency,
          maximumFractionDigits: digits,
        });
        currencyFormatters.set(currency, formatter);
      } catch {
        formatter = undefined;
      }
    }
    if (formatter) return formatter.format(value);
  }
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits }).format(value);
}

export function formatStockChange(change: number | null, currency: string, percent: number | null) {
  const amount = formatStockPrice(change, currency);
  const pct =
    percent === null
      ? ''
      : `${percent > 0 ? '+' : ''}${new Intl.NumberFormat('de-DE', {
          maximumFractionDigits: 2,
        }).format(percent)} %`;
  return { amount, percent: pct };
}
