import { useEffect, useState } from 'react';
import type { WorkspaceFile } from './storage';

/**
 * Live collaboration for a file: open tabs on one device share saves, pointer
 * positions and selections through a BroadcastChannel. A WebSocket relay at
 * `/api/collab/<fileId>` carries the same messages to other devices, so both
 * kinds of peers use one protocol and the editors need no separate code path.
 */
export type CollabRect = { x: number; y: number; w: number; h: number };
export type CollabPoint = { x: number; y: number };
export type CollabPixSelection = {
  kind: 'rect' | 'ellipse' | 'lasso' | 'mask' | 'path';
  x: number;
  y: number;
  w: number;
  h: number;
  points: CollabPoint[];
};

type CollabBase = { sender: string; /** Dedupes a message that arrives twice. */ nid?: string };

export type CollabMessage =
  | (CollabBase & { type: 'file'; file: WorkspaceFile })
  | (CollabBase & { type: 'presence' })
  | (CollabBase & {
      type: 'cursor';
      x: number;
      y: number;
      /** Canvas cursors carry document coordinates so every screen size agrees. */
      space?: 'canvas';
      wx?: number;
      wy?: number;
    })
  | (CollabBase & { type: 'selection'; rects: CollabRect[] })
  | (CollabBase & { type: 'caret'; rect: CollabRect | null })
  | (CollabBase & {
      type: 'laser';
      x: number;
      y: number;
      mode?: 'infinite' | 'capped' | 'point';
      strokeId?: number;
    })
  | (CollabBase & { type: 'laser-end' })
  | (CollabBase & { type: 'laser-clear' })
  | (CollabBase & { type: 'pix-selection'; selection: CollabPixSelection | null })
  | (CollabBase & { type: 'leave' });

const sender =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export const collabPeerId = sender;

const COLORS = ['#F5B23D', '#6EA8FE', '#6CCB8E', '#E58BD8', '#F27C6A', '#7BD3D6'];

/** Maximum visible length of a capped laser trail, in screen pixels. */
export const LASER_CAPPED_LENGTH = 640;

/** Stable cursor color for a peer. */
export function collabColor(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) | 0;
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

type CollabHandler = (message: CollabMessage) => void;

interface CollabHub {
  channel: BroadcastChannel | null;
  socket: WebSocket | null;
  retryTimer: number | null;
  closeTimer: number | null;
  retry: number;
  queue: CollabMessage[];
  subscribers: Set<CollabHandler>;
}

const hubs = new Map<string, CollabHub>();
/** Message ids already handled, so a tab copy plus a relay copy runs once. */
const seenMessages = new Map<string, number>();

function rememberMessage(id: string) {
  const now = Date.now();
  seenMessages.set(id, now);
  if (seenMessages.size <= 4000) return;
  for (const [key, at] of seenMessages) {
    if (now - at > 30000 || seenMessages.size > 2000) seenMessages.delete(key);
  }
}

/** Store a file that arrived from another device, so reloads keep it. */
function persistRemoteFile(file: WorkspaceFile) {
  void import('./storage')
    .then((storage) => storage.applyRemoteFile(file))
    .catch(() => {
      /* storage failures keep the in-memory editor update */
    });
}

function deliver(
  fileId: string,
  hub: CollabHub,
  message: CollabMessage,
  fromNetwork: boolean,
) {
  if (!message || typeof message !== 'object') return;
  if (message.sender === sender) return;
  if (message.nid) {
    if (seenMessages.has(message.nid)) return;
    rememberMessage(message.nid);
  }
  if (fromNetwork && message.type === 'file' && message.file?.id) {
    persistRemoteFile(message.file);
  }
  for (const handler of hub.subscribers) handler(message);
}

function receiveRaw(
  fileId: string,
  hub: CollabHub,
  raw: unknown,
  fromNetwork: boolean,
) {
  let message: CollabMessage;
  if (typeof raw === 'string') {
    try {
      message = JSON.parse(raw) as CollabMessage;
    } catch {
      return;
    }
  } else {
    message = raw as CollabMessage;
  }
  deliver(fileId, hub, message, fromNetwork);
}

function hubFor(fileId: string): CollabHub {
  const existing = hubs.get(fileId);
  if (existing) return existing;
  const hub: CollabHub = {
    channel: null,
    socket: null,
    retryTimer: null,
    closeTimer: null,
    retry: 0,
    queue: [],
    subscribers: new Set(),
  };
  hubs.set(fileId, hub);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(`yuga:collab:${fileId}`);
      channel.onmessage = (event: MessageEvent<CollabMessage>) =>
        receiveRaw(fileId, hub, event.data, false);
      hub.channel = channel;
    }
  } catch {
    /* no cross-tab channel: the device relay still works */
  }
  return hub;
}

function scheduleReconnect(fileId: string, hub: CollabHub) {
  if (hub.retryTimer !== null || !hub.subscribers.size) return;
  hub.retry = Math.min(hub.retry + 1, 6);
  const delay = Math.min(20000, 800 * 2 ** (hub.retry - 1));
  hub.retryTimer = window.setTimeout(() => {
    hub.retryTimer = null;
    if (hub.subscribers.size && hubs.get(fileId) === hub) openSocket(fileId, hub);
  }, delay);
}

function openSocket(fileId: string, hub: CollabHub) {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
  if (
    hub.socket &&
    (hub.socket.readyState === WebSocket.OPEN ||
      hub.socket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  let socket: WebSocket;
  try {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(
      `${protocol}//${window.location.host}/api/collab/${encodeURIComponent(fileId)}`,
    );
  } catch {
    scheduleReconnect(fileId, hub);
    return;
  }
  hub.socket = socket;
  if (hub.closeTimer !== null) {
    window.clearTimeout(hub.closeTimer);
    hub.closeTimer = null;
  }
  socket.onopen = () => {
    hub.retry = 0;
    const queued = hub.queue;
    hub.queue = [];
    if (!queued.length) queued.push({ type: 'presence', sender, nid: newId() });
    for (const message of queued) {
      try {
        socket.send(JSON.stringify(message));
      } catch {
        /* the close handler reconnects and queues later messages */
      }
    }
  };
  socket.onmessage = (event) => {
    if (typeof event.data !== 'string') return;
    receiveRaw(fileId, hub, event.data, true);
  };
  const onGone = () => {
    if (hub.socket === socket) hub.socket = null;
    if (hub.subscribers.size) scheduleReconnect(fileId, hub);
  };
  socket.onclose = onGone;
  socket.onerror = () => {
    /* onclose runs afterwards and handles the reconnect */
  };
}

export function subscribeCollab(
  fileId: string,
  handler: CollabHandler,
) {
  if (typeof window === 'undefined') return () => {};
  const hub = hubFor(fileId);
  hub.subscribers.add(handler);
  openSocket(fileId, hub);
  return () => {
    hub.subscribers.delete(handler);
    if (hub.subscribers.size) return;
    if (hubs.get(fileId) === hub) hubs.delete(fileId);
    if (hub.retryTimer !== null) window.clearTimeout(hub.retryTimer);
    const socket = hub.socket;
    hub.socket = null;
    if (socket) {
      /* Keep the socket open briefly so a leave message can still go out. */
      hub.closeTimer = window.setTimeout(() => {
        try {
          socket.close();
        } catch {
          /* already closed */
        }
      }, 200);
    }
    try {
      hub.channel?.close();
    } catch {
      /* already closed */
    }
  };
}

function queueOutgoing(hub: CollabHub, message: CollabMessage) {
  hub.queue.push(message);
  if (hub.queue.length > 200) hub.queue.shift();
}

function post(fileId: string, message: CollabMessage) {
  const payload: CollabMessage = { ...message, nid: message.nid ?? newId() };
  const hub = hubs.get(fileId);
  if (!hub) {
    /* No local subscriber: tell open tabs on this device directly. */
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(`yuga:collab:${fileId}`);
        channel.postMessage(payload);
        channel.close();
      }
    } catch {
      /* nobody listening */
    }
    return;
  }
  try {
    hub.channel?.postMessage(payload);
  } catch {
    /* a structured-clone failure drops one local update */
  }
  const socket = hub.socket;
  if (socket && typeof WebSocket !== 'undefined' && socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(JSON.stringify(payload));
    } catch {
      queueOutgoing(hub, payload);
    }
  } else if (
    (socket && typeof WebSocket !== 'undefined' && socket.readyState === WebSocket.CONNECTING) ||
    hub.subscribers.size
  ) {
    queueOutgoing(hub, payload);
  }
}

export function publishFile(file: WorkspaceFile) {
  post(file.id, { type: 'file', sender, file });
}

/**
 * Tell local tabs (and this tab) about a file that cloud sync just pulled, so
 * open editors apply it with the same rules as a save from another tab.
 */
export function announceRemoteFile(file: WorkspaceFile) {
  if (typeof window === 'undefined' || !file?.id) return;
  const message: CollabMessage = { type: 'file', sender: 'cloud', nid: newId(), file };
  const hub = hubs.get(file.id);
  if (!hub) return;
  deliver(file.id, hub, message, false);
  try {
    hub.channel?.postMessage(message);
  } catch {
    /* other tabs pick the update up on their next sync */
  }
}

export function publishPresence(fileId: string) {
  post(fileId, { type: 'presence', sender });
}

export function publishCursor(
  fileId: string,
  x: number,
  y: number,
  world?: { space: 'canvas'; x: number; y: number },
) {
  post(fileId, {
    type: 'cursor',
    sender,
    x,
    y,
    ...(world ? { space: world.space, wx: world.x, wy: world.y } : {}),
  });
}

export function publishSelection(fileId: string, rects: CollabRect[]) {
  post(fileId, { type: 'selection', sender, rects });
}

export function publishCaret(fileId: string, rect: CollabRect | null) {
  post(fileId, { type: 'caret', sender, rect });
}

export function publishLaser(
  fileId: string,
  x: number,
  y: number,
  mode?: 'infinite' | 'capped' | 'point',
  strokeId?: number,
) {
  post(fileId, { type: 'laser', sender, x, y, mode, strokeId });
}

export function publishLaserEnd(fileId: string) {
  post(fileId, { type: 'laser-end', sender });
}

export function publishLaserClear(fileId: string) {
  post(fileId, { type: 'laser-clear', sender });
}

export function publishPixSelection(
  fileId: string,
  selection: CollabPixSelection | null,
) {
  post(fileId, { type: 'pix-selection', sender, selection });
}

export function publishLeave(fileId: string) {
  post(fileId, { type: 'leave', sender });
}

/** Number of other live tabs and devices on the same file. */
export function useCollabPeerCount(fileId: string | null | undefined) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(0);
    if (!fileId) return;
    const seen = new Map<string, number>();
    const refresh = () => {
      const now = Date.now();
      for (const [id, at] of seen) {
        if (now - at > 7000) seen.delete(id);
      }
      setCount(seen.size);
    };
    const unsubscribe = subscribeCollab(fileId, (message) => {
      if (message.type === 'leave') {
        if (seen.delete(message.sender)) refresh();
        return;
      }
      seen.set(message.sender, Date.now());
      refresh();
    });
    publishPresence(fileId);
    const timer = window.setInterval(() => {
      publishPresence(fileId);
      refresh();
    }, 3000);
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [fileId]);
  return count;
}

/** File id behind an editor route, e.g. /text/f_123 or /pix/f_123. */
export function collabFileId(pathname: string) {
  const match = pathname.match(
    /^\/(text|canvas|pix|vid|map|form|code)\/([^/]+)\/?$/,
  );
  if (!match) return null;
  if (match[2] === 'view') return null;
  return match[2];
}
