import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { baseHeaders, json } from '../http.js';
import { CloudService } from '../cloud/service.js';
import { assertPlatform, PLATFORM_LOCAL, resolvePlatform } from '../platform.js';
import { openSqliteCloudRepository } from './sqliteRepository.js';

const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const MAX_BODY_BYTES = 80_000_000;
const MAX_KEY_LENGTH = 512;
const FORWARD_REQUEST_HEADERS = ['content-type', 'accept', 'accept-language'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

function isApiPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function headerObjectForNode(headers) {
  const result = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) result[key] = Array.isArray(value) ? value.join(', ') : value;
  }
  return result;
}

function readRequestBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function sendWebResponse(res, response) {
  const headers = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  res.writeHead(response.status, headers);
  if (response.body) {
    res.end(Buffer.from(await response.arrayBuffer()));
  } else {
    res.end();
  }
}

function sendJson(res, status, error) {
  const body = JSON.stringify({ error });
  res.writeHead(status, {
    ...baseHeaders,
    'content-type': 'application/json; charset=utf-8',
  });
  res.end(body);
}

function sendText(res, status, message, extraHeaders = {}) {
  res.writeHead(status, { ...baseHeaders, 'content-type': 'text/plain; charset=utf-8', ...extraHeaders });
  res.end(message);
}

function collabFileId(pathname) {
  const prefix = '/api/collab/';
  const raw = pathname.slice(prefix.length);
  let fileId;
  try {
    fileId = decodeURIComponent(raw);
  } catch {
    return { error: 'Invalid file id.' };
  }
  if (!fileId || fileId.length > MAX_KEY_LENGTH) return { error: 'Invalid file id.' };
  return { fileId };
}

function rejectUpgrade(socket, status, message) {
  try {
    socket.write(
      `HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`,
    );
  } catch {
    /* socket is already gone */
  }
  socket.destroy();
}

async function proxyApi(req, res, url, apiOrigin) {
  const origin = String(apiOrigin || '').replace(/\/+$/, '');
  if (!origin) return sendJson(res, 503, 'API bridge is not configured (set API_ORIGIN).');

  const headers = {};
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = req.headers[name];
    if (value) headers[name] = Array.isArray(value) ? value.join(', ') : value;
  }
  const init = { method: req.method, headers, redirect: 'manual' };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = await readRequestBody(req);
  }

  let upstream;
  try {
    upstream = await fetch(origin + url.pathname + url.search, init);
  } catch {
    return sendJson(res, 502, 'API bridge is unreachable.');
  }

  const out = {};
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower === 'content-security-policy' ||
      lower === 'content-security-policy-report-only' ||
      lower === 'content-encoding' ||
      lower === 'content-length' ||
      lower === 'transfer-encoding'
    ) {
      return;
    }
    out[key] = value;
  });
  out['x-content-type-options'] = 'nosniff';
  out['referrer-policy'] = 'same-origin';
  out['cache-control'] = 'no-store';
  const body =
    upstream.status === 204 || upstream.status === 304
      ? null
      : Buffer.from(await upstream.arrayBuffer());
  res.writeHead(upstream.status, out);
  res.end(body ?? undefined);
}

function serveFile(res, filePath, stat, cacheControl, method) {
  const headers = {
    ...baseHeaders,
    'content-type': MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': cacheControl,
    'x-frame-options': 'SAMEORIGIN',
  };
  res.writeHead(200, headers);
  if (method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

function serveStatic(req, res, pathname, distDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, 'Method not allowed.');
  }
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return sendText(res, 400, 'Bad request.');
  }
  if (decoded.includes('\0')) return sendText(res, 400, 'Bad request.');
  const relative = decoded.replace(/^\/+/, '');
  const candidate = resolve(distDir, relative);
  if (candidate !== distDir && !candidate.startsWith(distDir + sep)) {
    return sendText(res, 404, 'Not found.');
  }

  let target = candidate;
  let cacheControl = 'no-cache';
  if (existsSync(candidate)) {
    const stat = statSync(candidate);
    if (stat.isDirectory()) {
      target = join(candidate, 'index.html');
    } else {
      target = candidate;
    }
  } else if (extname(relative) === '') {
    target = join(distDir, 'index.html');
  } else {
    return sendText(res, 404, 'Not found.');
  }

  if (!existsSync(target) || !statSync(target).isFile()) {
    return sendText(res, 404, 'Not found.');
  }
  const stat = statSync(target);
  if (relative.startsWith('assets/')) cacheControl = 'public, max-age=31536000, immutable';
  else if (extname(target) !== '.html') cacheControl = 'public, max-age=3600';
  return serveFile(res, target, stat, cacheControl, req.method);
}

/**
 * Creates the local Yuga server: static site + SQLite cloud sync + collab
 * relay + proxy to the Rust mail/stock server. Nothing listens until start().
 */
export function createLocalServer(options = {}) {
  const platform = resolvePlatform(
    options.platform ?? process.env.APP_PLATFORM,
    PLATFORM_LOCAL,
  );
  assertPlatform(platform, PLATFORM_LOCAL, 'Node/local');

  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const port = Number(options.port ?? process.env.PORT ?? 4173);
  const databasePath = resolve(
    options.databasePath ?? process.env.DATABASE_PATH ?? join(ROOT, 'data', 'yuga.sqlite'),
  );
  const distDir = resolve(options.distDir ?? process.env.DIST_DIR ?? join(ROOT, 'dist'));
  const migrationsDirectory = resolve(
    options.migrationsDirectory ??
      process.env.MIGRATIONS_DIR ??
      join(ROOT, 'migrations', 'sqlite'),
  );
  const backupDirectory = resolve(
    options.backupDirectory ??
      process.env.BACKUP_DIR ??
      join(dirname(databasePath), 'backups'),
  );
  const apiOrigin = options.apiOrigin ?? process.env.API_ORIGIN ?? 'http://127.0.0.1:8788';
  const maxBytes = Number(options.maxBytes ?? process.env.LOCAL_MAX_BYTES) || undefined;

  const opened = openSqliteCloudRepository({
    databasePath,
    migrationsDirectory,
    backupDirectory,
    maxBytes,
  });
  const cloud = new CloudService(opened.repository);

  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true });

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      if (pathname === '/api/auth' || pathname.startsWith('/api/auth/')) {
        return sendJson(res, 404, 'Not found.');
      }

      if (pathname === '/api/cloud' || pathname.startsWith('/api/cloud/')) {
        const body = await readRequestBody(req);
        const headers = new Headers();
        for (const [key, value] of Object.entries(headerObjectForNode(req.headers))) {
          headers.set(key, value);
        }
        const init = { method: req.method, headers };
        if (body.length && req.method !== 'GET' && req.method !== 'HEAD') init.body = body;
        const response = await cloud.handle(new Request(url, init), pathname);
        return sendWebResponse(res, response);
      }

      if (pathname.startsWith('/api/collab/')) {
        const parsed = collabFileId(pathname);
        if (parsed.error) return sendJson(res, 400, parsed.error);
        if ((req.headers.upgrade || '').toLowerCase() !== 'websocket') {
          return sendJson(res, 426, 'Expected a WebSocket upgrade.');
        }
        return sendJson(res, 426, 'Expected a WebSocket upgrade.');
      }

      if (isApiPath(pathname)) return proxyApi(req, res, url, apiOrigin);
      return serveStatic(req, res, pathname, distDir);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error?.status === 413) return sendJson(res, 413, 'Request body is too large.');
      console.error('[yuga-local] request failed:', error);
      return sendJson(res, 500, 'Internal server error.');
    }
  });

  server.on('upgrade', (req, socket, head) => {
    if (!req.url) return rejectUpgrade(socket, 400, 'Bad request');
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      return rejectUpgrade(socket, 400, 'Bad request');
    }
    if (!url.pathname.startsWith('/api/collab/')) {
      return rejectUpgrade(socket, 404, 'Not found');
    }
    const parsed = collabFileId(url.pathname);
    if (parsed.error) return rejectUpgrade(socket, 400, 'Invalid file id');
    if ((req.headers.upgrade || '').toLowerCase() !== 'websocket') {
      return rejectUpgrade(socket, 426, 'Expected a WebSocket upgrade');
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      let room = rooms.get(parsed.fileId);
      if (!room) {
        room = new Set();
        rooms.set(parsed.fileId, room);
      }
      room.add(ws);

      ws.on('message', (data) => {
        const text = typeof data === 'string' ? data : data.toString('utf8');
        for (const peer of room) {
          if (peer === ws || peer.readyState !== 1) continue;
          try {
            peer.send(text);
          } catch {
            /* dropped peers are removed on close */
          }
        }
      });
      const cleanup = () => {
        const current = rooms.get(parsed.fileId);
        if (!current) return;
        current.delete(ws);
        if (!current.size) rooms.delete(parsed.fileId);
      };
      ws.on('close', cleanup);
      ws.on('error', () => {
        try {
          ws.close();
        } catch {
          /* already closed */
        }
      });
    });
  });

  return {
    server,
    repository: opened.repository,
    appliedMigrations: opened.appliedMigrations,
    backupFile: opened.backupFile,
    databasePath,
    distDir,
    start() {
      return new Promise((resolveStart, reject) => {
        const onError = (error) => reject(error);
        server.once('error', onError);
        server.listen(port, host, () => {
          server.off('error', onError);
          const address = server.address();
          resolveStart({
            host: typeof address === 'object' && address ? address.address : host,
            port: typeof address === 'object' && address ? address.port : port,
          });
        });
      });
    },
    async close() {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          /* ignore */
        }
      }
      wss.close();
      await new Promise((resolveClose) => server.close(() => resolveClose()));
      opened.close();
    },
  };
}

const isMain =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  (async () => {
    try {
      const app = createLocalServer();
      const address = await app.start();
      console.log(`[yuga-local] listening on http://${address.host}:${address.port}`);
      console.log(`[yuga-local] database ${app.databasePath}`);
      if (app.appliedMigrations?.length) {
        console.log(`[yuga-local] applied migrations: ${app.appliedMigrations.join(', ')}`);
      }
      if (app.backupFile) console.log(`[yuga-local] backup before migration: ${app.backupFile}`);
      const shutdown = async () => {
        try {
          await app.close();
        } finally {
          process.exit(0);
        }
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    } catch (error) {
      console.error(`[yuga-local] startup failed: ${error.message}`);
      process.exit(1);
    }
  })();
}
