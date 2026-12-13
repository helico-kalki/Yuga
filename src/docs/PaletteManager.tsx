import { useState } from 'react';
import { Check, Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useUiText } from '../lib/i18n';
import {
  createCustomPalette,
  deleteCustomPalette,
  paletteById,
  updateCustomPalette,
  usePalettes,
  type Palette,
  type PaletteInput,
} from '../lib/palettes';

interface Draft {
  id: string | null;
  input: PaletteInput;
}

const COLOR_FIELDS: {
  key: keyof Omit<PaletteInput, 'name'>;
  label: string;
}[] = [
  { key: 'background', label: 'Hintergrund' },
  { key: 'surface', label: 'Fläche' },
  { key: 'ink', label: 'Schriftfarbe' },
  { key: 'muted', label: 'Gedämpft' },
  { key: 'accent', label: 'Akzent' },
  { key: 'highlight', label: 'Highlight' },
];

const inputOf = (palette: Palette): PaletteInput => ({
  name: palette.name,
  background: palette.background,
  surface: palette.surface,
  ink: palette.ink,
  muted: palette.muted,
  accent: palette.accent,
  highlight: palette.highlight,
});

export function PaletteManager({
  currentId,
  onSelect,
  onClose,
  onEdited,
  embedded = false,
}: {
  currentId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  onEdited?: (before: Palette, after: Palette) => void;
  /** Renders only the list, for the combined Setup dialog. */
  embedded?: boolean;
}) {
  const tx = useUiText();
  const palettes = usePalettes();
  const [draft, setDraft] = useState<Draft | null>(null);

  const startNew = () => {
    const base = paletteById(currentId) ?? paletteById('mono');
    setDraft({
      id: null,
      input: { ...inputOf(base), name: tx('Eigene Palette') },
    });
  };

  const startEdit = (palette: Palette) => {
    setDraft({ id: palette.id, input: inputOf(palette) });
  };

  const duplicate = (palette: Palette) => {
    const created = createCustomPalette({
      ...inputOf(palette),
      name: `${palette.name} ${tx('Kopie')}`,
    });
    onSelect(created.id);
    setDraft({ id: created.id, input: inputOf(created) });
  };

  const save = () => {
    if (!draft) return;
    const input = {
      ...draft.input,
      name: draft.input.name.trim() || tx('Eigene Palette'),
    };
    if (!draft.id) {
      const created = createCustomPalette(input);
      onSelect(created.id);
    } else {
      const before = paletteById(draft.id);
      const after = updateCustomPalette(draft.id, input);
      if (after && currentId === after.id) onEdited?.(before, after);
    }
    setDraft(null);
  };

  const remove = (palette: Palette) => {
    if (!window.confirm(tx('Palette löschen?'))) return;
    if (currentId === palette.id) onSelect('mono');
    deleteCustomPalette(palette.id);
  };

  const body = (
        <div className="modal-body palette-modal-body">
          {draft ? (
            <form
              className="palette-form"
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <div className="palette-form-title">
                {draft.id ? tx('Palette bearbeiten') : tx('Neue Palette')}
              </div>
              <label className="palette-name-field">
                <span>{tx('Name')}</span>
                <input
                  className="field"
                  autoFocus
                  maxLength={40}
                  value={draft.input.name}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      input: { ...draft.input, name: event.target.value },
                    })
                  }
                />
              </label>

              <div className="palette-color-grid">
                {COLOR_FIELDS.map((field) => (
                  <label
                    className={`palette-color-field ${field.key === 'accent' ? 'wide' : ''}`}
                    key={field.key}
                  >
                    <span>{tx(field.label)}</span>
                    <span className="palette-color-control">
                      <input
                        type="color"
                        value={draft.input[field.key]}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            input: {
                              ...draft.input,
                              [field.key]: event.target.value.toUpperCase(),
                            },
                          })
                        }
                      />
                      <code>{draft.input[field.key]}</code>
                    </span>
                  </label>
                ))}
              </div>

              <div
                className="palette-draft-preview"
                style={{ background: draft.input.background, color: draft.input.ink }}
              >
                <span className="palette-draft-name">{draft.input.name.trim() || tx('Eigene Palette')}</span>
                <span className="palette-draft-chips">
                  <i style={{ background: draft.input.surface }} />
                  <i style={{ background: draft.input.muted }} />
                  <i style={{ background: draft.input.accent }} />
                </span>
              </div>

              <div className="palette-form-actions">
                <button type="button" className="btn" onClick={() => setDraft(null)}>
                  {tx('Abbrechen')}
                </button>
                <button type="submit" className="btn primary">
                  <Check size={12} /> {tx('Speichern')}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="palette-manager-list">
                {palettes.map((palette) => (
                  <div
                    key={palette.id}
                    className={`palette-row ${currentId === palette.id ? 'on' : ''}`}
                  >
                    <span
                      className="palette-preview"
                      style={{ background: palette.background }}
                      aria-hidden
                    >
                      <i style={{ background: palette.surface }} />
                      <i style={{ background: palette.ink }} />
                      <i style={{ background: palette.accent }} />
                    </span>
                    <span className="palette-row-name">
                      <span className="truncate">{palette.name}</span>
                      <span className="mono">
                        {palette.custom ? tx('Eigene Palette') : tx('Integriert')}
                      </span>
                    </span>
                    {currentId === palette.id ? (
                      <span className="palette-active">
                        <Check size={11} /> {tx('Aktiv')}
                      </span>
                    ) : (
                      <button className="btn sm" onClick={() => onSelect(palette.id)}>
                        {tx('Verwenden')}
                      </button>
                    )}
                    {palette.custom && (
                      <button
                        className="iconbtn"
                        title={tx('Bearbeiten')}
                        onClick={() => startEdit(palette)}
                      >
                        <Pencil size={12} />
                      </button>
                    )}
                    <button
                      className="iconbtn"
                      title={tx('Duplizieren')}
                      onClick={() => duplicate(palette)}
                    >
                      <Copy size={12} />
                    </button>
                    {palette.custom && (
                      <button
                        className="iconbtn danger"
                        title={tx('Palette löschen')}
                        onClick={() => remove(palette)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button className="btn palette-new" onClick={startNew}>
                <Plus size={13} /> {tx('Neue Palette')}
              </button>
            </>
          )}
        </div>
  );

  if (embedded) return <div className="palette-embed">{body}</div>;

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="modal palette-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="modal-title">{tx('Paletten')}</div>
            <div className="dialog-note" style={{ marginTop: 4 }}>
              {tx('Eigene Paletten anlegen und verwalten.')}
            </div>
          </div>
          <button className="iconbtn" title={tx('Schließen')} onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        {body}
      </div>
    </div>
  );
}
