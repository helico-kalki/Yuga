export type MailFolderId = 'inbox' | 'drafts' | 'sent' | 'archive' | 'junk' | 'trash';

export interface MailAddress {
  name: string;
  address: string;
}

export interface MailAttachment {
  name: string;
  size: number;
}

export interface MailMessage {
  id: string;
  folder: MailFolderId;
  from: MailAddress;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  date: number;
  read: boolean;
  starred: boolean;
  attachments?: MailAttachment[];
}

export interface Mailbox {
  account: MailAddress;
  messages: MailMessage[];
}

export const MAILBOX_KEY = 'yuga:mailbox';

export const FOLDERS: { id: MailFolderId; label: string }[] = [
  { id: 'inbox', label: 'Posteingang' },
  { id: 'drafts', label: 'Entwürfe' },
  { id: 'sent', label: 'Gesendet' },
  { id: 'archive', label: 'Archiv' },
  { id: 'junk', label: 'Junk' },
  { id: 'trash', label: 'Papierkorb' },
];
