/* Local IMAP/SMTP bridge for the mail app.
 *
 * Browsers cannot open IMAP connections, so the Vite server exposes a small
 * JSON API. Credentials live only in this process (never on disk) and are
 * gone when the dev server stops.
 */
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';

/** @type {null | {host:string, port:number, secure:boolean, user:string, pass:string, smtpHost:string, smtpPort:number, smtpSecure:boolean}} */
let config = null;

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 200_000) reject(new Error('body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('invalid JSON'));
      }
    });
    req.on('error', reject);
  });

const connect = async () => {
  if (!config) throw new Error('no account configured');
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    logger: false,
  });
  await client.connect();
  return client;
};

const withClient = async (fn) => {
  const client = await connect();
  try {
    return await fn(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
};

const folderId = (folder) => {
  const special = (folder.specialUse ?? '').toLowerCase();
  if (special.includes('\\inbox') || folder.path.toUpperCase() === 'INBOX') return 'inbox';
  if (special.includes('\\sent')) return 'sent';
  if (special.includes('\\drafts')) return 'drafts';
  if (special.includes('\\junk')) return 'junk';
  if (special.includes('\\trash')) return 'trash';
  if (special.includes('\\archive')) return 'archive';
  const name = folder.name.toLowerCase();
  if (name.includes('gesendet') || name.includes('sent')) return 'sent';
  if (name.includes('entwurf') || name.includes('draft')) return 'drafts';
  if (name.includes('junk') || name.includes('spam')) return 'junk';
  if (name.includes('papierkorb') || name.includes('trash') || name.includes('gelöscht'))
    return 'trash';
  if (name.includes('archiv')) return 'archive';
  return null;
};

const listFolders = async (client) => {
  const folders = await client.list();
  const out = [];
  for (const folder of folders) {
    const id = folderId(folder);
    if (!id) continue;
    let unseen = 0;
    let count = 0;
    try {
      const status = await client.status(folder.path, { messages: true, unseen: true });
      unseen = status.unseen ?? 0;
      count = status.messages ?? 0;
    } catch {
      /* some servers forbid STATUS on the selected mailbox */
    }
    out.push({
      id,
      path: folder.path,
      name: folder.name || folder.path,
      unseen,
      count,
    });
  }
  return out;
};

const idToPath = async (client, id) => {
  if (id === 'inbox') return 'INBOX';
  const folders = await client.list();
  const hit = folders.find((folder) => folderId(folder) === id);
  return hit ? hit.path : id;
};

const listMessages = async (client, folder, limit) => {
  const lock = await client.getMailboxLock(folder);
  try {
    if (!client.mailbox || client.mailbox.exists === 0) return [];
    const rows = [];
    for await (const message of client.fetch(
      '1:*',
      { envelope: true, flags: true, uid: true, size: true, internalDate: true },
      { uid: false },
    )) {
      const envelope = message.envelope ?? {};
      const from = envelope.from?.[0] ?? {};
      const date = envelope.date ?? message.internalDate ?? new Date();
      rows.push({
        uid: message.uid,
        subject: envelope.subject ?? '(ohne Betreff)',
        from: { name: from.name ?? '', address: from.address ?? '' },
        to: (envelope.to ?? []).map((item) => item.address ?? '').filter(Boolean),
        cc: (envelope.cc ?? []).map((item) => item.address ?? '').filter(Boolean),
        date: new Date(date).getTime(),
        read: message.flags?.has('\\Seen') ?? false,
        starred: message.flags?.has('\\Flagged') ?? false,
        size: message.size ?? 0,
      });
    }
    return rows.sort((a, b) => b.date - a.date).slice(0, limit);
  } finally {
    lock.release();
  }
};

const readMessage = async (client, folder, uid) => {
  const lock = await client.getMailboxLock(folder);
  try {
    const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
    if (!message?.source) throw new Error('message not found');
    const parsed = await simpleParser(message.source);
    return {
      subject: parsed.subject ?? '(ohne Betreff)',
      from: {
        name: parsed.from?.value?.[0]?.name ?? '',
        address: parsed.from?.value?.[0]?.address ?? '',
      },
      to: parsed.to?.value?.map((item) => item.address ?? '') ?? [],
      cc: parsed.cc?.value?.map((item) => item.address ?? '') ?? [],
      date: parsed.date ? parsed.date.getTime() : Date.now(),
      text: parsed.text ?? '',
      html: typeof parsed.html === 'string' ? parsed.html : '',
      attachments: (parsed.attachments ?? []).map((file) => ({
        name: file.filename ?? 'Anhang',
        size: file.size ?? 0,
      })),
    };
  } finally {
    lock.release();
  }
};

const applyAction = async (client, folder, uid, action) => {
  const lock = await client.getMailboxLock(folder);
  try {
    if (action === 'read' || action === 'unread') {
      if (action === 'read') await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
      else await client.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true });
      return;
    }
    if (action === 'star' || action === 'unstar') {
      if (action === 'star') await client.messageFlagsAdd(String(uid), ['\\Flagged'], { uid: true });
      else await client.messageFlagsRemove(String(uid), ['\\Flagged'], { uid: true });
      return;
    }
    if (['trash', 'archive', 'inbox'].includes(action)) {
      const target = await idToPath(client, action);
      await client.messageMove(String(uid), target, { uid: true });
      return;
    }
    throw new Error(`unknown action ${action}`);
  } finally {
    lock.release();
  }
};

const testAndStore = async (input) => {
  const next = {
    host: String(input.host ?? '').trim(),
    port: Number(input.port) || 993,
    secure: input.secure !== false,
    user: String(input.user ?? '').trim(),
    pass: String(input.pass ?? ''),
    smtpHost: String(input.smtpHost ?? input.host ?? '').trim(),
    smtpPort: Number(input.smtpPort) || (input.smtpSecure === false ? 587 : 465),
    smtpSecure: input.smtpSecure !== false,
  };
  if (!next.host || !next.user || !next.pass) throw new Error('host, user and password are required');
  const previous = config;
  config = next;
  try {
    const client = await connect();
    await client.list();
    await client.logout().catch(() => client.close());
    return next;
  } catch (error) {
    config = previous;
    throw error;
  }
};

export function mailBridge() {
  const middleware = async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/^\/api\/mail/, '') || '/';
    if (!path.startsWith('/')) return next();
    try {
      if (path === '/status' && req.method === 'GET') {
        send(res, 200, { configured: Boolean(config), account: config?.user ?? null });
        return;
      }
      if (path === '/config' && req.method === 'POST') {
        const body = await readBody(req);
        const saved = await testAndStore(body);
        send(res, 200, { configured: true, account: saved.user });
        return;
      }
      if (path === '/disconnect' && req.method === 'POST') {
        config = null;
        send(res, 200, { configured: false });
        return;
      }
      if (!config) {
        send(res, 401, { error: 'Kein IMAP-Konto verbunden.' });
        return;
      }
      if (path === '/folders' && req.method === 'GET') {
        const folders = await withClient((client) => listFolders(client));
        send(res, 200, folders);
        return;
      }
      if (path === '/messages' && req.method === 'GET') {
        const folder = url.searchParams.get('folder') || 'inbox';
        const limit = Math.min(200, Number(url.searchParams.get('limit')) || 80);
        const pathOf = await withClient((client) => idToPath(client, folder));
        const messages = await withClient((client) => listMessages(client, pathOf, limit));
        send(res, 200, { folder, messages });
        return;
      }
      if (path === '/message' && req.method === 'GET') {
        const folder = url.searchParams.get('folder') || 'inbox';
        const uid = url.searchParams.get('uid') || '';
        const pathOf = await withClient((client) => idToPath(client, folder));
        const message = await withClient((client) => readMessage(client, pathOf, uid));
        send(res, 200, message);
        return;
      }
      if (path === '/action' && req.method === 'POST') {
        const body = await readBody(req);
        const pathOf = await withClient((client) => idToPath(client, body.folder || 'inbox'));
        await withClient((client) => applyAction(client, pathOf, body.uid, body.action));
        send(res, 200, { ok: true });
        return;
      }
      if (path === '/send' && req.method === 'POST') {
        const body = await readBody(req);
        const transport = nodemailer.createTransport({
          host: config.smtpHost,
          port: config.smtpPort,
          secure: config.smtpSecure,
          auth: { user: config.user, pass: config.pass },
        });
        await transport.sendMail({
          from: config.user,
          to: body.to,
          cc: body.cc || undefined,
          bcc: body.bcc || undefined,
          subject: body.subject || '(Ohne Betreff)',
          text: body.text || '',
        });
        send(res, 200, { ok: true });
        return;
      }
      send(res, 404, { error: 'Unbekannter Mail-Endpunkt.' });
    } catch (error) {
      send(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
  };

  return {
    name: 'yuga-mail-imap-bridge',
    configureServer(server) {
      server.middlewares.use('/api/mail', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/mail', middleware);
    },
  };
}
