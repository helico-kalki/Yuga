/* Yahoo Finance bridge for the stock widget.
 *
 * Yahoo's chart endpoint has no CORS headers, so the browser cannot read it
 * directly. This small JSON proxy runs on the Vite dev/preview server and
 * returns a normalised quote with a sparkline. No key, no credentials.
 */

const BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';

const RANGES = {
  '1d': '5m',
  '5d': '30m',
  '1mo': '1d',
  '3mo': '1d',
  '6mo': '1d',
  '1y': '1wk',
  '5y': '1mo',
};

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.end(JSON.stringify(body));
};

const round = (value, digits = 2) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const normalise = (payload, symbol) => {
  const result = payload?.chart?.result?.[0];
  if (!result?.meta) {
    const message = payload?.chart?.error?.description || 'Keine Kursdaten gefunden';
    throw new Error(message);
  }
  const meta = result.meta;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const stamps = result.timestamp ?? [];
  const points = [];
  stamps.forEach((time, index) => {
    const close = closes[index];
    if (typeof close !== 'number' || !Number.isFinite(close)) return;
    points.push({ t: time, c: close });
  });

  const price =
    round(meta.regularMarketPrice) ??
    round(points.length ? points[points.length - 1].c : null);
  const previous =
    round(meta.chartPreviousClose ?? meta.previousClose) ??
    round(points.length > 1 ? points[points.length - 2].c : null);
  const change = price !== null && previous !== null ? round(price - previous) : null;

  return {
    symbol: (meta.symbol || symbol || '').toUpperCase(),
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

export function stockBridge() {
  const middleware = async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/' || req.method !== 'GET') return next();

    const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
    if (!symbol || !/^[A-Z0-9.^=\-]{1,24}$/.test(symbol)) {
      send(res, 400, { error: 'Ungültiges Symbol' });
      return;
    }
    const range = RANGES[url.searchParams.get('range')] ? url.searchParams.get('range') : '1mo';
    const interval = RANGES[range];

    try {
      const response = await fetch(
        `${BASE}${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`,
        {
          headers: {
            // Yahoo rejects some default client signatures with 401/429.
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
            Accept: 'application/json',
          },
        },
      );
      if (!response.ok) {
        send(res, response.status === 404 ? 404 : 502, {
          error: `Yahoo Finance antwortet mit ${response.status}`,
        });
        return;
      }
      const payload = await response.json();
      send(res, 200, normalise(payload, symbol));
    } catch (error) {
      send(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
  };

  return {
    name: 'yuga-stock-bridge',
    configureServer(server) {
      server.middlewares.use('/api/stocks', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/stocks', middleware);
    },
  };
}
