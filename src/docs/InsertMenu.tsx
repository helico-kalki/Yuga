import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Code2,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Table2,
  Type,
  X,
} from 'lucide-react';
import { useUiText } from '../lib/i18n';
import { getPref, setPref } from '../lib/storage';
import { useMobileMode } from '../lib/useMobileMode';
import { WidgetIcon } from './elementIcons';
import { WIDGETS, WIDGET_GROUPS } from './widgets';
import type { WidgetKind } from './types';

export type InsertKind = 'note' | 'table' | 'code' | WidgetKind;

/**
 * The grouped insert menu shared by Canvas and Text, so both apps offer the
 * same elements from the same button. `children` may append extra groups
 * (Text keeps its shape and table helpers there). A toggle switches between a
 * compact row of basic icons and the full grouped menu.
 */
export function InsertMenu({
  onInsert,
  onImage,
  onClose,
  className,
  hide,
  hideBasic,
  basicExtra,
  children,
}: {
  onInsert: (kind: InsertKind) => void;
  onImage: () => void;
  /** Closes the mobile dialog (Escape, scrim or close button). */
  onClose?: () => void;
  className?: string;
  /** Widgets the caller handles itself (Text inserts symbols as plain text). */
  hide?: InsertKind[];
  /** Basic entries the caller does not offer (the text app has no notes). */
  hideBasic?: ('note' | 'table' | 'code' | 'image')[];
  /** Extra buttons inside the basic-shape grid. */
  basicExtra?: ReactNode;
  children?: ReactNode;
}) {
  const tx = useUiText();
  const mobile = useMobileMode();
  const [compact, setCompact] = useState(true);
  useEffect(() => {
    let alive = true;
    void getPref<boolean>('docInsertCompact', true).then((value) => {
      if (alive && typeof value === 'boolean') setCompact(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  /* On phones the menu is a dialog, so Escape closes it. */
  useEffect(() => {
    if (!mobile || !onClose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobile, onClose]);
  /* Keep the whole menu inside the window, also when the rail sits low. */
  useEffect(() => {
    const el = flyoutRef.current;
    if (!el || mobile) return;
    const fit = () => {
      const top = 12;
      /* Room for the taskbar hitbox, the dock it opens, and the OS taskbar. */
      const dockHeight = document.querySelector('.dock')?.getBoundingClientRect().height ?? 0;
      const bottom = Math.max(56, window.innerHeight * 0.12, dockHeight + 34);
      el.style.setProperty('--flyout-shift', '0px');
      el.style.maxHeight = '';
      const scale = el.offsetHeight > 0 ? el.getBoundingClientRect().height / el.offsetHeight : 1;
      el.style.maxHeight = `${(window.innerHeight - top - bottom) / (scale || 1)}px`;
      const rect = el.getBoundingClientRect();
      let shift = 0;
      if (rect.bottom > window.innerHeight - bottom) {
        shift -= rect.bottom - (window.innerHeight - bottom);
      }
      if (rect.top + shift < top) {
        shift += top - (rect.top + shift);
      }
      el.style.setProperty('--flyout-shift', `${shift / (scale || 1)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [compact, children, mobile]);
  const toggle = () =>
    setCompact((current) => {
      void setPref('docInsertCompact', !current);
      return !current;
    });
  const items = WIDGETS.filter((item) => item.menu !== false && !hide?.includes(item.kind));
  const basic = (kind: 'note' | 'table' | 'code' | 'image') =>
    !hideBasic?.includes(kind);
  const contentWidgets = items.filter((item) => item.group === 'Inhalt');
  /* The minimizable note is the first thing in the basics grid. */
  const leader = contentWidgets.find((item) => item.kind === 'minimizable');
  const contentRest = contentWidgets.filter((item) => item !== leader);
  const basics: { id: string; label: string; icon: ReactNode; run: () => void }[] = [];
  if (leader && !hide?.includes(leader.kind)) {
    basics.push({
      id: leader.kind,
      label: leader.label,
      icon: <WidgetIcon kind={leader.kind} size={15} />,
      run: () => onInsert(leader.kind),
    });
  }
  if (basic('note')) {
    basics.push({
      id: 'note',
      label: 'Notiz',
      icon: <Type size={13} />,
      run: () => onInsert('note'),
    });
  }
  if (basic('table')) {
    basics.push({
      id: 'table',
      label: 'Tabelle',
      icon: <Table2 size={13} />,
      run: () => onInsert('table'),
    });
  }
  if (basic('code')) {
    basics.push({
      id: 'code',
      label: 'Codeblock',
      icon: <Code2 size={13} />,
      run: () => onInsert('code'),
    });
  }
  if (basic('image')) {
    basics.push({
      id: 'image',
      label: 'Bild / GIF',
      icon: <ImageIcon size={13} />,
      run: onImage,
    });
  }
  /* The remaining basics group entries also belong to the compact row. */
  for (const item of contentRest) {
    basics.push({
      id: item.kind,
      label: item.label,
      icon: <WidgetIcon kind={item.kind} size={15} />,
      run: () => onInsert(item.kind),
    });
  }
  /* Four everyday widgets sit in the compact row only, so the extended menu
     shows every widget once in its own group. */
  const compactExtras = [...basics];
  for (const kind of ['timer', 'weather', 'calculator', 'unit']) {
    const item = items.find((entry) => entry.kind === kind);
    if (!item || basics.some((entry) => entry.id === item.kind)) continue;
    compactExtras.push({
      id: item.kind,
      label: item.label,
      icon: <WidgetIcon kind={item.kind} size={15} />,
      run: () => onInsert(item.kind),
    });
  }
  const fullMenu = (
    <>
      <div className="insert-group">
        <span className="insert-title mono">{tx('Grundformen')}</span>
        <div className="insert-grid">
          {basics.map((item) => (
            <button key={item.id} type="button" onClick={item.run}>
              <span className="insert-glyph">{item.icon}</span>
              {tx(item.label)}
            </button>
          ))}
          {basicExtra}
        </div>
      </div>
      {WIDGET_GROUPS.map((group) => {
        const groupItems = items.filter((item) => item.group === group);
        if (!groupItems.length) return null;
        return (
          <div className="insert-group" key={group}>
            <span className="insert-title mono">{tx(group)}</span>
            <div className="insert-grid">
              {groupItems.map((item) => (
                <button key={item.kind} onClick={() => onInsert(item.kind)}>
                  <span className="insert-glyph">
                    <WidgetIcon kind={item.kind} size={15} />
                  </span>
                  {tx(item.label)}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {children}
    </>
  );
  const compactMenu = (
    <div className="insert-grid insert-grid-compact">
      {compactExtras.map((item) => (
        <button
          key={item.id}
          type="button"
          title={tx(item.label)}
          aria-label={tx(item.label)}
          onClick={item.run}
        >
          <span className="insert-glyph">{item.icon}</span>
        </button>
      ))}
      {basicExtra && (
        <span className="insert-compact-extra">{basicExtra}</span>
      )}
    </div>
  );
  /* On phones the tucked action bar opens a centered dialog with every
     widget instead of a squeezed inline row. */
  if (mobile) {
    const root = document.getElementById('root') ?? document.body;
    return createPortal(
      <div
        className="scrim"
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.target === event.currentTarget) onClose?.();
        }}
      >
        <div
          className="modal insert-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={tx('Einfügen')}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="modal-head">
            <span className="modal-title">{tx('Einfügen')}</span>
            <button
              type="button"
              className="iconbtn"
              title={tx('Schließen')}
              aria-label={tx('Schließen')}
              onClick={onClose}
            >
              <X size={14} />
            </button>
          </div>
          <div className="modal-body insert-dialog-body">{fullMenu}</div>
        </div>
      </div>,
      root,
    );
  }
  return (
    <div
      ref={flyoutRef}
      className={`insert-flyout${compact ? ' is-compact' : ''}${
        className ? ` ${className}` : ''
      }`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="insert-head">
        <button
          type="button"
          className="insert-toggle"
          title={tx(compact ? 'Erweiterte Ansicht' : 'Kompakte Ansicht')}
          aria-label={tx(compact ? 'Erweiterte Ansicht' : 'Kompakte Ansicht')}
          aria-expanded={!compact}
          onClick={toggle}
        >
          {compact ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
        </button>
      </div>
      {compact ? compactMenu : fullMenu}
    </div>
  );
}
