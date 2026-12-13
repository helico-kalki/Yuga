import { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { searchPlaces, type PlaceResult } from '../lib/geo';
import { tr } from '../lib/i18n';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onPick: (result: PlaceResult) => void;
  onClear?: () => void;
  placeholder?: string;
  ariaLabel?: string;
}

/**
 * Address field with a Photon result list. Search waits for a pause in
 * typing; picked names are not searched again.
 */
export function PlaceSearch({
  value,
  onChange,
  onPick,
  onClear,
  placeholder,
  ariaLabel,
}: Props) {
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [focusTick, setFocusTick] = useState(0);
  const suppress = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const query = value.trim();
    if (query === suppress.current) {
      setResults([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    suppress.current = null;
    if (
      document.activeElement !== inputRef.current ||
      query.length < 2 ||
      /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(query)
    ) {
      setResults([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      searchPlaces(query).then((rows) => {
        if (!alive) return;
        setResults(rows);
        setActive(0);
        setOpen(true);
        setLoading(false);
      });
    }, 550);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [value, focusTick]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const pick = (result: PlaceResult) => {
    suppress.current = result.name;
    onChange(result.name);
    setOpen(false);
    setResults([]);
    onPick(result);
  };

  const clear = () => {
    suppress.current = null;
    setResults([]);
    setOpen(false);
    onChange('');
    onClear?.();
  };

  return (
    <div className="place-search" ref={rootRef}>
      <div className="place-search-field">
        <Search size={12} className="place-search-icon" />
        <input
          ref={inputRef}
          className="field"
          value={value}
          placeholder={placeholder ?? tr('Adresse oder Ort')}
          aria-label={ariaLabel ?? placeholder ?? tr('Adresse oder Ort')}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => {
            /* Coordinate labels are a fallback – typing should replace them. */
            if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(value.trim())) {
              event.currentTarget.select();
            }
            if (results.length) setOpen(true);
            else setFocusTick((tick) => tick + 1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && results.length) {
              event.preventDefault();
              setOpen(true);
              setActive((index) => (index + 1) % results.length);
            } else if (event.key === 'ArrowUp' && results.length) {
              event.preventDefault();
              setActive((index) => (index - 1 + results.length) % results.length);
            } else if (event.key === 'Enter' && open && results[active]) {
              event.preventDefault();
              pick(results[active]);
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {loading ? (
          <Loader2 size={12} className="spin place-search-spinner" />
        ) : value ? (
          <button className="place-search-clear" onClick={clear} title={tr('Leeren')}>
            <X size={11} />
          </button>
        ) : null}
      </div>
      {open && (results.length > 0 || (!loading && value.trim().length >= 2)) && (
        <div className="place-results">
          {results.length === 0 ? (
            <div className="place-results-empty">{tr('Keine Treffer')}</div>
          ) : (
            results.map((result, index) => (
              <button
                key={`${result.point.lat}:${result.point.lon}:${index}`}
                className={`place-result ${index === active ? 'on' : ''}`}
                onPointerDown={(event) => event.preventDefault()}
                onPointerEnter={() => setActive(index)}
                onClick={() => pick(result)}
              >
                <span className="place-result-name">{result.name}</span>
                <span className="place-result-context">{result.context}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
