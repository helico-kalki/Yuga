/**
 * Cloudflare Pages Function: /api/* -> Rust bridge (server-rs).
 *
 * Set the Pages environment variable API_ORIGIN to the public HTTPS URL of a
 * running server-rs instance (for example https://api.example.com). Without
 * it every /api request answers 503 and the Mail app shows "not connected".
 *
 * In local dev Vite proxies /api to http://127.0.0.1:8788, so this file is
 * only used on Cloudflare Pages. Responses from Functions do not get the
 * `_headers` rules, so the security headers are set here as well.
 *
 * The site must stay behind Cloudflare Access: the bridge has no login of
 * its own.
 */

const FORWARD_REQUEST_HEADERS = ['content-type', 'accept', 'accept-language'];

const json = (error, status) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'cache-control': 'no-store',
    },
  });

export async function onRequest(context) {
  const { request, env } = context;
  const origin = String(env.API_ORIGIN || '').replace(/\/+$/, '');
  if (!origin) return json('API bridge is not configured (set API_ORIGIN).', 503);

  const url = new URL(request.url);
  const target = origin + url.pathname + url.search;
  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  let upstream;
  try {
    upstream = await fetch(target, init);
  } catch {
    return json('API bridge is unreachable.', 502);
  }

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete('content-security-policy');
  responseHeaders.delete('content-security-policy-report-only');
  responseHeaders.set('x-content-type-options', 'nosniff');
  responseHeaders.set('referrer-policy', 'same-origin');
  responseHeaders.set('cache-control', 'no-store');
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
