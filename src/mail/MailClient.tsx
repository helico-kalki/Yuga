import { tr } from '../lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  FileText,
  Forward,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  PenLine,
  Reply,
  ReplyAll,
  Search,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { ContextMenu } from '../components/ContextMenu';
import { ImapMailClient } from './ImapMailClient';
import { probeImap, type ImapStatus } from './imap';
import { toast } from '../lib/toast';
import { uid } from '../lib/utils';
import {
  folderCount,
  fullMailDate,
  mailDate,
  snippet,
  unreadCount,
  parseRecipients,
  quoteMessage,
} from './model';
import { useMailbox } from './store';
import { FOLDERS, type MailFolderId, type MailMessage } from './types';

const FOLDER_ICONS: Record<MailFolderId, typeof Inbox> = {
  inbox: Inbox,
  drafts: FileText,
  sent: Send,
  archive: Archive,
  junk: ShieldAlert,
  trash: Trash2,
};

interface ComposeState {
  /** Set when the window edits an existing draft. */
  id?: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  showCc: boolean;
}

const emptyCompose = (): ComposeState => ({
  to: '',
  cc: '',
  bcc: '',
  subject: '',
  body: '',
  showCc: false,
});

/**
 * IMAP when the local bridge answers, otherwise the local drafts mailbox.
 * Static builds have no bridge, so the fallback stays useful there.
 */
export function MailClient() {
  const [imap, setImap] = useState<ImapStatus | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void probeImap().then((status) => {
      if (alive) setImap(status);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (imap === undefined) {
    return (
      <div className="mail-client mail-client-loading">
        <span className="eyebrow">{tr('Postfach wird geladen')}</span>
      </div>
    );
  }
  if (imap) return <ImapMailClient initial={imap} />;
  return <LocalMailClient />;
}

function LocalMailClient() {
  const { mailbox, update } = useMailbox();
  const [folder, setFolder] = useState<MailFolderId>('inbox');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [compose, setCompose] = useState<ComposeState | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; message: MailMessage } | null>(
    null,
  );

  const messages = mailbox?.messages ?? [];
  const selected = messages.find((message) => message.id === selectedId) ?? null;
  const subjectLabel = (subject: string) =>
    subject === 'Ohne Betreff' || subject === '(Ohne Betreff)' ? tr('Ohne Betreff') : subject;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages
      .filter((message) => message.folder === folder)
      .filter(
        (message) =>
          !q ||
          message.subject.toLowerCase().includes(q) ||
          message.from.name.toLowerCase().includes(q) ||
          message.from.address.toLowerCase().includes(q) ||
          message.to.join(' ').toLowerCase().includes(q) ||
          message.body.toLowerCase().includes(q),
      )
      .sort((a, b) => b.date - a.date);
  }, [messages, folder, query]);

  /* A message that moved folders or was deleted must not stay in the pane. */
  useEffect(() => {
    if (selectedId && !messages.some((message) => message.id === selectedId)) {
      setSelectedId(null);
    }
  }, [messages, selectedId]);

  useEffect(() => {
    setSelectedId(null);
  }, [folder]);

  useEffect(() => {
    if (!compose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCompose(null);
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        send();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openMessage = (message: MailMessage) => {
    setSelectedId(message.id);
    if (!message.read) {
      update((current) => ({
        ...current,
        messages: current.messages.map((item) =>
          item.id === message.id ? { ...item, read: true } : item,
        ),
      }));
    }
  };

  const patchMessage = (id: string, patch: Partial<MailMessage>) =>
    update((current) => ({
      ...current,
      messages: current.messages.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));

  const moveMessage = (message: MailMessage, target: MailFolderId) => {
    patchMessage(message.id, { folder: target });
    setSelectedId(null);
    toast(
      tr(
        target === 'trash'
          ? 'In den Papierkorb verschoben'
          : target === 'archive'
            ? 'Archiviert'
            : 'Verschoben',
      ),
    );
  };

  const deleteMessage = (message: MailMessage) => {
    if (message.folder === 'trash') {
      update((current) => ({
        ...current,
        messages: current.messages.filter((item) => item.id !== message.id),
      }));
      setSelectedId(null);
      toast(tr('Endgültig gelöscht'));
      return;
    }
    moveMessage(message, 'trash');
  };

  const markAllRead = () =>
    update((current) => ({
      ...current,
      messages: current.messages.map((item) =>
        item.folder === 'inbox' ? { ...item, read: true } : item,
      ),
    }));

  const emptyTrash = () => {
    update((current) => ({
      ...current,
      messages: current.messages.filter((item) => item.folder !== 'trash'),
    }));
    setSelectedId(null);
    toast(tr('Papierkorb geleert'));
  };

  const startCompose = (kind: 'new' | 'reply' | 'replyAll' | 'forward', message?: MailMessage) => {
    if (!message || kind === 'new') {
      setCompose(emptyCompose());
      return;
    }
    const prefix = kind === 'forward' ? 'Fwd: ' : 'Re: ';
    const subject = /^(re|fwd):/i.test(message.subject) ? message.subject : prefix + message.subject;
    if (kind === 'forward') {
      setCompose({ ...emptyCompose(), subject, body: quoteMessage(message) });
      return;
    }
    const others = [...message.to, ...message.cc].filter(
      (address) => address !== (mailbox?.account.address ?? ''),
    );
    const to = kind === 'replyAll' ? [message.from.address, ...others] : [message.from.address];
    setCompose({
      ...emptyCompose(),
      to: to.join(', '),
      subject,
      body: quoteMessage(message),
    });
  };

  const openDraft = (message: MailMessage) => {
    setCompose({
      id: message.id,
      to: message.to.join(', '),
      cc: message.cc.join(', '),
      bcc: '',
      subject: message.subject === 'Ohne Betreff' ? '' : message.subject,
      body: message.body,
      showCc: message.cc.length > 0,
    });
  };

  const send = () => {
    if (!compose || !mailbox) return;
    const recipients = parseRecipients(compose.to);
    if (recipients.length === 0) {
      toast(tr('Empfänger fehlt'), 'error');
      return;
    }
    const sent: MailMessage = {
      id: uid('m_'),
      folder: 'sent',
      from: mailbox.account,
      to: recipients,
      cc: parseRecipients(compose.cc),
      subject: compose.subject.trim() || '(Ohne Betreff)',
      body: compose.body.trim(),
      date: Date.now(),
      read: true,
      starred: false,
    };
    update((current) => ({
      ...current,
      messages: [sent, ...current.messages.filter((item) => item.id !== compose.id)],
    }));
    setCompose(null);
    setFolder('sent');
    toast(tr('Nachricht gesendet (lokal abgelegt)'));
  };

  const saveDraft = () => {
    if (!compose || !mailbox) return;
    if (!compose.to.trim() && !compose.subject.trim() && !compose.body.trim()) {
      toast(tr('Entwurf ist leer'), 'error');
      return;
    }
    const draft: MailMessage = {
      id: compose.id ?? uid('m_'),
      folder: 'drafts',
      from: mailbox.account,
      to: parseRecipients(compose.to),
      cc: parseRecipients(compose.cc),
      subject: compose.subject.trim() || 'Ohne Betreff',
      body: compose.body,
      date: Date.now(),
      read: true,
      starred: false,
    };
    update((current) => ({
      ...current,
      messages: [draft, ...current.messages.filter((item) => item.id !== draft.id)],
    }));
    setCompose(null);
    toast(tr('Entwurf gespeichert'));
  };

  if (!mailbox) {
    return (
      <div className="mail-client mail-client-loading">
        <span className="eyebrow">{tr('Postfach wird geladen')}</span>
      </div>
    );
  }

  return (
    <div className={`mail-client ${selected ? 'has-selection' : ''}`}>
      <aside className="mail-rail">
        <div className="mail-account">
          <span className="mail-avatar">{mailbox.account.name.slice(0, 1)}</span>
          <div className="mail-account-text">
            <span className="mail-account-name truncate">{mailbox.account.name}</span>
            <span className="mail-account-address truncate mono">{mailbox.account.address}</span>
          </div>
        </div>

        <button className="btn primary mail-compose-btn" onClick={() => startCompose('new')}>
          <PenLine size={13} /> {tr('Verfassen')}
        </button>

        <nav className="mail-folders">
          {FOLDERS.map((item) => {
            const Icon = FOLDER_ICONS[item.id];
            const unread = unreadCount(messages, item.id);
            const count = item.id === 'drafts' ? folderCount(messages, item.id) : unread;
            return (
              <button
                key={item.id}
                className={`mail-folder ${folder === item.id ? 'active' : ''}`}
                onClick={() => setFolder(item.id)}
              >
                <Icon size={14} />
                <span className="mail-folder-label">{tr(item.label)}</span>
                {count > 0 && <span className="mail-count mono">{count}</span>}
              </button>
            );
          })}
        </nav>

        <div className="mail-rail-foot mono">
          {tr('Lokales Postfach')}
          <br />
          {tr('kein IMAP/SMTP verbunden')}
          {folder === 'trash' && folderCount(messages, 'trash') > 0 && (
            <button className="mail-empty-trash" onClick={emptyTrash}>
              {tr('Papierkorb leeren')}
            </button>
          )}
        </div>
      </aside>

      <section className="mail-list-pane">
        <div className="mail-list-head">
          <div>
            <span className="mail-list-title">
              {tr(FOLDERS.find((item) => item.id === folder)?.label ?? '')}
            </span>
            <span className="mail-list-count mono">{list.length}</span>
          </div>
          <div className="mail-list-tools">
            {folder === 'inbox' && unreadCount(messages, 'inbox') > 0 && (
              <button
                className="iconbtn"
                title={tr('Alles als gelesen markieren')}
                onClick={markAllRead}
              >
                <MailOpen />
              </button>
            )}
          </div>
        </div>

        <label className="mail-search">
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr('Suchen …')}
          />
          {query && (
            <button
              className="mail-search-clear"
              onClick={() => setQuery('')}
              aria-label={tr('Suche leeren')}
            >
              <X size={12} />
            </button>
          )}
        </label>

        <div className="mail-list">
          {list.length === 0 && (
            <div className="mail-empty">
              <Mail size={18} />
              <p>
                {query
                  ? tr('Keine Treffer.')
                  : `${tr('Keine Nachrichten in')} „${tr(
                      FOLDERS.find((f) => f.id === folder)?.label ?? '',
                    )}“.`}
              </p>
            </div>
          )}
          {list.map((message) => (
            <button
              key={message.id}
              className={`mail-row ${message.id === selectedId ? 'active' : ''} ${message.read ? '' : 'unread'}`}
              onClick={() => openMessage(message)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ x: event.clientX, y: event.clientY, message });
              }}
            >
              <span className="mail-row-top">
                <span className="mail-row-from truncate">
                  {message.folder === 'sent' || message.folder === 'drafts'
                    ? `${tr('Empfänger')}: ${message.to[0] ?? '—'}`
                    : message.from.name || message.from.address}
                </span>
                <span className="mail-row-date mono">{mailDate(message.date)}</span>
              </span>
              <span className="mail-row-subject truncate">{subjectLabel(message.subject)}</span>
              <span className="mail-row-snippet truncate">{snippet(message.body)}</span>
              <span className="mail-row-flags">
                {message.starred && <Star size={11} className="mail-star-on" fill="currentColor" />}
                {message.attachments && message.attachments.length > 0 && <Paperclip size={11} />}
                {!message.read && <span className="mail-unread-dot" />}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="mail-reader">
        {!selected ? (
          <div className="mail-reader-empty">
            <Mail size={22} />
            <p>{tr('Wähle eine Nachricht zum Lesen.')}</p>
            <span className="mono">
              {tr('Verfassen')} · {tr('Beantworten')} · {tr('Weiterleiten')}
            </span>
          </div>
        ) : (
          <>
            <div className="mail-reader-head">
              <button
                className="iconbtn mail-back"
                title={tr('Zurück zur Liste')}
                onClick={() => setSelectedId(null)}
              >
                <ChevronLeft />
              </button>
              <div className="mail-reader-title">
                <h2>{subjectLabel(selected.subject)}</h2>
                <span className="mono">{fullMailDate(selected.date)}</span>
              </div>
            </div>

            <div className="mail-reader-tools">
              <button className="btn sm" onClick={() => startCompose('reply', selected)}>
                <Reply size={12} /> {tr('Beantworten')}
              </button>
              <button className="btn sm" onClick={() => startCompose('replyAll', selected)}>
                <ReplyAll size={12} /> {tr('Allen')}
              </button>
              <button className="btn sm" onClick={() => startCompose('forward', selected)}>
                <Forward size={12} /> {tr('Weiterleiten')}
              </button>
              <span className="spacer" />
              <button
                className={`iconbtn ${selected.starred ? 'active' : ''}`}
                title={selected.starred ? tr('Markierung entfernen') : tr('Stern setzen')}
                onClick={() => patchMessage(selected.id, { starred: !selected.starred })}
              >
                <Star fill={selected.starred ? 'currentColor' : 'none'} />
              </button>
              <button
                className="iconbtn"
                title={selected.read ? tr('Als ungelesen markieren') : tr('Als gelesen markieren')}
                onClick={() => patchMessage(selected.id, { read: !selected.read })}
              >
                {selected.read ? <Mail size={14} /> : <MailOpen size={14} />}
              </button>
              <button
                className="iconbtn"
                title={tr('Archivieren')}
                onClick={() => moveMessage(selected, 'archive')}
              >
                <Archive />
              </button>
              <button
                className="iconbtn"
                title={selected.folder === 'trash' ? 'Endgültig löschen' : 'In den Papierkorb'}
                onClick={() => deleteMessage(selected)}
              >
                <Trash2 />
              </button>
            </div>

            <div className="mail-reader-meta">
              <span className="mail-reader-from">
                <span className="mail-avatar sm">{selected.from.name.slice(0, 1)}</span>
                <span>
                  <strong>{selected.from.name || selected.from.address}</strong>
                  <span className="mono">{selected.from.address}</span>
                </span>
              </span>
              <span className="mail-reader-to mono">
                an {selected.to.map((address) => address).join(', ') || '—'}
                {selected.cc.length > 0 && ` · cc ${selected.cc.join(', ')}`}
              </span>
            </div>

            {selected.attachments && selected.attachments.length > 0 && (
              <div className="mail-attachments">
                {selected.attachments.map((file) => (
                  <span key={file.name} className="mail-attachment">
                    <Paperclip size={12} />
                    <span className="truncate">{file.name}</span>
                    <span className="mono">{(file.size / 1024).toFixed(0)} KB</span>
                  </span>
                ))}
              </div>
            )}

            <div className="mail-reader-body">{selected.body}</div>
          </>
        )}
      </section>

      {compose && (
        <div className="mail-compose" role="dialog" aria-label={tr('Neue Nachricht')}>
          <div className="mail-compose-head">
            <span>{tr(compose.id ? 'Entwurf bearbeiten' : 'Neue Nachricht')}</span>
            <button className="iconbtn" title={tr('Schließen (Esc)')} onClick={() => setCompose(null)}>
              <X />
            </button>
          </div>
          <div className="mail-compose-fields">
            <label>
              <span className="mono">{tr('Empfänger')}</span>
              <input
                autoFocus
                value={compose.to}
                onChange={(event) => setCompose({ ...compose, to: event.target.value })}
                placeholder="name@example.com"
              />
            </label>
            {compose.showCc ? (
              <>
                <label>
                  <span className="mono">Cc</span>
                  <input
                    value={compose.cc}
                    onChange={(event) => setCompose({ ...compose, cc: event.target.value })}
                  />
                </label>
                <label>
                  <span className="mono">Bcc</span>
                  <input
                    value={compose.bcc}
                    onChange={(event) => setCompose({ ...compose, bcc: event.target.value })}
                  />
                </label>
              </>
            ) : (
              <button
                className="mail-cc-toggle mono"
                onClick={() => setCompose({ ...compose, showCc: true })}
              >
                Cc/Bcc
              </button>
            )}
            <label>
              <span className="mono">{tr('Betreff')}</span>
              <input
                value={compose.subject}
                onChange={(event) => setCompose({ ...compose, subject: event.target.value })}
                placeholder={tr('Betreff')}
              />
            </label>
            <textarea
              value={compose.body}
              onChange={(event) => setCompose({ ...compose, body: event.target.value })}
              placeholder={tr('Nachricht schreiben …')}
              rows={9}
            />
          </div>
          <div className="mail-compose-foot">
            <span className="mail-compose-hint mono">{tr('⌘/Strg+Enter senden')}</span>
            <button className="btn ghost sm" onClick={() => setCompose(null)}>
              {tr('Verwerfen')}
            </button>
            <button className="btn sm" onClick={saveDraft}>
              {tr('Entwurf')}
            </button>
            <button className="btn primary sm" onClick={send}>
              <Send size={12} /> {tr('Senden')}
            </button>
          </div>
        </div>
      )}      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { id: 'open', label: tr('Öffnen'), icon: <Mail size={12} />, onSelect: () => openMessage(menu.message) },
            {
              id: 'read',
              label: menu.message.read ? tr('Als ungelesen markieren') : tr('Als gelesen markieren'),
              icon: menu.message.read ? <Mail size={12} /> : <MailOpen size={12} />,
              onSelect: () => patchMessage(menu.message.id, { read: !menu.message.read }),
            },
            {
              id: 'star',
              label: menu.message.starred ? tr('Markierung entfernen') : tr('Stern setzen'),
              icon: <Star size={12} />,
              onSelect: () => patchMessage(menu.message.id, { starred: !menu.message.starred }),
            },
            {
              id: 'archive',
              label: tr('Archivieren'),
              icon: <Archive size={12} />,
              disabled: menu.message.folder === 'trash' || menu.message.folder === 'archive',
              onSelect: () => moveMessage(menu.message, 'archive'),
            },
            {
              id: 'delete',
              label: menu.message.folder === 'trash' ? tr('Endgültig löschen') : tr('In den Papierkorb'),
              icon: <Trash2 size={12} />,
              danger: true,
              onSelect: () => deleteMessage(menu.message),
            },
          ]}
        />
      )}

    </div>
  );
}
