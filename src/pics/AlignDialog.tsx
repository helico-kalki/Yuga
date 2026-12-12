import { useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CircleDot,
  Move,
  X,
} from 'lucide-react';
import { tr } from '../lib/i18n';
import { PicsWindow } from './PicsWindow';
import type { AlignHorizontal, AlignVertical } from './align';

const H_LABEL: Record<AlignHorizontal, string> = {
  left: 'Links',
  center: 'Mitte',
  right: 'Rechts',
};
const V_LABEL: Record<AlignVertical, string> = {
  top: 'Oben',
  middle: 'Mitte',
  bottom: 'Unten',
};

export function AlignDialog({
  onApply,
  onClose,
}: {
  onApply: (horizontal: AlignHorizontal, vertical: AlignVertical) => void;
  onClose: () => void;
}) {
  const [horizontal, setHorizontal] = useState<AlignHorizontal>('center');
  const [vertical, setVertical] = useState<AlignVertical>('middle');

  const both = (
    h: AlignHorizontal,
    v: AlignVertical,
    icon: React.ReactNode,
    label: string,
  ) => (
    <button
      className={`pics-align-btn ${
        horizontal === h && vertical === v ? 'on' : ''
      }`}
      onClick={() => {
        setHorizontal(h);
        setVertical(v);
      }}
      title={tr(label)}
      aria-label={tr(label)}
      aria-pressed={horizontal === h && vertical === v}
    >
      {icon}
    </button>
  );

  return (
    <PicsWindow
      className="pics-align-modal"
      label={tr('Objekt ausrichten')}
      onClose={onClose}
      dismissOnOutside={false}
    >
      <div className="pics-modal-head">
        <strong>
          <Move size={14} /> {tr('Objekt ausrichten')}
        </strong>
        <button className="pics-top" onClick={onClose} title={tr('Schließen')}>
          <X size={14} />
        </button>
      </div>
      <div className="pics-modal-body pics-align-body">
        <div className="pics-align-section">
          <span className="pics-align-label">{tr('Horizontal')}</span>
          <div className="pics-align-row">
            <button
              className={`pics-align-btn ${horizontal === 'left' ? 'on' : ''}`}
              onClick={() => setHorizontal('left')}
              title={tr('Links')}
              aria-label={tr('Links')}
              aria-pressed={horizontal === 'left'}
            >
              <ArrowLeft />
            </button>
            <button
              className={`pics-align-btn ${horizontal === 'center' ? 'on' : ''}`}
              onClick={() => setHorizontal('center')}
              title={tr('Mitte')}
              aria-label={tr('Mitte')}
              aria-pressed={horizontal === 'center'}
            >
              <AlignCenterHorizontal />
            </button>
            <button
              className={`pics-align-btn ${horizontal === 'right' ? 'on' : ''}`}
              onClick={() => setHorizontal('right')}
              title={tr('Rechts')}
              aria-label={tr('Rechts')}
              aria-pressed={horizontal === 'right'}
            >
              <ArrowRight />
            </button>
          </div>
        </div>

        <div className="pics-align-section">
          <span className="pics-align-label">{tr('Vertikal')}</span>
          <div className="pics-align-row">
            <button
              className={`pics-align-btn ${vertical === 'top' ? 'on' : ''}`}
              onClick={() => setVertical('top')}
              title={tr('Oben')}
              aria-label={tr('Oben')}
              aria-pressed={vertical === 'top'}
            >
              <ArrowUp />
            </button>
            <button
              className={`pics-align-btn ${vertical === 'middle' ? 'on' : ''}`}
              onClick={() => setVertical('middle')}
              title={tr('Mitte')}
              aria-label={tr('Mitte')}
              aria-pressed={vertical === 'middle'}
            >
              <AlignCenterVertical />
            </button>
            <button
              className={`pics-align-btn ${vertical === 'bottom' ? 'on' : ''}`}
              onClick={() => setVertical('bottom')}
              title={tr('Unten')}
              aria-label={tr('Unten')}
              aria-pressed={vertical === 'bottom'}
            >
              <ArrowDown />
            </button>
          </div>
        </div>

        <div className="pics-align-section">
          <span className="pics-align-label">{tr('Beides')}</span>
          <div className="pics-align-grid">
            {both('left', 'top', <ArrowUpLeft />, 'Oben links')}
            {both('center', 'top', <ArrowUp />, 'Oben mittig')}
            {both('right', 'top', <ArrowUpRight />, 'Oben rechts')}
            {both('left', 'middle', <ArrowLeft />, 'Mitte links')}
            {both('center', 'middle', <CircleDot />, 'Mitte')}
            {both('right', 'middle', <ArrowRight />, 'Mitte rechts')}
            {both('left', 'bottom', <ArrowDownLeft />, 'Unten links')}
            {both('center', 'bottom', <ArrowDown />, 'Unten mittig')}
            {both('right', 'bottom', <ArrowDownRight />, 'Unten rechts')}
          </div>
        </div>

        <div className="pics-align-status mono">
          {tr(V_LABEL[vertical])} {tr(H_LABEL[horizontal])}
        </div>
      </div>
      <div className="pics-modal-actions">
        <button className="btn ghost sm" onClick={onClose}>
          {tr('Abbrechen')}
        </button>
        <button
          className="btn primary sm"
          onClick={() => onApply(horizontal, vertical)}
        >
          OK
        </button>
      </div>
    </PicsWindow>
  );
}
