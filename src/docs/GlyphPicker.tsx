import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import { RECORD_ICON_OPTIONS, RecordIcon } from '../lib/recordIcons';

interface GlyphGroup {
  label: string;
  /** Extra search words in German and English. */
  keywords: string;
  glyphs: string[];
  /** Bigger sets are laid out denser than the emoji sets. */
  dense?: boolean;
  /** Emoji sets render in the colour emoji font, never a symbol font. */
  emoji?: boolean;
  /** Render the shared Yuga icon set instead of text glyphs. */
  icons?: boolean;
}

/** Stored marker for an icon glyph inside a text-glyph widget. */
export const ICON_GLYPH_PREFIX = 'icon:';
export const isIconGlyph = (glyph?: string) => !!glyph?.startsWith(ICON_GLYPH_PREFIX);
export const iconGlyphId = (glyph?: string) =>
  isIconGlyph(glyph) ? glyph!.slice(ICON_GLYPH_PREFIX.length) : '';

/**
 * Emoji should always be the colourful variant. A variation selector asks the
 * text engine for emoji presentation even when the run uses a text face.
 */
export const emojiVariant = (glyph: string): string => {
  if (glyph.includes('\uFE0F') || glyph.includes('\u200D')) return glyph;
  if (/[\u{1F1E6}-\u{1F1FF}]/u.test(glyph)) return glyph; // flags stay as-is
  return /\p{Extended_Pictographic}/u.test(glyph) ? `${glyph}\uFE0F` : glyph;
};

/**
 * A whole Unicode block as a list of glyphs. Control, format and combining
 * code points are dropped: they render as boxes and cannot be picked.
 */
const block = (from: number, to: number): string[] => {
  const glyphs: string[] = [];
  for (let code = from; code <= to; code += 1) {
    const char = String.fromCodePoint(code);
    if (/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{M}\p{Z}]/u.test(char)) continue;
    glyphs.push(char);
  }
  return glyphs;
};

/* Emoji sets: hand-picked, because their blocks are full of unassigned slots. */
const FACES = [
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🙂', '😊', '😇', '🥰', '😍', '🤩', '😎',
  '🤓', '🧐', '🤔', '🤨', '😐', '😴', '😪', '😌', '😔', '😢', '😭', '😤', '😠', '🤯', '🥳',
  '🤗', '🤭', '🤫', '😬', '🙃', '😉', '😋', '😜', '🤪', '🤑', '🥲', '🥹', '🫠', '🫡', '🫣',
  '🫤', '🫥', '🤠', '🤡', '👻', '💀', '🤖', '🎃', '😈', '🤍', '🤎', '🖤', '💔', '💖', '💘',
];

const HANDS = [
  '👋', '🤚', '✋', '🖐️', '👌', '🤏', '✌️', '🤞', '🤟', '🤘', '👈', '👉', '👆', '👇', '👍',
  '👎', '✊', '👊', '🤛', '🤜', '👏', '🙌', '🫶', '🙏', '💪', '🧠', '👀', '🫰', '🤝', '✍️',
  '🧑', '👩', '👨', '👶', '🧓', '🧑‍💻', '🧑‍🎨', '🧑‍🔬', '🕺', '💃', '🏃', '🧘', '🚶', '🧍',
];

const NATURE = [
  '🌱', '🌿', '🍀', '🌵', '🌴', '🌲', '🌳', '🌸', '🌼', '🌻', '🌹', '🍂', '🍁', '🌊', '🔥',
  '⭐', '🌙', '☀️', '⛅', '🌈', '❄️', '🐶', '🐱', '🦊', '🐼', '🦋', '🐝', '🌍', '🌞', '🐢',
  '🐳', '🦉', '🐺', '🦁', '🐸', '🐙', '🌵', '🌾', '🍄', '🪴',
];

const FOOD = [
  '☕', '🍵', '🥤', '🍕', '🍔', '🌮', '🍣', '🍜', '🍎', '🍋', '🍓', '🍒', '🍑', '🍇', '🍉',
  '🍰', '🎂', '🍪', '🍩', '🍫', '🍿', '🥐', '🥕', '🥑', '🧀', '🍺', '🍷', '🥂', '🧊',
];

const TRAVEL = [
  '🚗', '🚕', '🚲', '🛵', '✈️', '🚀', '🚢', '🏠', '🏢', '🗺️', '📍', '🏔️', '🏖️', '🗼', '🎡',
  '🚉', '⛺', '🏝️', '🧭', '🚦', '🚧', '🏁', '🛑', '🌐', '🗿', '🏰', '🌋', '🏕️', '🛤️',
];

const THINGS = [
  '💡', '🔔', '🎉', '🎈', '🎁', '✅', '❌', '⚡', '💎', '🎯', '🏆', '🎨', '🎵', '📌', '📎',
  '🔒', '🔑', '💻', '📱', '📷', '🎬', '🛠️', '🧪', '🧲', '💾', '📚', '✏️', '📝', '🧩', '🔍',
  '🖨️', '📊', '📈', '📉', '🗂️', '📁', '🗑️', '⏱️', '⌛', '🕹️',
];

const SYMBOL_GROUPS: GlyphGroup[] = [
  {
    label: 'Gesichter',
    keywords: 'smile smiley face faces gesicht gesichter happy sad laugh emotion stimmung',
    glyphs: FACES,
    emoji: true,
  },
  {
    label: 'Gestik',
    keywords: 'hand hands gesture people person gestik finger body mensch leute',
    glyphs: HANDS,
    emoji: true,
  },
  {
    label: 'Natur',
    keywords: 'nature natur plants pflanzen weather wetter tiere animals tier',
    glyphs: NATURE,
    emoji: true,
  },
  {
    label: 'Essen',
    keywords: 'food essen trinken drinks kaffee coffee fruit obst',
    glyphs: FOOD,
    emoji: true,
  },
  {
    label: 'Reisen',
    keywords: 'travel reisen transport places orte map maps fahrzeug',
    glyphs: TRAVEL,
    emoji: true,
  },
  {
    label: 'Dinge',
    keywords: 'objects things ding tools arbeit work office tech werkzeug',
    glyphs: THINGS,
    emoji: true,
  },
  {
    label: 'Flaggen',
    keywords: 'flags flaggen countries länder world welt',
    emoji: true,
    glyphs: [
      '🇩🇪', '🇬🇧', '🇺🇸', '🇫🇷', '🇪🇸', '🇮🇹', '🇯🇵', '🇧🇷', '🇨🇦', '🇦🇺', '🇮🇳', '🇨🇳',
      '🇲🇽', '🇸🇪', '🇳🇱', '🇺🇳', '🇵🇱', '🇹🇷', '🇰🇷', '🇨🇭',
    ],
  },
  {
    label: 'Pfeile',
    keywords: 'arrows pfeile direction richtung',
    glyphs: [...block(0x2190, 0x21ff), ...block(0x27f0, 0x27ff)],
    dense: true,
  },
  {
    label: 'Mathe',
    keywords: 'math mathe mathematik numbers zahlen calculus operatoren',
    glyphs: [...block(0x2200, 0x22ff), ...block(0x2a00, 0x2aff)],
    dense: true,
  },
  {
    label: 'Griechisch',
    keywords: 'greek griechisch alphabet alpha beta omega',
    glyphs: block(0x0370, 0x03ff),
    dense: true,
  },
  {
    label: 'Kyrillisch',
    keywords: 'cyrillic kyrillisch russian russisch alphabet',
    glyphs: block(0x0400, 0x04ff),
    dense: true,
  },
  {
    label: 'Währung',
    keywords: 'currency währung money geld dollar euro',
    glyphs: block(0x20a0, 0x20bf),
    dense: true,
  },
  {
    label: 'Satzzeichen',
    keywords: 'punctuation satzzeichen typography text quotes anführung',
    glyphs: [...block(0x2000, 0x206f), ...block(0x00a1, 0x00bf)],
    dense: true,
  },
  {
    label: 'Nummern',
    keywords: 'numbers nummern superscript subscript hochgestellt tiefgestellt fractions',
    glyphs: [...block(0x2070, 0x209f), ...block(0x2150, 0x218f)],
    dense: true,
  },
  {
    label: 'Formen',
    keywords: 'shapes formen geometry geometrie kreis circle square raute diamond',
    glyphs: [...block(0x25a0, 0x25ff), ...block(0x2b00, 0x2bff)],
    dense: true,
  },
  {
    label: 'Rahmen',
    keywords: 'box drawing rahmen linien lines table tabelle blocks',
    glyphs: [...block(0x2500, 0x257f), ...block(0x2580, 0x259f)],
    dense: true,
  },
  {
    label: 'Zeichen',
    keywords: 'symbols misc zeichen wetter weather hearts herzen card karten',
    glyphs: [...block(0x2600, 0x26ff), ...block(0x2700, 0x27bf)],
    dense: true,
  },
  {
    label: 'Buchstaben',
    keywords: 'letterlike buchstaben typographic symbols',
    glyphs: block(0x2100, 0x214f),
    dense: true,
  },
  {
    label: 'Tastatur',
    keywords: 'keyboard tastatur technical technisch ui',
    glyphs: block(0x2300, 0x23ff),
    dense: true,
  },
  {
    label: 'Musik',
    keywords: 'music musik notes noten instrument',
    glyphs: [...block(0x2669, 0x266f), ...block(0x1d100, 0x1d1ff)],
    dense: true,
  },
];

/** A short row of glyphs for compact previews. */
export const QUICK_GLYPHS = [
  ...FACES.slice(0, 8),
  ...THINGS.slice(0, 8),
  ...SYMBOL_GROUPS.find((group) => group.label === 'Formen')!.glyphs.slice(0, 8),
];

export function GlyphPicker({
  value,
  onPick,
  onClose,
  title,
  icons = false,
}: {
  value: string;
  onPick: (glyph: string) => void;
  onClose: () => void;
  title?: string;
  /** Include the icon set used across Yuga next to the text glyphs. */
  icons?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('Alle');
  const [picked, setPicked] = useState(value);
  const searchRef = useRef<HTMLInputElement>(null);
  const groups = useMemo<GlyphGroup[]>(() => {
    if (!icons) return SYMBOL_GROUPS;
    return [
      ...SYMBOL_GROUPS,
      {
        label: 'Yuga',
        keywords:
          'yuga icons symbole icon database datenbank task aufgabe calendar kalender pin star heart mail',
        glyphs: [],
        icons: true,
      },
    ];
  }, [icons]);
  const iconMatches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return RECORD_ICON_OPTIONS;
    return RECORD_ICON_OPTIONS.filter(
      (option) =>
        option.id.includes(needle) ||
        tr(option.label).toLowerCase().includes(needle) ||
        option.label.toLowerCase().includes(needle),
    );
  }, [query]);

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
      return active === 'Alle' ? groups : groups.filter((group) => group.label === active);
    }
    return groups
      .map((group) => {
        if (group.icons) return iconMatches.length ? group : null;
        if (group.label.toLowerCase().includes(needle) || group.keywords.includes(needle)) {
          return group;
        }
        const hits = group.glyphs.filter((glyph) => glyph === query.trim());
        return hits.length ? { ...group, glyphs: hits } : null;
      })
      .filter((group): group is GlyphGroup => Boolean(group));
  }, [active, groups, iconMatches.length, query]);

  return createPortal(
    <div className="scrim" onMouseDown={onClose}>
      <div
        className="modal glyph-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title ?? tr('Symbol auswählen')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <span className="modal-title">{title ?? tr('Symbol auswählen')}</span>
          <div className="glyph-head-actions">
            <button className="btn sm" onClick={onClose}>
              {tr('Fertig')}
            </button>
            <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
              <X size={14} />
            </button>
          </div>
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
              {['Alle', ...groups.map((group) => group.label)].map((label) => (
                <button
                  key={label}
                  className={`glyph-tab ${active === label ? 'on' : ''}`}
                  onClick={() => setActive(label)}
                >
                  {tr(label)}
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
                <div
                  className={`glyph-picker-grid ${group.emoji ? 'emoji' : 'symbol'}${
                    group.dense || group.glyphs.length > 60 ? ' dense' : ''
                  }`}
                >
                  {group.icons
                    ? iconMatches.map((option) => {
                        const marker = `${ICON_GLYPH_PREFIX}${option.id}`;
                        return (
                          <button
                            key={option.id}
                            className={`glyph-icon-btn ${marker === picked ? 'on' : ''}`}
                            title={tr(option.label)}
                            onClick={() => {
                              setPicked(marker);
                              onPick(marker);
                            }}
                          >
                            <RecordIcon icon={option.id} size={18} />
                          </button>
                        );
                      })
                    : group.glyphs.map((glyph, index) => (
                        <button
                          key={`${glyph}-${index}`}
                          className={glyph === picked ? 'on' : ''}
                          title={glyph}
                          onClick={() => {
                            const next = emojiVariant(glyph);
                            setPicked(glyph);
                            onPick(next);
                          }}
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
