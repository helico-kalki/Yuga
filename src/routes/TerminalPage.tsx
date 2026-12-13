import { Fragment, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  History,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Send,
  Sparkles,
  Square,
  TextSelect,
  Trash2,
  X,
} from 'lucide-react';
import { AiText } from '../components/AiText';
import { applyCodeEdit, extractAnswerCode } from '../code/edit';
import { normalizeCodeDoc } from '../code/model';
import {
  applyAiAction,
  appActionHelp,
  fallbackActionForPrompt,
  fallbackRemoveActionForPrompt,
  fileChatSummary,
  workspaceActionHelp,
  describeAiAction,
  splitActions,
  type AiAction,
} from '../lib/aiActions';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { copyText, readClipboard, selectedText } from '../lib/clipboard';
import { toast } from '../lib/toast';
import { appById } from '../lib/apps';
import { fileTypeName } from '../lib/fileTypes';
import { filePath } from '../lib/fileRoutes';
import { listFiles, type WorkspaceFile } from '../lib/storage';
import { formatDate } from '../lib/utils';
import { createDocFile } from '../docs/model';
import { createPicsFile } from '../pics/model';
import { createMapFile } from '../map/model';
import { createCodeFile } from '../code/model';
import { createVidFile } from '../vid/model';
import { createFormFile } from '../form/model';
import { createFolder } from '../lib/storage';
import { createAppointment, createTask } from '../yuga/records';
import {
  addEntry,
  createDatabase,
  createTable,
  loadDatabases,
  saveDatabases,
} from '../yuga/databases';
import { dateKey } from '../yuga/types';
import { tr } from '../lib/i18n';
import { useI18n } from '../lib/i18n';
import {
  AI_MODELS,
  aiModel,
  isModelCached,
  loadAiModel,
  selectAiModel,
  stopAi,
  streamAi,
  useAiState,
  webGpuAvailable,
  type AiMessage,
  type AiModelKey,
} from '../lib/localai';

type Role = 'user' | 'ai' | 'system' | 'error';

interface ChatMessage {
  id: string;
  role: Role;
  text: string;
  /** Slash commands are shown as commands, not as chat prompts. */
  command?: boolean;
  /** `/inspect` can open the inspected file in its editor. */
  openFileId?: string;
}

interface TerminalSession {
  id: string;
  /** Taken from the first prompt; empty until then. */
  title: string;
  pinned: boolean;
  updatedAt: number;
  messages: ChatMessage[];
  conversation: AiMessage[];
  /** File that `/cd` narrowed the context to, if any. */
  contextFileId: string | null;
  /** "No file context" toggle: the model sees no files at all. */
  noContext: boolean;
}

type NewResult = { name: string; path?: string };

/** A created file plus the route that opens it. */
const asResult = (file: WorkspaceFile): NewResult => ({
  name: file.name,
  path: filePath(file) ?? undefined,
});

const createDoc = async () => asResult(await createDocFile('page'));
const createCanvas = async () => asResult(await createDocFile('canvas'));
const createPic = async () => asResult(await createPicsFile());
const createMap = async () => asResult(await createMapFile());
const createCode = async () => asResult(await createCodeFile());
const createModel = async () => asResult(await createFormFile());
const createTrack = async () => asResult(await createVidFile());
const createDirectory = async () => ({
  name: (await createFolder(tr('Neuer Ordner'))).name,
  path: '/',
});
const createEvent = async () => {
  const title = tr('Neuer Termin');
  await createAppointment({
    id: `appt_${Date.now()}`,
    title,
    date: dateKey(new Date()),
  });
  return { name: title, path: '/yuga/calendar' };
};
const createTaskEntry = async () => ({
  name: (await createTask(tr('Neue Aufgabe'))).title,
  path: '/yuga/tasks',
});

const createDbTable = async (): Promise<NewResult> => {
  let databases = await loadDatabases();
  if (!databases.length) {
    await createDatabase(tr('Neue Datenbank'));
    databases = await loadDatabases();
  }
  const { databases: next, table } = createTable(
    databases,
    databases[0].id,
    tr('Neue Tabelle'),
  );
  await saveDatabases(next);
  return { name: table.name, path: '/yuga/databases' };
};

const createDbEntry = async (): Promise<NewResult> => {
  let databases = await loadDatabases();
  let table = databases.flatMap((database) => database.tables)[0];
  if (!table) {
    await createDbTable();
    databases = await loadDatabases();
    table = databases.flatMap((database) => database.tables)[0];
  }
  if (!table) return { name: tr('Neue Datenbank'), path: '/yuga/databases' };
  await saveDatabases(addEntry(databases, table.id, tr('Neuer Eintrag')));
  return { name: tr('Neuer Eintrag'), path: '/yuga/databases' };
};

const CREATORS: Record<string, () => Promise<NewResult>> = {
  doc: createDoc,
  dox: createDoc,
  text: createDoc,
  canvas: createCanvas,
  pic: createPic,
  pix: createPic,
  pics: createPic,
  map: createMap,
  code: createCode,
  '3d': createModel,
  model: createModel,
  form: createModel,
  track: createTrack,
  trax: createTrack,
  vid: createTrack,
  dir: createDirectory,
  folder: createDirectory,
  appointment: createEvent,
  event: createEvent,
  task: createTaskEntry,
  dbtable: createDbTable,
  dbentry: createDbEntry,
};

/** Yuga sections that can be opened as a tab straight from the prompt. */
const WORKSPACE_VIEWS = {
  graph: { path: '/yuga/graph', title: 'nav.graph' },
  cal: { path: '/yuga/calendar', title: 'nav.calendar' },
  calendar: { path: '/yuga/calendar', title: 'nav.calendar' },
  tasks: { path: '/yuga/tasks', title: 'nav.tasks' },
  mail: { path: '/yuga/mail', title: 'nav.mail' },
  db: { path: '/yuga/databases', title: 'nav.databases' },
  databases: { path: '/yuga/databases', title: 'nav.databases' },
} as const;

const MODEL_ALIASES: Record<string, AiModelKey> = {
  'qwen3-4b': 'qwen3-4b',
  'qwen3-8b': 'qwen3-8b',
  'qwen2.5-coder-7b': 'qwen2.5-coder-7b',
  '4b': 'qwen3-4b',
  '8b': 'qwen3-8b',
  coder: 'qwen2.5-coder-7b',
  code: 'qwen2.5-coder-7b',
};

/** The workspace itself is the root. */
const ROOT = '/';
const SESSIONS_KEY = 'yuga:terminal:sessions';
/** Auto actions are off until the user turns them on. */
const AUTO_ACTIONS_KEY = 'yuga:terminal:auto-actions';

function readAutoActions(): boolean {
  try {
    return localStorage.getItem(AUTO_ACTIONS_KEY) === '1';
  } catch {
    return false;
  }
}
const nextId = (prefix = 'msg') =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const newSession = (): TerminalSession => ({
  id: nextId('s'),
  title: '',
  pinned: false,
  updatedAt: Date.now(),
  messages: [],
  conversation: [],
  contextFileId: null,
  noContext: false,
});

function readSessions(): TerminalSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TerminalSession[];
      const sessions = (Array.isArray(parsed) ? parsed : [])
        .filter((row): row is TerminalSession => Boolean(row?.id))
        .map((row) => ({
          ...newSession(),
          ...row,
          messages: Array.isArray(row.messages) ? row.messages : [],
          conversation: Array.isArray(row.conversation) ? row.conversation : [],
          contextFileId: row.contextFileId ?? null,
          noContext: Boolean(row.noContext),
        }));
      if (sessions.length) return sessions;
    }
  } catch {
    /* a broken store just starts over */
  }
  return [newSession()];
}

/** Plain text the model can read: code content, or the document serialized. */
function fileText(file: WorkspaceFile): string {
  const data = file.data as { content?: unknown } | null | undefined;
  if (typeof data?.content === 'string') return data.content;
  try {
    return JSON.stringify(file.data);
  } catch {
    return '';
  }
}

/**
 * Workspace chat. Talking to the local model is the default; slash commands
 * (`/ls`, `/cd`, `/open` …) are the shell, so the page reads like a chat
 * instead of a DOS prompt.
 */
export function TerminalPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, language } = useI18n();
  const ai = useAiState();
  const currentModel = aiModel(ai.modelKey);
  const [sessions, setSessions] = useState<TerminalSession[]>(readSessions);
  const [activeId, setActiveId] = useState(() => sessions[0].id);
  const [autoActions, setAutoActions] = useState(readAutoActions);
  const autoActionsRef = useRef(autoActions);
  autoActionsRef.current = autoActions;
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [aiMenu, setAiMenu] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [cachedModel, setCachedModel] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; text: string } | null>(null);
  const appliedContext = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef<WorkspaceFile[]>([]);
  const historyAt = useRef<number | null>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  useEffect(() => {
    const load = () =>
      listFiles().then((next) => {
        filesRef.current = next;
        setFiles(next);
      });
    void load();
    window.addEventListener('yuga:files-changed', load);
    return () => window.removeEventListener('yuga:files-changed', load);
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  /* Grow the composer with its content, up to a comfortable height. */
  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 168)}px`;
  }, [input]);

  useEffect(() => {
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  }, [sessions, activeId, busy, ai.status]);

  /* Keep chats on disk, but not on every streamed token. */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        /* Keep pinned chats when trimming, drop the stalest unpinned ones. */
        const keep = [...sessions]
          .sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || a.updatedAt - b.updatedAt,
          )
          .slice(-40);
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(keep));
      } catch {
        /* quota: chats stay in memory for this visit */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [sessions]);

  /* Close the model menu on outside clicks. */
  useEffect(() => {
    if (!aiMenu) return;
    let cancelled = false;
    setCachedModel(null);
    void isModelCached().then((value) => {
      if (!cancelled) setCachedModel(value);
    });
    const close = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.term-ai-wrap')) return;
      setAiMenu(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAiMenu(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onEscape);
    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onEscape);
    };
  }, [aiMenu, ai.modelKey]);

  const activeSession =
    sessions.find((session) => session.id === activeId) ?? sessions[0];
  const messages = activeSession.messages;
  /* With the context toggle off nothing may be read from or written to a
     file, even if this session used one before. */
  const contextFile =
    !activeSession.noContext && activeSession.contextFileId
      ? files.find((file) => file.id === activeSession.contextFileId)
      : undefined;
  const contextPath = contextFile ? `/${contextFile.name}` : ROOT;

  const updateSession = (id: string, patch: (session: TerminalSession) => TerminalSession) =>
    setSessions((prev) => prev.map((session) => (session.id === id ? patch(session) : session)));

  const push = (
    id: string,
    role: Role,
    text: string,
    command = false,
    openFileId?: string,
  ) => {
    const message: ChatMessage = { id: nextId(), role, text, command, openFileId };
    updateSession(id, (session) => ({
      ...session,
      updatedAt: Date.now(),
      title:
        !session.title && role === 'user' && !command
          ? text.replace(/\s+/g, ' ').slice(0, 44)
          : session.title,
      messages: [...session.messages, message],
    }));
    return message.id;
  };

  const appendTo = (sessionId: string, messageId: string, piece: string) =>
    updateSession(sessionId, (session) => ({
      ...session,
      messages: session.messages.map((message) =>
        message.id === messageId ? { ...message, text: message.text + piece } : message,
      ),
    }));

  const dropMessage = (sessionId: string, messageId: string) =>
    updateSession(sessionId, (session) => ({
      ...session,
      messages: session.messages.filter((message) => message.id !== messageId),
    }));

  const ensureModel = async (
    key: AiModelKey = ai.modelKey,
    sessionId = activeIdRef.current,
  ) => {
    if (!webGpuAvailable()) {
      push(sessionId, 'error', t('terminal.aiNoWebGpu'));
      return false;
    }
    try {
      await loadAiModel(key);
      return true;
    } catch (error) {
      push(sessionId, 'error', error instanceof Error ? error.message : String(error));
      return false;
    }
  };

  const buildSystem = (session: TerminalSession): AiMessage => {
    const lines = [
      'You are a concise assistant in the Yuga workspace.',
      'Answer in short, readable prose; code goes in triple backticks.',
    ];
    const file =
      !session.noContext && session.contextFileId
        ? filesRef.current.find((row) => row.id === session.contextFileId)
        : undefined;
    let actions: string[] = [];
    if (session.noContext) {
      lines.push(
        'File context is switched off. Do not assume anything about workspace files or their contents.',
      );
      actions = workspaceActionHelp(false, true);
    } else if (file) {
      const text = fileText(file).slice(0, 6000);
      lines.push(
        `The user is working in ${file.name} (${appById(file.app)?.name ?? file.app}).`,
        'Treat this single file as the whole context. Do not mention other workspace files.',
      );
      if (file.app === 'code') {
        lines.push(
          'When the user asks you to change this file, reply with the complete updated file in one ``` block so it can be applied directly.',
        );
      }
      actions = [
        ...new Set([
          ...(appActionHelp(file.app) ?? []),
          ...workspaceActionHelp(true),
        ]),
      ];
      lines.push(...fileChatSummary(file));
      /* Code answers need the file itself; documents are described by their
         ids and fields instead, which keeps Qwen's 4096-token window intact. */
      if (file.app === 'code') lines.push('```', text.slice(0, 3000), '```');
    } else if (session.contextFileId) {
      lines.push('File context: none.');
      actions = workspaceActionHelp();
    } else {
      const names = filesRef.current
        .map((file) => file.name)
        .slice(0, 60)
        .join(', ');
      lines.push(`Workspace files: ${names || '(none)'}.`);
      actions = workspaceActionHelp();
    }
    if (actions.length) {
      lines.push(
        'You can change the open file and the workspace directly with actions. Answer in one short sentence, then put every action on its own line at the very end, using exactly this syntax:',
        '[[set-theme palette="Ink"]]',
        'Use double quotes. An action is always a line starting with [[ and ending with ]]. Never wrap actions in JSON or in a code block.',
        'Supported actions:',
        ...actions.map((line) => `- ${line}`),
        'Only use the actions listed here. If the user only asks a question or chats, do not emit an action.',
        ...(autoActionsRef.current
          ? [
              'Actions run automatically. Build complex results from several actions in one answer; they are applied from top to bottom, so later actions can use what earlier ones created.',
            ]
          : []),
        'Use only the exact element ids listed in the file state. Never invent an id.',
        'Do not describe or reason about position, size, color or other styling unless the user asks for it.',
      );
    }
    /* Qwen3-4B has a 4096-token window; keep the prompt well below it. */
    let content = lines.join('\n');
    if (content.length > 8000) content = `${content.slice(0, 8000)}\n[context shortened]`;
    return { role: 'system', content };
  };

  const askAi = async (prompt: string) => {
    const sessionId = activeIdRef.current;
    if (busyRef.current) {
      push(sessionId, 'system', t('terminal.aiBusy'));
      return;
    }
    push(sessionId, 'user', prompt);
    setBusy(true);
    const session = sessionsRef.current.find((row) => row.id === sessionId);
    const system = buildSystem(session ?? newSession());
    const user: AiMessage = { role: 'user', content: prompt };
    const targetId = push(sessionId, 'ai', '');
    setStreamingId(targetId);
    try {
      if (!(await ensureModel(ai.modelKey, sessionId))) {
        dropMessage(sessionId, targetId);
        setStreamingId(null);
        return;
      }
      /* Without context the chat is single-turn, so earlier turns about a
         file cannot leak back into the prompt. Action lines are dropped from
         the history the model sees, otherwise it copies old actions. */
      const previousSession = sessionsRef.current.find((row) => row.id === sessionId);
      const previous = previousSession?.noContext ? [] : (previousSession?.conversation ?? []);
      const history = previous.slice(-3).map((message) => ({
        ...message,
        content: splitActions(message.content).text.slice(0, 800),
      }));
      const answer = await streamAi([system, ...history, user], {
        onToken: (piece) => appendTo(sessionId, targetId, piece),
      });
      /* Recover a clear map request when the small model forgot the action. */
      const contextSession = sessionsRef.current.find((item) => item.id === sessionId);
      const contextFile =
        contextSession && !contextSession.noContext
          ? filesRef.current.find((row) => row.id === contextSession.contextFileId)
          : undefined;
      const fallback = contextFile
        ? (fallbackActionForPrompt(answer, prompt, contextFile) ??
          fallbackRemoveActionForPrompt(answer, prompt, contextFile))
        : null;
      const finalAnswer = fallback ? `${answer}\n${fallback}` : answer;
      if (fallback) appendTo(sessionId, targetId, `\n${fallback}`);
      updateSession(sessionId, (current) => ({
        ...current,
        conversation: [
          ...current.conversation.slice(-6),
          user,
          { role: 'assistant', content: finalAnswer },
        ],
      }));
      if (!answer.trim()) appendTo(sessionId, targetId, t('terminal.aiEmpty'));
      /* Auto actions: run every action of this answer, in the order given. */
      if (autoActionsRef.current) {
        const queued = splitActions(finalAnswer).actions;
        if (queued.length) {
          let applied = 0;
          for (const action of queued) {
            const result = await applyAiAction(contextFile?.id ?? null, action);
            if (result) applied += 1;
          }
          push(
            sessionId,
            'system',
            applied
              ? t('terminal.autoActionsDone', { count: String(applied) })
              : t('terminal.autoActionsNone'),
          );
        }
      }
    } catch (error) {
      dropMessage(sessionId, targetId);
      push(sessionId, 'error', error instanceof Error ? error.message : String(error));
    } finally {
      setStreamingId(null);
      setBusy(false);
      if (!selectedText()) inputRef.current?.focus();
    }
  };

  const findFile = (arg: string) => {
    if (!arg) return undefined;
    const index = Number(arg);
    if (Number.isInteger(index)) return filesRef.current[index - 1];
    const needle = arg.toLowerCase();
    return filesRef.current.find((file) => file.name.toLowerCase().includes(needle));
  };

  const useRoot = (sessionId: string) => {
    updateSession(sessionId, (session) => ({
      ...session,
      contextFileId: null,
      updatedAt: Date.now(),
    }));
    push(sessionId, 'system', t('terminal.contextRoot'));
  };

  const useFile = (sessionId: string, file: WorkspaceFile) => {
    /* The handover can arrive before the file list finished loading; keep the
       file in memory so the prompt already knows its actions. */
    if (!filesRef.current.some((row) => row.id === file.id)) {
      filesRef.current = [...filesRef.current, file];
      setFiles(filesRef.current);
    }
    updateSession(sessionId, (session) => ({
      ...session,
      contextFileId: file.id,
      updatedAt: Date.now(),
    }));
    push(sessionId, 'system', t('terminal.contextFile', { name: file.name }));
  };

  /* Opening a file must not replace the terminal tab. Inside the desk the
     iframe asks its parent for a new tab; on the bare route it navigates. */
  const openWorkspacePath = (path: string, title?: string) => {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'yuga:open-tab', path, title },
        window.location.origin,
      );
      return;
    }
    navigate(path);
  };

  /** A handed-over file always starts a new chat session with its context. */
  const applyFileHandover = (file: WorkspaceFile | undefined, requested: string) => {
    if (!file) {
      push(activeIdRef.current, 'error', t('terminal.fileNotFound', { arg: requested }));
      return;
    }
    if (!filesRef.current.some((row) => row.id === file.id)) {
      filesRef.current = [...filesRef.current, file];
      setFiles(filesRef.current);
    }
    const session: TerminalSession = {
      ...newSession(),
      title: file.name,
      contextFileId: file.id,
    };
    setSessions((prev) => [session, ...prev]);
    setActiveId(session.id);
    push(session.id, 'system', t('terminal.contextFile', { name: file.name }));
  };

  /* The Code editor hands over a file: `/terminal?file=<id>` opens a fresh
     chat with that file as the only context. Each handover is its own
     session, so the previous chat stays untouched in the session list. */
  useEffect(() => {
    const requested = searchParams.get('file');
    const ticket = searchParams.get('session');
    if (!requested || appliedContext.current === `${requested}|${ticket ?? ''}`) return;
    let cancelled = false;
    void listFiles().then((rows) => {
      /* StrictMode runs mount effects twice: mark the id only once the
         promise survived, otherwise the second pass would be skipped. */
      if (cancelled) return;
      appliedContext.current = `${requested}|${ticket ?? ''}`;
      const file = rows.find((row) => row.id === requested);
      applyFileHandover(file, requested);
      const next = new URLSearchParams(searchParams);
      next.delete('file');
      next.delete('session');
      setSearchParams(next, { replace: true });
    });
    return () => {
      cancelled = true;
    };
    // The query is applied once per file id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setSearchParams]);

  const exec = async (sessionId: string, raw: string) => {
    const [name, ...rest] = raw.split(/\s+/).filter(Boolean);
    const arg = rest.join(' ');
    const cmd = (name ?? '').toLowerCase();

    if (!cmd) {
      push(sessionId, 'system', t('terminal.helpTitle'));
      return;
    }
    if (cmd === 'help') {
      push(
        sessionId,
        'system',
        [
          t('terminal.helpTitle'),
          t('terminal.helpLs'),
          t('terminal.helpOpen'),
          t('terminal.helpCat'),
          t('terminal.helpGrep'),
          t('terminal.helpReplace'),
          t('terminal.helpInspect'),
          t('terminal.helpCd'),
          t('terminal.helpNew'),
          t('terminal.helpFiles'),
          t('terminal.helpViews'),
          t('terminal.helpClear'),
          t('terminal.helpModel'),
          t('terminal.helpLoad'),
          t('terminal.helpStop'),
          t('terminal.helpReset'),
          t('terminal.helpMisc'),
          '',
          t('terminal.helpChat'),
        ].join('\n'),
        true,
      );
      return;
    }
    if (cmd === 'clear') {
      updateSession(sessionId, (session) => ({ ...session, messages: [], conversation: [] }));
      return;
    }
    if (cmd === 'cd') {
      if (!arg || arg === '/' || arg === '..' || arg === '~' || arg === ROOT) {
        useRoot(sessionId);
        return;
      }
      const file = findFile(arg);
      if (!file) {
        push(sessionId, 'error', t('terminal.fileNotFound', { arg }));
        return;
      }
      useFile(sessionId, file);
      return;
    }
    if (cmd === 'date') {
      push(sessionId, 'system', new Date().toLocaleString(language === 'de' ? 'de-DE' : 'en-US'), true);
      return;
    }
    if (cmd === 'echo') {
      push(sessionId, 'system', arg, true);
      return;
    }
    if (cmd === 'files') {
      openWorkspacePath('/', t('terminal.filesLabel'));
      return;
    }
    const view = WORKSPACE_VIEWS[cmd as keyof typeof WORKSPACE_VIEWS];
    if (view) {
      openWorkspacePath(view.path, t(view.title));
      return;
    }
    if (cmd === 'ls') {
      /* /pwd output leads the listing, so /ls says where it looks. */
      const session = sessionsRef.current.find((row) => row.id === sessionId);
      const context = session?.contextFileId
        ? filesRef.current.find((row) => row.id === session.contextFileId)
        : undefined;
      const head = context ? `/${context.name}` : ROOT;
      if (!filesRef.current.length) {
        push(sessionId, 'system', `${head}\n${t('terminal.noFiles')}`, true);
        return;
      }
      push(
        sessionId,
        'system',
        `${head}\n${filesRef.current
          .map(
            (file, index) =>
              `${String(index + 1).padStart(2, ' ')}  ${fileTypeName(file).padEnd(9, ' ')}  ${file.name}  ${formatDate(file.updatedAt)}`,
          )
          .join('\n')}`,
        true,
      );
      return;
    }
    if (cmd === 'grep') {
      const needle = arg.trim();
      const session = sessionsRef.current.find((row) => row.id === sessionId);
      /* Inside a file, /grep only looks at that file. At the root it searches all. */
      const scoped = session?.contextFileId
        ? filesRef.current.find((row) => row.id === session.contextFileId)
        : undefined;
      const scope = scoped ? [scoped] : filesRef.current;
      if (!needle) {
        push(
          sessionId,
          'system',
          scoped ? `Usage: /grep <text>  (in /${scoped.name})` : 'Usage: /grep <text>',
          true,
        );
        return;
      }
      if (scoped && typeof (scoped.data as { content?: unknown } | null)?.content !== 'string') {
        push(sessionId, 'system', `/${scoped.name} has no text to search.`, true);
        return;
      }
      const lower = needle.toLowerCase();
      const hits: string[] = [];
      for (const file of scope) {
        const data = file.data as { content?: unknown } | null;
        const text =
          typeof data?.content === 'string' ? data.content : JSON.stringify(file.data ?? '');
        text.split('\n').forEach((line, index) => {
          if (hits.length >= 300) return;
          if (line.toLowerCase().includes(lower)) {
            hits.push(`${file.name}:${index + 1}: ${line.trim().slice(0, 160)}`);
          }
        });
      }
      const where = scoped ? `/${scoped.name}` : `${scope.length} files`;
      push(
        sessionId,
        'system',
        hits.length
          ? `${hits.join('\n')}\n— ${hits.length} matches in ${where}`
          : `No matches for "${needle}" in ${where}.`,
        true,
      );
      return;
    }
    if (cmd === 'replace') {
      /* Accepts `/replace find => replace` or `/replace "find" "replace"`. */
      let find = '';
      let replacement = '';
      const quoted = arg.match(/^"([\s\S]*)"\s+"([\s\S]*)"$/);
      if (quoted) {
        find = quoted[1];
        replacement = quoted[2];
      } else if (arg.includes('=>')) {
        const index = arg.indexOf('=>');
        find = arg.slice(0, index).trim();
        replacement = arg.slice(index + 2).trim();
      } else {
        const index = arg.indexOf(' ');
        find = index < 0 ? arg.trim() : arg.slice(0, index).trim();
        replacement = index < 0 ? '' : arg.slice(index + 1).trim();
      }
      if (!find) {
        push(sessionId, 'system', 'Usage: /replace find => replace', true);
        return;
      }
      const changed: string[] = [];
      let total = 0;
      for (const file of filesRef.current) {
        if (file.app !== 'code') continue;
        const content = normalizeCodeDoc(file.data as Partial<import('../code/model').CodeDoc> | null).content;
        if (!content.includes(find)) continue;
        const count = content.split(find).length - 1;
        const nextContent = content.split(find).join(replacement);
        if (await applyCodeEdit(file.id, nextContent)) {
          total += count;
          changed.push(`${file.name} (${count})`);
        }
      }
      const rows = await listFiles('code');
      filesRef.current = rows;
      setFiles(rows);
      push(
        sessionId,
        'system',
        total
          ? `${total} replacement${total === 1 ? '' : 's'} in ${changed.join(', ')}`
          : `No matches for "${find}".`,
        true,
      );
      return;
    }
    if (cmd === 'open') {
      const file = findFile(arg);
      if (!file) {
        push(sessionId, 'error', t('terminal.fileNotFound', { arg: arg || '—' }));
        return;
      }
      const path = filePath(file);
      if (!path) {
        push(sessionId, 'error', t('terminal.noEditor', { name: file.name }));
        return;
      }
      openWorkspacePath(path, file.name);
      return;
    }
    if (cmd === 'cat') {
      const file = findFile(arg);
      if (!file) {
        push(sessionId, 'error', t('terminal.fileNotFound', { arg: arg || '—' }));
        return;
      }
      const json = JSON.stringify(file.data, null, 2);
      const limit = 2400;
      push(
        sessionId,
        'system',
        `${file.name} · ${appById(file.app)?.name ?? file.app}\n\n${json.slice(0, limit)}${
          json.length > limit ? `\n… ${t('terminal.truncated', { count: json.length - limit })}` : ''
        }`,
        true,
      );
      return;
    }
    if (cmd === 'inspect' || cmd === 'i') {
      const session = sessionsRef.current.find((row) => row.id === sessionId);
      const file = arg
        ? findFile(arg)
        : session?.contextFileId
          ? filesRef.current.find((row) => row.id === session.contextFileId)
          : undefined;
      if (!file) {
        push(sessionId, 'error', t('terminal.fileNotFound', { arg: arg || '—' }));
        return;
      }
      const json = JSON.stringify(file.data ?? null, null, 2);
      push(
        sessionId,
        'system',
        `${file.name} · ${appById(file.app)?.name ?? file.app}\n\n${json}`,
        true,
        file.id,
      );
      return;
    }
    if (cmd === 'new') {
      const creator = CREATORS[arg.toLowerCase()];
      if (!creator) {
        push(sessionId, 'error', t('terminal.chooseType'));
        return;
      }
      const created = await creator();
      push(sessionId, 'system', t('terminal.created', { name: created.name }));
      if (created.path) openWorkspacePath(created.path, created.name);
      return;
    }
    if (cmd === 'model') {
      if (!arg) {
        push(
          sessionId,
          'system',
          [
            t('terminal.aiModelList'),
            ...AI_MODELS.map(
              (model) =>
                `${model.key === ai.modelKey ? '*' : ' '} ${model.key.padEnd(20)} ${model.size.padEnd(8)} ${model.note}`,
            ),
            t('terminal.aiModelHint'),
          ].join('\n'),
          true,
        );
        return;
      }
      const key = MODEL_ALIASES[arg.toLowerCase()];
      if (!key) {
        push(sessionId, 'error', t('terminal.aiModelUnknown', { name: arg }));
        return;
      }
      selectAiModel(key, false);
      push(sessionId, 'system', t('terminal.aiModelSet', { name: aiModel(key).label }));
      void ensureModel(key);
      return;
    }
    if (cmd === 'load') {
      void ensureModel();
      return;
    }
    if (cmd === 'stop') {
      stopAi();
      push(sessionId, 'system', t('terminal.aiStopped'));
      return;
    }
    if (cmd === 'reset') {
      updateSession(sessionId, (session) => ({ ...session, conversation: [] }));
      push(sessionId, 'system', t('terminal.aiReset'));
      return;
    }
    push(sessionId, 'error', t('terminal.unknown', { name: `/${name}` }));
  };

  const submit = (raw: string) => {
    const value = raw.trim();
    if (!value) return;
    const sessionId = activeIdRef.current;
    setInput('');
    setHistory((prev) => [...prev, value]);
    historyAt.current = null;
    if (value.startsWith('/')) {
      push(sessionId, 'user', value, true);
      void exec(sessionId, value.slice(1));
      return;
    }
    void askAi(value);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!busyRef.current) submit(input);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      setSessions((prev) =>
        prev.map((session) =>
          session.id === activeIdRef.current
            ? { ...session, messages: [], conversation: [] }
            : session,
        ),
      );
    }
  };

  /* Focusing the composer collapses a text selection, which silently broke
     Ctrl+C on chat messages; clicks on text must leave the selection alone. */
  const focusComposer = () => {
    if (selectedText()) return;
    inputRef.current?.focus();
  };

  const insertComposerText = (text: string) => {
    const el = inputRef.current;
    const current = el?.value ?? input;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? start;
    setInput(`${current.slice(0, start)}${text}${current.slice(end)}`);
    requestAnimationFrame(() => {
      el?.focus();
      const caret = start + text.length;
      el?.setSelectionRange(caret, caret);
    });
  };

  const applyToFile = async (file: WorkspaceFile, content: string) => {
    const ok = await applyCodeEdit(file.id, content);
    toast(ok ? t('terminal.applied', { name: file.name }) : t('terminal.applyFailed'));
  };

  const runAction = async (file: WorkspaceFile | undefined, action: AiAction) => {
    const result = await applyAiAction(file?.id ?? null, action);
    toast(
      result
        ? t('terminal.actionApplied', { action: describeAiAction(action) })
        : t('terminal.applyFailed'),
    );
  };

  const copyFromChat = async (text: string) => {
    if (!text) return;
    const ok = await copyText(text);
    toast(ok ? t('terminal.copied') : t('terminal.copyFailed'));
  };

  const pasteFromClipboard = async () => {
    const text = await readClipboard();
    if (text === null) {
      toast(t('terminal.pasteBlocked'));
      inputRef.current?.focus();
      return;
    }
    insertComposerText(text);
  };

  const selectAllChat = () => {
    const stream = bodyRef.current?.querySelector('.term-chat-stream');
    if (!stream) return;
    const range = document.createRange();
    range.selectNodeContents(stream);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const openChatMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    const target = event.target as Element;
    const messageText =
      target.closest('.term-msg')?.querySelector('.term-msg-text')?.textContent ?? '';
    setMenu({ x: event.clientX, y: event.clientY, text: selectedText() || messageText });
  };

  const stepHistory = (direction: -1 | 1) => {
    if (!history.length) return;
    const current = historyAt.current;
    const next =
      direction === -1
        ? current === null
          ? history.length - 1
          : Math.max(0, current - 1)
        : current === null
          ? null
          : current + 1;
    if (next === null || next >= history.length) {
      historyAt.current = null;
      setInput('');
      return;
    }
    historyAt.current = next;
    setInput(history[next]);
  };

  const startSession = () => {
    const session = newSession();
    setSessions((prev) => [...prev, session]);
    setActiveId(session.id);
    setInput('');
  };

  const selectSession = (id: string) => {
    setActiveId(id);
    setInput('');
    inputRef.current?.focus();
  };

  const togglePinned = (id: string) =>
    setSessions((prev) =>
      prev.map((session) =>
        session.id === id ? { ...session, pinned: !session.pinned } : session,
      ),
    );

  const removeSession = (id: string) => {
    setSessions((prev) => {
      const rest = prev.filter((session) => session.id !== id);
      if (!rest.length) {
        const session = newSession();
        setActiveId(session.id);
        return [session];
      }
      if (id === activeIdRef.current) setActiveId(rest[rest.length - 1].id);
      return rest;
    });
  };

  const toggleAutoActions = () => {
    const next = !autoActionsRef.current;
    autoActionsRef.current = next;
    setAutoActions(next);
    try {
      localStorage.setItem(AUTO_ACTIONS_KEY, next ? '1' : '0');
    } catch {
      /* storage may be blocked; the toggle still works for this visit */
    }
  };

  const toggleContext = (id: string) =>
    updateSession(id, (session) => ({
      ...session,
      noContext: !session.noContext,
      updatedAt: Date.now(),
    }));

  const orderedSessions = [...sessions].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt,
  );

  const loading = busy && ai.phase === 'loading';
  const streaming = streamingId
    ? messages.find((message) => message.id === streamingId)
    : undefined;

  const menuItems: ContextMenuItem[] = menu
    ? [
        {
          id: 'copy',
          label: t('terminal.copy'),
          hint: 'Ctrl+C',
          icon: <Copy size={13} />,
          disabled: !menu.text,
          onSelect: () => void copyFromChat(menu.text),
        },
        {
          id: 'paste',
          label: t('terminal.paste'),
          hint: 'Ctrl+V',
          icon: <ClipboardPaste size={13} />,
          onSelect: () => void pasteFromClipboard(),
        },
        {
          id: 'selectall',
          label: t('terminal.selectAll'),
          hint: 'Ctrl+A',
          icon: <TextSelect size={13} />,
          onSelect: selectAllChat,
        },
        {
          id: 'new',
          label: t('terminal.newChat'),
          icon: <Plus size={13} />,
          onSelect: startSession,
        },
        {
          id: 'clear',
          label: t('terminal.clear'),
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () =>
            setSessions((prev) =>
              prev.map((session) =>
                session.id === activeIdRef.current
                  ? { ...session, messages: [], conversation: [] }
                  : session,
              ),
            ),
        },
      ]
    : [];

  return (
    <main
      className="term-chat"
      onContextMenu={openChatMenu}
      onClick={(event) => {
        const target = event.target as Element;
        if (target.closest('button, a, input, textarea, .term-msg, pre, .ai-think')) return;
        focusComposer();
      }}
    >
      <header className="term-chat-head">
        <span className="term-workspace">
          <FolderOpen size={13} />
          <span className="mono term-workspace-path">{contextPath}</span>
          <span className="term-workspace-count">{files.length}</span>
        </span>
        <div className="term-chat-actions">
          <div className="term-ai-wrap" onClick={(event) => event.stopPropagation()}>
            <button
              className={`term-ai-btn ${ai.phase}`}
              onClick={() => setAiMenu((open) => !open)}
              title={t('terminal.aiButtonTitle')}
            >
              {ai.phase === 'loading' ? (
                <Loader2 size={12} className="spin" />
              ) : (
                <Sparkles size={12} />
              )}
              {currentModel.label}
            </button>
            {aiMenu && (
              <div className="popover term-ai-menu">
                <div className="term-ai-menu-head">
                  <Cpu size={12} /> {t('terminal.aiLocalTitle')}
                </div>
                {AI_MODELS.map((model) => (
                  <button
                    key={model.key}
                    className={`menu-item ${model.key === ai.modelKey ? 'active' : ''}`}
                    onClick={() => {
                      selectAiModel(model.key, false);
                      setAiMenu(false);
                      void ensureModel(model.key);
                    }}
                  >
                    <span className="grow">
                      {model.label}
                      <span className="term-ai-menu-size">{model.size}</span>
                    </span>
                    {model.key === ai.modelKey && <span className="term-ai-current">●</span>}
                  </button>
                ))}
                <div className="term-ai-menu-foot">
                  <span className={ai.phase}>{cachedModel ? t('terminal.aiCached') : ai.status}</span>
                </div>
              </div>
            )}
          </div>
          <button
            className="term-chat-icon"
            onClick={(event) => {
              event.stopPropagation();
              startSession();
            }}
            title={t('terminal.newChat')}
          >
            <Plus size={14} />
          </button>
          <button
            className={`term-chat-icon ${sessionsOpen ? 'on' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              setSessionsOpen((open) => !open);
            }}
            title={t('terminal.sessions')}
          >
            <History size={14} />
          </button>
          <button
            className="term-chat-icon"
            onClick={(event) => {
              event.stopPropagation();
              setSessions((prev) =>
                prev.map((session) =>
                  session.id === activeIdRef.current
                    ? { ...session, messages: [], conversation: [] }
                    : session,
                ),
              );
            }}
            title={t('terminal.clear')}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </header>

      <div className="term-chat-main">
        {sessionsOpen && (
          <aside className="term-sessions" onClick={(event) => event.stopPropagation()}>
            <div className="term-sessions-head">
              <span>{t('terminal.sessions')}</span>
              <button
                className="term-chat-icon"
                onClick={startSession}
                title={t('terminal.newChat')}
              >
                <Plus size={14} />
              </button>
              <button
                className="term-chat-icon"
                onClick={() => setSessionsOpen(false)}
                title={t('terminal.closeSessions')}
              >
                <X size={13} />
              </button>
            </div>
            <div className="term-sessions-list">
              {orderedSessions.map((session) => (
                <div
                  key={session.id}
                  className={`term-session ${session.id === activeId ? 'active' : ''} ${
                    session.pinned ? 'pinned' : ''
                  }`}
                >
                  <button
                    className="term-session-main"
                    onClick={() => selectSession(session.id)}
                    title={session.title || t('terminal.newChat')}
                  >
                    <span className="term-session-title">
                      {session.pinned && <Pin size={9} className="term-session-pinmark" />}
                      {session.title || t('terminal.newChat')}
                    </span>
                    <span className="term-session-meta mono">
                      {session.contextFileId
                        ? `/${files.find((file) => file.id === session.contextFileId)?.name ?? '?'}`
                        : ROOT}
                      {' · '}
                      {formatDate(session.updatedAt)}
                    </span>
                  </button>
                  <div className="term-session-actions">
                    <button
                      className={`term-session-icon ${session.pinned ? 'on' : ''}`}
                      onClick={() => togglePinned(session.id)}
                      title={session.pinned ? t('terminal.unpinSession') : t('terminal.pinSession')}
                    >
                      {session.pinned ? <PinOff size={11} /> : <Pin size={11} />}
                    </button>
                    <button
                      className="term-session-icon danger"
                      onClick={() => removeSession(session.id)}
                      title={t('terminal.deleteSession')}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        <div className="term-chat-col">
          <div className="term-chat-body" ref={bodyRef}>
            <div className="term-chat-stream">
              {messages.map((message) => {
                if (message.role === 'system') {
                  const openable = message.openFileId
                    ? filesRef.current.find((file) => file.id === message.openFileId)
                    : undefined;
                  return (
                    <Fragment key={message.id}>
                      <pre className="term-chat-output mono">{message.text}</pre>
                      {openable && (
                        <div className="term-inspect-actions">
                          <button
                            className="term-apply"
                            onClick={() => {
                              const path = filePath(openable);
                              if (path) openWorkspacePath(path, openable.name);
                            }}
                          >
                            <FileCode2 size={11} />
                            {t('terminal.openInEditor')}
                          </button>
                        </div>
                      )}
                    </Fragment>
                  );
                }
                if (message.role === 'error') {
                  return (
                    <div key={message.id} className="term-chat-error">
                      {message.text}
                    </div>
                  );
                }
                const isUser = message.role === 'user';
                const parsed = isUser ? { text: message.text, actions: [] as AiAction[] } : splitActions(message.text);
                const done = message.id !== streamingId;
                const applyCode =
                  !isUser && done && contextFile?.app === 'code'
                    ? extractAnswerCode(parsed.text)
                    : null;
                /* With auto actions the answer already changed the file, so no
                   chips are shown and nothing can be applied twice. */
                const actions = !isUser && done && !autoActions ? parsed.actions : [];
                return (
                  <div key={message.id} className={`term-msg ${isUser ? 'user' : 'ai'}`}>
                    <span className="term-msg-avatar" aria-hidden>
                      {isUser ? <ArrowUp size={13} /> : <Sparkles size={13} />}
                    </span>
                    <div className="term-msg-body">
                      <span className="term-msg-role">
                        {isUser ? t('terminal.youLabel') : currentModel.label}
                      </span>
                      <div className={`term-msg-text ${message.command ? 'mono' : ''}`}>
                        {isUser ? message.text : <AiText text={parsed.text} streaming={message.id === streamingId} />}
                        {message.id === streamingId && <span className="term-caret" />}
                      </div>
                      {applyCode && contextFile && (
                        <button
                          className="term-apply"
                          onClick={() => void applyToFile(contextFile, applyCode)}
                          title={t('terminal.applyToFile', { name: contextFile.name })}
                        >
                          <FileCode2 size={11} />
                          {t('terminal.applyToFile', { name: contextFile.name })}
                        </button>
                      )}
                      {actions.map((action, index) => (
                        <button
                          key={`${action.type}-${index}`}
                          className="term-apply term-action"
                          onClick={() => void runAction(contextFile, action)}
                        >
                          <Sparkles size={11} />
                          {describeAiAction(action)}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {loading && (
                <div className="term-loading mono">
                  <Loader2 size={12} className="spin" />
                  {ai.status}
                  <span className="term-loading-pct">{Math.round(ai.progress * 100)}%</span>
                </div>
              )}
              {busy && !loading && !streaming && (
                <div className="term-typing" aria-label="Thinking">
                  <i /> <i /> <i />
                </div>
              )}
            </div>
          </div>

          <div className="term-composer-wrap">
            <div className="term-composer-top">
              <button
                className={`term-path-chip term-auto-chip ${autoActions ? 'on' : ''}`}
                onClick={toggleAutoActions}
                title={t(autoActions ? 'terminal.autoActionsOn' : 'terminal.autoActionsOff')}
                aria-pressed={autoActions}
              >
                <Sparkles size={11} />
                <span>{t('terminal.autoActions')}</span>
              </button>
              <button
                className={`term-path-chip ${activeSession.noContext ? 'off' : ''}`}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleContext(activeSession.id);
                }}
                title={t('terminal.contextToggleTitle')}
                aria-pressed={activeSession.noContext}
              >
                {activeSession.noContext ? <EyeOff size={11} /> : <FolderOpen size={11} />}
                <span className="mono">
                  {activeSession.noContext ? t('terminal.noContext') : contextPath}
                </span>
                {activeSession.noContext ? <Eye size={11} /> : <EyeOff size={11} />}
              </button>
            </div>
            <div className="term-composer">
              <textarea
                ref={inputRef}
                className="term-composer-input"
                value={input}
                rows={1}
                spellCheck={false}
                autoComplete="off"
                placeholder={t('terminal.composerPlaceholder')}
                aria-label={t('terminal.commandAria')}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <div className="term-history">
                <button
                  className="term-history-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    stepHistory(-1);
                  }}
                  disabled={!history.length}
                  title={t('terminal.historyPrev')}
                >
                  <ChevronUp size={12} />
                </button>
                <button
                  className="term-history-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    stepHistory(1);
                  }}
                  disabled={!history.length}
                  title={t('terminal.historyNext')}
                >
                  <ChevronDown size={12} />
                </button>
              </div>
              {busy ? (
                <button className="term-send stop" onClick={stopAi} title={t('terminal.aiStop')}>
                  <Square size={13} />
                </button>
              ) : (
                <button
                  className="term-send"
                  onClick={() => submit(input)}
                  disabled={!input.trim()}
                  title={t('terminal.send')}
                >
                  <Send size={13} />
                </button>
              )}
            </div>
            <div className="term-composer-hint mono">{t('terminal.composerHint')}</div>
          </div>
        </div>
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />}
    </main>
  );
}
