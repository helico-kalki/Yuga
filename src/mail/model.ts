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
        'Hallo,',
        '',
        'dies ist dein lokales Postfach. Es hat Ordner für Posteingang, Entwürfe, Gesendetes, Archiv, Junk und Papierkorb — und ein eigenes Fenster zum Schreiben.',
        '',
        'Alles liegt in diesem Browser (IndexedDB). Es ist noch kein IMAP-/SMTP-Konto verbunden, deshalb wird nichts wirklich verschickt oder abgerufen.',
        '',
        'Viele Grüße\nYuga',
      ].join('\n'),
    }),
    msg({
      id: 'mail_mira_1',
      folder: 'inbox',
      from: { name: 'Mira Feld', address: 'mira@atelier-feld.de' },
      subject: 'Re: Layout für das Herbstheft',
      date: ago(52),
      starred: true,
      body: [
        'Hey,',
        '',
        'ich habe die Seiten 12–18 noch einmal durchgeschaut. Der Fließtext läuft jetzt sauber über die Seiten und die Fußnoten sitzen.',
        '',
        'Kannst du bitte noch die Bildunterschrift auf Seite 14 kürzen? Zwei Zeilen sind zu viel.',
        '',
        'Danke dir!\nMira',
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
        'Hallo,',
        '',
        'anbei die Notizen von gestern. Die wichtigsten Punkte:',
        '',
        '• Scope für Phase 1 bleibt bei Text, Canvas und Stage\n• Freigabe der Palette bis Freitag\n• Nächster Termin: Dienstag, 10:00',
        '',
        'Beste Grüße\nJonas',
      ].join('\n'),
    }),
    msg({
      id: 'mail_newsletter',
      folder: 'inbox',
      from: { name: 'Typo Rundbrief', address: 'post@typo-rundbrief.de' },
      subject: 'Ausgabe 148 · Variable Fonts in der Praxis',
      date: ago(1_460),
      body: [
        'Diese Woche:',
        '',
        '1. Variable Fonts richtig einsetzen — vier Fallstricke\n2. Satzspiegel jenseits des Goldenen Schnitts\n3. Kurz vorgestellt: drei freie Grotesken\n\nGute Lektüre!',
      ].join('\n'),
    }),
    msg({
      id: 'mail_mira_2',
      folder: 'sent',
      from: ACCOUNT,
      to: ['mira@atelier-feld.de'],
      subject: 'Re: Layout für das Herbstheft',
      date: ago(48),
      read: true,
      body: [
        'Hi Mira,',
        '',
        'danke fürs Drüberschauen. Die Bildunterschrift kürze ich heute noch, dann ist Seite 14 rund.',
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
      subject: 'Deck für den Kickoff',
      date: ago(1_700),
      read: true,
      body: 'Hallo zusammen,\n\ndas Deck liegt im Workspace unter „Kickoff Herbst“. Rückmeldung gern bis Montag.\n\nViele Grüße',
    }),
    msg({
      id: 'mail_archiv',
      folder: 'archive',
      from: { name: 'Pics Support', address: 'support@pics.app' },
      subject: 'Deine Lizenz wurde verlängert',
      date: ago(9_400),
      read: true,
      body: 'Hallo,\n\ndeine Lizenz ist bis zum nächsten Jahr verlängert. Rechnung findest du im Konto.\n\nPics Support',
    }),
    msg({
      id: 'mail_junk',
      folder: 'junk',
      from: { name: 'Gewinnspiel Zentrale', address: 'noreply@gewinn.example' },
      subject: 'Sie haben gewonnen!',
      date: ago(3_100),
      body: 'Herzlichen Glückwunsch! Klicken Sie hier, um Ihren Preis zu erhalten …',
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
