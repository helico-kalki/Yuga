import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  PenLine,
  Search,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { tr } from '../lib/i18n';
import { toast } from '../lib/toast';
import { ContextMenu } from '../components/ContextMenu';
import { fullMailDate, mailDate, parseRecipients } from './model';
import { FOLDERS, type MailFolderId } from './types';
import {
  actOnMessage,
  connectImap,
  disconnectImap,
  loadFolders,
  loadMessage,
  loadMessages,
  sendImapMail,
  type ImapBody,
  type ImapConfig,
  type ImapFolder,
  type ImapMessage,
  type ImapStatus,
} from './imap';

const FOLDER_ICONS: Record<MailFolderId, typeof Inbox> = {
  inbox: Inbox,
  drafts: Mail,
  sent: Send,
  archive: Archive,
  junk: ShieldAlert,
  trash: Trash2,
};

const emptyConfig = (): ImapConfig => ({
  host: '',
  port: 993,
  secure: true,
  user: '',
  pass: '',
  smtpHost: '',
  smtpPort: 465,
  smtpSecure: true,
});

interface Compose {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  text: string;
  showCc: boolean;
}

const emptyCompose = (): Compose => ({
  to: '',
  cc: '',
  bcc: '',
  subject: '',
  text: '',
  showCc: false,
});

export function ImapMailClient({ initial }: { initial: ImapStatus }) {
  const [status, setStatus] = useState(initial);
  const [config, setConfig] = useState<ImapConfig>(emptyConfig());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [folders, setFolders] = useState<ImapFolder[]>([]);
  const [folder, setFolder] = useState<MailFolderId>('inbox');
  const [messages, setMessages] = useState<ImapMessage[]>([]);
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [body, setBody] = useState<ImapBody | null>(null);
  const [query, setQuery] = useState('');
  const [compose, setCompose] = useState<Compose | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; message: ImapMessage } | null>(null);

  const refresh = async (target: MailFolderId = folder) => {
    setError('');
    try {
      const nextFolders = await loadFolders();
      setFolders(nextFolders);
      const { messages: rows } = await loadMessages(target);
      setMessages(rows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  useEffect(() => {
    if (status.configured) void refresh(folder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.configured, folder]);

  const selected = messages.find((message) => message.uid === selectedUid) ?? null;

  useEffect(() => {
    setSelectedUid(null);
    setBody(null);
  }, [folder]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (message) =>
        message.subject.toLowerCase().includes(q) ||
        message.from.name.toLowerCase().includes(q) ||
        message.from.address.toLowerCase().includes(q),
    );
  }, [messages, query]);

  const folderUnread = (id: MailFolderId) => {
    const hit = folders.find((item) => item.id === id);
    return (hit?.unseen ?? 0) + (id === 'inbox' ? 0 : 0);
  };

  const openMessage = async (message: ImapMessage) => {
    setSelectedUid(message.uid);
    setBody(null);
    try {
      const detail = await loadMessage(folder, message.uid);
      setBody(detail);
      if (!message.read) {
        await actOnMessage(folder, message.uid, 'read');
        setMessages((current) =>
          current.map((item) => (item.uid === message.uid ? { ...item, read: true } : item)),
        );
      }
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : 'Nachricht konnte nicht geladen werden', 'error');
    }
  };

  const act = async (
    message: ImapMessage,
    action: 'read' | 'unread' | 'star' | 'unstar' | 'trash' | 'archive' | 'inbox',
  ) => {
    try {
      await actOnMessage(folder, message.uid, action);
      if (action === 'trash' || action === 'archive' || action === 'inbox') {
        setMessages((current) => current.filter((item) => item.uid !== message.uid));
        setSelectedUid(null);
        setBody(null);
        toast(tr('Verschoben'));
      } else {
        setMessages((current) =>
          current.map((item) =>
            item.uid === message.uid
              ? {
                  ...item,
                  read: action === 'read' ? true : action === 'unread' ? false : item.read,
                  starred: action === 'star' ? true : action === 'unstar' ? false : item.starred,
                }
              : item,
          ),
        );
      }
      void refresh();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : 'Aktion fehlgeschlagen', 'error');
    }
  };

  const submitConfig = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await connectImap({
        ...config,
        smtpHost: config.smtpHost.trim() || config.host,
      });
      setStatus(result);
      toast(tr('IMAP-Konto verbunden'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!compose) return;
    const to = parseRecipients(compose.to).join(', ');
    if (!to) {
      toast(tr('Empfänger fehlt'), 'error');
      return;
    }
    setBusy(true);
    try {
      await sendImapMail({
        to,
        cc: parseRecipients(compose.cc).join(', ') || undefined,
        bcc: parseRecipients(compose.bcc).join(', ') || undefined,
        subject: compose.subject,
        text: compose.text,
      });
      setCompose(null);
      toast(tr('Nachricht gesendet'));
      setFolder('sent');
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : 'Senden fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!status.configured) {
    return (
      <section className="mail-client mail-imap-setup">
        <div className="mail-setup-panel">
          <h2>
            <Mail size={16} /> {tr('IMAP-Konto verbinden')}
          </h2>
          <p className="mail-setup-note">
            {tr(
              'Der Browser kann kein IMAP; die lokale Vite-Instanz stellt eine Brücke bereit. Zugangsdaten bleiben nur im laufenden Server-Prozess.',
            )}
          </p>
          <div className="yuga-editor-row">
            <label className="yuga-editor-field">
              <span>{tr('IMAP-Server')}</span>
              <input
                className="field"
                placeholder="imap.example.com"
                value={config.host}
                onChange={(event) => setConfig({ ...config, host: event.target.value })}
              />
            </label>
            <label className="yuga-editor-field">
              <span>{tr('Port')}</span>
              <input
                className="field"
                type="number"
                value={config.port}
                onChange={(event) => setConfig({ ...config, port: Number(event.target.value) })}
              />
            </label>
          </div>
          <div className="yuga-editor-row">
            <label className="yuga-editor-field">
              <span>{tr('Benutzer')}</span>
              <input
                className="field"
                autoComplete="username"
                value={config.user}
                onChange={(event) => setConfig({ ...config, user: event.target.value })}
              />
            </label>
            <label className="yuga-editor-field">
              <span>{tr('Passwort / App-Passwort')}</span>
              <input
                className="field"
                type="password"
                autoComplete="current-password"
                value={config.pass}
                onChange={(event) => setConfig({ ...config, pass: event.target.value })}
              />
            </label>
          </div>
          <label className="mail-setup-check">
            <input
              type="checkbox"
              checked={config.secure}
              onChange={(event) => setConfig({ ...config, secure: event.target.checked })}
            />
            {tr('SSL/TLS (Port 993)')}
          </label>
          <div className="yuga-editor-row">
            <label className="yuga-editor-field">
              <span>{tr('SMTP-Server (optional)')}</span>
              <input
                className="field"
                placeholder={config.host || 'smtp.example.com'}
                value={config.smtpHost}
                onChange={(event) => setConfig({ ...config, smtpHost: event.target.value })}
              />
            </label>
            <label className="yuga-editor-field">
              <span>{tr('SMTP-Port')}</span>
              <input
                className="field"
                type="number"
                value={config.smtpPort}
                onChange={(event) => setConfig({ ...config, smtpPort: Number(event.target.value) })}
              />
            </label>
          </div>
          <label className="mail-setup-check">
            <input
              type="checkbox"
              checked={config.smtpSecure}
              onChange={(event) => setConfig({ ...config, smtpSecure: event.target.checked })}
            />
            {tr('SMTP SSL/TLS')}
          </label>
          {error && <p className="mail-setup-error">{error}</p>}
          <div className="mail-setup-actions">
            <button className="btn primary" onClick={submitConfig} disabled={busy}>
              {busy ? tr('Verbinde …') : tr('Verbinden')}
            </button>
            <span className="mail-setup-hint mono">
              {tr('nur verfügbar mit npm run dev / npm run preview')}
            </span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className={`mail-client ${selected ? 'has-selection' : ''}`}>
      <aside className="mail-rail">
        <div className="mail-account">
          <span className="mail-avatar">{(status.account ?? '?').slice(0, 1)}</span>
          <div className="mail-account-text">
            <span className="mail-account-name truncate">{tr('IMAP-Postfach')}</span>
            <span className="mail-account-address truncate mono">{status.account}</span>
          </div>
        </div>

        <button className="btn primary mail-compose-btn" onClick={() => setCompose(emptyCompose())}>
          <PenLine size={13} /> {tr('Verfassen')}
        </button>

        <nav className="mail-folders">
          {FOLDERS.map((item) => {
            const Icon = FOLDER_ICONS[item.id];
            const available = folders.find((entry) => entry.id === item.id);
            const unread = folderUnread(item.id);
            return (
              <button
                key={item.id}
                className={`mail-folder ${folder === item.id ? 'active' : ''}`}
                disabled={!available}
                onClick={() => setFolder(item.id)}
              >
                <Icon size={14} />
                <span className="mail-folder-label">{item.label}</span>
                {unread > 0 && <span className="mail-count mono">{unread}</span>}
              </button>
            );
          })}
        </nav>

        <div className="mail-rail-foot mono">
          IMAP · SMTP
          <button
            className="mail-empty-trash"
            onClick={async () => {
              await disconnectImap().catch(() => undefined);
              setStatus({ configured: false, account: null });
              setFolders([]);
              setMessages([]);
            }}
          >
            {tr('Trennen')}
          </button>
        </div>
      </aside>

      <section className="mail-list-pane">
        <div className="mail-list-head">
          <div>
            <span className="mail-list-title">
              {FOLDERS.find((item) => item.id === folder)?.label}
            </span>
            <span className="mail-list-count mono">{list.length}</span>
          </div>
          <div className="mail-list-tools">
            <button className="iconbtn" title={tr('Neu laden')} onClick={() => void refresh()}>
              <Inbox />
            </button>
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
            <button className="mail-search-clear" onClick={() => setQuery('')} aria-label="Suche leeren">
              <X size={12} />
            </button>
          )}
        </label>

        {error && <p className="mail-setup-error">{error}</p>}

        <div className="mail-list">
          {list.length === 0 && (
            <div className="mail-empty">
              <Mail size={18} />
              <p>{tr('Keine Nachrichten.')}</p>
            </div>
          )}
          {list.map((message) => (
            <button
              key={message.uid}
              className={`mail-row ${message.uid === selectedUid ? 'active' : ''} ${message.read ? '' : 'unread'}`}
              onClick={() => void openMessage(message)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ x: event.clientX, y: event.clientY, message });
              }}
            >
              <span className="mail-row-top">
                <span className="mail-row-from truncate">
                  {folder === 'sent' || folder === 'drafts'
                    ? `An: ${message.to[0] ?? '—'}`
                    : message.from.name || message.from.address}
                </span>
                <span className="mail-row-date mono">{mailDate(message.date)}</span>
              </span>
              <span className="mail-row-subject truncate">{message.subject}</span>
              <span className="mail-row-snippet truncate mono">
                {(message.size / 1024).toFixed(1)} KB · UID {message.uid}
              </span>
              <span className="mail-row-flags">
                {message.starred && <Star size={11} className="mail-star-on" fill="currentColor" />}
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
            <span className="mono">IMAP · {status.account}</span>
          </div>
        ) : (
          <>
            <div className="mail-reader-head">
              <button
                className="iconbtn mail-back"
                title={tr('Zurück zur Liste')}
                onClick={() => {
                  setSelectedUid(null);
                  setBody(null);
                }}
              >
                <ChevronLeft />
              </button>
              <div className="mail-reader-title">
                <h2>{selected.subject}</h2>
                <span className="mono">{fullMailDate(selected.date)}</span>
              </div>
            </div>

            <div className="mail-reader-tools">
              <button
                className={`iconbtn ${selected.starred ? 'active' : ''}`}
                title={selected.starred ? 'Markierung entfernen' : 'Markieren'}
                onClick={() => void act(selected, selected.starred ? 'unstar' : 'star')}
              >
                <Star fill={selected.starred ? 'currentColor' : 'none'} />
              </button>
              <button
                className="iconbtn"
                title={selected.read ? 'Als ungelesen markieren' : 'Als gelesen markieren'}
                onClick={() => void act(selected, selected.read ? 'unread' : 'read')}
              >
                {selected.read ? <Mail size={14} /> : <MailOpen size={14} />}
              </button>
              <button
                className="iconbtn"
                title="Archivieren"
                onClick={() => void act(selected, 'archive')}
              >
                <Archive />
              </button>
              <button
                className="iconbtn"
                title="In den Papierkorb"
                onClick={() => void act(selected, 'trash')}
              >
                <Trash2 />
              </button>
              <span className="spacer" />
              <button
                className="btn sm"
                onClick={() =>
                  setCompose({
                    ...emptyCompose(),
                    to: selected.from.address,
                    subject: /^(re|fwd):/i.test(selected.subject)
                      ? selected.subject
                      : `Re: ${selected.subject}`,
                    text: `\n\n---\n${body?.text ?? ''}`,
                  })
                }
              >
                {tr('Antworten')}
              </button>
            </div>

            <div className="mail-reader-body">
              {!body ? (
                <p className="yuga-muted">{tr('Lädt …')}</p>
              ) : (
                <>
                  <div className="mail-reader-meta mono">
                    {body.from.name ? `${body.from.name} · ` : ''}
                    {body.from.address}
                    {body.to.length ? ` → ${body.to.join(', ')}` : ''}
                  </div>
                  {body.html ? (
                    <iframe
                      className="mail-html-frame"
                      sandbox=""
                      srcDoc={body.html}
                      title={body.subject}
                    />
                  ) : (
                    <pre className="mail-text-body">{body.text}</pre>
                  )}
                  {body.attachments.length > 0 && (
                    <div className="mail-attachments">
                      {body.attachments.map((file) => (
                        <span key={file.name} className="mail-attachment">
                          <Paperclip size={11} /> {file.name}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </section>

      {compose && (
        <div className="mail-compose">
          <div className="mail-compose-head">
            <span>{tr('Neue Nachricht')}</span>
            <button className="iconbtn" onClick={() => setCompose(null)}>
              <X />
            </button>
          </div>
          <input
            className="field"
            placeholder={tr('An')}
            value={compose.to}
            onChange={(event) => setCompose({ ...compose, to: event.target.value })}
          />
          <input
            className="field"
            placeholder={tr('Betreff')}
            value={compose.subject}
            onChange={(event) => setCompose({ ...compose, subject: event.target.value })}
          />
          <textarea
            className="field mail-compose-body"
            rows={10}
            value={compose.text}
            onChange={(event) => setCompose({ ...compose, text: event.target.value })}
          />
          <div className="mail-compose-foot">
            <button className="btn primary sm" onClick={() => void send()} disabled={busy}>
              <Send size={12} /> {tr('Senden')}
            </button>
          </div>
        </div>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              id: 'open',
              label: tr('Öffnen'),
              icon: <Mail size={12} />,
              onSelect: () => void openMessage(menu.message),
            },
            {
              id: 'read',
              label: menu.message.read ? tr('Als ungelesen markieren') : tr('Als gelesen markieren'),
              icon: <MailOpen size={12} />,
              onSelect: () => void act(menu.message, menu.message.read ? 'unread' : 'read'),
            },
            {
              id: 'star',
              label: menu.message.starred ? tr('Markierung entfernen') : tr('Markieren'),
              icon: <Star size={12} />,
              onSelect: () => void act(menu.message, menu.message.starred ? 'unstar' : 'star'),
            },
            {
              id: 'archive',
              label: tr('Archivieren'),
              icon: <Archive size={12} />,
              onSelect: () => void act(menu.message, 'archive'),
            },
            {
              id: 'trash',
              label: tr('In den Papierkorb'),
              icon: <Trash2 size={12} />,
              danger: true,
              onSelect: () => void act(menu.message, 'trash'),
            },
          ]}
        />
      )}
    </div>
  );
}
