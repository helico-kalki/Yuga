import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Play, Search, Star, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import { previewSound, stopSoundPreview } from './sounds';
import {
  INSTRUMENT_GROUPS,
  instrumentGroupLabel,
  instrumentLabel,
} from './soundLibrary';
import type { VidInstrument } from './types';

interface SoundSelectProps {
  value: VidInstrument;
  onChange: (value: VidInstrument) => void;
  ariaLabel?: string;
  /** Favorite kit names in English, in favorite order. */
  favoriteKits?: string[];
  onToggleKitFavorite?: (kit: string) => void;
}

type Panel = 'kits' | 'all' | 'favorites' | string;

export function SoundSelect({
  value,
  onChange,
  ariaLabel,
  favoriteKits,
  onToggleKitFavorite,
}: SoundSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState<Panel>('kits');
  const searchRef = useRef<HTMLInputElement>(null);

  const kits = useMemo(() => INSTRUMENT_GROUPS.filter((group) => group.kit), []);
  const regular = useMemo(() => INSTRUMENT_GROUPS.filter((group) => !group.kit), []);
  const favorites = favoriteKits ?? [];
  const orderedKits = useMemo(() => {
    const pinned = favorites
      .map((label) => kits.find((group) => group.label === label))
      .filter((group): group is (typeof kits)[number] => !!group);
    return [...pinned, ...kits.filter((group) => !favorites.includes(group.label))];
  }, [kits, favorites]);

  useEffect(() => {
    if (!open) {
      stopSoundPreview();
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, [open]);

  const needle = query.trim().toLowerCase();

  const visibleGroups = useMemo(() => {
    if (needle) {
      return INSTRUMENT_GROUPS.map((group) => ({
        ...group,
        sounds: group.sounds.filter(
          (sound) =>
            sound.label.toLowerCase().includes(needle) ||
            group.label.toLowerCase().includes(needle),
        ),
      })).filter((group) => group.sounds.length > 0);
    }
    if (panel === 'all') return INSTRUMENT_GROUPS;
    if (panel === 'kits') return orderedKits;
    if (panel === 'favorites') {
      return orderedKits.filter((group) => favorites.includes(group.label));
    }
    return INSTRUMENT_GROUPS.filter((group) => group.label === panel);
  }, [needle, panel, kits, orderedKits, favorites]);

  const choose = (id: VidInstrument) => {
    onChange(id);
    setOpen(false);
  };

  const pickPanel = (next: Panel) => {
    setPanel(next);
    setQuery('');
  };

  return (
    <>
      <button
        type="button"
        className="field vid-sound-trigger"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel ?? tr('Klang')}
      >
        <span className="vid-sound-trigger-text">
          <span className="vid-sound-trigger-name">{instrumentLabel(value)}</span>
          <span className="vid-sound-trigger-group">{instrumentGroupLabel(value)}</span>
        </span>
        <ChevronDown size={13} />
      </button>

      {open && (
        <div
          className="vid-sound-scrim"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            className="vid-sound-modal"
            role="dialog"
            aria-modal="true"
            aria-label={tr('Klangbibliothek')}
          >
            <div className="vid-sound-head">
              <div className="vid-sound-title">
                <span className="mono">{tr('Klangbibliothek')}</span>
                <span>{tr('Klänge für MIDI-Clips')}</span>
              </div>
              <label className="vid-sound-search">
                <Search size={13} />
                <input
                  ref={searchRef}
                  value={query}
                  placeholder={tr('Klänge suchen …')}
                  aria-label={tr('Klänge suchen …')}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <button
                className="iconbtn"
                onClick={() => setOpen(false)}
                title={tr('Schließen')}
                aria-label={tr('Schließen')}
              >
                <X size={15} />
              </button>
            </div>

            <div className="vid-sound-hero">
              <span className="mono">{tr('Genre-Kits')}</span>
              <div className="vid-sound-kits">
                {orderedKits.map((group) => {
                  const favorite = favorites.includes(group.label);
                  return (
                    <div
                      key={group.label}
                      className={`vid-sound-kit ${favorite ? 'fav' : ''}`}
                    >
                      <button
                        type="button"
                        className={panel === group.label && !needle ? 'on' : ''}
                        onClick={() => pickPanel(group.label)}
                      >
                        {group.label.replace(/ Kits$/, '')}
                        <small>{group.sounds.length}</small>
                      </button>
                      <button
                        type="button"
                        className={`vid-sound-star ${favorite ? 'on' : ''}`}
                        onClick={() => onToggleKitFavorite?.(group.label)}
                        title={favorite ? tr('Favorit entfernen') : tr('Kit als Favorit markieren')}
                        aria-label={`${favorite ? tr('Favorit entfernen') : tr('Kit als Favorit markieren')}: ${group.label}`}
                        aria-pressed={favorite}
                      >
                        <Star size={11} fill={favorite ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  );
                })}
              </div>
              <p>
                {tr(
                  'Hardstyle, Techno und Frenchcore stehen im Mittelpunkt: Kicks, Leads, Bässe und Stabs für schnelle Tracks.',
                )}
              </p>
            </div>

            <div className="vid-sound-body">
              <nav className="vid-sound-nav" aria-label={tr('Kategorien')}>
                {favorites.length > 0 && (
                  <>
                    <button
                      type="button"
                      className={panel === 'favorites' && !needle ? 'on' : ''}
                      onClick={() => pickPanel('favorites')}
                    >
                      {tr('Favoriten')}
                      <small>{favorites.length}</small>
                    </button>
                    <div className="vid-sound-nav-sep" />
                  </>
                )}
                <button
                  type="button"
                  className={panel === 'kits' && !needle ? 'on' : ''}
                  onClick={() => pickPanel('kits')}
                >
                  {tr('Alle Kits')}
                </button>
                <button
                  type="button"
                  className={panel === 'all' && !needle ? 'on' : ''}
                  onClick={() => pickPanel('all')}
                >
                  {tr('Alle Klänge')}
                </button>
                <div className="vid-sound-nav-sep" />
                {orderedKits.map((group) => {
                  const favorite = favorites.includes(group.label);
                  return (
                    <div key={group.label} className="vid-sound-navrow">
                      <button
                        type="button"
                        className={`kit ${panel === group.label && !needle ? 'on' : ''}`}
                        onClick={() => pickPanel(group.label)}
                      >
                        {group.label}
                      </button>
                      <button
                        type="button"
                        className={`vid-sound-navstar ${favorite ? 'on' : ''}`}
                        onClick={() => onToggleKitFavorite?.(group.label)}
                        title={favorite ? tr('Favorit entfernen') : tr('Kit als Favorit markieren')}
                        aria-label={`${favorite ? tr('Favorit entfernen') : tr('Kit als Favorit markieren')}: ${group.label}`}
                        aria-pressed={favorite}
                      >
                        <Star size={10} fill={favorite ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  );
                })}
                <div className="vid-sound-nav-sep" />
                {regular.map((group) => (
                  <button
                    key={group.label}
                    type="button"
                    className={panel === group.label && !needle ? 'on' : ''}
                    onClick={() => pickPanel(group.label)}
                  >
                    {group.label}
                    <small>{group.sounds.length}</small>
                  </button>
                ))}
              </nav>

              <div className="vid-sound-results">
                {visibleGroups.length ? (
                  visibleGroups.map((group) => (
                    <section key={group.label} className="vid-sound-group">
                      <h3 className={group.kit ? 'kit' : ''}>
                        {group.label}
                        <span className="mono">{group.sounds.length}</span>
                      </h3>
                      <div className="vid-sound-grid">
                        {group.sounds.map((sound) => (
                          <div
                            key={sound.id}
                            className={`vid-sound-item ${value === sound.id ? 'on' : ''}`}
                            title={sound.id}
                          >
                            <button
                              type="button"
                              className="vid-sound-choose"
                              onClick={() => choose(sound.id)}
                            >
                              <span>{sound.label}</span>
                              {value === sound.id && <Check size={13} />}
                            </button>
                            <button
                              type="button"
                              className="vid-sound-play"
                              title={tr('Probe anhören')}
                              aria-label={`${tr('Probe anhören')}: ${sound.label}`}
                              onClick={() => previewSound(sound.id)}
                            >
                              <Play size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))
                ) : (
                  <p className="vid-sound-empty">{tr('Keine Klänge gefunden')}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
