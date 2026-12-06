import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { tr } from '../lib/i18n';

interface GlyphGroup {
  label: string;
  /** Extra search words in German and English. */
  keywords: string;
  glyphs: string[];
}

const EMOJI_GROUPS: GlyphGroup[] = [
  {
    label: 'Gesichter',
    keywords: 'smile smiley face faces gesicht gesichter happy sad laugh emotion',
    glyphs: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🙂', '😊',
      '😇', '🥰', '😍', '🤩', '😎', '🤓', '🧐', '🤔', '🤨', '😐',
      '😴', '😪', '😌', '😔', '😢', '😭', '😤', '😠', '🤯', '🥳',
      '🤗', '🤭', '🤫', '😬', '🙃', '😉', '😋', '😜', '🤪', '🤑',
    ],
  },
  {
    label: 'Gestik',
    keywords: 'hand hands gesture people person gestik finger body',
    glyphs: [
      '👋', '🤚', '✋', '🖐️', '👌', '🤏', '✌️', '🤞', '🤟', '🤘',
      '👈', '👉', '👆', '👇', '👍', '👎', '✊', '👊', '🤛', '🤜',
      '👏', '🙌', '🫶', '🙏', '💪', '🧠', '👀', '🫰', '🤝', '✍️',
    ],
  },
  {
    label: 'Natur',
    keywords: 'nature natur plants pflanzen weather wetter food essen tiere animals',
    glyphs: [
      '🌱', '🌿', '🍀', '🌵', '🌴', '🌲', '🌳', '🌸', '🌼', '🌻',
      '🌹', '🍂', '🍁', '🌊', '🔥', '⭐', '🌙', '☀️', '⛅', '🌈',
      '❄️', '☕', '🍕', '🍔', '🍎', '🍋', '🍓', '🍰', '🐶', '🐱',
      '🦊', '🐼', '🦋', '🐝', '🌍', '🌞',
    ],
  },
  {
    label: 'Dinge',
    keywords: 'objects things ding tools arbeit work office tech',
    glyphs: [
      '💡', '🔔', '🎉', '🎈', '🎁', '✅', '❌', '⚡', '💎', '🎯',
      '🏆', '🎨', '🎵', '📌', '📎', '🔒', '🔑', '💻', '📱', '📷',
      '🎬', '🚀', '🛠️', '🧪', '🧲', '💾', '📚', '✏️', '📝', '🧩',
    ],
  },
  {
    label: 'Reisen',
    keywords: 'travel reisen transport places orte map maps',
    glyphs: [
      '🚗', '🚕', '🚲', '🛵', '✈️', '🚀', '🚢', '🏠', '🏢', '🗺️',
      '📍', '🏔️', '🏖️', '🌍', '🗼', '🎡', '🚉', '⛺', '🏝️', '🧭',
    ],
  },
  {
    label: 'Flaggen',
    keywords: 'flags flaggen countries länder world',
    glyphs: [
      '🇩🇪', '🇬🇧', '🇺🇸', '🇫🇷', '🇪🇸', '🇮🇹', '🇯🇵', '🇧🇷',
      '🇨🇦', '🇦🇺', '🇮🇳', '🇨🇳', '🇲🇽', '🇸🇪', '🇳🇱', '🇺🇳',
    ],
  },
];

const SYMBOL_GROUPS: GlyphGroup[] = [
  {
    label: 'Formen',
    keywords: 'shapes formen geometry geometry kreis circle square raute diamond',
    glyphs: [
      '◆', '●', '▲', '▼', '■', '○', '△', '▽', '□', '◇',
      '◈', '◉', '◎', '★', '☆', '✦', '✧', '✪', '✯', '❖',
      '⬟', '⬢', '⬣', '▣', '▤', '▥', '▦', '▧', '▨', '▩',
    ],
  },
  {
    label: 'Pfeile',
    keywords: 'arrows pfeile direction richtung',
    glyphs: [
      '→', '←', '↑', '↓', '↔', '↕', '⇒', '⇐', '⇑', '⇓',
      '⇔', '⇕', '↗', '↘', '↖', '↙', '⟶', '⟵', '⤴', '⤵',
      '↻', '↺', '⇄', '⇆', '➜', '➤', '➔', '⮕',
    ],
  },
  {
    label: 'Mathe',
    keywords: 'math mathe mathematik numbers zahlen calculus',
    glyphs: [
      '∞', '∑', '∏', '√', '∫', '≈', '≠', '≤', '≥', '±',
      '×', '÷', '∂', '∆', '∇', '∈', '∉', '∅', '∩', '∪',
      '⊂', '⊃', '∀', '∃', '∴', '∵', 'π', 'µ', 'Ω', '≡',
    ],
  },
  {
    label: 'Satzzeichen',
    keywords: 'punctuation satzzeichen typography text quotes',
    glyphs: [
      '§', '¶', '†', '‡', '•', '‰', '™', '©', '®', '°',
      '′', '″', '‹', '›', '«', '»', '„', '“', '”', '‚',
      '‘', '’', '…', '–', '—', '·', '¬', '¦', '¡', '¿',
    ],
  },
  {
    label: 'Sterne & Haken',
    keywords: 'stars sterne check haken marks status',
    glyphs: [
      '✓', '✔', '✗', '✘', '☑', '☒', '⚑', '⚐', '✱', '✲',
      '❗', '❓', '❕', '❔', '⁉', '‼', '✦', '✧', '✩', '✰',
    ],
  },
  {
    label: 'Sonstiges',
    keywords: 'misc sonstiges symbols zeichen music wetter weather',
    glyphs: [
      '☾', '☀', '☁', '☂', '⚡', '♠', '♣', '♥', '♦', '♪',
      '♫', '♯', '♭', '⚙', '⚖', '⚗', '⌘', '⌥', '⇧', '⌫',
      '↵', '⎋', '⌂', '☮', '☯', '⚛', '⚜', '☘',
    ],
  },
];

export function GlyphPicker({
  kind,
  value,
  onPick,
  onClose,
}: {
  kind: 'emoji' | 'symbol';
  value: string;
  onPick: (glyph: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('all');
  const searchRef = useRef<HTMLInputElement>(null);
  const groups = kind === 'emoji' ? EMOJI_GROUPS : SYMBOL_GROUPS;

  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return active === 'all' ? groups : groups.filter((group) => group.label === active);
    }
    return groups.filter(
      (group) =>
        group.label.toLowerCase().includes(needle) ||
        group.keywords.includes(needle) ||
        group.glyphs.includes(query.trim()),
    );
  }, [active, groups, query]);

  return createPortal(
    <div className="scrim" onMouseDown={onClose}>
      <div
        className="modal glyph-modal"
        role="dialog"
        aria-modal="true"
        aria-label={kind === 'emoji' ? tr('Emoji auswählen') : tr('Symbol auswählen')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <span className="modal-title">
            {kind === 'emoji' ? tr('Emoji auswählen') : tr('Symbol auswählen')}
          </span>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X size={14} />
          </button>
        </div>
        <div className="glyph-picker-body">
          <label className="glyph-search">
            <Search size={12} />
            <input
              ref={searchRef}
              value={query}
              placeholder={tr('Suchen')}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {!query.trim() && (
            <div className="glyph-tabs">
              {[{ label: 'Alle' }, ...groups].map((group) => (
                <button
                  key={group.label}
                  className={`glyph-tab ${active === group.label ? 'on' : ''}`}
                  onClick={() => setActive(group.label)}
                >
                  {tr(group.label)}
                </button>
              ))}
            </div>
          )}
          <div className="glyph-groups">
            {visible.length === 0 && (
              <p className="insp-empty" style={{ padding: '6px 2px' }}>
                {tr('Nichts gefunden.')}
              </p>
            )}
            {visible.map((group) => (
              <div className="glyph-group" key={group.label}>
                <div className="glyph-group-title mono">{tr(group.label)}</div>
                <div className={`glyph-picker-grid ${kind}`}>
                  {group.glyphs.map((glyph) => (
                    <button
                      key={glyph}
                      className={glyph === value ? 'on' : ''}
                      title={glyph}
                      onClick={() => onPick(glyph)}
                    >
                      {glyph}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
