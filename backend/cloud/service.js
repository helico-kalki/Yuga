import { HttpError, json, ok } from '../http.js';

/** Limits shared by every platform. D1 additionally limits each database to 500 MB. */
export const MAX_RECORD_BYTES = 32_000_000;
export const MAX_KEY_LENGTH = 512;
export const CHUNK_CHARS = 250_000;

const encoder = new TextEncoder();

export function byteLength(value) {
  return encoder.encode(value).length;
}

/** Split a string into rows below the D1 row limit, never inside a surrogate pair. */
export function splitChunks(value, chunkChars = CHUNK_CHARS) {
  const chunks = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + chunkChars, value.length);
    if (end < value.length) {
      const code = value.charCodeAt(end - 1);
      if (code >= 0xd800 && code <= 0xdbff) end -= 1;
    }
    chunks.push(value.slice(start, end));
    start = end;
  }
  return chunks;
}

export function metaOf(row, shard, key = row.key) {
  return {
    key,
    kind: row.kind ?? '',
    updatedAt: Number(row.updated_at) || 0,
    size: Number(row.size) || 0,
    deleted: Boolean(row.deleted),
    deletedAt:
      row.deleted_at === null || row.deleted_at === undefined ? null : Number(row.deleted_at),
    shard,
  };
}

async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

/**
 * Platform-independent cloud sync business logic. The repository adapter owns
 * only storage: D1 with shards on Cloudflare, one SQLite database locally.
 */
export class CloudService {
  constructor(repository) {
    this.repository = repository;
  }

  async handle(request, pathname) {
    try {
      return await this.route(request, pathname);
    } catch (error) {
      if (error instanceof HttpError) return json(error.message, error.status);
      throw error;
    }
  }

  async route(request, pathname) {
    if (pathname === '/api/cloud/status') {
      if (request.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      return ok(await this.repository.status());
    }
    if (pathname === '/api/cloud/records') {
      if (request.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      return ok(await this.repository.list());
    }
    const prefix = '/api/cloud/records/';
    if (pathname.startsWith(prefix)) {
      let key;
      try {
        key = decodeURIComponent(pathname.slice(prefix.length));
      } catch {
        throw new HttpError(400, 'Invalid record key.');
      }
      if (request.method === 'GET') return this.get(key);
      if (request.method === 'PUT') return this.put(request, key);
      if (request.method === 'DELETE') return this.remove(key);
      throw new HttpError(405, 'Method not allowed.');
    }
    throw new HttpError(404, 'Not found.');
  }

  async get(key) {
    if (!this.repository.isConfigured()) {
      throw new HttpError(503, 'Cloud storage is not configured.');
    }
    const record = await this.repository.get(key);
    if (!record) throw new HttpError(404, 'Record not found.');
    return ok({ ...record.meta, value: record.value });
  }

  async put(request, key) {
    if (!key || key.length > MAX_KEY_LENGTH) {
      throw new HttpError(400, 'Invalid record key.');
    }
    if (!this.repository.isConfigured()) {
      throw new HttpError(503, 'Cloud storage is not configured.');
    }
    const body = await readBody(request);
    if (!body) throw new HttpError(400, 'Invalid JSON body.');
    if (typeof body.value !== 'string') {
      throw new HttpError(400, 'Body must contain a string value.');
    }
    const value = body.value;
    const size = byteLength(value);
    if (size > MAX_RECORD_BYTES) {
      throw new HttpError(413, `Record is too large (limit ${MAX_RECORD_BYTES} bytes).`);
    }
    const kind = typeof body.kind === 'string' ? body.kind.slice(0, 64) : '';
    const updatedAt =
      typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)
        ? Math.trunc(body.updatedAt)
        : Date.now();
    const chunks = splitChunks(value);
    const result = await this.repository.put(key, { kind, updatedAt, size, chunks });
    return ok({ key, shard: result.shard, size, updatedAt });
  }

  async remove(key) {
    if (!key || key.length > MAX_KEY_LENGTH) {
      throw new HttpError(400, 'Invalid record key.');
    }
    if (!this.repository.isConfigured()) {
      throw new HttpError(503, 'Cloud storage is not configured.');
    }
    const result = await this.repository.delete(key);
    return ok({ key, deletedAt: result.deletedAt });
  }
}
