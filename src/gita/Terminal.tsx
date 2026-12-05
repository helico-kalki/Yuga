import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { PALETTES } from '../lib/palettes';
import { download, slugify } from '../lib/utils';
import { getPageEditor } from './editorBridge';
import { canvasSvg, pageHtml, pageJson, printHtml, svgToPng } from './export';
import { pageToMarkdown } from './model';
import { useGita } from './store';
import type { NoteElement } from './types';

interface Line {
  kind: 'in' | 'out' | 'err' | 'ok' | 'head';
  text: string;
}

const WELCOME: Line[] = [
  { kind: 'head', text: 'GITA DOCUMENT TERMINAL — v0.1' },
  { kind: 'out', text: 'Befehle wirken direkt auf dieses Dokument. `help` für alles.' },
];

const HELP = [
  'help                     diese Übersicht',
  'ls                       Elemente des Canvas auflisten',
  'rm <index>               Element löschen',
  'search <text>            Vorkommen zählen',
  'replace <alt> -> <neu>   ersetzen (Text & Notizen)',
  'mode page|canvas         Ansicht wechseln',
  'palette <id>             Palette setzen (paper, ink, mono, …)',
  'title <name>             Dokument umbenennen',
  'zoom <prozent>           Canvas-Zoom setzen',
  'export html|md|json|svg|png|pdf',
  'window 1|2|4            Fenster: einzeln, Split oder Vierer',
  'undo / redo              Verlauf',
  'clear                    Terminal leeren',
];

export function TerminalPanel() {
  const doc = useGita((s) => s.doc);
  const title = useGita((s) => s.title);
  const toggleTerminal = useGita((s) => s.toggleTerminal);
  const [lines, setLines] = useState<Line[]>(WELCOME);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIndex, setHistIndex] = useState(-1);
  const outRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    outRef.current?.scrollTo({ top: outRef.current.scrollHeight });
  }, [lines]);

  if (!doc) return null;

  const push = (...next: Line[]) => setLines((prev) => [...prev, ...next]);
  const out = (text: string, kind: Line['kind'] = 'out') => push({ kind, text });

  const allText = (): string => {
    if (doc.mode === 'page') {
      const editor = getPageEditor();
      if (editor) return editor.getText();
      const walk = (node: { text?: string; content?: { text?: string; content?: unknown[] }[] }): string =>
        (node.text ?? '') + (node.content ?? []).map((c) => walk(c as never)).join(' ');
      return walk(doc.page as never);
    }
    return doc.elements
      .filter((e): e is NoteElement => e.type === 'note')
      .map((e) => e.text)
      .join('\n');
  };

  const replaceInDoc = (search: string, replacement: string): number => {
    const state = useGita.getState();
    if (!state.doc) return 0;
    let count = 0;
    if (state.doc.mode === 'page') {
      const editor = getPageEditor();
      if (!editor) return 0;
      const { state: pmState, view } = editor;
      const matches: { from: number; to: number }[] = [];
      pmState.doc.descendants((node, pos) => {
        if (!node.isText || !node.text) return;
        let index = node.text.indexOf(search);
        while (index >= 0) {
          matches.push({ from: pos + index, to: pos + index + search.length });
          index = node.text.indexOf(search, index + search.length);
        }
      });
      if (!matches.length) return 0;
      const tr = pmState.tr;
      for (const m of matches.reverse()) tr.insertText(replacement, m.from, m.to);
      view.dispatch(tr);
      count = matches.length;
    } else {
      const next = state.doc.elements.map((el) => {
        if (el.type !== 'note' || !el.text.includes(search)) return el;
        count += el.text.split(search).length - 1;
        return { ...el, text: el.text.split(search).join(replacement) };
      });
      state.pushHistory();
      useGita.setState({
        doc: { ...state.doc, elements: next },
        dirty: true,
      });
    }
    return count;
  };

  const doExport = async (fmt: string) => {
    const state = useGita.getState();
    const d = state.doc;
    if (!d) return;
    const base = slugify(state.title);
    if (fmt === 'html' && d.mode === 'page') {
      download(base + '.html', pageHtml(d, state.title), 'text/html');
      out('HTML exportiert.', 'ok');
    } else if (fmt === 'md' && d.mode === 'page') {
      download(base + '.md', `# ${state.title}\n\n${pageToMarkdown(d.page)}`, 'text/markdown');
      out('Markdown exportiert.', 'ok');
    } else if (fmt === 'json') {
      download(base + '.json', pageJson(d), 'application/json');
      out('JSON exportiert.', 'ok');
    } else if (fmt === 'svg' && d.mode === 'canvas') {
      download(base + '.svg', canvasSvg(d).svg, 'image/svg+xml');
      out('SVG exportiert.', 'ok');
    } else if (fmt === 'png' && d.mode === 'canvas') {
      const { svg, width, height } = canvasSvg(d);
      const blob = await svgToPng(svg, width, height);
      download(base + '.png', blob);
      out('PNG exportiert.', 'ok');
    } else if (fmt === 'pdf') {
      const ok =
        d.mode === 'page'
          ? printHtml(pageHtml(d, state.title))
          : printHtml(
              `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">${canvasSvg(d).svg}</body></html>`,
            );
      out(ok ? 'Druckdialog geöffnet.' : 'Popup blockiert.', ok ? 'ok' : 'err');
    } else {
      out(`Format "${fmt}" ist im ${d.mode}-Modus nicht verfügbar.`, 'err');
    }
  };

  const run = async (raw: string) => {
    const command = raw.trim();
    push({ kind: 'in', text: command });
    setHistory((h) => [command, ...h].slice(0, 60));
    setHistIndex(-1);
    if (!command) return;
    const [head, ...rest] = command.split(/\s+/);
    const arg = rest.join(' ');
    const state = useGita.getState();

    switch (head.toLowerCase()) {
      case 'help':
        push(...HELP.map((text) => ({ kind: 'out' as const, text })));
        break;
      case 'clear':
        setLines([]);
        break;
      case 'ls': {
        if (doc.mode === 'page') {
          out(`Textdokument · ${allText().trim().split(/\s+/).filter(Boolean).length} Wörter`);
          break;
        }
        if (!doc.elements.length) out('Keine Elemente.');
        doc.elements.forEach((el, i) =>
          out(
            `${String(i).padStart(2, '0')}  ${el.type.padEnd(6)}  ${
              el.type === 'note' ? el.text.split('\n')[0].slice(0, 44) : `${el.w}×${el.h} @ ${el.x},${el.y}`
            }`,
          ),
        );
        break;
      }
      case 'rm': {
        const i = Number(arg);
        if (doc.mode !== 'canvas' || !Number.isFinite(i) || !doc.elements[i]) {
          out('Index ungültig.', 'err');
          break;
        }
        state.deleteElements([doc.elements[i].id]);
        out('Element gelöscht.', 'ok');
        break;
      }
      case 'search': {
        if (!arg) {
          out('Nutzung: search <text>', 'err');
          break;
        }
        const haystack = allText();
        const count = haystack.toLowerCase().split(arg.toLowerCase()).length - 1;
        out(`${count} Vorkommen für "${arg}".`, count ? 'ok' : 'out');
        break;
      }
      case 'replace': {
        const [from, to] = arg.split('->').map((s) => s.trim());
        if (!from || to === undefined) {
          out('Nutzung: replace alt -> neu', 'err');
          break;
        }
        const count = replaceInDoc(from, to);
        out(`${count} Ersetzung${count === 1 ? '' : 'en'}.`, count ? 'ok' : 'out');
        break;
      }
      case 'mode': {
        if (arg !== 'page' && arg !== 'canvas') {
          out('Nutzung: mode page|canvas', 'err');
          break;
        }
        state.setMode(arg);
        out(`Modus: ${arg}.`, 'ok');
        break;
      }
      case 'palette': {
        if (!PALETTES.some((p) => p.id === arg)) {
          out('Unbekannte Palette. Verfügbar: ' + PALETTES.map((p) => p.id).join(', '), 'err');
          break;
        }
        state.setPalette(arg);
        out(`Palette: ${arg}.`, 'ok');
        break;
      }
      case 'title': {
        if (!arg) {
          out('Nutzung: title <name>', 'err');
          break;
        }
        state.setTitle(arg);
        out('Umbenannt.', 'ok');
        break;
      }
      case 'zoom': {
        const z = Number(arg.replace('%', ''));
        if (!Number.isFinite(z)) {
          out('Nutzung: zoom 120', 'err');
          break;
        }
        state.setView({ zoom: z / 100 });
        out(`Zoom: ${Math.round(state.doc!.view.zoom * 100)}%`, 'ok');
        break;
      }
      case 'export':
        await doExport(arg.toLowerCase());
        break;
      case 'window':
      case 'split': {
        const layout = Number(arg) as 1 | 2 | 4;
        if (layout !== 1 && layout !== 2 && layout !== 4) {
          out('Nutzung: window 1|2|4', 'err');
          break;
        }
        window.dispatchEvent(
          new CustomEvent('yuga:window', {
            detail: { layout, path: window.location.pathname + window.location.search },
          }),
        );
        out(
          layout === 1 ? 'Einzelansicht geöffnet.' : `${layout}er-Fenster geöffnet.`,
          'ok',
        );
        break;
      }
      case 'undo':
        state.undo();
        out('Rückgängig.', 'ok');
        break;
      case 'redo':
        state.redo();
        out('Wiederholt.', 'ok');
        break;
      case 'echo':
        out(arg);
        break;
      default:
        out(`Befehl nicht gefunden: ${head}. Versuche "help".`, 'err');
        break;
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const value = input;
      setInput('');
      void run(value);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(history.length - 1, histIndex + 1);
      if (history[next] !== undefined) {
        setHistIndex(next);
        setInput(history[next]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.max(-1, histIndex - 1);
      setHistIndex(next);
      setInput(next === -1 ? '' : history[next] ?? '');
    } else if (e.key === '`' && e.ctrlKey) {
      e.preventDefault();
      toggleTerminal();
    }
  };

  return (
    <div className="terminal">
      <div className="term-head">
        <span style={{ color: 'var(--accent)' }}>●</span>
        <span>Gita Terminal</span>
        <span className="chip">{title}</span>
        <span className="spacer" />
        <span className="chip">{doc.mode}</span>
        <button className="iconbtn" style={{ width: 22, height: 22 }} onClick={toggleTerminal}>
          <X size={12} />
        </button>
      </div>
      <div className="term-out" ref={outRef}>
        {lines.map((line, i) => (
          <div
            key={i}
            className={`term-line ${
              line.kind === 'err'
                ? 'err'
                : line.kind === 'ok'
                  ? 'ok'
                  : line.kind === 'head'
                    ? 'head'
                    : ''
            }`}
          >
            {line.kind === 'in' && <span className="t-prompt">gita&gt; </span>}
            {line.kind === 'in' ? (
              <span className="t-in">{line.text}</span>
            ) : (
              line.text
            )}
          </div>
        ))}
      </div>
      <div className="term-hints">
        <span>
          <b>help</b> Befehle
        </span>
        <span>
          <b>search</b> finden
        </span>
        <span>
          <b>replace</b> ersetzen
        </span>
        <span>
          <b>export</b> html / json / png
        </span>
        <span style={{ marginLeft: 'auto' }}>
          <b>ctrl+`</b> schließen
        </span>
      </div>
      <div className="term-input-row">
        <span className="t-prompt">gita&gt;</span>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Befehl eingeben …"
          spellCheck={false}
          autoComplete="off"
        />
        <button
          className="btn ghost sm"
          onClick={() => {
            void run('help');
            inputRef.current?.focus();
          }}
        >
          help
        </button>
      </div>
    </div>
  );
}
