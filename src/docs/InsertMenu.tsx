import type { ReactNode } from 'react';
import { Code2, Image as ImageIcon, Table2, Type } from 'lucide-react';
import { useUiText } from '../lib/i18n';
import { WidgetIcon } from './elementIcons';
import { WIDGETS, WIDGET_GROUPS } from './widgets';
import type { WidgetKind } from './types';

export type InsertKind = 'note' | 'table' | 'code' | WidgetKind;

/**
 * The grouped insert menu shared by Canvas and Text, so both apps offer the
 * same elements from the same button. `children` may append extra groups
 * (Text keeps its shape and table helpers there).
 */
export function InsertMenu({
  onInsert,
  onImage,
  className,
  hide,
  hideBasic,
  basicExtra,
  children,
}: {
  onInsert: (kind: InsertKind) => void;
  onImage: () => void;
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
  const items = WIDGETS.filter((item) => !hide?.includes(item.kind));
  const basic = (kind: 'note' | 'table' | 'code' | 'image') =>
    !hideBasic?.includes(kind);
  const contentWidgets = items.filter((item) => item.group === 'Inhalt');
  /* The minimizable note is the first thing in the basics grid. */
  const leader = contentWidgets.find((item) => item.kind === 'minimizable');
  const contentRest = contentWidgets.filter((item) => item !== leader);
  return (
    <div className={`insert-flyout${className ? ` ${className}` : ''}`}>
      <div className="insert-group">
        <span className="insert-title mono">{tx('Grundformen')}</span>
        <div className="insert-grid">
          {leader && !hide?.includes(leader.kind) && (
            <button onClick={() => onInsert(leader.kind)}>
              <span className="insert-glyph">
                <WidgetIcon kind={leader.kind} size={15} />
              </span>
              {tx(leader.label)}
            </button>
          )}
          {basic('note') && (
            <button onClick={() => onInsert('note')}>
              <Type size={13} /> {tx('Notiz')}
            </button>
          )}
          {basic('table') && (
            <button onClick={() => onInsert('table')}>
              <Table2 size={13} /> {tx('Tabelle')}
            </button>
          )}
          {basic('code') && (
            <button onClick={() => onInsert('code')}>
              <Code2 size={13} /> {tx('Codeblock')}
            </button>
          )}
          {basic('image') && (
            <button onClick={onImage}>
              <ImageIcon size={13} /> {tx('Bild / GIF')}
            </button>
          )}
          {contentRest.map((item) => (
            <button key={item.kind} onClick={() => onInsert(item.kind)}>
              <span className="insert-glyph">
                <WidgetIcon kind={item.kind} size={15} />
              </span>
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
    </div>
  );
}
