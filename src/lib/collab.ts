import { useEffect, useState } from 'react';
import type { WorkspaceFile } from './storage';

/**
 * Cross-tab collaboration without a server: every file gets a BroadcastChannel
 * on which saves and pointer positions are shared with other open tabs.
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

export type CollabMessage =
  | { type: 'file'; sender: string; file: WorkspaceFile }
  | { type: 'presence'; sender: string }
  | { type: 'cursor'; sender: string; x: number; y: number }
  | { type: 'selection'; sender: string; rects: CollabRect[] }
  | { type: 'caret'; sender: string; rect: CollabRect | null }
  | {
      type: 'laser';
      sender: string;
      x: number;
      y: number;
      mode?: 'infinite' | 'capped' | 'point';
      strokeId?: number;
    }
  | { type: 'laser-end'; sender: string }
  | { type: 'laser-clear'; sender: string }
  | { type: 'pix-selection'; sender: string; selection: CollabPixSelection | null }
  | { type: 'leave'; sender: string };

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

const channels = new Map<string, BroadcastChannel>();

function channelFor(fileId: string) {
  if (typeof BroadcastChannel === 'undefined') return null;
  const existing = channels.get(fileId);
  if (existing) return existing;
  try {
    const channel = new BroadcastChannel(`yuga:collab:${fileId}`);
    channels.set(fileId, channel);
    return channel;
  } catch {
    return null;
  }
}

export function subscribeCollab(
  fileId: string,
  handler: (message: CollabMessage) => void,
) {
  if (typeof window === 'undefined') return () => {};
  const channel = channelFor(fileId);
  if (!channel) return () => {};
  const onMessage = (event: MessageEvent<CollabMessage>) => {
    const message = event.data;
    if (!message || message.sender === sender) return;
    handler(message);
  };
  channel.addEventListener('message', onMessage);
  return () => channel.removeEventListener('message', onMessage);
}

function post(fileId: string, message: CollabMessage) {
  const channel = channelFor(fileId);
  try {
    channel?.postMessage(message);
  } catch {
    /* structured-clone failures just drop one update */
  }
}

export function publishFile(file: WorkspaceFile) {
  post(file.id, { type: 'file', sender, file });
}

export function publishPresence(fileId: string) {
  post(fileId, { type: 'presence', sender });
}

export function publishCursor(fileId: string, x: number, y: number) {
  post(fileId, { type: 'cursor', sender, x, y });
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

/** Number of other live tabs on the same file. */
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
