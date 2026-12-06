import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderOpen, Trash2 } from 'lucide-react';
import { appById } from '../lib/apps';
import { filePath } from '../lib/fileRoutes';
import { listFiles, type WorkspaceFile } from '../lib/storage';
import { formatDate } from '../lib/utils';
import { createDocFile } from '../docs/model';
import { createStageFile } from '../stage/model';
import { createMathFile } from '../math/model';
import { createPicsFile } from '../pics/model';
import { createVectorFile } from '../vector/model';
import { useI18n } from '../lib/i18n';

type Line = { text: string; tone?: 'cmd' | 'dim' | 'err' };

const CREATORS: Record<string, () => Promise<WorkspaceFile>> = {
  text: () => createDocFile('page'),
  canvas: () => createDocFile('canvas'),
  stage: () => createStageFile(),
  math: () => createMathFile(),
  pics: () => createPicsFile(),
  vector: () => createVectorFile(),
};

/**
 * Small workspace shell: lists and opens local files, creates new documents
 * and keeps a scrollback with command history. Everything runs client-side.
 */
export function TerminalPage() {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [lines, setLines] = useState<Line[]>(() => [
    { text: t('terminal.welcome'), tone: 'dim' },
    { text: t('terminal.welcomeHint'), tone: 'dim' },
  ]);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef<WorkspaceFile[]>([]);
  const historyAt = useRef<number | null>(null);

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

  useEffect(() => {
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  }, [lines]);

  const add = (...next: Line[]) => setLines((prev) => [...prev, ...next]);

  const findFile = (arg: string) => {
    if (!arg) return undefined;
    const index = Number(arg);
    if (Number.isInteger(index)) return filesRef.current[index - 1];
    const needle = arg.toLowerCase();
    return filesRef.current.find((file) => file.name.toLowerCase().includes(needle));
  };

  const run = async (raw: string) => {
    const command = raw.trim();
    if (!command) return;
    setHistory((prev) => [...prev, command]);
    historyAt.current = null;
    add({ text: `yuga@workspace:~$ ${command}`, tone: 'cmd' });
    const [name, ...rest] = command.split(/\s+/);
    const arg = rest.join(' ');
    const cmd = name.toLowerCase();

    if (cmd === 'help') {
      add(
        ...[
          t('terminal.helpTitle'),
          t('terminal.helpLs'),
          t('terminal.helpOpen'),
          t('terminal.helpCat'),
          t('terminal.helpNew'),
          t('terminal.helpFiles'),
          t('terminal.helpClear'),
          t('terminal.helpMisc'),
        ].map((text) => ({ text })),
      );
      return;
    }
    if (cmd === 'clear') {
      setLines([]);
      return;
    }
    if (cmd === 'pwd') {
      add({ text: '/workspace' });
      return;
    }
    if (cmd === 'whoami') {
      add({ text: 'yuga' });
      return;
    }
    if (cmd === 'date') {
      add({
        text: new Date().toLocaleString(language === 'de' ? 'de-DE' : 'en-US'),
      });
      return;
    }
    if (cmd === 'echo') {
      add({ text: arg });
      return;
    }
    if (cmd === 'files') {
      navigate('/');
      return;
    }
    if (cmd === 'ls') {
      if (!filesRef.current.length) {
        add({ text: t('terminal.noFiles'), tone: 'dim' });
        return;
      }
      add(
        ...filesRef.current.map((file, index) => ({
          text: `${String(index + 1).padStart(2, ' ')}  ${(appById(file.app)?.name ?? file.app).padEnd(7, ' ')}  ${file.name}  ${formatDate(file.updatedAt)}`,
        })),
      );
      return;
    }
    if (cmd === 'open') {
      const file = findFile(arg);
      if (!file) {
        add({ text: t('terminal.fileNotFound', { arg: arg || '—' }), tone: 'err' });
        return;
      }
      const path = filePath(file);
      if (!path) {
        add({ text: t('terminal.noEditor', { name: file.name }), tone: 'err' });
        return;
      }
      navigate(path);
      return;
    }
    if (cmd === 'cat') {
      const file = findFile(arg);
      if (!file) {
        add({ text: t('terminal.fileNotFound', { arg: arg || '—' }), tone: 'err' });
        return;
      }
      const json = JSON.stringify(file.data, null, 2);
      const limit = 2400;
      add(
        { text: `${file.name} · ${appById(file.app)?.name ?? file.app}` },
        { text: json.slice(0, limit) },
        ...(json.length > limit
          ? [{ text: t('terminal.truncated', { count: json.length - limit }), tone: 'dim' as const }]
          : []),
      );
      return;
    }
    if (cmd === 'new') {
      const kind = arg.toLowerCase();
      const creator = CREATORS[kind];
      if (!creator) {
        add({ text: t('terminal.chooseType'), tone: 'err' });
        return;
      }
      const file = await creator();
      add({ text: t('terminal.created', { name: file.name }) });
      const path = filePath(file);
      if (path) navigate(path);
      return;
    }
    add({ text: t('terminal.unknown', { name }), tone: 'err' });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const value = input;
      setInput('');
      void run(value);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      setLines([]);
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (!history.length) return;
      event.preventDefault();
      const current = historyAt.current;
      const next =
        event.key === 'ArrowUp'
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
    }
  };

  return (
    <main className="term-page" onClick={() => inputRef.current?.focus()}>
      <header className="term-head">
        <span className="term-dots" aria-hidden="true">
          <i /> <i /> <i />
        </span>
        <span className="term-title">Terminal</span>
        <span className="term-meta mono">
          {t('terminal.filesCount', { count: files.length })}
        </span>
        <span className="term-head-actions">
          <button className="term-action" onClick={() => navigate('/')} title={t('terminal.filesLabel')}>
            <FolderOpen size={13} />
          </button>
          <button className="term-action" onClick={() => setLines([])} title={t('terminal.clear')}>
            <Trash2 size={13} />
          </button>
        </span>
      </header>
      <div className="term-input-row">
        <span className="term-prompt">yuga@workspace:~$</span>
        <input
          ref={inputRef}
          className="term-input"
          value={input}
          spellCheck={false}
          autoComplete="off"
          aria-label={t('terminal.commandAria')}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="term-body" ref={bodyRef}>
        {lines.map((line, index) => (
          <div key={`${index}-${line.text.slice(0, 12)}`} className={`term-line ${line.tone ?? ''}`}>
            {line.text}
          </div>
        ))}
      </div>
    </main>
  );
}
