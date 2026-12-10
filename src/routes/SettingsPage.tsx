import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  FolderOpen,
  History,
  Keyboard,
  Languages,
  Map as MapIcon,
  Moon,
  MonitorSmartphone,
  PenTool,
  RotateCcw,
  Settings2,
  Sun,
  Trash2,
  Type,
  Unplug,
} from 'lucide-react';
import {
  DEFAULT_SHORTCUTS,
  DEFAULT_UI_SCALE,
  DEFAULT_UNDO_LIMIT,
  DEFAULT_PRESSURE_CURVE,
  DEFAULT_PRESSURE_MAX,
  DEFAULT_PRESSURE_MIN,
  DEFAULT_MAP_LABEL_OPACITY,
  DEFAULT_MAP_STREET_OPACITY,
  DEFAULT_OSM_BRIGHTNESS,
  DEFAULT_OSM_CONTRAST,
  DEFAULT_OSM_HUE,
  DEFAULT_OSM_SATURATION,
  MAX_OSM_BRIGHTNESS,
  MAX_OSM_CONTRAST,
  MAX_MAP_OVERLAY_OPACITY,
  MAX_OSM_HUE,
  MAX_OSM_SATURATION,
  MIN_OSM_BRIGHTNESS,
  MIN_OSM_CONTRAST,
  MIN_MAP_OVERLAY_OPACITY,
  MIN_OSM_HUE,
  MIN_OSM_SATURATION,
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
import { connectDataFolder, disconnectDataFolder } from '../lib/storage';
import {
  TAB_HISTORY_KEY,
  clearClosedTabs,
  forgetClosedTab,
  getClosedTabs,
  type ClosedTab,
} from '../lib/tabHistory';
import {
  getDataFolderState,
  reconnectDataFolder,
  subscribeDataFolder,
} from '../lib/dataFolder';

const SHORTCUT_LABEL_KEYS: Record<ShortcutId, MessageKey> = {
  palette: 'shortcut.palette',
  taskbar: 'shortcut.taskbar',
  layout1: 'shortcut.layout1',
  layout2: 'shortcut.layout2',
  layout3: 'shortcut.layout3',
  layout4: 'shortcut.layout4',
  layout0: 'shortcut.layout0',
  tabLast: 'shortcut.tabLast',
  tabReopen: 'shortcut.tabReopen',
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
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [error, setError] = useState('');
  const [closedTabs, setClosedTabs] = useState<ClosedTab[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void getClosedTabs().then((list) => {
        if (alive) setClosedTabs(list);
      });
    };
    load();
    const onChange = (event: Event) => {
      const key = (event as CustomEvent<{ key?: string }>).detail?.key;
      if (key === TAB_HISTORY_KEY) load();
    };
    window.addEventListener('yuga:prefs-changed', onChange);
    return () => {
      alive = false;
      window.removeEventListener('yuga:prefs-changed', onChange);
    };
  }, []);

  const reopenTab = async (tab: ClosedTab) => {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'yuga:open-tab', path: tab.path, title: tab.title },
        '*',
      );
    } else {
      navigate(tab.path);
    }
    await forgetClosedTab(tab.path);
  };
  const [saved, setSaved] = useState(false);
  const folder = useSyncExternalStore(
    subscribeDataFolder,
    getDataFolderState,
    getDataFolderState,
  );
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderNote, setFolderNote] = useState('');
  const percent = scaleLabel(settings.uiScale);

  const chooseFolder = async () => {
    setFolderBusy(true);
    setFolderNote('');
    try {
      const result = await connectDataFolder();
      if (result === 'imported') setFolderNote(t('settings.dataFolderImported'));
      else if (result === 'seeded') setFolderNote(t('settings.dataFolderSeeded'));
    } finally {
      setFolderBusy(false);
    }
  };

  const removeFolder = async () => {
    setFolderBusy(true);
    setFolderNote('');
    try {
      await disconnectDataFolder();
      setFolderNote(t('settings.dataFolderDisconnected'));
    } finally {
      setFolderBusy(false);
    }
  };

  const grantFolder = async () => {
    setFolderBusy(true);
    setFolderNote('');
    try {
      const ok = await reconnectDataFolder();
      if (ok) setFolderNote(t('settings.dataFolderReconnected'));
    } finally {
      setFolderBusy(false);
    }
  };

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

          <section className="settings-card settings-wide">
            <div className="settings-card-head">
              <span className="settings-icon">
                <FolderOpen />
              </span>
              <div>
                <h2>{t('settings.dataFolder')}</h2>
              </div>
            </div>
            <p className="settings-map-note">{t('settings.dataFolderNote')}</p>
            <div className="row" style={{ flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {folder.connected && (
                <>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--dim)' }}>
                    {folder.name}
                  </span>
                  <button
                    className="btn sm"
                    onClick={() => void chooseFolder()}
                    disabled={folderBusy}
                  >
                    {t('settings.dataFolderChange')}
                  </button>
                  <button
                    className="btn sm"
                    onClick={() => void removeFolder()}
                    disabled={folderBusy}
                  >
                    <Unplug size={12} /> {t('settings.dataFolderDisconnect')}
                  </button>
                </>
              )}
              {!folder.connected && folder.needsPermission && (
                <>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--dim)' }}>
                    {folder.name}
                  </span>
                  <button
                    className="btn sm primary"
                    onClick={() => void grantFolder()}
                    disabled={folderBusy}
                  >
                    {t('settings.dataFolderReconnect')}
                  </button>
                  <button
                    className="btn sm"
                    onClick={() => void chooseFolder()}
                    disabled={folderBusy}
                  >
                    {t('settings.dataFolderChange')}
                  </button>
                </>
              )}
              {!folder.connected && !folder.needsPermission && (
                <button
                  className="btn sm primary"
                  onClick={() => void chooseFolder()}
                  disabled={!folder.supported || folderBusy}
                >
                  <FolderOpen size={12} /> {t('settings.dataFolderChoose')}
                </button>
              )}
            </div>
            {!folder.supported && (
              <p className="settings-map-note">{t('settings.dataFolderUnsupported')}</p>
            )}
            {(folderNote || folder.error) && (
              <p className="settings-map-note">{folder.error ?? folderNote}</p>
            )}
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
                <MapIcon />
              </span>
              <div>
                <h2>{t('settings.map')}</h2>
              </div>
              <button
                className="settings-reset settings-reset-all"
                onClick={() => {
                  updateSettings({
                    osmHue: DEFAULT_OSM_HUE,
                    osmSaturation: DEFAULT_OSM_SATURATION,
                    osmBrightness: DEFAULT_OSM_BRIGHTNESS,
                    osmContrast: DEFAULT_OSM_CONTRAST,
                    mapStreetOpacity: DEFAULT_MAP_STREET_OPACITY,
                    mapLabelOpacity: DEFAULT_MAP_LABEL_OPACITY,
                  });
                  setSaved(true);
                }}
                disabled={
                  settings.osmHue === DEFAULT_OSM_HUE &&
                  settings.osmSaturation === DEFAULT_OSM_SATURATION &&
                  settings.osmBrightness === DEFAULT_OSM_BRIGHTNESS &&
                  settings.osmContrast === DEFAULT_OSM_CONTRAST &&
                  settings.mapStreetOpacity === DEFAULT_MAP_STREET_OPACITY &&
                  settings.mapLabelOpacity === DEFAULT_MAP_LABEL_OPACITY
                }
              >
                {t('settings.standard')}
              </button>
            </div>
            <p className="settings-map-note">{t('settings.mapNote')}</p>
            <div className="settings-subhead">{t('settings.mapTransparency')}</div>
            <div className="pressure-control">
              <label className="pressure-row">
                <span>{t('settings.mapStreets')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_MAP_OVERLAY_OPACITY}
                  max={MAX_MAP_OVERLAY_OPACITY}
                  step={1}
                  value={settings.mapStreetOpacity}
                  onChange={(event) => {
                    updateSettings({ mapStreetOpacity: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.mapStreetOpacity}%</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.mapPlaces')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_MAP_OVERLAY_OPACITY}
                  max={MAX_MAP_OVERLAY_OPACITY}
                  step={1}
                  value={settings.mapLabelOpacity}
                  onChange={(event) => {
                    updateSettings({ mapLabelOpacity: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.mapLabelOpacity}%</span>
              </label>
            </div>
            <div className="settings-subhead">{t('settings.mapColours')}</div>
            <div className="pressure-control">
              <label className="pressure-row">
                <span>{t('settings.mapHue')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_OSM_HUE}
                  max={MAX_OSM_HUE}
                  step={1}
                  value={settings.osmHue}
                  onChange={(event) => {
                    updateSettings({ osmHue: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.osmHue}°</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.mapSaturation')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_OSM_SATURATION}
                  max={MAX_OSM_SATURATION}
                  step={1}
                  value={settings.osmSaturation}
                  onChange={(event) => {
                    updateSettings({ osmSaturation: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.osmSaturation}%</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.mapBrightness')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_OSM_BRIGHTNESS}
                  max={MAX_OSM_BRIGHTNESS}
                  step={1}
                  value={settings.osmBrightness}
                  onChange={(event) => {
                    updateSettings({ osmBrightness: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.osmBrightness}%</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.mapContrast')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_OSM_CONTRAST}
                  max={MAX_OSM_CONTRAST}
                  step={1}
                  value={settings.osmContrast}
                  onChange={(event) => {
                    updateSettings({ osmContrast: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.osmContrast}%</span>
              </label>
            </div>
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

          <section className="settings-card settings-wide">
            <div className="settings-card-head">
              <span className="settings-icon">
                <History />
              </span>
              <div>
                <h2>{t('settings.tabHistory')}</h2>
              </div>
              <button
                className="settings-reset settings-reset-all"
                onClick={() => void clearClosedTabs()}
                disabled={!closedTabs.length}
              >
                <Trash2 size={12} /> {t('settings.tabHistoryClear')}
              </button>
            </div>
            <p className="settings-map-note">{t('settings.tabHistoryNote')}</p>
            {closedTabs.length ? (
              <div className="tab-history-list">
                {closedTabs.map((tab) => (
                  <button
                    key={tab.path}
                    className="tab-history-row"
                    onClick={() => void reopenTab(tab)}
                    title={t('settings.tabHistoryOpen', { title: tab.title ?? tab.path })}
                  >
                    <span className="tab-history-main">
                      <span className="tab-history-title">{tab.title ?? tab.path}</span>
                      <span className="tab-history-path mono">{tab.path}</span>
                    </span>
                    <span
                      className="tab-history-time mono"
                      aria-label={t('settings.tabHistoryClosed', {
                        time: new Date(tab.closedAt).toLocaleTimeString(
                          language === 'de' ? 'de-DE' : 'en-GB',
                          { hour: '2-digit', minute: '2-digit' },
                        ),
                      })}
                    >
                      {new Date(tab.closedAt).toLocaleTimeString(
                        language === 'de' ? 'de-DE' : 'en-GB',
                        { hour: '2-digit', minute: '2-digit' },
                      )}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="settings-map-note">{t('settings.tabHistoryEmpty')}</p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
