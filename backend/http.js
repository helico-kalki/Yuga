/** Shared HTTP helpers for the Worker and the local Node server. */

export const baseHeaders = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'cache-control': 'no-store',
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (error, status) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { ...baseHeaders, 'content-type': 'application/json; charset=utf-8' },
  });

export const ok = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...baseHeaders, 'content-type': 'application/json; charset=utf-8' },
  });
