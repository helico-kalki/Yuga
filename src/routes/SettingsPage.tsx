import { useEffect, useState } from 'react';
import {
  Check,
  History,
  Keyboard,
  Languages,
  Moon,
  MonitorSmartphone,
  PenTool,
  RotateCcw,
  Settings2,
  Sun,
  Type,
} from 'lucide-react';
import {
  DEFAULT_SHORTCUTS,
  DEFAULT_UI_SCALE,
  DEFAULT_UNDO_LIMIT,
  DEFAULT_PRESSURE_CURVE,
  DEFAULT_PRESSURE_MAX,
  DEFAULT_PRESSURE_MIN,
  MAX_PRESSURE_CURVE,
  MAX_PRESSURE_WIDTH,
  MAX_UI_SCALE,
  MAX_UNDO_LIMIT,
  MIN_PRESSURE_CURVE,
  MIN_PRESSURE_WIDTH,
  MIN_UI_SCALE,
  MIN_UNDO_LIMIT,
  SHORTCUT_IDS,
  formatShortcut,
  resetShortcuts,
  shortcutFromEvent,
  shortcutIsSafe,
  shortcutKeys,
  updateSettings,
  useSettings,
  type ShortcutId,
  type UiFont,
} from '../lib/settings';
import { useI18n, type MessageKey } from '../lib/i18n';

const SHORTCUT_LABEL_KEYS: Record<ShortcutId, MessageKey> = {
  palette: 'shortcut.palette',
  taskbar: 'shortcut.taskbar',
  layout1: 'shortcut.layout1',
  layout2: 'shortcut.layout2',
  layout3: 'shortcut.layout3',
  layout4: 'shortcut.layout4',
  layout0: 'shortcut.layout0',
};

const FONT_OPTIONS: { value: UiFont; key: MessageKey }[] = [
  { value: 'geist', key: 'settings.fontGeist' },
  { value: 'geistOnly', key: 'settings.fontGeistOnly' },
  { value: 'geistGrotesk', key: 'settings.fontGeistGrotesk' },
  { value: 'monoMartian', key: 'settings.fontMonoMartian' },
  { value: 'system', key: 'settings.fontSystem' },
];

/** The UI size labels sit 30 points below the raw scale (1.3 × shows as 100 %). */
const SCALE_LABEL_OFFSET = 30;
const scaleLabel = (scale: number) => Math.round(scale * 100) - SCALE_LABEL_OFFSET;

/** Pressure demo: a line of dots whose radius follows the curve. */
function PressurePreview({
  min,
  max,
  curve,
}: {
  min: number;
  max: number;
  curve: number;
}) {
  const dots = Array.from({ length: 64 }, (_, i) => i / 63);
  const xs = dots.map((_, index) => 8 + index * (224 / 63));
  const radii = dots.map((pressure) =>
    Math.max(0.4, 9 * (min + (max - min) * Math.pow(pressure, curve))),
  );
  const top = radii.map((radius, i) => `${xs[i].toFixed(1)} ${(14 - radius).toFixed(1)}`);
  const bottom = radii
    .map((radius, i) => `${xs[i].toFixed(1)} ${(14 + radius).toFixed(1)}`)
    .reverse();
  return (
    <svg className="pressure-preview" viewBox="0 0 240 28" aria-hidden="true">
      <path d={`M ${top.join(' L ')} L ${bottom.join(' L ')} Z`} />
    </svg>
  );
}

export function SettingsPage() {
  const settings = useSettings();
  const { t, language } = useI18n();
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const percent = scaleLabel(settings.uiScale);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 1400);
    return () => window.clearTimeout(timer);
  }, [saved]);

  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(null);
        setError('');
        return;
      }
      const combo = shortcutFromEvent(event);
      if (!combo) return;
      if (!shortcutIsSafe(combo)) {
        setError(t('settings.shortcutUnsafe'));
        return;
      }
      const conflict = SHORTCUT_IDS.find(
        (id) => id !== recording && settings.shortcuts[id] === combo,
      );
      if (conflict) {
        setError(
          t('settings.shortcutConflict', {
            combo: formatShortcut(combo, language),
            label: t(SHORTCUT_LABEL_KEYS[conflict]),
          }),
        );
        return;
      }
      updateSettings({ shortcuts: { [recording]: combo } });
      setRecording(null);
      setError('');
      setSaved(true);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, settings.shortcuts, t, language]);

  const setShortcut = (id: ShortcutId) => {
    setError('');
    setRecording(id);
  };

  return (
    <main className="settings-page">
      <div className="settings-wrap">
        <div className="settings-grid">
          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Sun />
              </span>
              <div>
                <h2>{t('settings.appearance')}</h2>
              </div>
            </div>
            <div className="theme-choice" role="group" aria-label={t('settings.appearance')}>
              <button
                className={settings.theme === 'dark' ? 'active' : ''}
                aria-pressed={settings.theme === 'dark'}
                onClick={() => {
                  updateSettings({ theme: 'dark' });
                  setSaved(true);
                }}
              >
                <Moon />
                <span>{t('settings.dark')}</span>
                {settings.theme === 'dark' && <Check className="theme-check" />}
              </button>
              <button
                className={settings.theme === 'light' ? 'active' : ''}
                aria-pressed={settings.theme === 'light'}
                onClick={() => {
                  updateSettings({ theme: 'light' });
                  setSaved(true);
                }}
              >
                <Sun />
                <span>{t('settings.light')}</span>
                {settings.theme === 'light' && <Check className="theme-check" />}
              </button>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <MonitorSmartphone />
              </span>
              <div>
                <h2>{t('settings.size')}</h2>
              </div>
            </div>
            <div className="scale-control">
              <div className="scale-value">
                <span className="mono">{percent}%</span>
                <button
                  className="settings-reset"
                  onClick={() => {
                    updateSettings({ uiScale: DEFAULT_UI_SCALE });
                    setSaved(true);
                  }}
                  disabled={settings.uiScale === DEFAULT_UI_SCALE}
                >
                  {t('settings.standard')}
                </button>
              </div>
              <input
                className="scale-range"
                type="range"
                min={scaleLabel(MIN_UI_SCALE)}
                max={scaleLabel(MAX_UI_SCALE)}
                step={1}
                value={percent}
                aria-label={t('settings.rangeAria')}
                onChange={(event) => {
                  updateSettings({
                    uiScale: (Number(event.target.value) + SCALE_LABEL_OFFSET) / 100,
                  });
                }}
              />
              <div className="scale-marks mono">
                <span>{scaleLabel(MIN_UI_SCALE)}%</span>
                <span>{scaleLabel(DEFAULT_UI_SCALE)}%</span>
                <span>{scaleLabel(MAX_UI_SCALE)}%</span>
              </div>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Languages />
              </span>
              <div>
                <h2>{t('settings.language')}</h2>
              </div>
            </div>
            <div className="theme-choice" role="group" aria-label={t('settings.language')}>
              <button
                className={settings.language === 'en' ? 'active' : ''}
                aria-pressed={settings.language === 'en'}
                onClick={() => {
                  updateSettings({ language: 'en' });
                  setSaved(true);
                }}
              >
                <span>{t('settings.english')}</span>
                {settings.language === 'en' && <Check className="theme-check" />}
              </button>
              <button
                className={settings.language === 'de' ? 'active' : ''}
                aria-pressed={settings.language === 'de'}
                onClick={() => {
                  updateSettings({ language: 'de' });
                  setSaved(true);
                }}
              >
                <span>{t('settings.german')}</span>
                {settings.language === 'de' && <Check className="theme-check" />}
              </button>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Type />
              </span>
              <div>
                <h2>{t('settings.font')}</h2>
              </div>
            </div>
            <div className="font-control">
              <select
                className="field settings-select"
                value={settings.font}
                aria-label={t('settings.font')}
                onChange={(event) => {
                  updateSettings({ font: event.target.value as UiFont });
                  setSaved(true);
                }}
              >
                {FONT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.key)}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <History />
              </span>
              <div>
                <h2>{t('settings.history')}</h2>
              </div>
            </div>
            <div className="scale-control">
              <div className="scale-value">
                <span className="mono">{settings.undoLimit}</span>
                <button
                  className="settings-reset"
                  onClick={() => {
                    updateSettings({ undoLimit: DEFAULT_UNDO_LIMIT });
                    setSaved(true);
                  }}
                  disabled={settings.undoLimit === DEFAULT_UNDO_LIMIT}
                >
                  {t('settings.standard')}
                </button>
              </div>
              <input
                className="scale-range"
                type="range"
                min={MIN_UNDO_LIMIT}
                max={MAX_UNDO_LIMIT}
                step={10}
                value={settings.undoLimit}
                aria-label={t('settings.historyAria')}
                onChange={(event) => {
                  updateSettings({ undoLimit: Number(event.target.value) });
                  setSaved(true);
                }}
              />
              <div className="scale-marks mono">
                <span>{MIN_UNDO_LIMIT}</span>
                <span>{DEFAULT_UNDO_LIMIT} {t('settings.defaultMark')}</span>
                <span>{MAX_UNDO_LIMIT}</span>
              </div>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <PenTool />
              </span>
              <div>
                <h2>{t('settings.pressure')}</h2>
              </div>
              <button
                className="settings-reset settings-reset-all"
                onClick={() => {
                  updateSettings({
                    pressureMin: DEFAULT_PRESSURE_MIN,
                    pressureMax: DEFAULT_PRESSURE_MAX,
                    pressureCurve: DEFAULT_PRESSURE_CURVE,
                  });
                  setSaved(true);
                }}
                disabled={
                  settings.pressureMin === DEFAULT_PRESSURE_MIN &&
                  settings.pressureMax === DEFAULT_PRESSURE_MAX &&
                  settings.pressureCurve === DEFAULT_PRESSURE_CURVE
                }
              >
                {t('settings.standard')}
              </button>
            </div>
            <div className="pressure-control">
              <label className="pressure-row">
                <span>{t('settings.pressureMin')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_PRESSURE_WIDTH * 100}
                  max={MAX_PRESSURE_WIDTH * 100}
                  step={1}
                  value={Math.round(settings.pressureMin * 100)}
                  onChange={(event) => {
                    updateSettings({ pressureMin: Number(event.target.value) / 100 });
                    setSaved(true);
                  }}
                />
                <span className="mono">{Math.round(settings.pressureMin * 100)}%</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.pressureMax')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_PRESSURE_WIDTH * 100}
                  max={MAX_PRESSURE_WIDTH * 100}
                  step={1}
                  value={Math.round(settings.pressureMax * 100)}
                  onChange={(event) => {
                    updateSettings({ pressureMax: Number(event.target.value) / 100 });
                    setSaved(true);
                  }}
                />
                <span className="mono">{Math.round(settings.pressureMax * 100)}%</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.pressureCurve')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_PRESSURE_CURVE}
                  max={MAX_PRESSURE_CURVE}
                  step={0.05}
                  value={settings.pressureCurve}
                  onChange={(event) => {
                    updateSettings({ pressureCurve: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.pressureCurve.toFixed(2)}×</span>
              </label>
            </div>
            <PressurePreview
              min={settings.pressureMin}
              max={settings.pressureMax}
              curve={settings.pressureCurve}
            />
          </section>

          <section className="settings-card settings-wide">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Keyboard />
              </span>
              <div>
                <h2>{t('settings.shortcuts')}</h2>
              </div>
              <button
                className="settings-reset settings-reset-all"
                onClick={() => {
                  resetShortcuts();
                  setRecording(null);
                  setError('');
                  setSaved(true);
                }}
              >
                <RotateCcw size={12} /> {t('settings.resetAll')}
              </button>
            </div>

            <div className="shortcut-list">
              {SHORTCUT_IDS.map((id) => {
                const combo = settings.shortcuts[id];
                const active = recording === id;
                const changed = combo !== DEFAULT_SHORTCUTS[id];
                const label = t(SHORTCUT_LABEL_KEYS[id]);
                return (
                  <div className={`shortcut-row ${active ? 'recording' : ''}`} key={id}>
                    <div className="shortcut-copy">
                      <span>{label}</span>
                      <span className="shortcut-hint mono">
                        {active
                          ? t('settings.listening')
                          : formatShortcut(combo, language)}
                      </span>
                    </div>
                    <div className="shortcut-actions">
                      <button
                        className={`shortcut-keys ${active ? 'active' : ''}`}
                        onClick={() => setShortcut(id)}
                        aria-label={t('settings.change', { label })}
                      >
                        {active ? (
                          <span className="shortcut-listening">
                            <Settings2 size={12} /> {t('settings.listeningShort')}
                          </span>
                        ) : (
                          shortcutKeys(combo, language).map((key) => (
                            <kbd className="kbd" key={key}>
                              {key}
                            </kbd>
                          ))
                        )}
                      </button>
                      <button
                        className="shortcut-reset"
                        title={t('settings.resetShortcutTitle')}
                        aria-label={t('settings.resetShortcut', { label })}
                        disabled={!changed}
                        onClick={() => {
                          updateSettings({
                            shortcuts: { [id]: DEFAULT_SHORTCUTS[id] },
                          });
                          setRecording(null);
                          setError('');
                          setSaved(true);
                        }}
                      >
                        <RotateCcw size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="shortcut-status" aria-live="polite">
              {error ? (
                <span className="shortcut-error">{error}</span>
              ) : saved ? (
                <span className="shortcut-saved">
                  <Check size={12} /> {t('settings.saved')}
                </span>
              ) : (
                <span className="shortcut-note">{t('settings.shortcutNote')}</span>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
