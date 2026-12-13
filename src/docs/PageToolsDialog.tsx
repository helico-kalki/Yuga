import { useEffect, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crop,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  Merge,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from '../lib/toast';
import { tr } from '../lib/i18n';
import { docPages } from './model';
import {
  PAGE_GEOMETRY,
  pageMarginsCm,
  type Doc,
  type PageFormat,
  type PageTransform,
  type PageSetup,
} from './types';
import { listFiles, getFile } from '../lib/storage';

/**
 * Page tools for Dox: reorder, duplicate, remove, extract, split, merge,
 * rotate/flip and resize/crop pages. Everything works on the document pages
 * and keeps the normal autosave.
 */
export function PageToolsDialog({
  doc,
  title,
  pages,
  transforms,
  onCreateDoc,
  onApply,
  onClose,
}: {
  doc: Doc;
  title: string;
  pages: JSONContent[];
  transforms: PageTransform[];
  /** Creates a separate document with the given pages. */
  onCreateDoc: (name: string, pages: JSONContent[]) => Promise<void>;
  onApply: (pages: JSONContent[], transforms: PageTransform[], setup?: PageSetup) => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<JSONContent[]>(pages);
  const [view, setView] = useState<PageTransform[]>(
    pages.map((_, index) => transforms[index] ?? {}),
  );
  const [selected, setSelected] = useState<Set<number>>(new Set([0]));
  const [mergeId, setMergeId] = useState('');
  const [docs, setDocs] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const setup = doc.pageSetup;
  const [widthMm, setWidthMm] = useState(
    setup?.customWidthMm ?? Math.round((pageWidthMm(doc) ?? 210)),
  );
  const [heightMm, setHeightMm] = useState(
    setup?.customHeightMm ?? Math.round((pageHeightMm(doc) ?? 297)),
  );

  useEffect(() => {
    void listFiles('text').then((rows) =>
      setDocs(
        rows.map((row) => ({ id: row.id, name: row.name })),
      ),
    );
  }, []);

  const chosen = [...selected].sort((a, b) => a - b);
  const has = (index: number) => selected.has(index);

  const toggle = (index: number, additive: boolean) => {
    setSelected((current) => {
      const next = additive ? new Set(current) : new Set<number>();
      if (additive && current.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const move = (direction: -1 | 1) => {
    if (chosen.length !== 1) return;
    const from = chosen[0];
    const to = from + direction;
    if (to < 0 || to >= list.length) return;
    const nextPages = [...list];
    const nextView = [...view];
    [nextPages[from], nextPages[to]] = [nextPages[to], nextPages[from]];
    [nextView[from], nextView[to]] = [nextView[to], nextView[from]];
    setList(nextPages);
    setView(nextView);
    setSelected(new Set([to]));
  };

  const duplicate = () => {
    if (!chosen.length) return;
    const nextPages = [...list];
    const nextView = [...view];
    for (const index of [...chosen].reverse()) {
      nextPages.splice(index + 1, 0, structuredClone(list[index]));
      nextView.splice(index + 1, 0, { ...view[index] });
    }
    setList(nextPages);
    setView(nextView);
  };

  const remove = () => {
    if (!chosen.length || chosen.length >= list.length) {
      toast(tr('Mindestens eine Seite muss bleiben.'), 'error');
      return;
    }
    const nextPages = list.filter((_, index) => !selected.has(index));
    const nextView = view.filter((_, index) => !selected.has(index));
    setList(nextPages);
    setView(nextView);
    setSelected(new Set([0]));
  };

  const rotate = (delta: 90 | -90) => {
    if (!chosen.length) return;
    setView((current) =>
      current.map((entry, index) =>
        has(index)
          ? { ...entry, rotate: ((((entry.rotate ?? 0) + delta + 360) % 360) as PageTransform['rotate']) }
          : entry,
      ),
    );
  };

  const flip = (axis: 'x' | 'y') => {
    if (!chosen.length) return;
    setView((current) =>
      current.map((entry, index) =>
        has(index)
          ? axis === 'x'
            ? { ...entry, flipX: !entry.flipX }
            : { ...entry, flipY: !entry.flipY }
          : entry,
      ),
    );
  };

  const extract = async () => {
    if (!chosen.length) return;
    setBusy(true);
    try {
      await onCreateDoc(`${title} – Auszug`, chosen.map((index) => list[index]));
      toast(tr('Seiten als neues Dokument extrahiert'));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const split = async () => {
    if (!chosen.length) return;
    const at = chosen[chosen.length - 1] + 1;
    if (at >= list.length) {
      toast(tr('Nach der letzten Seite gibt es nichts zu teilen.'), 'error');
      return;
    }
    setBusy(true);
    try {
      await onCreateDoc(`${title} – Teil 2`, list.slice(at));
      setList(list.slice(0, at));
      setView(view.slice(0, at));
      setSelected(new Set([0]));
      toast(tr('Dokument geteilt'));
    } finally {
      setBusy(false);
    }
  };

  const merge = async () => {
    if (!mergeId) {
      toast(tr('Wähle ein Dokument zum Zusammenführen.'), 'error');
      return;
    }
    setBusy(true);
    try {
      const other = await getFile<Doc>(mergeId);
      if (!other || other.app !== 'text') throw new Error('not a document');
      const otherPages = docPages(other.data);
      setList([...list, ...otherPages.map((page) => structuredClone(page))]);
      setView([...view, ...otherPages.map(() => ({}))]);
      toast(tr('Dokument hinzugefügt'));
      setMergeId('');
    } catch {
      toast(tr('Zusammenführen fehlgeschlagen'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const applySetup = () => {
    const pageSetup = {
      ...(setup ?? {}),
      format: setup?.format ?? ('a4' as PageFormat),
      customWidthMm: Math.max(30, Math.min(2000, widthMm)),
      customHeightMm: Math.max(30, Math.min(2000, heightMm)),
    } as PageSetup;
    onApply(list, view, pageSetup);
    toast(tr('Seitengröße übernommen'));
  };

  const resetSize = () => {
    if (!setup) return;
    const { customWidthMm, customHeightMm, ...rest } = setup;
    void customWidthMm;
    void customHeightMm;
    const size = PAGE_GEOMETRY[setup.format];
    const landscape = setup.orientation === 'landscape';
    setWidthMm(Math.round(landscape ? size.height : size.width));
    setHeightMm(Math.round(landscape ? size.width : size.height));
    onApply(list, view, rest as PageSetup);
  };

  const save = () => {
    onApply(list, view);
    toast(tr('Seiten übernommen'));
    onClose();
  };

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div
        className="modal pages-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="modal-title">{tr('Seiten-Werkzeuge')}</div>
            <div className="dialog-note" style={{ marginTop: 4 }}>
              {list.length} {tr('Seiten')} · {chosen.length} {tr('ausgewählt')}
            </div>
          </div>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body pages-tools">
          <div className="pages-list">
            {list.map((page, index) => (
              <button
                key={index}
                className={`pages-row ${has(index) ? 'on' : ''}`}
                onClick={(event) => toggle(index, event.shiftKey || event.metaKey || event.ctrlKey)}
                title={pageLabel(page)}
              >
                <span className="pages-no mono">{index + 1}</span>
                <span className="pages-label">{pageLabel(page)}</span>
                {view[index]?.rotate ? (
                  <span className="mono pages-tag">{view[index].rotate}°</span>
                ) : null}
                {view[index]?.flipX || view[index]?.flipY ? (
                  <span className="mono pages-tag">↔</span>
                ) : null}
              </button>
            ))}
          </div>

          <div className="pages-actions">
            <div className="pages-group">
              <button className="btn sm" onClick={() => move(-1)} disabled={chosen.length !== 1}>
                <ArrowUp size={12} /> {tr('Hoch')}
              </button>
              <button className="btn sm" onClick={() => move(1)} disabled={chosen.length !== 1}>
                <ArrowDown size={12} /> {tr('Runter')}
              </button>
              <button className="btn sm" onClick={duplicate} disabled={!chosen.length}>
                <Copy size={12} /> {tr('Duplizieren')}
              </button>
              <button className="btn sm danger" onClick={remove} disabled={!chosen.length}>
                <Trash2 size={12} /> {tr('Entfernen')}
              </button>
            </div>

            <div className="pages-group">
              <button className="btn sm" onClick={() => rotate(-90)} disabled={!chosen.length}>
                <RotateCcw size={12} /> {tr('Drehen links')}
              </button>
              <button className="btn sm" onClick={() => rotate(90)} disabled={!chosen.length}>
                <RotateCw size={12} /> {tr('Drehen rechts')}
              </button>
              <button className="btn sm" onClick={() => flip('x')} disabled={!chosen.length}>
                <FlipHorizontal2 size={12} /> {tr('Spiegeln')}
              </button>
              <button className="btn sm" onClick={() => flip('y')} disabled={!chosen.length}>
                <FlipVertical2 size={12} /> {tr('Kippen')}
              </button>
            </div>

            <div className="pages-group">
              <button className="btn sm" onClick={() => void extract()} disabled={!chosen.length || busy}>
                <FilePlus2 size={12} /> {tr('Extrahieren')}
              </button>
              <button className="btn sm" onClick={() => void split()} disabled={!chosen.length || busy}>
                <Scissors size={12} /> {tr('Teilen')}
              </button>
            </div>

            <div className="pages-merge">
              <span className="pages-label">{tr('Zusammenführen mit')}</span>
              <select value={mergeId} onChange={(event) => setMergeId(event.target.value)}>
                <option value="">{tr('Dokument wählen')}</option>
                {docs.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
              <button className="btn sm" onClick={() => void merge()} disabled={!mergeId || busy}>
                <Merge size={12} /> {tr('Hinzufügen')}
              </button>
            </div>

            <div className="pages-crop">
              <span className="pages-label">
                <Crop size={12} /> {tr('Seite zuschneiden / Größe')}
              </span>
              <label>
                {tr('Breite')}
                <input
                  type="number"
                  value={widthMm}
                  min={30}
                  max={2000}
                  onChange={(event) => setWidthMm(Number(event.target.value))}
                />
                mm
              </label>
              <label>
                {tr('Höhe')}
                <input
                  type="number"
                  value={heightMm}
                  min={30}
                  max={2000}
                  onChange={(event) => setHeightMm(Number(event.target.value))}
                />
                mm
              </label>
              <button className="btn sm" onClick={applySetup}>
                {tr('Übernehmen')}
              </button>
              <button className="btn sm" onClick={resetSize}>
                {tr('Zurücksetzen')}
              </button>
              <span className="pages-hint mono">
                {tr('Ränder')}: {pageMarginsCm(setup).x} × {pageMarginsCm(setup).y} cm
              </span>
            </div>
          </div>
        </div>
        <div className="modal-foot pages-foot">
          <button className="btn" onClick={onClose}>
            {tr('Abbrechen')}
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            {tr('Übernehmen')}
          </button>
        </div>
      </div>
    </div>
  );
}

function pageWidthMm(doc: Doc) {
  if (doc.pageSetup?.customWidthMm) return doc.pageSetup.customWidthMm;
  const size = PAGE_GEOMETRY[doc.pageSetup?.format ?? 'a4'];
  const landscape = doc.pageSetup?.orientation === 'landscape';
  return (landscape ? size.height : size.width) / (96 / 25.4);
}

function pageHeightMm(doc: Doc) {
  if (doc.pageSetup?.customHeightMm) return doc.pageSetup.customHeightMm;
  const size = PAGE_GEOMETRY[doc.pageSetup?.format ?? 'a4'];
  const landscape = doc.pageSetup?.orientation === 'landscape';
  return (landscape ? size.width : size.height) / (96 / 25.4);
}

function pageLabel(page: JSONContent) {
  const text = (page.content ?? [])
    .map((block) =>
      (block.content ?? [])
        .map((child) => (child.type === 'text' ? child.text ?? '' : ''))
        .join(''),
    )
    .join(' ')
    .trim();
  return text.slice(0, 42) || tr('Leere Seite');
}
