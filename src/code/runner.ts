/**
 * Browser runners for the Code app.
 *
 * JavaScript and TypeScript execute in a sandboxed iframe (no same-origin
 * access), HTML/CSS render in a preview iframe, and Python uses Pyodide from
 * a CDN. Nothing leaves the machine and no project files are touched.
 */

export type RunnerKind = 'js' | 'ts' | 'html' | 'css' | 'python' | 'none';

export interface RunLog {
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
}

export function runnerKind(languageId: string): RunnerKind {
  switch (languageId) {
    case 'javascript':
      return 'js';
    case 'typescript':
      return 'ts';
    case 'html':
      return 'html';
    case 'css':
      return 'css';
    case 'python':
      return 'python';
    default:
      return 'none';
  }
}

/** JavaScript sandbox: console + errors are relayed to the editor. */
export function buildJsDocument(code: string, runId: string): string {
  const safeCode = JSON.stringify(code).replace(/<\/script/gi, '<\\/script');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 12px; background: #0d0d0d; color: #e6e6e6;
    font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; }
</style>
</head>
<body>
<script>
  var runId = ${JSON.stringify(runId)};
  var send = function (level, text) {
    try { parent.postMessage({ yugaRun: true, runId: runId, level: level, text: text }, '*'); } catch (e) {}
  };
  var format = function (value) {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.stack || String(value);
    try { return JSON.stringify(value); } catch (e) { return String(value); }
  };
  ['log', 'info', 'warn', 'error'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      var args = Array.prototype.slice.call(arguments);
      send(level, args.map(format).join(' '));
      if (original) original.apply(console, args);
    };
  });
  window.onerror = function (message, source, line, column, error) {
    send('error', error && error.stack ? error.stack : message + ' (line ' + line + ')');
    return true;
  };
  window.addEventListener('unhandledrejection', function (event) {
    send('error', 'Unhandled promise rejection: ' + format(event.reason));
  });
  var code = ${safeCode};
  try {
    (0, eval)(code);
  } catch (error) {
    send('error', format(error));
  }
</script>
</body>
</html>`;
}

/** CSS preview with neutral demo markup, so rules have something to style. */
export function buildCssDocument(css: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>body { margin: 0; background: #fff; }</style>
<style>${css}</style>
</head>
<body>
  <main class="preview">
    <h1>Heading</h1>
    <h2>Subheading</h2>
    <p>Preview text for the stylesheet. <a href="#">A link</a>, <strong>bold</strong> and <em>italic</em>.</p>
    <button>Button</button>
    <div class="card"><h3>Card</h3><p>Some content inside a card.</p></div>
    <ul><li>One</li><li>Two</li></ul>
  </main>
</body>
</html>`;
}

let pyodidePromise: Promise<unknown> | null = null;

async function loadPyodide() {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const importUrl = new Function('url', 'return import(url)') as (
        url: string,
      ) => Promise<{
        loadPyodide: () => Promise<PyodideLike>;
      }>;
      const mod = await importUrl('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.mjs');
      return mod.loadPyodide();
    })();
  }
  return pyodidePromise as Promise<PyodideLike>;
}

interface PyodideLike {
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout: (options: { batched: (text: string) => void }) => void;
  setStderr: (options: { batched: (text: string) => void }) => void;
  setStdin: (options: {
    stdin: () => string | null;
    autoEOF?: boolean;
    isatty?: boolean;
  }) => void;
}

export interface PythonHooks {
  push: (log: RunLog) => void;
  onStatus?: (status: string) => void;
  /** Answers input(); null ends the input stream. */
  readLine?: () => string | null;
}

/** One line from the system input: a browser dialog, or the supplied reader. */
const askLine = (readLine?: () => string | null) => {
  if (readLine) return readLine;
  return () => {
    const value = window.prompt('Eingabe für das Programm:');
    return value === null ? null : value;
  };
};

export async function runPython(code: string, { push, onStatus, readLine }: PythonHooks) {
  onStatus?.('Loading Python runtime …');
  const pyodide = await loadPyodide();
  onStatus?.('Running …');
  pyodide.setStdout({ batched: (text) => push({ level: 'log', text }) });
  pyodide.setStderr({ batched: (text) => push({ level: 'error', text }) });
  pyodide.setStdin({ stdin: askLine(readLine), autoEOF: true });
  await pyodide.runPythonAsync(code);
  onStatus?.('Done');
}

let babelPromise: Promise<BabelLike> | null = null;

interface BabelLike {
  transform: (
    code: string,
    options: Record<string, unknown>,
  ) => { code: string | null } | null;
}

/** Babel standalone, loaded once from a CDN, for TypeScript/JSX. */
async function loadBabel(): Promise<BabelLike> {
  if (!babelPromise) {
    babelPromise = new Promise<BabelLike>((resolve, reject) => {
      const existing = (window as unknown as { Babel?: BabelLike }).Babel;
      if (existing) {
        resolve(existing);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@babel/standalone@7/babel.min.js';
      script.onload = () => {
        const Babel = (window as unknown as { Babel?: BabelLike }).Babel;
        if (Babel) resolve(Babel);
        else reject(new Error('Babel did not start.'));
      };
      script.onerror = () => reject(new Error('Could not load the TypeScript compiler.'));
      document.head.appendChild(script);
    }).catch((error) => {
      babelPromise = null;
      throw error;
    });
  }
  return babelPromise;
}

export async function transformTypeScript(code: string, fileName: string): Promise<string> {
  const Babel = await loadBabel();
  const result = Babel.transform(code, {
    filename: fileName,
    presets: [
      ['typescript', { allExtensions: true, isTSX: fileName.endsWith('x') }],
      'react',
    ],
  });
  return result?.code ?? '';
}
