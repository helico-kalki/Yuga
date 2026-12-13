import type { MailAttachment, MailFolderId } from './types';

export interface ImapStatus {
  configured: boolean;
  account: string | null;
}

export interface ImapFolder {
  id: MailFolderId;
  path: string;
  name: string;
  unseen: number;
  count: number;
}

export interface ImapMessage {
  uid: number;
  subject: string;
  from: { name: string; address: string };
  to: string[];
  cc: string[];
  date: number;
  read: boolean;
  starred: boolean;
  size: number;
}

export interface ImapBody {
  subject: string;
  from: { name: string; address: string };
  to: string[];
  cc: string[];
  date: number;
  text: string;
  html: string;
  attachments: MailAttachment[];
}

export interface ImapConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`/api/mail${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
  return data as T;
};

/** `null` when no bridge is running (static preview, production build). */
export async function probeImap(): Promise<ImapStatus | null> {
  try {
    const response = await fetch('/api/mail/status');
    if (!response.ok) return null;
    const data = (await response.json()) as ImapStatus;
    return typeof data?.configured === 'boolean' ? data : null;
  } catch {
    return null;
  }
}

export const connectImap = (config: ImapConfig) =>
  request<ImapStatus>('/config', { method: 'POST', body: JSON.stringify(config) });

export const disconnectImap = () =>
  request<{ configured: boolean }>('/disconnect', { method: 'POST' });

export const loadFolders = () => request<ImapFolder[]>('/folders');

export const loadMessages = (folder: MailFolderId, limit = 80) =>
  request<{ folder: MailFolderId; messages: ImapMessage[] }>(
    `/messages?folder=${encodeURIComponent(folder)}&limit=${limit}`,
  );

export const loadMessage = (folder: MailFolderId, uid: number) =>
  request<ImapBody>(`/message?folder=${encodeURIComponent(folder)}&uid=${uid}`);

export const actOnMessage = (
  folder: MailFolderId,
  uid: number,
  action: 'read' | 'unread' | 'star' | 'unstar' | 'trash' | 'archive' | 'inbox',
) =>
  request<{ ok: boolean }>('/action', {
    method: 'POST',
    body: JSON.stringify({ folder, uid, action }),
  });

export const sendImapMail = (input: {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  text: string;
}) => request<{ ok: boolean }>('/send', { method: 'POST', body: JSON.stringify(input) });
