import type { YugaDraft } from '../yuga/types';
import type { MailAddress, MailFolderId, MailMessage, Mailbox } from './types';

export const ACCOUNT: MailAddress = { name: 'Du', address: 'du@yuga.local' };

const ago = (minutes: number) => Date.now() - minutes * 60_000;

const msg = (
  input: Omit<MailMessage, 'read' | 'starred' | 'cc' | 'to'> &
    Partial<Pick<MailMessage, 'read' | 'starred' | 'cc' | 'to'>>,
): MailMessage => ({
  read: false,
  starred: false,
  cc: [],
  to: [ACCOUNT.address],
  ...input,
});

/** First-run mailbox so the client is not an empty shell. */
export function seedMailbox(drafts: YugaDraft[] = []): Mailbox {
  const seed: MailMessage[] = [
    msg({
      id: 'mail_welcome',
      folder: 'inbox',
      from: { name: 'Yuga', address: 'hallo@yuga.local' },
      subject: 'Willkommen im Postfach',
      date: ago(6),
      read: true,
      body: [
        'Hello,',
        '',
        'this is your local mailbox. It has folders for Inbox, Drafts, Sent, Archive, Junk and Trash — and its own window for writing.',
        '',
        'Everything sits in this browser (IndexedDB). No IMAP/SMTP account is connected, so nothing is really sent or fetched.',
        '',
        'Best regards\nYuga',
      ].join('\n'),
    }),
    msg({
      id: 'mail_mira_1',
      folder: 'inbox',
      from: { name: 'Mira Feld', address: 'mira@atelier-feld.de' },
      subject: 'Re: Layout for the autumn issue',
      date: ago(52),
      starred: true,
      body: [
        'Hi,',
        '',
        'I went through pages 12–18 again. The body text now flows cleanly across the pages and the footnotes sit right.',
        '',
        'Could you shorten the caption on page 14? Two lines is too much.',
        '',
        'Thanks!\nMira',
      ].join('\n'),
    }),
    msg({
      id: 'mail_jonas_1',
      folder: 'inbox',
      from: { name: 'Jonas Brandt', address: 'jonas.brandt@nordlicht.io' },
      subject: 'Notizen zum Kickoff',
      date: ago(190),
      attachments: [{ name: 'kickoff-notizen.pdf', size: 148_213 }],
      body: [
        'Hello,',
        '',
        'here are the notes from yesterday. The key points:',
        '',
        '• Phase 1 scope stays with Text, Canvas and Stage\n• Palette sign-off by Friday\n• Next meeting: Tuesday, 10:00',
        '',
        'Best regards\nJonas',
      ].join('\n'),
    }),
    msg({
      id: 'mail_newsletter',
      folder: 'inbox',
      from: { name: 'Typo Rundbrief', address: 'post@typo-rundbrief.de' },
      subject: 'Issue 148 · Variable fonts in practice',
      date: ago(1_460),
      body: [
        'This week:',
        '',
        '1. Using variable fonts well — four pitfalls\n2. Page grids beyond the golden ratio\n3. A short look: three free grotesques\n\nEnjoy the read!',
      ].join('\n'),
    }),
    msg({
      id: 'mail_mira_2',
      folder: 'sent',
      from: ACCOUNT,
      to: ['mira@atelier-feld.de'],
      subject: 'Re: Layout for the autumn issue',
      date: ago(48),
      read: true,
      body: [
        'Hi Mira,',
        '',
        'thanks for looking over it. I will shorten the caption today, then page 14 is done.',
        '',
        'LG',
      ].join('\n'),
    }),
    msg({
      id: 'mail_stage',
      folder: 'sent',
      from: ACCOUNT,
      to: ['team@nordlicht.io'],
      cc: ['jonas.brandt@nordlicht.io'],
      subject: 'Deck for the kickoff',
      date: ago(1_700),
      read: true,
      body: 'Hi all,\n\nthe deck is in the workspace under "Kickoff Autumn". Feedback welcome until Monday.\n\nBest regards',
    }),
    msg({
      id: 'mail_archiv',
      folder: 'archive',
      from: { name: 'Pics Support', address: 'support@pics.app' },
      subject: 'Your license has been renewed',
      date: ago(9_400),
      read: true,
      body: 'Hello,\n\nyour license is renewed until next year. You will find the invoice in your account.\n\nPics Support',
    }),
    msg({
      id: 'mail_junk',
      folder: 'junk',
      from: { name: 'Gewinnspiel Zentrale', address: 'noreply@gewinn.example' },
      subject: 'Sie haben gewonnen!',
      date: ago(3_100),
      body: 'Congratulations! Click here to claim your prize …',
    }),
  ];

  for (const draft of drafts) {
    seed.push({
      id: draft.id,
      folder: 'drafts',
      from: ACCOUNT,
      to: draft.to ? [draft.to] : [],
      cc: [],
      subject: draft.subject || 'Ohne Betreff',
      body: draft.body,
      date: draft.createdAt,
      read: true,
      starred: false,
    });
  }

  return { account: ACCOUNT, messages: seed };
}

export const folderOf = (message: MailMessage, folder: MailFolderId) =>
  message.folder === folder;

export function unreadCount(messages: MailMessage[], folder: MailFolderId) {
  return messages.filter((m) => m.folder === folder && !m.read).length;
}

export function folderCount(messages: MailMessage[], folder: MailFolderId) {
  return messages.filter((m) => m.folder === folder).length;
}

export function snippet(body: string, length = 120) {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > length ? flat.slice(0, length).trimEnd() + '…' : flat;
}

/** Short date like a mail client: time today, weekday this week, else date. */
export function mailDate(timestamp: number) {
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(date);
  }
  const days = (now.getTime() - timestamp) / 86_400_000;
  if (days < 7) {
    return new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(date);
  }
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(date);
}

export function fullMailDate(timestamp: number) {
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function parseRecipients(input: string) {
  return input
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function addressLabel(address: MailAddress) {
  return address.name ? `${address.name} <${address.address}>` : address.address;
}

/** Quoted original for reply/forward, in the style of a desktop client. */
export function quoteMessage(message: MailMessage) {
  const quoted = message.body
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');
  return `\n\nAm ${fullMailDate(message.date)} schrieb ${addressLabel(message.from)}:\n${quoted}`;
}
