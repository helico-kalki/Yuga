import { useEffect, useRef, useState } from 'react';
import { tr } from '../lib/i18n';

/**
 * Rename dialog for a file that is already open. The editor top bar shows the
 * name as a button instead of an inline input, so a rename works the same on
 * a phone and on the desktop and never eats the top bar width.
 */
export function RenameDialog({
  open,
  name,
  placeholder,
  title = tr('Datei umbenennen'),
  confirmLabel = tr('Umbenennen'),
  onConfirm,
  onCancel,
}: {
  open: boolean;
  name: string;
  placeholder?: string;
  title?: string;
  confirmLabel?: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  /* A fresh draft from the current name every time the dialog opens. */
  useEffect(() => {
    if (!open) return;
    setValue(name);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, name]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  const trimmed = value.trim();
  const submit = () => {
    if (!trimmed) return;
    onConfirm(trimmed);
  };

  return (
    <div className="scrim rename-scrim" onMouseDown={onCancel}>
      <div
        className="modal rename-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div className="modal-title">{title}</div>
        </div>
        <div className="modal-body rename-body">
          <label className="rename-label" htmlFor="rename-file-input">
            {tr('Name')}
          </label>
          <input
            id="rename-file-input"
            ref={inputRef}
            className="field"
            value={value}
            placeholder={placeholder}
            autoComplete="off"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onCancel}>
            {tr('Abbrechen')}
          </button>
          <button type="button" className="btn primary" onClick={submit} disabled={!trimmed}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
