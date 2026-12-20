import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Check,
  Clock,
  Cloud,
  ChevronDown,
  CloudSun,
  PieChart,
  History,
  Keyboard,
  Languages,
  Map as MapIcon,
  Moon,
  MonitorSmartphone,
  Navigation,
  PenTool,
  RotateCcw,
  Settings2,
  Sun,
  Trash2,
  Type,
} from 'lucide-react';
import {
  DEFAULT_SHORTCUTS,
  DEFAULT_UI_SCALE,
  defaultUiScale,
  isTouchUi,
  DEFAULT_UNDO_LIMIT,
  DEFAULT_FONT_WEIGHT,
  DEFAULT_DISPLAY_FONT_WEIGHT,
  DEFAULT_CODE_FONT_WEIGHT,
  MIN_CODE_FONT_WEIGHT,
  MAX_CODE_FONT_WEIGHT,
  DEFAULT_PRESSURE_CURVE,
  DEFAULT_PRESSURE_MAX,
  DEFAULT_PRESSURE_MIN,
  DEFAULT_SNAP_RADIUS_X,
  DEFAULT_SNAP_RADIUS_Y,
  MIN_SNAP_RADIUS,
  MAX_SNAP_RADIUS,
  DEFAULT_SNAP_CANDIDATE_RADIUS,
  MIN_SNAP_CANDIDATE_RADIUS,
  MAX_SNAP_CANDIDATE_RADIUS,
  INFINITE_SNAP_CANDIDATE_RADIUS,
  DEFAULT_MAP_LABEL_OPACITY,
  DEFAULT_MAP_STREET_OPACITY,
  DEFAULT_MAP_BIKE_OPACITY,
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
  MAX_FONT_WEIGHT,
  MAX_UI_SCALE,
  MAX_UNDO_LIMIT,
  MIN_PRESSURE_CURVE,
  MIN_PRESSURE_WIDTH,
  MIN_FONT_WEIGHT,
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
} from '../lib/settings';
import { fontStack } from '../lib/fonts';
import { FontMenu } from '../docs/FontMenu';
import { useI18n, type MessageKey } from '../lib/i18n';
import { listFiles, type WorkspaceFile } from '../lib/storage';
import {
  TAB_HISTORY_KEY,
  clearClosedTabs,
  forgetClosedTab,
  getClosedTabs,
  type ClosedTab,
} from '../lib/tabHistory';
import { appById } from '../lib/apps';
import { readUsageStats, type UsageEntry } from '../lib/usageStats';
import { useCloudSyncState } from '../lib/cloudSync';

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

const SETTINGS_SECTIONS: {
  id: string;
  key: MessageKey;
  icon: ComponentType<{ size?: number }>;
}[] = [
  { id: 'settings-sec-usage', key: 'settings.usage', icon: Clock },
  { id: 'settings-sec-tab-history', key: 'settings.tabHistory', icon: History },
  { id: 'settings-sec-appearance', key: 'settings.appearance', icon: Sun },
  { id: 'settings-sec-size', key: 'settings.size', icon: MonitorSmartphone },
  { id: 'settings-sec-language', key: 'settings.language', icon: Languages },
  { id: 'settings-sec-history', key: 'settings.history', icon: RotateCcw },
  { id: 'settings-sec-cloud', key: 'settings.cloudSync', icon: Cloud },
  { id: 'settings-sec-font', key: 'settings.font', icon: Type },
  { id: 'settings-sec-pressure', key: 'settings.pressure', icon: PenTool },
  { id: 'settings-sec-snap', key: 'settings.snap', icon: Settings2 },
  { id: 'settings-sec-map', key: 'settings.map', icon: MapIcon },
  { id: 'settings-sec-navigation', key: 'settings.nav', icon: Navigation },
  { id: 'settings-sec-shortcuts', key: 'settings.shortcuts', icon: Keyboard },
];

/** The UI size labels sit 30 points below the raw scale on desktop (1.3 × shows as 100 %). */
const SCALE_LABEL_OFFSET = 30;
const scaleLabel = (scale: number, offset = SCALE_LABEL_OFFSET) =>
  Math.round(scale * 100) - offset;

const formatBytes = (bytes: number) => {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return `${bytes} B`;
};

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

type UsagePeriod = 'today' | '7d' | '30d' | 'all';
type UsageChartType = 'pie' | 'bar';

interface UsageSlice {
  id: string;
  label: string;
  sublabel?: string;
  seconds: number;
  opens: number;
  color: string;
}

const USAGE_COLORS = [
  '#F5B23D',
  '#7CC5FF',
  '#5FE0A0',
  '#C084FC',
  '#E0679A',
  '#5CC8A1',
  '#E4B96A',
  '#8B9DFF',
  '#66C8E8',
  '#8FE3A8',
];

const usageDayKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const usagePeriodStart = (period: UsagePeriod) => {
  if (period === 'all') return '';
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (period === '7d') date.setDate(date.getDate() - 6);
  if (period === '30d') date.setDate(date.getDate() - 29);
  return usageDayKey(date);
};

const formatUsageTime = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m`;
  return `${total}s`;
};

function summarizeUsage(
  entries: UsageEntry[],
  group: 'app' | 'file',
  fileNames: Map<string, string>,
  fileApps: Map<string, string>,
): UsageSlice[] {
  const groups = new Map<string, { seconds: number; opens: number }>();
  for (const entry of entries) {
    const id = group === 'app' ? entry.appId : entry.fileId;
    if (!id) continue;
    const current = groups.get(id) ?? { seconds: 0, opens: 0 };
    current.seconds += entry.seconds;
    current.opens += entry.opens;
    groups.set(id, current);
  }
  const slices = [...groups.entries()]
    .map(([id, value]) => {
      const app = appById(group === 'app' ? id : fileApps.get(id) ?? '');
      const fallback = group === 'app' ? id : id.slice(0, 10);
      return {
        id,
        label: group === 'app' ? app?.name ?? fallback : fileNames.get(id) ?? fallback,
        sublabel: group === 'file' ? app?.name ?? fileApps.get(id) : undefined,
        seconds: value.seconds,
        opens: value.opens,
        color: '',
      };
    })
    .filter((slice) => slice.seconds > 0 || slice.opens > 0)
    .sort((a, b) => b.seconds - a.seconds || b.opens - a.opens);
  return slices.map((slice, index) => ({
    ...slice,
    color: USAGE_COLORS[index % USAGE_COLORS.length],
  }));
}

function UsageChartPanel({
  title,
  items,
  mode,
  otherLabel,
}: {
  title: string;
  items: UsageSlice[];
  mode: UsageChartType;
  otherLabel: string;
}) {
  const { t } = useI18n();
  const total = items.reduce((sum, item) => sum + item.seconds, 0);
  const totalOpens = items.reduce((sum, item) => sum + item.opens, 0);
  const max = items.length > 8 ? 7 : items.length;
  const shown =
    mode === 'pie' && items.length > 8
      ? [
          ...items.slice(0, max),
          {
            id: 'other',
            label: otherLabel,
            seconds: items.slice(max).reduce((sum, item) => sum + item.seconds, 0),
            opens: items.slice(max).reduce((sum, item) => sum + item.opens, 0),
            color: '#7b8494',
          },
        ]
      : items;

  let cursor = 0;
  const stops = shown
    .map((item) => {
      const start = cursor;
      cursor += total ? (item.seconds / total) * 100 : 0;
      return `${item.color} ${start}% ${cursor}%`;
    })
    .join(', ');

  return (
    <section className="usage-panel">
      <div className="usage-panel-head">
        <span>{title}</span>
        <span className="mono">
          {formatUsageTime(total)} · {totalOpens}×
        </span>
      </div>
      {!items.length ? (
        <p className="settings-map-note">{t('settings.usageEmpty')}</p>
      ) : mode === 'pie' ? (
        <div className="usage-pie-row">
          <div
            className="usage-pie"
            style={{ background: total > 0 && stops ? `conic-gradient(${stops})` : 'var(--line)' }}
            role="img"
            aria-label={title}
          >
            <span className="usage-pie-hole">
              <strong>{formatUsageTime(total)}</strong>
              <small>{t('settings.usageTotal')}</small>
            </span>
          </div>
          <div className="usage-legend">
            {shown.map((item) => (
              <div className="usage-legend-row" key={item.id}>
                <i style={{ background: item.color }} />
                <span title={item.label}>{item.label}</span>
                <em>{formatUsageTime(item.seconds)}</em>
                <small>{item.opens}×</small>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="usage-bars">
          {items.map((item) => (
            <div className="usage-bar-row" key={item.id}>
              <div className="usage-bar-label">
                <span title={item.label}>{item.label}</span>
                {item.sublabel && <small>{item.sublabel}</small>}
                <em>
                  {formatUsageTime(item.seconds)} · {item.opens}×
                </em>
              </div>
              <div className="usage-bar-track">
                <i
                  style={{
                    width: total ? `${Math.max(2, (item.seconds / total) * 100)}%` : '0%',
                    background: item.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function SettingsPage() {
  const settings = useSettings();
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [error, setError] = useState('');
  const [closedTabs, setClosedTabs] = useState<ClosedTab[]>([]);
  const [usage, setUsage] = useState<UsageEntry[]>([]);
  const [usageFiles, setUsageFiles] = useState<WorkspaceFile[]>([]);
  const [usagePeriod, setUsagePeriod] = useState<UsagePeriod>('7d');
  const [usageChart, setUsageChart] = useState<UsageChartType>('bar');
  const [openPanels, setOpenPanels] = useState({ usage: false, tabHistory: false });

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

  useEffect(() => {
    let alive = true;
    const loadUsage = () => {
      void readUsageStats()
        .then((entries) => {
          if (alive) setUsage(entries);
        })
        .catch(() => {
          /* statistics stay empty if local storage is unavailable */
        });
    };
    const loadFiles = () => {
      void listFiles()
        .then((files) => {
          if (alive) setUsageFiles(files);
        })
        .catch(() => {
          /* keep the last known names */
        });
    };
    loadUsage();
    loadFiles();
    window.addEventListener('yuga:usage-changed', loadUsage);
    window.addEventListener('yuga:files-changed', loadFiles);
    return () => {
      alive = false;
      window.removeEventListener('yuga:usage-changed', loadUsage);
      window.removeEventListener('yuga:files-changed', loadFiles);
    };
  }, []);

  const usageFileNames = useMemo(
    () => new Map(usageFiles.map((file) => [file.id, file.name])),
    [usageFiles],
  );
  const usageFileApps = useMemo(
    () => new Map(usageFiles.map((file) => [file.id, file.app])),
    [usageFiles],
  );
  const filteredUsage = useMemo(() => {
    const start = usagePeriodStart(usagePeriod);
    return start ? usage.filter((entry) => entry.day >= start) : usage;
  }, [usage, usagePeriod]);
  const appUsage = useMemo(
    () => summarizeUsage(filteredUsage, 'app', usageFileNames, usageFileApps),
    [filteredUsage, usageFileNames, usageFileApps],
  );
  const fileUsage = useMemo(
    () => summarizeUsage(filteredUsage, 'file', usageFileNames, usageFileApps),
    [filteredUsage, usageFileNames, usageFileApps],
  );
  const usageSeconds = filteredUsage.reduce((sum, entry) => sum + entry.seconds, 0);
  const usageOpens = filteredUsage.reduce((sum, entry) => sum + entry.opens, 0);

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
  const cloud = useCloudSyncState();
  /* Touch screens count 1:1 as 100 %, so their natural default reads 100 %. */
  const scaleOffset = isTouchUi() ? 0 : SCALE_LABEL_OFFSET;
  const standardScale = defaultUiScale();
  const percent = scaleLabel(settings.uiScale, scaleOffset);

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
      <div className="settings-layout">
        <aside className="settings-side">
          <nav className="settings-side-nav" aria-label={t('settings.quickNav')}>
            <span className="settings-nav-title mono">{t('settings.quickNav')}</span>
            {SETTINGS_SECTIONS.map((section) => (
              <button
                key={section.id}
                onClick={() =>
                  document
                    .getElementById(section.id)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              >
                <section.icon size={13} />
                <span>{t(section.key)}</span>
              </button>
            ))}
          </nav>
        </aside>
        <div className="settings-wrap">
          <div className="settings-grid">
            <section
              className={`settings-card settings-collapsible${openPanels.usage ? ' settings-wide open' : ''}`}
            >
              <div className="settings-card-head settings-collapse-head">
                <span className="settings-icon">
                  <Clock />
                </span>
                <div>
                  <h2 id="settings-sec-usage">{t('settings.usage')}</h2>
                </div>
                <button
                  type="button"
                  className="settings-collapse-toggle"
                  aria-expanded={openPanels.usage}
                  aria-label={t('settings.usage')}
                  onClick={() =>
                    setOpenPanels((panels) => ({ ...panels, usage: !panels.usage }))
                  }
                >
                  <ChevronDown size={14} />
                </button>
              </div>
              {openPanels.usage && (
                <>
                  <p className="settings-map-note">{t('settings.usageNote')}</p>
                  <div className="usage-controls">
                    <div
                      className="usage-segment"
                      role="group"
                      aria-label={t('settings.usagePeriod')}
                    >
                      {([
                        ['today', 'settings.usageToday'],
                        ['7d', 'settings.usage7d'],
                        ['30d', 'settings.usage30d'],
                        ['all', 'settings.usageAll'],
                      ] as const).map(([period, key]) => (
                        <button
                          key={period}
                          className={usagePeriod === period ? 'active' : ''}
                          onClick={() => setUsagePeriod(period)}
                          aria-pressed={usagePeriod === period}
                        >
                          {t(key)}
                        </button>
                      ))}
                    </div>
                    <div
                      className="usage-segment"
                      role="group"
                      aria-label={t('settings.usageChart')}
                    >
                      <button
                        className={usageChart === 'pie' ? 'active' : ''}
                        onClick={() => setUsageChart('pie')}
                        aria-pressed={usageChart === 'pie'}
                      >
                        <PieChart size={12} /> {t('settings.usagePie')}
                      </button>
                      <button
                        className={usageChart === 'bar' ? 'active' : ''}
                        onClick={() => setUsageChart('bar')}
                        aria-pressed={usageChart === 'bar'}
                      >
                        <BarChart3 size={12} /> {t('settings.usageBar')}
                      </button>
                    </div>
                  </div>
                  <div className="usage-summary">
                    <div>
                      <span>{t('settings.usageScreenTime')}</span>
                      <strong>{formatUsageTime(usageSeconds)}</strong>
                    </div>
                    <div>
                      <span>{t('settings.usageOpened')}</span>
                      <strong>{usageOpens}×</strong>
                    </div>
                  </div>
                  <div className="usage-grid">
                    <UsageChartPanel
                      title={t('settings.usageByApp')}
                      items={appUsage}
                      mode={usageChart}
                      otherLabel={t('settings.usageOther')}
                    />
                    <UsageChartPanel
                      title={t('settings.usageByFile')}
                      items={fileUsage}
                      mode={usageChart}
                      otherLabel={t('settings.usageOther')}
                    />
                  </div>
                </>
              )}
            </section>

            <section
              className={`settings-card settings-collapsible${openPanels.tabHistory ? ' settings-wide open' : ''}`}
            >
              <div className="settings-card-head settings-collapse-head">
                <span className="settings-icon">
                  <History />
                </span>
                <div>
                  <h2 id="settings-sec-tab-history">{t('settings.tabHistory')}</h2>
                </div>
                <button
                  type="button"
                  className="settings-collapse-toggle"
                  aria-expanded={openPanels.tabHistory}
                  aria-label={t('settings.tabHistory')}
                  onClick={() =>
                    setOpenPanels((panels) => ({
                      ...panels,
                      tabHistory: !panels.tabHistory,
                    }))
                  }
                >
                  <ChevronDown size={14} />
                </button>
              </div>
              {openPanels.tabHistory && (
                <>
                  <p className="settings-map-note">{t('settings.tabHistoryNote')}</p>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <button
                      className="settings-reset"
                      onClick={() => void clearClosedTabs()}
                      disabled={!closedTabs.length}
                    >
                      <Trash2 size={12} /> {t('settings.tabHistoryClear')}
                    </button>
                  </div>
                  {closedTabs.length ? (
                    <div className="tab-history-list">
                      {closedTabs.map((tab) => (
                        <button
                          key={tab.path}
                          className="tab-history-row"
                          onClick={() => void reopenTab(tab)}
                          title={t('settings.tabHistoryOpen', {
                            title: tab.title ?? tab.path,
                          })}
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
                </>
              )}
            </section>
          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Sun />
              </span>
              <div>
                <h2 id="settings-sec-appearance">{t('settings.appearance')}</h2>
              </div>
            </div>
            <div
              className="theme-choice three"
              role="group"
              aria-label={t('settings.appearance')}
            >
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
                className={settings.theme === 'moderate' ? 'active' : ''}
                aria-pressed={settings.theme === 'moderate'}
                onClick={() => {
                  updateSettings({ theme: 'moderate' });
                  setSaved(true);
                }}
              >
                <CloudSun />
                <span>{t('settings.moderate')}</span>
                {settings.theme === 'moderate' && <Check className="theme-check" />}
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
                <h2 id="settings-sec-size">{t('settings.size')}</h2>
              </div>
            </div>
            <div className="scale-control">
              <div className="scale-value">
                <span className="mono">{percent}%</span>
                <button
                  className="settings-reset"
                  onClick={() => {
                    updateSettings({ uiScale: standardScale });
                    setSaved(true);
                  }}
                  disabled={settings.uiScale === standardScale}
                >
                  {t('settings.standard')}
                </button>
              </div>
              <input
                className="scale-range"
                type="range"
                min={scaleLabel(MIN_UI_SCALE, scaleOffset)}
                max={scaleLabel(MAX_UI_SCALE, scaleOffset)}
                step={1}
                value={percent}
                aria-label={t('settings.rangeAria')}
                onChange={(event) => {
                  updateSettings({
                    uiScale: (Number(event.target.value) + scaleOffset) / 100,
                  });
                }}
              />
              <div className="scale-marks mono">
                <span>{scaleLabel(MIN_UI_SCALE, scaleOffset)}%</span>
                <span>{scaleLabel(DEFAULT_UI_SCALE, scaleOffset)}%</span>
                <span>{scaleLabel(MAX_UI_SCALE, scaleOffset)}%</span>
              </div>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Languages />
              </span>
              <div>
                <h2 id="settings-sec-language">{t('settings.language')}</h2>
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
                <History />
              </span>
              <div>
                <h2 id="settings-sec-history">{t('settings.history')}</h2>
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
                <Cloud />
              </span>
              <div>
                <h2 id="settings-sec-cloud">{t('settings.cloudSync')}</h2>
              </div>
            </div>
            <p className="settings-map-note">{t('settings.cloudSyncNote')}</p>
            <p className="settings-map-note">{t('settings.cloudSyncAuto')}</p>
            <p className="settings-map-note">
              {cloud.lastSyncAt
                ? t('settings.cloudSyncLast', {
                    time: new Date(cloud.lastSyncAt).toLocaleString(language),
                  })
                : t('settings.cloudSyncNever')}
            </p>
            {cloud.usage?.configured && (
              <p className="settings-map-note">
                {t('settings.cloudSyncUsage', {
                  used: formatBytes(cloud.usage.totalBytes),
                  total: formatBytes(cloud.usage.totalBytesMax),
                  shards: cloud.usage.shards.filter((shard) => shard.bytes > 0).length,
                  count: cloud.usage.shardCount,
                })}
              </p>
            )}
            {cloud.usage && !cloud.usage.configured && (
              <p className="settings-map-note">{t('settings.cloudSyncNotConfigured')}</p>
            )}
            {cloud.error && cloud.usage?.configured !== false && (
              <p className="settings-map-note">{cloud.error}</p>
            )}
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Type />
              </span>
              <div>
                <h2 id="settings-sec-font">{t('settings.font')}</h2>
              </div>
            </div>
            <div className="font-control">
              <span className="settings-field-label">{t('settings.uiFont')}</span>
              <FontMenu
                value={settings.uiFont}
                trigger={() => (
                  <button
                    type="button"
                    className="field settings-select settings-font-btn"
                    aria-label={t('settings.uiFont')}
                    style={{ fontFamily: fontStack(settings.uiFont) }}
                  >
                    {settings.uiFont}
                  </button>
                )}
                onPick={(family) => {
                  updateSettings({ uiFont: family });
                  setSaved(true);
                }}
              />
            </div>
            <div className="font-control">
              <div className="font-control-head">
                <span className="settings-field-label">{t('settings.fontWeight')}</span>
                <span className="font-weight-value mono">{settings.fontWeight}</span>
              </div>
              <input
                className="scale-range"
                type="range"
                min={MIN_FONT_WEIGHT}
                max={MAX_FONT_WEIGHT}
                step={50}
                value={settings.fontWeight}
                aria-label={t('settings.fontWeightAria')}
                onChange={(event) => {
                  updateSettings({ fontWeight: Number(event.target.value) });
                  setSaved(true);
                }}
              />
              <div className="scale-marks mono">
                <span>{MIN_FONT_WEIGHT}</span>
                <span>{DEFAULT_FONT_WEIGHT}</span>
                <span>{MAX_FONT_WEIGHT}</span>
              </div>
            </div>
            <div className="font-control">
              <span className="settings-field-label">{t('settings.monoFont')}</span>
              <FontMenu
                value={settings.monoFont}
                trigger={() => (
                  <button
                    type="button"
                    className="field settings-select settings-font-btn"
                    aria-label={t('settings.monoFontAria')}
                    style={{ fontFamily: fontStack(settings.monoFont) }}
                  >
                    {settings.monoFont}
                  </button>
                )}
                onPick={(family) => {
                  updateSettings({ monoFont: family });
                  setSaved(true);
                }}
              />
            </div>
            <div className="font-control">
              <span className="settings-field-label">{t('settings.displayFont')}</span>
              <FontMenu
                value={settings.displayFont}
                trigger={() => (
                  <button
                    type="button"
                    className="field settings-select settings-font-btn"
                    aria-label={t('settings.displayFont')}
                    style={{ fontFamily: fontStack(settings.displayFont) }}
                  >
                    {settings.displayFont}
                  </button>
                )}
                onPick={(family) => {
                  updateSettings({ displayFont: family });
                  setSaved(true);
                }}
              />
            </div>
            <div className="font-control">
              <div className="font-control-head">
                <span className="settings-field-label">{t('settings.displayFontWeight')}</span>
                <span className="font-weight-value mono">{settings.displayFontWeight}</span>
              </div>
              <input
                className="scale-range"
                type="range"
                min={MIN_FONT_WEIGHT}
                max={MAX_FONT_WEIGHT}
                step={50}
                value={settings.displayFontWeight}
                aria-label={t('settings.displayFontWeightAria')}
                onChange={(event) => {
                  updateSettings({ displayFontWeight: Number(event.target.value) });
                  setSaved(true);
                }}
              />
              <div className="scale-marks mono">
                <span>{MIN_FONT_WEIGHT}</span>
                <span>{DEFAULT_DISPLAY_FONT_WEIGHT}</span>
                <span>{MAX_FONT_WEIGHT}</span>
              </div>
            </div>
            <div className="font-control">
              <span className="settings-field-label">{t('settings.codeFont')}</span>
              <FontMenu
                value={settings.codeFont}
                trigger={() => (
                  <button
                    type="button"
                    className="field settings-select settings-font-btn"
                    aria-label={t('settings.codeFont')}
                    style={{ fontFamily: fontStack(settings.codeFont) }}
                  >
                    {settings.codeFont}
                  </button>
                )}
                onPick={(family) => {
                  updateSettings({ codeFont: family });
                  setSaved(true);
                }}
              />
            </div>
            <div className="font-control">
              <div className="font-control-head">
                <span className="settings-field-label">{t('settings.codeFontWeight')}</span>
                <span className="font-weight-value mono">{settings.codeFontWeight}</span>
              </div>
              <input
                className="scale-range"
                type="range"
                min={MIN_CODE_FONT_WEIGHT}
                max={MAX_CODE_FONT_WEIGHT}
                step={50}
                value={settings.codeFontWeight}
                aria-label={t('settings.codeFontWeightAria')}
                onChange={(event) => {
                  updateSettings({ codeFontWeight: Number(event.target.value) });
                  setSaved(true);
                }}
              />
              <div className="scale-marks mono">
                <span>{MIN_CODE_FONT_WEIGHT}</span>
                <span>{DEFAULT_CODE_FONT_WEIGHT}</span>
                <span>{MAX_CODE_FONT_WEIGHT}</span>
              </div>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <PenTool />
              </span>
              <div>
                <h2 id="settings-sec-pressure">{t('settings.pressure')}</h2>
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
            <p className="settings-map-note">{t('settings.stylusOnlyIpadNote')}</p>
            <div className="navigation-toggles">
              <label className="nav-toggle-row">
                <span>{t('settings.stylusOnlyIpad')}</span>
                <input
                  className="nav-toggle"
                  type="checkbox"
                  checked={settings.stylusOnlyOnIpad}
                  onChange={(event) => {
                    updateSettings({ stylusOnlyOnIpad: event.target.checked });
                    setSaved(true);
                  }}
                />
              </label>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Settings2 />
              </span>
              <div>
                <h2 id="settings-sec-snap">{t('settings.snap')}</h2>
              </div>
              <button
                className="settings-reset settings-reset-all"
                onClick={() => {
                  updateSettings({
                    snapRadiusX: DEFAULT_SNAP_RADIUS_X,
                    snapRadiusY: DEFAULT_SNAP_RADIUS_Y,
                    snapCandidateRadius: DEFAULT_SNAP_CANDIDATE_RADIUS,
                  });
                  setSaved(true);
                }}
                disabled={
                  settings.snapRadiusX === DEFAULT_SNAP_RADIUS_X &&
                  settings.snapRadiusY === DEFAULT_SNAP_RADIUS_Y &&
                  settings.snapCandidateRadius === DEFAULT_SNAP_CANDIDATE_RADIUS
                }
              >
                {t('settings.standard')}
              </button>
            </div>
            <p className="settings-map-note">{t('settings.snapNote')}</p>
            <div className="pressure-control">
              <label className="pressure-row">
                <span>{t('settings.snapRadiusX')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_SNAP_RADIUS}
                  max={MAX_SNAP_RADIUS}
                  step={1}
                  value={settings.snapRadiusX}
                  onChange={(event) => {
                    updateSettings({ snapRadiusX: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.snapRadiusX}</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.snapRadiusY')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_SNAP_RADIUS}
                  max={MAX_SNAP_RADIUS}
                  step={1}
                  value={settings.snapRadiusY}
                  onChange={(event) => {
                    updateSettings({ snapRadiusY: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.snapRadiusY}</span>
              </label>
              <label className="pressure-row">
                <span>{t('settings.snapCandidateRadius')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_SNAP_CANDIDATE_RADIUS}
                  max={MAX_SNAP_CANDIDATE_RADIUS + 1}
                  step={1}
                  value={
                    settings.snapCandidateRadius === INFINITE_SNAP_CANDIDATE_RADIUS
                      ? MAX_SNAP_CANDIDATE_RADIUS + 1
                      : settings.snapCandidateRadius
                  }
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    updateSettings({
                      snapCandidateRadius:
                        value > MAX_SNAP_CANDIDATE_RADIUS
                          ? INFINITE_SNAP_CANDIDATE_RADIUS
                          : value,
                    });
                    setSaved(true);
                  }}
                />
                <span className="mono">
                  {settings.snapCandidateRadius === INFINITE_SNAP_CANDIDATE_RADIUS
                    ? '∞'
                    : settings.snapCandidateRadius}
                </span>
              </label>
            </div>
          </section>

          <section className="settings-card settings-wide">
            <div className="settings-card-head">
              <span className="settings-icon">
                <MapIcon />
              </span>
              <div>
                <h2 id="settings-sec-map">{t('settings.map')}</h2>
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
                    mapBikeOpacity: DEFAULT_MAP_BIKE_OPACITY,
                  });
                  setSaved(true);
                }}
                disabled={
                  settings.osmHue === DEFAULT_OSM_HUE &&
                  settings.osmSaturation === DEFAULT_OSM_SATURATION &&
                  settings.osmBrightness === DEFAULT_OSM_BRIGHTNESS &&
                  settings.osmContrast === DEFAULT_OSM_CONTRAST &&
                  settings.mapStreetOpacity === DEFAULT_MAP_STREET_OPACITY &&
                  settings.mapLabelOpacity === DEFAULT_MAP_LABEL_OPACITY &&
                  settings.mapBikeOpacity === DEFAULT_MAP_BIKE_OPACITY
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
              <label className="pressure-row">
                <span>{t('settings.mapBike')}</span>
                <input
                  className="scale-range"
                  type="range"
                  min={MIN_MAP_OVERLAY_OPACITY}
                  max={MAX_MAP_OVERLAY_OPACITY}
                  step={1}
                  value={settings.mapBikeOpacity}
                  onChange={(event) => {
                    updateSettings({ mapBikeOpacity: Number(event.target.value) });
                    setSaved(true);
                  }}
                />
                <span className="mono">{settings.mapBikeOpacity}%</span>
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
                <Navigation />
              </span>
              <div>
                <h2 id="settings-sec-navigation">{t('settings.nav')}</h2>
              </div>
            </div>
            <p className="settings-map-note">{t('settings.navNote')}</p>
            <div className="navigation-toggles">
              <label className="nav-toggle-row">
                <span>{t('settings.navSpeed')}</span>
                <input
                  className="nav-toggle"
                  type="checkbox"
                  checked={settings.navCollectSpeed}
                  onChange={(event) => {
                    updateSettings({ navCollectSpeed: event.target.checked });
                    setSaved(true);
                  }}
                />
              </label>
              <label className="nav-toggle-row">
                <span>{t('settings.navAltitude')}</span>
                <input
                  className="nav-toggle"
                  type="checkbox"
                  checked={settings.navCollectAltitude}
                  onChange={(event) => {
                    updateSettings({ navCollectAltitude: event.target.checked });
                    setSaved(true);
                  }}
                />
              </label>
              <label className="nav-toggle-row">
                <span>{t('settings.navAscent')}</span>
                <input
                  className="nav-toggle"
                  type="checkbox"
                  checked={settings.navCollectAscent}
                  onChange={(event) => {
                    updateSettings({ navCollectAscent: event.target.checked });
                    setSaved(true);
                  }}
                />
              </label>
              <label className="nav-toggle-row">
                <span>{t('settings.navTimes')}</span>
                <input
                  className="nav-toggle"
                  type="checkbox"
                  checked={settings.navCollectTimes}
                  onChange={(event) => {
                    updateSettings({ navCollectTimes: event.target.checked });
                    setSaved(true);
                  }}
                />
              </label>
            </div>
          </section>

          <section className="settings-card settings-wide">
            <div className="settings-card-head">
              <span className="settings-icon">
                <Keyboard />
              </span>
              <div>
                <h2 id="settings-sec-shortcuts">{t('settings.shortcuts')}</h2>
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
      </div>
    </main>
  );
}
