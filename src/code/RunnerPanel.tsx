import { useEffect, useRef, useState } from 'react';
import { Loader2, Play, Trash2, X } from 'lucide-react';
import {
  buildCssDocument,
  buildJsDocument,
  runPython,
  runnerKind,
  transformTypeScript,
  type RunLog,
} from './runner';

interface RunnerPanelProps {
  fileName: string;
  languageLabel: string;
  languageId: string;
  getContent: () => string;
  runNonce: number;
  onClose: () => void;
}

const RUNNABLE = new Set(['js', 'ts', 'html', 'css', 'python']);

export function RunnerPanel({
  fileName,
  languageLabel,
  languageId,
  getContent,
  runNonce,
  onClose,
}: RunnerPanelProps) {
  const kind = runnerKind(languageId);
  const [logs, setLogs] = useState<RunLog[]>([]);
  const [preview, setPreview] = useState<{ doc: string; key: number; visible: boolean } | null>(null);
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState(false);
  const [status, setStatus] = useState('Ready');
  const frameRef = useRef<HTMLIFrameElement>(null);
  const runIdRef = useRef('');
  const handledNonce = useRef(0);
  const identity = useRef(`${fileName}|${languageId}`);
  const outputRef = useRef<HTMLDivElement>(null);
  const push = (entry: RunLog) =>
    setLogs((current) => [...current.slice(-400), entry]);

  useEffect(() => {
    const node = outputRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [logs]);

  /* Console output from the sandboxed JS iframe. */
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        | { yugaRun?: boolean; runId?: string; level?: RunLog['level']; text?: string }
        | null;
      if (!data?.yugaRun || data.runId !== runIdRef.current) return;
      if (frameRef.current && event.source !== frameRef.current.contentWindow) return;
      push({ level: data.level ?? 'log', text: String(data.text ?? '') });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const run = async () => {
    if (!RUNNABLE.has(kind)) return;
    setLogs([]);
    setPreview(null);
    setRan(true);
    setRunning(true);
    setStatus('Running …');
    const code = getContent();
    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    runIdRef.current = runId;

    try {
      if (kind === 'html') {
        setPreview((current) => ({ doc: code, key: (current?.key ?? 0) + 1, visible: true }));
        setStatus('Preview');
        return;
      }
      if (kind === 'css') {
        setPreview((current) => ({
          doc: buildCssDocument(code),
          key: (current?.key ?? 0) + 1,
          visible: true,
        }));
        setStatus('Preview');
        return;
      }
      if (kind === 'python') {
        await runPython(code, { push, onStatus: setStatus });
        return;
      }
      let js = code;
      if (kind === 'ts') {
        setStatus('Compiling TypeScript …');
        js = await transformTypeScript(code, fileName);
      }
      setPreview((current) => ({
        doc: buildJsDocument(js, runId),
        key: (current?.key ?? 0) + 1,
        visible: false,
      }));
      setStatus('Ran in sandbox');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      push({ level: 'error', text: message });
      setStatus('Failed');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (runNonce === 0 || runNonce === handledNonce.current) return;
    handledNonce.current = runNonce;
    if (RUNNABLE.has(kind)) void run();
    // Only the external run button should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runNonce]);

  useEffect(() => {
    const next = `${fileName}|${languageId}`;
    if (identity.current === next) return;
    identity.current = next;
    setLogs([]);
    setPreview(null);
    setRan(false);
    setStatus('Ready');
    // New file or language: the previous output no longer belongs here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileName, languageId]);

  return (
    <section className="code-runner">
      <header className="code-runner-head">
        <button className="btn primary sm" onClick={() => void run()} disabled={!RUNNABLE.has(kind) || running}>
          {running ? <Loader2 size={12} className="spin" /> : <Play size={12} />} Run
        </button>
        <span className="code-runner-lang mono">{languageLabel}</span>
        <span className={`code-runner-status ${running ? 'busy' : ''}`}>{status}</span>
        <span className="code-runner-actions">
          <button className="iconbtn" onClick={() => setLogs([])} title="Clear output">
            <Trash2 size={12} />
          </button>
          <button className="iconbtn" onClick={onClose} title="Close runner">
            <X size={12} />
          </button>
        </span>
      </header>

      {!RUNNABLE.has(kind) ? (
        <div className="code-runner-empty">
          <p>
            No runner for <strong>{languageLabel}</strong> yet. Python, JavaScript, TypeScript, HTML
            and CSS run in the browser.
          </p>
        </div>
      ) : (
        <>
          {!preview?.visible && (
            <div className="code-runner-out mono" ref={outputRef}>
              {logs.length === 0 ? (
                <p className="code-runner-hint">
                  {ran ? 'No console output.' : <>Run <span>{fileName}</span> to see console output here.</>}
                  {kind === 'python' && ' input() asks for a value in a dialog.'}
                </p>
              ) : (
                logs.map((entry, index) => (
                  <div key={index} className={`code-runner-line ${entry.level}`}>
                    {entry.level === 'error' ? '✕ ' : entry.level === 'warn' ? '! ' : ''}
                    {entry.text}
                  </div>
                ))
              )}
            </div>
          )}
          {preview && (
            <iframe
              key={preview.key}
              ref={frameRef}
              className={`code-runner-preview ${preview.visible ? '' : 'sandboxed'}`}
              title="Preview"
              sandbox="allow-scripts allow-forms allow-modals"
              srcDoc={preview.doc}
            />
          )}
        </>
      )}
    </section>
  );
}
