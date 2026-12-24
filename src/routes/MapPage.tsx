import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowUpDown,
  Bike,
  Bookmark,
  CloudSun,
  Download,
  GripHorizontal,
  GripVertical,
  Lasso,
  Layers,
  Loader2,
  LocateFixed,
  Map as MapLayerIcon,
  MapPin,
  MapPinned,
  Maximize,
  Minus,
  Mountain,
  Navigation,
  PanelRight,
  Pencil,
  Plus,
  Redo2,
  RotateCw,
  Route as RouteIcon,
  Ruler,
  Satellite,
  Save,
  SlidersHorizontal,
  Square,
  Terminal as TerminalIcon,
  TrainFront,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  TileMap,
  type MapCursorInfo,
  type MapPin as TilePin,
  type TileMapHandle,
} from '../components/TileMap';
import { PlaceSearch } from '../components/PlaceSearch';
import {
  boundsCenter,
  boundsOf,
  clampLat,
  clampZoom,
  fetchRoute,
  formatDistance,
  formatDistanceExact,
  formatDuration,
  haversine,
  latToY,
  lonToX,
  measureLength,
  reverseGeocode,
  scaleBarMeters,
  TILE_SIZE,
  wrapLon,
  xToLon,
  yToLat,
  zoomForBounds,
  type GeoPoint,
  type PlaceResult,
  type RouteProfile,
  type RouteStep,
} from '../lib/geo';
import { getFile, getPref, putFile, setPref, type WorkspaceFile } from '../lib/storage';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { useBarDragScroll } from '../lib/useBarDragScroll';
import { useMobileMode } from '../lib/useMobileMode';
import { RenameDialog } from '../components/RenameDialog';
import { MobileBarMenu } from '../components/MobileBarMenu';
import { download, slugify } from '../lib/utils';
import {
  createMapDoc,
  createMapFile,
  mapExcerpt,
  mapOverlays,
  type MapDoc,
  type MapOverlayId,
  type MapRouteDoc,
  type MapTrackDoc,
} from '../map/model';
import {
  computeRouteStats,
  speedsFromSteps,
  type RouteShare,
  type RouteSpeedPoint,
  type RouteStats,
} from '../lib/routeStats';
import { RouteDetails } from '../map/RouteDetails';
import { WeatherIcon } from '../components/WeatherIcon';
import { useLiveNav } from '../map/useLiveNav';
import { getSettings, useSettings } from '../lib/settings';
import { tr } from '../lib/i18n';
import { toast } from '../lib/toast';
import {
  clockOf,
  fetchRouteWeather,
  fetchWeather,
  reversePlace,
  weatherLook,
  weatherText,
  type RouteWeatherPoint,
  type WeatherReport,
} from '../lib/weather';

type Mode = 'pin' | 'route' | 'nav' | 'lasso' | 'measure';

/** #root is scaled with zoom: var(--ui); pointer coords share that space. */
const uiScale = () => {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui'),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
};

interface RouteStopDraft {
  point: GeoPoint | null;
  label: string;
}

const coord = (point: GeoPoint | null) =>
  point ? `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : '—';

const RULER_TICK_PX = 30;
const RULER_MAJOR_EVERY = 3;

/** Map-edge ruler ticks with live latitude/longitude labels. */
const geoRulerTicks = (
  axis: 'x' | 'y',
  center: GeoPoint,
  zoom: number,
  length: number,
) => {
  const centerWorld =
    axis === 'x' ? lonToX(center.lon, zoom) : latToY(center.lat, zoom);
  const start = centerWorld - length / 2;
  const valueAt = (offset: number) =>
    axis === 'x'
      ? wrapLon(xToLon(start + offset, zoom))
      : clampLat(yToLat(start + offset, zoom));
  const majorStep = Math.abs(
    valueAt(RULER_TICK_PX * RULER_MAJOR_EVERY) - valueAt(0),
  );
  const precision = Math.max(
    0,
    Math.min(4, Math.ceil(-Math.log10(Math.max(majorStep, 1e-9))) + 1),
  );
  const origin = valueAt(0);
  const metersPerPx = (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** zoom;
  const ticks: { px: number; label?: string; distance?: string; major: boolean }[] = [];
  for (let px = 0; px <= length; px += RULER_TICK_PX) {
    const major = Math.round(px / RULER_TICK_PX) % RULER_MAJOR_EVERY === 0;
    const value = valueAt(px);
    ticks.push({
      px,
      major,
      label: major
        ? `${Math.abs(value).toFixed(precision)}°${
            axis === 'x' ? (value < 0 ? 'W' : 'E') : value < 0 ? 'S' : 'N'
          }`
        : undefined,
      distance: major
        ? formatDistance(
            axis === 'x'
              ? px * metersPerPx
              : haversine(
                  { lat: origin, lon: center.lon },
                  { lat: value, lon: center.lon },
                ),
          )
        : undefined,
    });
  }
  return ticks;
};

/** Compact travel time for the mode chips, e.g. "12 min" or "1:05 h". */
const shortDuration = (seconds: number) => {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
};

const PROFILES: { id: RouteProfile; label: string }[] = [
  { id: 'bike', label: 'Fahrrad' },
  { id: 'foot', label: 'Fuß' },
  { id: 'transit', label: 'ÖPNV' },
  { id: 'car', label: 'Auto' },
];

/** Local clock time (`HH:MM`) for an ISO timestamp of a transit leg. */
const clock = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';

/** Turn-by-turn text for an OSRM step, or a transit leg of MOTIS. */
function stepText(step: RouteStep): string {
  if (step.mode) {
    if (step.mode === 'WALK') return tr('Fußweg');
    if (step.mode === 'BIKE') return tr('Fahrrad');
    const line = step.line || step.headsign || step.mode;
    return step.headsign && step.headsign !== line
      ? `${line} → ${step.headsign}`
      : line;
  }
  const type = step.type;
  const modifier = step.modifier;
  if (type === 'depart') return tr('Start');
  if (type === 'arrive') return tr('Ziel erreicht');
  if (type === 'roundabout' || type === 'rotary') return tr('Kreisverkehr');
  if (type === 'merge') return tr('Auffahren');
  if (type === 'fork') {
    return modifier.includes('left')
      ? tr('Gabelung links')
      : modifier.includes('right')
        ? tr('Gabelung rechts')
        : tr('Gabelung');
  }
  if (type === 'end of road') {
    return modifier.includes('left') ? tr('Links abbiegen') : tr('Rechts abbiegen');
  }
  if (modifier === 'uturn') return tr('Wenden');
  if (modifier === 'sharp left') return tr('Scharf links');
  if (modifier === 'sharp right') return tr('Scharf rechts');
  if (modifier === 'slight left') return tr('Leicht links');
  if (modifier === 'slight right') return tr('Leicht rechts');
  if (modifier === 'left') return tr('Links abbiegen');
  if (modifier === 'right') return tr('Rechts abbiegen');
  if (modifier === 'straight') return tr('Geradeaus');
  return tr('Weiter');
}

/** Horizontal share bars for surfaces or street types. */
function ShareList({
  title,
  items,
}: {
  title: string;
  items: RouteShare[];
}) {
  if (!items.length) return null;
  return (
    <div className="map-share-block">
      <span className="map-side-title mono">{title}</span>
      <div className="map-share-list">
        {items.slice(0, 6).map((item) => (
          <div className="map-share" key={item.label}>
            <span className="map-share-label">{tr(item.label)}</span>
            <span className="map-share-track">
              <i style={{ width: `${Math.max(2, Math.round(item.distance))}%` }} />
            </span>
            <span className="map-share-value mono">{Math.round(item.distance)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const clockTime = (value?: string | number) =>
  value === undefined
    ? ''
    : new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

const formatSpeed = (metersPerSecond?: number) =>
  metersPerSecond === undefined ? '—' : `${Math.round(metersPerSecond * 3.6)} km/h`;

const formatAltitude = (meters?: number) =>
  meters === undefined ? '—' : `${Math.round(meters)} m`;

export function MapPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const latParam = searchParams.get('lat');
  const lonParam = searchParams.get('lon');
  const zoomParam = searchParams.get('zoom');
  const placeParam = searchParams.get('q');

  const [file, setFile] = useState<WorkspaceFile<MapDoc> | null>(null);
  const [doc, setDoc] = useState<MapDoc | null>(null);
  const [title, setTitle] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saved, setSaved] = useState(true);
  const [mode, setMode] = useState<Mode>('pin');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState<GeoPoint | null>(null);
  const [to, setTo] = useState<GeoPoint | null>(null);
  const [fromLabel, setFromLabel] = useState('');
  const [toLabel, setToLabel] = useState('');
  const [stops, setStops] = useState<RouteStopDraft[]>([]);
  const [profile, setProfile] = useState<RouteProfile>('car');
  const [routing, setRouting] = useState(false);
  const [measure, setMeasure] = useState<GeoPoint[]>([]);
  const [locating, setLocating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const mobileMode = useMobileMode();
  /* Saved routes take over the sidebar; navigation lives there too. */
  const [routesOpen, setRoutesOpen] = useState(false);
  /* Floating action rail, docked to a map edge or dragged freely. */
  const [railAt, setRailAt] = useState<{ x: number; y: number } | null>(null);
  const [railDock, setRailDock] = useState<'left' | 'right' | 'top' | 'bottom'>('top');
  const railDragScroll = useBarDragScroll(
    railDock === 'top' || railDock === 'bottom' ? 'x' : 'y',
  );

  /* Keep the action rail where it was dropped, including across reloads. */
  useEffect(() => {
    let alive = true;
    void getPref<string>('mapActionDock', 'top').then((value) => {
      if (
        alive &&
        (value === 'left' || value === 'right' || value === 'top' || value === 'bottom')
      ) {
        setRailDock(value);
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  const [layersOpen, setLayersOpen] = useState(false);
  const [rulers, setRulers] = useState(false);
  const [mapCursor, setMapCursor] = useState<MapCursorInfo | null>(null);
  const [viewSize, setViewSize] = useState({ w: 0, h: 0 });
  const railRef = useRef<HTMLDivElement | null>(null);
  const railGrab = useRef<{ dx: number; dy: number } | null>(null);
  const mapViewRef = useRef<HTMLDivElement | null>(null);
  /* Weather for the placed marker: nearest station (place) plus conditions. */
  const [station, setStation] = useState<{ place: string; report: WeatherReport } | null>(null);
  const [stationBusy, setStationBusy] = useState(false);
  /* Route weather: departure time (local input value) and the sampled result. */
  const [routeStart, setRouteStart] = useState(() => {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  });
  const [routeWeather, setRouteWeather] = useState<RouteWeatherPoint[] | null>(null);
  const [routeWeatherBusy, setRouteWeatherBusy] = useState(false);
  /* Travel time per profile, shown under each option once known. */
  const [profileTimes, setProfileTimes] = useState<Partial<Record<RouteProfile, number>>>({});
  /* Elevation/surface statistics of the current route. */
  const [routeStats, setRouteStats] = useState<RouteStats | null>(null);
  const [statsBusy, setStatsBusy] = useState(false);
  const [navView, setNavView] = useState<{ center: GeoPoint; zoom: number } | null>(null);
  const [savingTrack, setSavingTrack] = useState(false);
  /** Open Tourdetails: the current route or one saved track. */
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const settings = useSettings();
  const live = useLiveNav({
    collectSpeed: settings.navCollectSpeed,
    collectAltitude: settings.navCollectAltitude,
  });

  /* The chat can switch the map layer or rename the file. */
  useFileUpdated(file?.id, (update) => {
    if (update.name) setTitle(update.name);
    const data = update.data as Partial<MapDoc> | undefined;
    if (!data) return;
    setDoc((current) =>
      !current
        ? current
        : {
            ...current,
            layer: data.layer ?? current.layer,
            zoom: data.zoom ?? current.zoom,
            center: data.center ?? current.center,
            marker: data.marker !== undefined ? data.marker : current.marker,
            overlay: data.overlay !== undefined ? data.overlay : current.overlay,
            overlayLayer: data.overlayLayer ?? current.overlayLayer,
            overlayLayers: data.overlayLayers ?? current.overlayLayers,
            route: data.route !== undefined ? data.route : current.route,
            tracks: data.tracks !== undefined ? data.tracks : current.tracks,
            area: data.area !== undefined ? data.area : current.area,
          },
    );
  });

  const mapRef = useRef<TileMapHandle>(null);
  const docRef = useRef<MapDoc | null>(null);
  const ready = useRef<string | null>(null);
  const routeSeq = useRef(0);
  const undoStack = useRef<MapDoc[]>([]);
  const redoStack = useRef<MapDoc[]>([]);
  const [, setHistoryTick] = useState(0);
  const undoRef = useRef<() => void>(() => {});
  const redoRef = useRef<() => void>(() => {});
  docRef.current = doc;

  /* Ruler overlay follows the visible map size. */
  useEffect(() => {
    const view = mapViewRef.current;
    if (!view) return;
    const update = () => setViewSize({ w: view.clientWidth, h: view.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(view);
    return () => observer.disconnect();
  }, []);

  /* Navigation keeps the map centred on the device position. */
  useEffect(() => {
    if (!live.active || !live.point) return;
    const point = live.point;
    setNavView((current) =>
      current &&
      Math.abs(current.center.lat - point.lat) < 1e-7 &&
      Math.abs(current.center.lon - point.lon) < 1e-7
        ? current
        : { center: point, zoom: Math.max(current?.zoom ?? docRef.current?.zoom ?? 16, 16) },
    );
  }, [live.active, live.point?.lat, live.point?.lon]);

  /* Weather of the nearest station for the placed marker. */
  useEffect(() => {
    const marker = doc?.marker;
    if (!marker) {
      setStation(null);
      return;
    }
    let alive = true;
    setStationBusy(true);
    void (async () => {
      const [report, place] = await Promise.all([
        fetchWeather(marker.lat, marker.lon).catch(() => null),
        reversePlace(marker.lat, marker.lon).catch(() => null),
      ]);
      if (!alive) return;
      setStation(report ? { place: place ?? coord(marker), report } : null);
      setStationBusy(false);
    })();
    return () => {
      alive = false;
    };
  }, [doc?.marker?.lat, doc?.marker?.lon]);

  /* Estimate the travel time for every mode as soon as both ends are set. */
  const stopsKey = stops.map((stop) => (stop.point ? `${stop.point.lat},${stop.point.lon}` : '')).join('|');
  useEffect(() => {
    if (!from || !to) {
      setProfileTimes({});
      return;
    }
    let alive = true;
    const via = stops.flatMap((stop) => (stop.point ? [stop.point] : []));
    setProfileTimes({});
    for (const { id } of PROFILES) {
      fetchRoute(from, to, id, via)
        .then((route) => {
          if (!alive || !route) return;
          setProfileTimes((previous) => ({ ...previous, [id]: route.duration }));
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [from?.lat, from?.lon, to?.lat, to?.lon, stopsKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoRef.current();
        else undoRef.current();
      } else if (key === 'y') {
        event.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    undoStack.current = [];
    redoStack.current = [];
    setHistoryTick((tick) => tick + 1);
    if (!id) {
      /* Scratch map from a place widget (`/map/view?lat=…&lon=…`). */
      const data = createMapDoc();
      const lat = Number(latParam);
      const lon = Number(lonParam);
      const hasPoint = !!latParam && !!lonParam && Number.isFinite(lat) && Number.isFinite(lon);
      if (hasPoint) {
        data.center = { lat, lon };
        data.marker = { lat, lon };
      }
      if (zoomParam && Number.isFinite(Number(zoomParam))) {
        data.zoom = clampZoom(Number(zoomParam));
      }
      setFile(null);
      setDoc(data);
      setTitle((placeParam || '').trim() || 'Map');
      setFrom(hasPoint ? { lat, lon } : null);
      setFromLabel(
        hasPoint ? (placeParam || '').trim() || coord({ lat, lon }) : '',
      );
      setTo(null);
      setToLabel('');
      setStops([]);
      setProfile('car');
      setMeasure([]);
      setRouteStats(null);
      setNotFound(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getFile<MapDoc>(id).then((f) => {
      if (cancelled) return;
      if (!f || f.app !== 'map') {
        setNotFound(true);
        setLoading(false);
        return;
      }
      const data: MapDoc = {
        ...createMapDoc(),
        ...f.data,
        tracks: f.data.tracks ?? [],
        overlayLayers: mapOverlays(f.data),
      };
      if (data.layer === 'topo') {
        const layers = mapOverlays(data).filter((id) => id !== 'bike');
        data.overlayLayers = layers;
        data.overlayLayer = layers[0] ?? 'none';
        data.overlay = layers.includes('map');
      }
      const route = data.route ?? null;
      setFile(f);
      setDoc(data);
      setTitle(f.name);
      setFrom(route?.from ?? null);
      setTo(route?.to ?? null);
      setFromLabel(route ? route.fromLabel || coord(route.from) : '');
      setToLabel(route ? route.toLabel || coord(route.to) : '');
      setStops(
        route?.via?.map((stop) => ({
          point: stop.point,
          label: stop.label || coord(stop.point),
        })) ?? [],
      );
      setProfile(route?.profile ?? 'car');
      setRouteStats(route?.stats ?? null);
      setMeasure([]);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id, latParam, lonParam, zoomParam, placeParam]);

  useEffect(() => {
    if (!file || !doc) return;
    if (ready.current !== file.id) {
      ready.current = file.id;
      return;
    }
    setSaved(false);
    const timer = window.setTimeout(() => {
      void putFile({
        ...file,
        name: title.trim() || 'Map',
        data: doc,
        meta: {
          hasArea: !!doc.area,
          excerpt: mapExcerpt(doc),
          center: doc.center,
          zoom: doc.zoom,
        },
      }).then(() => setSaved(true));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [doc, title, file]);

  if (loading) {
    return (
      <div className="map-page">
        <div className="map-loading mono">{tr('Karte wird geladen …')}</div>
      </div>
    );
  }
  if (!doc) {
    return (
      <div className="map-page">
        <div className="map-loading mono">
          {notFound ? tr('Karte nicht gefunden') : tr('Karte wird geladen …')}
        </div>
      </div>
    );
  }

  const pushHistory = (snapshot: MapDoc) => {
    undoStack.current.push(snapshot);
    if (undoStack.current.length > 60) undoStack.current.shift();
    redoStack.current = [];
    setHistoryTick((tick) => tick + 1);
  };

  const patch = (changes: Partial<MapDoc>, record = true) => {
    const current = docRef.current;
    if (!current) return;
    if (record) pushHistory(current);
    const next = { ...current, ...changes };
    /* Keep the ref in sync so several patches in one handler build on each other. */
    docRef.current = next;
    setDoc(next);
  };

  const openTerminalForMap = async () => {
    const current = docRef.current;
    if (!file || !current) return;
    await putFile({
      ...file,
      name: title.trim() || 'Map',
      data: current,
      meta: { ...file.meta, hasArea: !!current.area, excerpt: mapExcerpt(current) },
    });
    openTerminalForFile(navigate, file.id);
  };

  const embedParam = searchParams.get('embed');
  const saveAsFile = async () => {
    const current = docRef.current;
    if (!current) return;
    const created = await createMapFile(title.trim() || 'Map');
    const next = { ...created, data: current };
    await putFile(next);
    ready.current = created.id;
    setFile(next);
    setSaved(true);
    navigate(`/map/${created.id}${embedParam ? '?embed=1' : ''}`, { replace: true });
  };

  const fitChanges = (points: GeoPoint[]): Partial<MapDoc> | null => {
    if (!points.length) return null;
    const bounds = boundsOf(points);
    const el = document.querySelector('.map-view .tilemap');
    const width = el ? Math.max(1, el.clientWidth) : Math.max(320, window.innerWidth - 340);
    const height = el ? Math.max(1, el.clientHeight) : Math.max(240, window.innerHeight - 140);
    return {
      center: boundsCenter(bounds),
      zoom: zoomForBounds(bounds, width, height),
    };
  };

  const fitToPoints = (points: GeoPoint[]) => {
    const changes = fitChanges(points);
    if (changes) patch(changes);
  };

  const runRoute = async (
    a: GeoPoint,
    b: GeoPoint,
    nextProfile: RouteProfile = profile,
    nextStops: RouteStopDraft[] = stops,
    labels?: { from?: string; to?: string },
  ) => {
    const seq = ++routeSeq.current;
    const via = nextStops.flatMap((stop) => (stop.point ? [stop.point] : []));
    setRouting(true);
    const route = await fetchRoute(a, b, nextProfile, via);
    if (seq !== routeSeq.current) return;
    setRouting(false);
    if (!route) {
      toast(tr('Keine Route gefunden'), 'error');
      return;
    }
    const fit = fitChanges(route.points);
    const nextRoute: MapRouteDoc = {
      points: route.points,
      distance: route.distance,
      duration: route.duration,
      from: a,
      to: b,
      fromLabel: labels?.from ?? (fromLabel || coord(a)),
      toLabel: labels?.to ?? (toLabel || coord(b)),
      via: nextStops.flatMap((stop) =>
        stop.point
          ? [{ point: stop.point, label: stop.label || coord(stop.point) }]
          : [],
      ),
      profile: nextProfile,
      steps: route.steps,
      startTime: route.startTime,
      endTime: route.endTime,
      transfers: route.transfers,
      stats: null,
    };
    patch({ route: nextRoute, ...(fit ?? {}) });
    setRouteWeather(null);
    setMode('route');
    /* Elevation and OSM tags load in the background; the route itself is
       already usable while they arrive. */
    setRouteStats(null);
    setStatsBusy(true);
    void computeRouteStats(route.points)
      .then((stats) => {
        if (seq !== routeSeq.current) return;
        setStatsBusy(false);
        setRouteStats(stats);
        const current = docRef.current;
        if (current?.route && current.route.points === nextRoute.points) {
          patch({ route: { ...nextRoute, stats } }, false);
        }
      })
      .catch(() => setStatsBusy(false));
  };

  /** Weather along the current route at the chosen departure time. */
  const loadRouteWeather = async () => {
    const route = docRef.current?.route;
    if (!route) return;
    setRouteWeatherBusy(true);
    try {
      const parsed = new Date(routeStart);
      const start = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
      const points = await fetchRouteWeather(route.points, start, route.duration);
      setRouteWeather(points);
      if (!points.length) toast(tr('Kein Routenwetter verfügbar'), 'error');
    } catch {
      toast(tr('Wetter nicht erreichbar'), 'error');
    } finally {
      setRouteWeatherBusy(false);
    }
  };

  const labelPoint = (point: GeoPoint, apply: (value: string) => void) => {
    apply(coord(point));
    void reverseGeocode(point).then((name) => {
      if (name) apply(name);
    });
  };

  const selectMode = (next: Mode) => {
    if (next === 'measure') setRulers(true);
    if (next === 'nav') {
      setMode('nav');
      setPanelOpen(true);
      setRoutesOpen(true);
      return;
    }
    if (mode === 'nav') {
      setNavView(null);
      if (live.active) live.stop();
    }
    setMode(next);
    /* A placed pin is the natural start of a route. */
    if (next === 'route' && doc.marker) {
      setFrom(doc.marker);
      labelPoint(doc.marker, setFromLabel);
      if (to) {
        void runRoute(doc.marker, to, profile, stops, {
          from: coord(doc.marker),
          to: toLabel,
        });
      }
    }
  };

  const addStop = () => {
    setStops((current) => [...current, { point: null, label: '' }]);
  };

  const updateStopLabel = (index: number, label: string) => {
    setStops((current) =>
      current.map((stop, i) => (i === index ? { ...stop, label } : stop)),
    );
  };

  const pickStop = (index: number, result: PlaceResult) => {
    const next = stops.map((stop, i) =>
      i === index ? { point: result.point, label: result.name } : stop,
    );
    setStops(next);
    if (from && to) {
      void runRoute(from, to, profile, next, {
        from: fromLabel,
        to: toLabel,
      });
    }
  };

  const removeStop = (index: number) => {
    const next = stops.filter((_, i) => i !== index);
    setStops(next);
    if (from && to) {
      void runRoute(from, to, profile, next, {
        from: fromLabel,
        to: toLabel,
      });
    }
  };

  const clearStop = (index: number) => {
    const next = stops.map((stop, i) =>
      i === index ? { point: null, label: '' } : stop,
    );
    setStops(next);
    if (from && to) {
      void runRoute(from, to, profile, next, {
        from: fromLabel,
        to: toLabel,
      });
    }
  };

  const onPick = (point: GeoPoint) => {
    if (mode === 'measure') {
      setMeasure((points) => [...points, point]);
      return;
    }
    if (mode === 'pin') {
      patch({ marker: point });
      return;
    }
    if (mode !== 'route') return;
    /* Left click sets the start; a known destination is routed right away. */
    setFrom(point);
    labelPoint(point, setFromLabel);
    if (to) {
      void runRoute(point, to, profile, stops, {
        from: coord(point),
        to: toLabel,
      });
    }
  };

  /**
   * Right click sets the destination wherever the map is used: the current
   * route start wins, otherwise a placed marker becomes the start. Without a
   * start there is nothing to route from, so the click is ignored.
   */
  const onPickEnd = (point: GeoPoint) => {
    const start = from ?? doc?.marker ?? null;
    if (!start) return;
    if (!from) {
      setFrom(start);
      labelPoint(start, setFromLabel);
    }
    setTo(point);
    labelPoint(point, setToLabel);
    setMode('route');
    void runRoute(start, point, profile, stops, {
      from: from ? fromLabel : coord(start),
      to: coord(point),
    });
  };

  /** Middle click on the map appends an intermediate stop. */
  const onPickVia = (point: GeoPoint) => {
    const draft = { point, label: coord(point) };
    const nextStops = [...stops, draft];
    setStops(nextStops);
    setMode('route');
    void reverseGeocode(point).then((name) => {
      if (!name) return;
      setStops((current) =>
        current.map((stop) =>
          stop.point === draft.point && stop.label === draft.label
            ? { ...stop, label: name }
            : stop,
        ),
      );
    });
    if (from && to) {
      void runRoute(from, to, profile, nextStops, {
        from: fromLabel,
        to: toLabel,
      });
    }
  };

  const pickFrom = (result: PlaceResult) => {
    setFrom(result.point);
    setFromLabel(result.name);
    if (to) {
      void runRoute(result.point, to, profile, stops, {
        from: result.name,
        to: toLabel,
      });
    }
  };

  const pickTo = (result: PlaceResult) => {
    setTo(result.point);
    setToLabel(result.name);
    if (from) {
      void runRoute(from, result.point, profile, stops, {
        from: fromLabel,
        to: result.name,
      });
    }
  };

  const swapEnds = () => {
    const nextFrom = to;
    const nextTo = from;
    const nextFromLabel = toLabel;
    const nextToLabel = fromLabel;
    const nextStops = [...stops].reverse();
    setFrom(nextFrom);
    setTo(nextTo);
    setFromLabel(nextFromLabel);
    setToLabel(nextToLabel);
    setStops(nextStops);
    if (nextFrom && nextTo) {
      void runRoute(nextFrom, nextTo, profile, nextStops, {
        from: nextFromLabel,
        to: nextToLabel,
      });
    } else {
      patch({ route: null });
    }
  };

  const clearRoute = () => {
    routeSeq.current += 1;
    setRouting(false);
    setFrom(null);
    setTo(null);
    setFromLabel('');
    setToLabel('');
    setStops([]);
    setRouteStats(null);
    setDetailsId(null);
    patch({ route: null });
  };

  const changeProfile = (next: RouteProfile) => {
    setProfile(next);
    if (from && to) {
      void runRoute(from, to, next, stops, {
        from: fromLabel,
        to: toLabel,
      });
    }
  };

  const applySnapshot = (next: MapDoc) => {
    const previousRoute = docRef.current?.route ?? null;
    routeSeq.current += 1;
    setRouting(false);
    docRef.current = next;
    setDoc(next);
    if (next.route === previousRoute) return;
    const route = next.route;
    setRouteStats(route?.stats ?? null);
    setStatsBusy(false);
    setFrom(route?.from ?? null);
    setTo(route?.to ?? null);
    setFromLabel(route ? route.fromLabel || coord(route.from) : '');
    setToLabel(route ? route.toLabel || coord(route.to) : '');
    setStops(
      route?.via?.map((stop) => ({
        point: stop.point,
        label: stop.label || coord(stop.point),
      })) ?? [],
    );
    if (route?.profile) setProfile(route.profile);
  };

  const undo = () => {
    const previous = undoStack.current.pop();
    const current = docRef.current;
    if (!previous || !current) return;
    redoStack.current.push(current);
    applySnapshot(previous);
    setHistoryTick((tick) => tick + 1);
  };

  const redo = () => {
    const next = redoStack.current.pop();
    const current = docRef.current;
    if (!next || !current) return;
    undoStack.current.push(current);
    applySnapshot(next);
    setHistoryTick((tick) => tick + 1);
  };

  undoRef.current = undo;
  redoRef.current = redo;

  const onLasso = (polygon: GeoPoint[]) => {
    const capture = mapRef.current?.capture(polygon);
    if (!capture) {
      toast(tr('Bereich konnte nicht gespeichert werden'), 'error');
      return;
    }
    patch({ area: capture });
    toast(tr('Bereich im Dokument gespeichert'));
    setMode('pin');
  };

  const pickSearch = (result: PlaceResult) => {
    patch({
      center: result.point,
      zoom: Math.max(doc.zoom, 15),
      marker: result.point,
    });
  };

  const locate = () => {
    if (!navigator.geolocation) {
      toast(tr('Standort nicht verfügbar'), 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const point = {
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        };
        patch({ center: point, zoom: Math.max(doc.zoom, 15), marker: point });
        setMode('pin');
      },
      () => {
        setLocating(false);
        toast(tr('Standort nicht verfügbar'), 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  /** Centre the view on the placed marker without moving it. */
  const jumpToMarker = () => {
    const marker = docRef.current?.marker;
    if (!marker) {
      toast(tr('Kein Marker gesetzt'), 'error');
      return;
    }
    patch({ center: marker, zoom: Math.max(docRef.current?.zoom ?? 13, 15) }, false);
    setMode('pin');
  };

  const railDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    const view = mapViewRef.current;
    const rail = railRef.current;
    if (!view || !rail || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const scale = uiScale();
    const viewRect = view.getBoundingClientRect();
    const railRect = rail.getBoundingClientRect();
    railGrab.current = {
      dx: event.clientX - railRect.left,
      dy: event.clientY - railRect.top,
    };
    setRailAt({
      x: (railRect.left - viewRect.left) / scale,
      y: (railRect.top - viewRect.top) / scale,
    });
  };

  const railMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const view = mapViewRef.current;
    const rail = railRef.current;
    if (!railGrab.current || !view || !rail) return;
    const scale = uiScale();
    const rect = view.getBoundingClientRect();
    const width = rect.width / scale;
    const height = rect.height / scale;
    setRailAt({
      x: Math.min(
        Math.max((event.clientX - rect.left - railGrab.current.dx) / scale, 4),
        Math.max(4, width - rail.offsetWidth - 4),
      ),
      y: Math.min(
        Math.max((event.clientY - rect.top - railGrab.current.dy) / scale, 4),
        Math.max(4, height - rail.offsetHeight - 4),
      ),
    });
  };

  const railUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const grabbed = railGrab.current;
    railGrab.current = null;
    const view = mapViewRef.current;
    if (!grabbed || !view) return;
    const rect = view.getBoundingClientRect();
    const gaps = {
      left: Math.max(0, event.clientX - rect.left),
      right: Math.max(0, rect.right - event.clientX),
      top: Math.max(0, event.clientY - rect.top),
      bottom: Math.max(0, rect.bottom - event.clientY),
    };
    const side = (Object.keys(gaps) as ('left' | 'right' | 'top' | 'bottom')[]).reduce(
      (best, key) => (gaps[key] < gaps[best] ? key : best),
    );
    setRailDock(side);
    setRailAt(null);
    void setPref('mapActionDock', side);
  };

  /** Start live navigation and follow the device position. */
  const startNavigation = () => {
    const current = docRef.current;
    setMode('nav');
    setPanelOpen(true);
    setRoutesOpen(true);
    if (current) {
      setNavView({ center: current.center, zoom: Math.max(current.zoom, 16) });
    }
    live.start();
  };

  const saveNavTrack = async () => {
    const current = docRef.current;
    const recorded = live.samples;
    if (!current || recorded.length < 2) {
      toast(tr('Noch keine Strecke aufgezeichnet'), 'error');
      return;
    }
    setSavingTrack(true);
    try {
      const points = recorded.map((sample) => sample.point);
      const stats = await computeRouteStats(points);
      const first = recorded[0];
      const last = recorded[recorded.length - 1];
      const preferences = getSettings();
      const speeds = recorded
        .map((sample) => sample.speed)
        .filter((value): value is number => value !== null);
      /* Compact profiles for the detail charts: speed per point and the time
         actually spent moving. */
      const speedProfile: RouteSpeedPoint[] = [];
      let cumulative = 0;
      let movingSeconds = 0;
      for (let index = 1; index < recorded.length; index += 1) {
        const delta = (recorded[index].time - recorded[index - 1].time) / 1000;
        const step = haversine(recorded[index - 1].point, recorded[index].point);
        cumulative += step;
        if (delta <= 0) continue;
        const sampleSpeed = recorded[index].speed ?? step / delta;
        if (sampleSpeed > 0.4) movingSeconds += delta;
        if (preferences.navCollectSpeed) {
          speedProfile.push({
            distance: cumulative,
            time: (recorded[index].time - first.time) / 1000,
            speed: sampleSpeed,
          });
        }
      }
      const track: MapTrackDoc = {
        id: `tour-${Date.now().toString(36)}`,
        kind: 'navigated',
        name: `${tr('Tour')} ${new Date(first.time).toLocaleString(undefined, {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })}`,
        createdAt: new Date().toISOString(),
        points,
        distance: measureLength(points),
        duration: (last.time - first.time) / 1000,
        startedAt: preferences.navCollectTimes
          ? new Date(first.time).toISOString()
          : undefined,
        endedAt: preferences.navCollectTimes ? new Date(last.time).toISOString() : undefined,
        speedMax:
          preferences.navCollectSpeed && speeds.length ? Math.max(...speeds) : undefined,
        speedAvg:
          preferences.navCollectSpeed && speeds.length
            ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length
            : undefined,
        ascent: preferences.navCollectAscent ? stats.ascent ?? undefined : undefined,
        descent: preferences.navCollectAscent ? stats.descent ?? undefined : undefined,
        altitudeMin: preferences.navCollectAltitude
          ? stats.altitudeMin ?? undefined
          : undefined,
        altitudeMax: preferences.navCollectAltitude
          ? stats.altitudeMax ?? undefined
          : undefined,
        surfaces: stats.surfaces,
        streets: stats.streets,
        elevation: stats.elevation,
        speedProfile: speedProfile.length > 1 ? speedProfile : undefined,
        movingDuration: speedProfile.length > 1 ? movingSeconds : undefined,
      };
      const latest = docRef.current;
      if (!latest) return;
      patch({ tracks: [...(latest.tracks ?? []), track] });
      live.reset();
      toast(tr('Tour gespeichert'));
    } catch {
      toast(tr('Tour konnte nicht gespeichert werden'), 'error');
    } finally {
      setSavingTrack(false);
    }
  };

  const savePlannedRoute = async () => {
    const current = docRef.current;
    const route = current?.route;
    if (!current || !route) return;
    setSavingTrack(true);
    try {
      const stats = routeStats ?? route.stats ?? (await computeRouteStats(route.points));
      const speedProfile =
        route.profile !== 'transit' && route.steps?.length
          ? speedsFromSteps(route.steps)
          : [];
      const moving = (route.steps ?? []).reduce(
        (sum, step) => sum + (step.distance > 0 ? step.duration : 0),
        0,
      );
      const track: MapTrackDoc = {
        id: `route-${Date.now().toString(36)}`,
        kind: 'planned',
        name: `${route.fromLabel || tr('Start')} → ${route.toLabel || tr('Ziel')}`,
        createdAt: new Date().toISOString(),
        points: route.points,
        distance: route.distance,
        duration: route.duration,
        ascent: stats.ascent ?? undefined,
        descent: stats.descent ?? undefined,
        altitudeMin: stats.altitudeMin ?? undefined,
        altitudeMax: stats.altitudeMax ?? undefined,
        surfaces: stats.surfaces,
        streets: stats.streets,
        profile: route.profile,
        elevation: stats.elevation,
        speedProfile: speedProfile.length > 1 ? speedProfile : undefined,
        movingDuration: moving > 0 ? moving : undefined,
      };
      const latest = docRef.current;
      if (!latest) return;
      patch({ tracks: [...(latest.tracks ?? []), track] });
      toast(tr('Route in der Karte gespeichert'));
    } catch {
      toast(tr('Route konnte nicht gespeichert werden'), 'error');
    } finally {
      setSavingTrack(false);
    }
  };

  /** Load a saved route as the current route and start following it. */
  const navigateTrack = (track: MapTrackDoc) => {
    if (track.points.length < 2) return;
    const current = docRef.current;
    const from = track.points[0];
    const to = track.points[track.points.length - 1];
    const [fromPart, ...toParts] = track.name.split('→');
    const route: MapRouteDoc = {
      points: track.points,
      distance: track.distance,
      duration: track.duration,
      from,
      to,
      fromLabel: toParts.length ? fromPart.trim() : tr('Start'),
      toLabel: toParts.length ? toParts.join('→').trim() : tr('Ziel'),
      profile: track.profile,
      stats: null,
    };
    setFrom(from);
    setTo(to);
    setFromLabel(route.fromLabel ?? '');
    setToLabel(route.toLabel ?? '');
    setStops([]);
    setRouteStats(null);
    patch({ route });
    fitToPoints(track.points);
    setMode('nav');
    setPanelOpen(true);
    setRoutesOpen(true);
    setNavView({
      center: current?.center ?? from,
      zoom: Math.max(current?.zoom ?? 13, 16),
    });
    live.start();
  };

  const deleteTrack = (trackId: string) => {
    const current = docRef.current;
    if (!current) return;
    if (detailsId === trackId) setDetailsId(null);
    patch({ tracks: (current.tracks ?? []).filter((track) => track.id !== trackId) });
  };

  const fit = () => {
    const pending = [
      ...(doc.marker ? [doc.marker] : []),
      ...stops.flatMap((stop) => (stop.point ? [stop.point] : [])),
    ];
    const points = doc.route?.points.length
      ? doc.route.points
      : measure.length > 1
        ? measure
        : doc.area?.polygon.length
          ? doc.area.polygon
          : (doc.tracks ?? []).length
            ? doc.tracks[doc.tracks.length - 1].points
            : pending.length
              ? pending
              : null;
    if (!points) return;
    fitToPoints(points);
  };

  const pins: TilePin[] = [];
  if (doc.route) {
    doc.route.via?.forEach((stop, index) => {
      pins.push({ point: stop.point, label: String(index + 1), tone: 'via' });
    });
    pins.push({ point: doc.route.from, label: 'A', tone: 'from' });
    pins.push({ point: doc.route.to, label: 'B', tone: 'to' });
  } else {
    if (from) pins.push({ point: from, label: 'A', tone: 'from' });
    if (to) pins.push({ point: to, label: 'B', tone: 'to' });
    stops.forEach((stop, index) => {
      if (stop.point) {
        pins.push({ point: stop.point, label: String(index + 1), tone: 'via' });
      }
    });
    if (doc.marker) pins.push({ point: doc.marker, tone: 'pin' });
  }
  measure.forEach((point, index) => {
    pins.push({ point, label: String(index + 1), tone: 'pin' });
  });

  const measureDistance = measureLength(measure);
  const scaleMeters = scaleBarMeters(doc.center.lat, doc.zoom, 80);
  const rulerCenter =
    mapCursor?.center ?? (mode === 'nav' && navView ? navView.center : doc.center);
  const rulerZoom = mapCursor?.zoom ?? (mode === 'nav' && navView ? navView.zoom : doc.zoom);
  const rulerX = geoRulerTicks('x', rulerCenter, rulerZoom, viewSize.w);
  const rulerY = geoRulerTicks('y', rulerCenter, rulerZoom, viewSize.h);
  const showRulers = rulers;
  const baseLayer =
    doc.layer === 'satellite' ? 'satellite' : doc.layer === 'topo' ? 'topo' : 'map';
  const overlays = (baseLayer === 'topo' ? mapOverlays(doc).filter((id) => id !== 'bike') : mapOverlays(doc));
  const setBaseLayer = (layer: MapDoc['layer']) => {
    if (layer !== 'topo') {
      patch({ layer });
      return;
    }
    const next = overlays.filter((id) => id !== 'bike');
    patch({
      layer,
      overlayLayers: next,
      overlayLayer: next[0] ?? 'none',
      overlay: next.includes('map'),
    });
  };
  const toggleOverlay = (id: MapOverlayId) => {
    const next = overlays.includes(id)
      ? overlays.filter((overlay) => overlay !== id)
      : [...overlays, id];
    patch({
      overlayLayers: next,
      overlayLayer: next[0] ?? 'none',
      overlay: next.includes('map'),
    });
  };
  const walkMeters = (doc.route?.steps ?? [])
    .filter((step) => step.mode === 'WALK')
    .reduce((sum, step) => sum + step.distance, 0);
  /* Split the polyline into its transit legs so walks and rides differ. */
  const routeSegments = (() => {
    const current = doc.route;
    if (!current?.steps?.some((step) => step.endIndex !== undefined)) return null;
    let start = 0;
    return current.steps
      .map((step) => {
        const end = step.endIndex ?? current.points.length - 1;
        const points = current.points.slice(start, end + 1);
        start = end;
        return { points, mode: step.mode, color: step.color };
      })
      .filter((segment) => segment.points.length > 1);
  })();
  const plannedSpeeds =
    doc.route && doc.route.profile !== 'transit' && doc.route.steps?.length
      ? speedsFromSteps(doc.route.steps)
      : [];
  const plannedMoving = (doc.route?.steps ?? []).reduce(
    (sum, step) => sum + (step.distance > 0 ? step.duration : 0),
    0,
  );
  const detailsTrack = detailsId
    ? (doc.tracks ?? []).find((track) => track.id === detailsId) ?? null
    : null;
  const hasContent = Boolean(
    doc.marker ||
      doc.route ||
      doc.area ||
      from ||
      to ||
      stops.length > 0 ||
      measure.length > 0 ||
      query.trim(),
  );

  /** Overlay button: empties every map menu and the overlays on the map. */
  const clearAll = () => {
    routeSeq.current += 1;
    setRouting(false);
    setQuery('');
    setFrom(null);
    setTo(null);
    setFromLabel('');
    setToLabel('');
    setStops([]);
    setMeasure([]);
    patch({ marker: null, route: null, area: null });
  };

  const mapZoomControls = (
    <>
      <button
        className="iconbtn"
        onClick={() => patch({ zoom: clampZoom(doc.zoom - 1) })}
        title={tr('Zoom verkleinern')}
      >
        <Minus />
      </button>
      <span className="zval">{doc.zoom}</span>
      <button
        className="iconbtn"
        onClick={() => patch({ zoom: clampZoom(doc.zoom + 1) })}
        title={tr('Zoom vergrößern')}
      >
        <Plus />
      </button>
      <button className="iconbtn" onClick={fit} title={tr('Einpassen')}>
        <Maximize />
      </button>
      <button
        className={`iconbtn ${rulers ? 'on' : ''}`}
        onClick={() => {
          setMapCursor(null);
          setRulers((value) => !value);
        }}
        title={tr('Lineale')}
        aria-pressed={rulers}
      >
        <Ruler />
      </button>
    </>
  );

  return (
    <div className="map-page">
      <header className="map-top">
        <button
          className="map-top-btn"
          onClick={() => navigate('/?app=map')}
          title={tr('Zurück zu den Dateien')}
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          className="map-title title-btn"
          title={tr('Umbenennen')}
          onClick={() => setRenaming(true)}
        >
          {title || tr('Map')}
        </button>
        <span className={`map-save mono ${saved ? '' : 'busy'}`}>
          {file ? (saved ? tr('Gespeichert') : tr('Speichert …')) : tr('Nicht gespeichert')}
        </span>
        {!file && (
          <button
            className="map-top-btn map-save-btn"
            onClick={() => void saveAsFile()}
            title={tr('Als Karte speichern')}
          >
            <Save size={13} /> {tr('Speichern')}
          </button>
        )}
        <span className="spacer" />
        <div className="map-tools bar-desktop">
          <button
            className="map-top-btn"
            onClick={() => setReloadKey((value) => value + 1)}
            title={tr('Karte neu laden')}
          >
            <RotateCw size={14} />
          </button>
          <button
            className="map-top-btn"
            onClick={() => void openTerminalForMap()}
            disabled={!file}
            title={tr('Chat mit dieser Karte als Kontext')}
          >
            <TerminalIcon size={14} />
          </button>
          <button
            className={`map-top-btn ${panelOpen ? 'on' : ''}`}
            onClick={() => setPanelOpen((open) => !open)}
            aria-pressed={panelOpen}
            title={tr('Infofenster ein- und ausblenden')}
          >
            <PanelRight size={14} />
          </button>
        </div>
        <MobileBarMenu
          items={[
            {
              id: 'rename',
              label: tr('Umbenennen'),
              icon: <Pencil size={12} />,
              onSelect: () => setRenaming(true),
            },
            {
              id: 'reload',
              label: tr('Karte neu laden'),
              icon: <RotateCw size={12} />,
              onSelect: () => setReloadKey((value) => value + 1),
            },
            {
              id: 'chat',
              label: tr('Chat mit dieser Karte als Kontext'),
              icon: <TerminalIcon size={12} />,
              disabled: !file,
              onSelect: () => void openTerminalForMap(),
            },
            {
              id: 'panel',
              label: tr('Infofenster ein- und ausblenden'),
              icon: <PanelRight size={12} />,
              hint: panelOpen ? tr('aktiv') : undefined,
              onSelect: () => setPanelOpen((open) => !open),
            },
          ]}
        />
      </header>

      <div className="map-body">
        <div className="map-view" ref={mapViewRef}>
          <TileMap
            ref={mapRef}
            center={mode === 'nav' && navView ? navView.center : doc.center}
            zoom={mode === 'nav' && navView ? navView.zoom : doc.zoom}
            pins={pins}
            route={doc.route?.points ?? null}
            routeSegments={routeSegments}
            tracks={(doc.tracks ?? []).map((track) => ({
              points: track.points,
              tone: track.kind === 'planned' ? ('planned' as const) : ('saved' as const),
            }))}
            position={
              live.active && live.point
                ? { point: live.point, heading: live.heading }
                : null
            }
            guide={measure.length > 1 ? measure : null}
            polygon={doc.area?.polygon ?? null}
            area={doc.area}
            lasso={mode === 'lasso'}
            layer={baseLayer}
            overlayLayers={overlays}
            panWith="middle"
            reloadKey={reloadKey}
            onPick={onPick}
            onPickEnd={onPickEnd}
            onPickVia={onPickVia}
            onMarkerMove={
              mode === 'pin'
                ? (point) => patch({ marker: point }, false)
                : undefined
            }
            onMarkerDragStart={() => {
              const current = docRef.current;
              if (current) pushHistory(current);
            }}
            onLasso={onLasso}
            onCursor={rulers ? setMapCursor : undefined}
            onView={(center, zoom) => patch({ center, zoom })}
          />
          {showRulers && (
            <>
              <div className="map-ruler map-ruler-top" aria-hidden>
                {rulerX.map((tick) => (
                  <span
                    key={`t-${tick.px}`}
                    className={`map-ruler-tick ${tick.major ? 'major' : 'minor'}`}
                    style={{ left: tick.px }}
                  />
                ))}
                {rulerX
                  .filter((tick) => tick.label)
                  .map((tick) => (
                    <span
                      key={`l-${tick.px}`}
                      className="map-ruler-label mono"
                      style={{ left: tick.px + 3 }}
                    >
                      {tick.label}
                      <span className="map-ruler-distance">{tick.distance}</span>
                    </span>
                  ))}
                {mapCursor && (
                  <span className="map-ruler-mark" style={{ left: mapCursor.x }} />
                )}
              </div>
              <div className="map-ruler map-ruler-left" aria-hidden>
                {rulerY.map((tick) => (
                  <span
                    key={`t-${tick.px}`}
                    className={`map-ruler-tick ${tick.major ? 'major' : 'minor'}`}
                    style={{ top: tick.px }}
                  />
                ))}
                {rulerY
                  .filter((tick) => tick.label)
                  .map((tick) => (
                    <span
                      key={`l-${tick.px}`}
                      className="map-ruler-label mono"
                      style={{ top: tick.px + 2 }}
                    >
                      {tick.label}
                      <span className="map-ruler-distance">{tick.distance}</span>
                    </span>
                  ))}
                {mapCursor && (
                  <span className="map-ruler-mark" style={{ top: mapCursor.y }} />
                )}
              </div>
              <span className="map-ruler-corner mono" aria-hidden>
                °
              </span>
              {mapCursor && (
                <>
                  <span className="map-ruler-guide x" style={{ left: mapCursor.x }} />
                  <span className="map-ruler-guide y" style={{ top: mapCursor.y }} />
                </>
              )}
            </>
          )}
          {detailsId === 'route' && doc.route && (
            <RouteDetails
              name={`${doc.route.fromLabel || 'A'} → ${doc.route.toLabel || 'B'}`}
              distance={doc.route.distance}
              duration={doc.route.duration}
              elevation={routeStats?.elevation ?? doc.route.stats?.elevation ?? []}
              speeds={plannedSpeeds}
              movingDuration={plannedMoving || undefined}
              loading={statsBusy}
              onClose={() => setDetailsId(null)}
            />
          )}
          {detailsTrack && (
            <RouteDetails
              name={detailsTrack.name}
              distance={detailsTrack.distance}
              duration={detailsTrack.duration}
              elevation={detailsTrack.elevation ?? []}
              speeds={detailsTrack.speedProfile ?? []}
              movingDuration={detailsTrack.movingDuration}
              onClose={() => setDetailsId(null)}
            />
          )}
          <div
            className={`map-actions dock-${railDock}${railAt ? ' is-dragging' : ''}${mobileMode && optionsOpen ? ' mobile-overlay-open' : ''}`}
            ref={railRef}
            style={
              railAt
                ? {
                    left: railAt.x,
                    top: railAt.y,
                    right: 'auto',
                    bottom: 'auto',
                    transform: 'none',
                  }
                : undefined
            }
            role="toolbar"
            aria-label={tr('Werkzeuge')}
          >
            <div className="map-rail" {...railDragScroll}>
            {mobileMode && optionsOpen && (
              <button
                className="rail-back"
                data-no-drag-scroll
                title={tr('Zur Werkzeugleiste')}
                aria-label={tr('Zur Werkzeugleiste')}
                onClick={() => setOptionsOpen(false)}
              >
                <SlidersHorizontal size={14} />
              </button>
            )}
            {mobileMode && optionsOpen && (
              <div className="flyout-open">
                <div className="map-zoom-inline">{mapZoomControls}</div>
              </div>
            )}
            <button
              className="map-rail-grip"
              data-no-drag-scroll
              title={tr('Leiste verschieben')}
              aria-label={tr('Leiste verschieben')}
              onPointerDown={railDown}
              onPointerMove={railMove}
              onPointerUp={railUp}
              onPointerCancel={railUp}
            >
              {railDock === 'top' || railDock === 'bottom' ? (
                <GripHorizontal size={13} />
              ) : (
                <GripVertical size={13} />
              )}
            </button>
            <button
              className="map-clear"
              onClick={undo}
              disabled={undoStack.current.length === 0}
              title={tr('Rückgängig (Strg+Z)')}
              aria-label={tr('Rückgängig (Strg+Z)')}
            >
              <Undo2 size={14} />
            </button>
            <button
              className="map-clear"
              onClick={redo}
              disabled={redoStack.current.length === 0}
              title={tr('Wiederholen (Strg+Shift+Z)')}
              aria-label={tr('Wiederholen (Strg+Shift+Z)')}
            >
              <Redo2 size={14} />
            </button>
            {mobileMode && (
              <button
                className={`map-clear canvas-options-btn${optionsOpen ? ' on' : ''}`}
                onClick={() => {
                  setOptionsOpen((open) => !open);
                  setLayersOpen(false);
                }}
                title={tr('Canvas-Optionen')}
                aria-label={tr('Canvas-Optionen')}
                aria-pressed={optionsOpen}
              >
                <SlidersHorizontal size={14} />
              </button>
            )}
            <button
              className={`map-clear ${mode === 'pin' ? 'on' : ''}`}
              onClick={() => selectMode('pin')}
              title={tr('Marker setzen')}
              aria-label={tr('Marker setzen')}
            >
              <MapPin size={14} />
            </button>
            <button
              className={`map-clear ${mode === 'route' ? 'on' : ''}`}
              onClick={() => selectMode('route')}
              title={tr('Route planen')}
              aria-label={tr('Route planen')}
            >
              <RouteIcon size={14} />
            </button>
            <button
              className={`map-clear ${mode === 'nav' ? 'on' : ''}`}
              onClick={() => selectMode('nav')}
              title={tr('Live navigieren')}
              aria-label={tr('Live navigieren')}
            >
              <Navigation size={14} />
            </button>
            <button
              className={`map-clear ${routesOpen ? 'on' : ''}`}
              onClick={() => {
                setRoutesOpen((open) => !open);
                setPanelOpen(true);
              }}
              aria-pressed={routesOpen}
              title={tr('Gespeicherte Routen')}
              aria-label={tr('Gespeicherte Routen')}
            >
              <Bookmark size={14} />
            </button>
            <button
              className={`map-clear ${mode === 'measure' ? 'on' : ''}`}
              onClick={() => selectMode('measure')}
              title={tr('Entfernung messen')}
              aria-label={tr('Entfernung messen')}
            >
              <Ruler size={14} />
            </button>
            <button
              className={`map-clear ${mode === 'lasso' ? 'on' : ''}`}
              onClick={() => selectMode('lasso')}
              title={tr('Bereich auswählen')}
              aria-label={tr('Bereich auswählen')}
            >
              <Lasso size={14} />
            </button>
            <span className="map-rail-sep" />
            <button
              className="map-clear"
              onClick={locate}
              disabled={locating}
              title={tr('Meinen Standort verwenden')}
              aria-label={tr('Meinen Standort verwenden')}
            >
              {locating ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <LocateFixed size={14} />
              )}
            </button>
            <button
              className="map-clear"
              onClick={jumpToMarker}
              disabled={!doc.marker}
              title={tr('Zum Marker springen')}
              aria-label={tr('Zum Marker springen')}
            >
              <MapPinned size={14} />
            </button>
            <button
              className="map-clear"
              onClick={clearAll}
              disabled={!hasContent}
              title={tr('Alles leeren')}
              aria-label={tr('Alles leeren')}
            >
              <Trash2 size={14} />
            </button>
            <button
              className={`map-clear ${layersOpen ? 'on' : ''}`}
              onClick={() => {
                setLayersOpen((open) => !open);
                setOptionsOpen(false);
              }}
              aria-pressed={layersOpen}
              title={tr('Ebenen')}
              aria-label={tr('Ebenen')}
            >
              <Layers size={14} />
            </button>
            </div>
            {layersOpen && (
              <div className={`map-layers dock-${railDock}`}>
                <div className="map-layer-group">
                  <span className="map-layer-title mono">{tr('Layer')}</span>
                  <div className="map-layer-switch">
                    <button
                      className={baseLayer === 'map' ? 'on' : ''}
                      onClick={() => setBaseLayer('map')}
                      title={tr('Standardkarte anzeigen')}
                      aria-label={tr('Standardkarte anzeigen')}
                    >
                      <MapLayerIcon />
                    </button>
                    <button
                      className={baseLayer === 'satellite' ? 'on' : ''}
                      onClick={() => setBaseLayer('satellite')}
                      title={tr('Satellitenbilder anzeigen')}
                      aria-label={tr('Satellitenbilder anzeigen')}
                    >
                      <Satellite />
                    </button>
                    <button
                      className={baseLayer === 'topo' ? 'on' : ''}
                      onClick={() => setBaseLayer('topo')}
                      title="OpenTopoMap"
                      aria-label="OpenTopoMap"
                    >
                      <Mountain />
                    </button>
                  </div>
                </div>
                <div className="map-layer-group">
                  <span className="map-layer-title mono">{tr('Overlay')}</span>
                  <div className="map-layer-switch">
                    <button
                      className={overlays.includes('map') ? 'on' : ''}
                      onClick={() => toggleOverlay('map')}
                      disabled={baseLayer !== 'satellite'}
                      title={tr('Standardkarte anzeigen')}
                      aria-label={tr('Standardkarte anzeigen')}
                      aria-pressed={overlays.includes('map')}
                    >
                      <MapLayerIcon />
                    </button>
                    <button
                      className={overlays.includes('bike') ? 'on' : ''}
                      onClick={() => toggleOverlay('bike')}
                      disabled={baseLayer === 'topo'}
                      title={
                        baseLayer === 'topo'
                          ? tr('Fahrrad-Overlay ist mit OpenTopoMap nicht verfügbar.')
                          : tr('Fahrradkarte anzeigen')
                      }
                      aria-label={tr('Fahrradkarte anzeigen')}
                      aria-pressed={overlays.includes('bike')}
                    >
                      <Bike />
                    </button>
                    <button
                      className={overlays.includes('transit') ? 'on' : ''}
                      onClick={() => toggleOverlay('transit')}
                      title={tr('ÖPNV-Overlay anzeigen')}
                      aria-label={tr('ÖPNV-Overlay anzeigen')}
                      aria-pressed={overlays.includes('transit')}
                    >
                      <TrainFront />
                    </button>
                    <button
                      className={overlays.length === 0 ? 'on' : ''}
                      onClick={() =>
                        patch({ overlayLayers: [], overlayLayer: 'none', overlay: false })
                      }
                      title={tr('Kein Overlay')}
                      aria-label={tr('Kein Overlay')}
                      aria-pressed={overlays.length === 0}
                    >
                      <X />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {mode !== 'pin' && (
            <span className="map-hint mono">
              {mode === 'lasso'
                ? tr('Mit der linken Maustaste einen Bereich umfahren')
                : mode === 'measure'
                  ? tr('Klick setzt Messpunkte · mittlere Maustaste verschiebt die Karte')
                  : mode === 'nav'
                    ? tr('Der Pfeil zeigt die Blickrichtung · mittlere Maustaste verschiebt die Karte')
                    : tr('Linksklick Start · Rechtsklick Ziel · mittlere Maustaste Zwischenstopp')}
            </span>
          )}
          <span className="map-scale mono" title={tr('Maßstab')}>
            <i />
            <span>{formatDistance(scaleMeters)}</span>
          </span>
          <div className="zoom-chip map-zoom-chip">{mapZoomControls}</div>
        </div>

        {panelOpen && (
        <aside className="map-side">
          {!routesOpen && (<>
          {mode === 'pin' && (
            <div className="map-side-block">
              <span className="map-side-title mono">{tr('Suchen')}</span>
              <PlaceSearch
                value={query}
                onChange={setQuery}
                onPick={pickSearch}
                placeholder={tr('Adresse oder Ort')}
              />
            </div>
          )}

          {mode === 'pin' && doc.marker && (
            <div className="map-side-block">
              <span className="map-side-title mono">{tr('Wetter vor Ort')}</span>
              {stationBusy && !station ? (
                <p className="map-hint-side">
                  <Loader2 size={11} className="spin" /> {tr('Wetter wird geladen …')}
                </p>
              ) : station ? (
                <div className={`map-weather tone-${weatherLook(station.report.now.code).tone}`}>
                  <div className="map-weather-head">
                    <span
                      className="map-weather-glyph"
                      title={`${weatherText(station.report.now.code)} · ${Math.round(station.report.now.feels)}° ${tr('gefühlt')}`}
                    >
                      <WeatherIcon kind={weatherLook(station.report.now.code).icon} size={24} />
                    </span>
                    <span className="map-weather-temp">
                      {Math.round(station.report.now.temp)}°
                    </span>
                    <span className="map-weather-text">
                      <strong>{weatherText(station.report.now.code)}</strong>
                      <small>{station.place}</small>
                    </span>
                  </div>
                  <div className="map-weather-meta mono">
                    <span>
                      ↑ {Math.round(station.report.now.high)}° · ↓{' '}
                      {Math.round(station.report.now.low)}°
                    </span>
                    <span>{Math.round(station.report.now.wind)} km/h</span>
                    <span>{Math.round(station.report.now.humidity)}%</span>
                  </div>
                  <div className="map-weather-hours">
                    {station.report.hours.slice(0, 5).map((hour) => (
                      <div
                        className="map-weather-hour"
                        key={hour.time}
                        title={`${clockOf(`${hour.time}Z`)} · ${weatherText(hour.code)} · ${Math.round(hour.temp)}° · ${tr('Regen')} ${Math.round(hour.rain)}% · ${Math.round(hour.wind)} km/h`}
                      >
                        <span className="mono">{clockOf(`${hour.time}Z`)}</span>
                        <WeatherIcon
                          className="map-weather-hour-glyph"
                          kind={weatherLook(hour.code).icon}
                          size={14}
                        />
                        <span className="mono">{Math.round(hour.temp)}°</span>
                        <span className="mono dim">{Math.round(hour.rain)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="map-hint-side">{tr('Keine Wetterdaten für diesen Punkt')}</p>
              )}
            </div>
          )}

          {mode === 'route' && (
          <div className="map-side-block">
            <div className="map-side-head">
              <span className="map-side-title mono">{tr('Route')}</span>
              {(from || to || doc.route || stops.length > 0) && (
                <button className="map-side-link" onClick={clearRoute}>
                  {tr('Leeren')}
                </button>
              )}
            </div>
            <PlaceSearch
              value={fromLabel}
              onChange={setFromLabel}
              onPick={pickFrom}
              onClear={() => {
                setFrom(null);
                patch({ route: null });
              }}
              placeholder={tr('Start')}
              ariaLabel={tr('Start')}
            />
            {stops.length > 0 && (
              <div className="map-via-list">
                {stops.map((stop, index) => (
                  <div className="map-via-row" key={index}>
                    <span className="map-via-index mono">{index + 1}</span>
                    <PlaceSearch
                      value={stop.label}
                      onChange={(value) => updateStopLabel(index, value)}
                      onPick={(result) => pickStop(index, result)}
                      onClear={() => clearStop(index)}
                      placeholder={tr('Zwischenstopp')}
                      ariaLabel={`${tr('Zwischenstopp')} ${index + 1}`}
                    />
                    <button
                      className="map-via-remove"
                      onClick={() => removeStop(index)}
                      title={tr('Zwischenstopp entfernen')}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button className="map-via-add" onClick={addStop}>
              <Plus size={11} /> {tr('Zwischenstopp hinzufügen')}
            </button>
            <PlaceSearch
              value={toLabel}
              onChange={setToLabel}
              onPick={pickTo}
              onClear={() => {
                setTo(null);
                patch({ route: null });
              }}
              placeholder={tr('Ziel')}
              ariaLabel={tr('Ziel')}
            />
            <div className="map-route-row">
              <button
                className="map-top-btn"
                onClick={swapEnds}
                title={tr('Start und Ziel tauschen')}
                disabled={!from && !to}
              >
                <ArrowUpDown size={14} />
              </button>
              <div className="map-profile">
                {PROFILES.map((item) => (
                  <button
                    key={item.id}
                    className={profile === item.id ? 'on' : ''}
                    onClick={() => changeProfile(item.id)}
                    title={
                      profileTimes[item.id] !== undefined
                        ? `${tr(item.label)} · ${formatDuration(profileTimes[item.id]!)}`
                        : tr(item.label)
                    }
                  >
                    <span className="map-profile-name">{tr(item.label)}</span>
                    <span className="map-profile-time mono">
                      {profileTimes[item.id] !== undefined
                        ? shortDuration(profileTimes[item.id]!)
                        : '—'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {routing ? (
              <p className="map-hint-side">
                <Loader2 size={11} className="spin" /> {tr('Route wird berechnet …')}
              </p>
            ) : doc.route ? (
              <>
                <div className="map-stat">
                  <span>{tr('Strecke')}</span>
                  <strong>{formatDistance(doc.route.distance)}</strong>
                </div>
                <div className="map-stat">
                  <span>{tr('Dauer')}</span>
                  <strong>{formatDuration(doc.route.duration)}</strong>
                </div>
                {doc.route.startTime && doc.route.endTime && (
                  <div className="map-stat">
                    <span>{tr('Abfahrt')} – {tr('Ankunft')}</span>
                    <strong className="mono">
                      {clock(doc.route.startTime)} – {clock(doc.route.endTime)}
                    </strong>
                  </div>
                )}
                {doc.route.profile === 'transit' && (
                  <div className="map-stat">
                    <span>{tr('Umstiege')}</span>
                    <strong>{doc.route.transfers ?? 0}</strong>
                  </div>
                )}
                {doc.route.profile === 'transit' && walkMeters > 0 && (
                  <div className="map-stat">
                    <span>{tr('Fußweg')}</span>
                    <strong>{formatDistance(walkMeters)}</strong>
                  </div>
                )}
                {doc.route.via && doc.route.via.length > 0 && (
                  <div className="map-stat">
                    <span>{tr('Zwischenstopps')}</span>
                    <strong>{doc.route.via.length}</strong>
                  </div>
                )}
                {statsBusy && (
                  <p className="map-hint-side">
                    <Loader2 size={11} className="spin" />{' '}
                    {tr('Höhen und Straßen werden geladen …')}
                  </p>
                )}
                {(routeStats?.ascent !== null && routeStats?.ascent !== undefined) && (
                  <div className="map-stat">
                    <span>{tr('Anstieg')}</span>
                    <strong>↑ {Math.round(routeStats.ascent)} m</strong>
                  </div>
                )}
                {(routeStats?.descent !== null && routeStats?.descent !== undefined) && (
                  <div className="map-stat">
                    <span>{tr('Abstieg')}</span>
                    <strong>↓ {Math.round(routeStats.descent)} m</strong>
                  </div>
                )}
                {(routeStats?.altitudeMin !== null && routeStats?.altitudeMin !== undefined) && (
                  <div className="map-stat">
                    <span>{tr('Höhenlage')}</span>
                    <strong className="mono">
                      {Math.round(routeStats.altitudeMin)} –{' '}
                      {Math.round(routeStats.altitudeMax ?? routeStats.altitudeMin)} m
                    </strong>
                  </div>
                )}
                {routeStats && (
                  <>
                    <ShareList title={tr('Straßentypen')} items={routeStats.streets} />
                    <ShareList title={tr('Oberflächen')} items={routeStats.surfaces} />
                  </>
                )}
                <button
                  className="btn sm"
                  onClick={() => void savePlannedRoute()}
                  disabled={savingTrack}
                >
                  {savingTrack ? (
                    <Loader2 size={12} className="spin" />
                  ) : (
                    <Mountain size={12} />
                  )}{' '}
                  {tr('Route in der Karte speichern')}
                </button>
                <button className="btn sm" onClick={() => setDetailsId('route')}>
                  <Activity size={12} /> {tr('Tourdetails')}
                </button>
                <p className="map-coords mono">
                  A {coord(doc.route.from)}
                  <br />
                  B {coord(doc.route.to)}
                </p>
                {doc.route.steps && doc.route.steps.length > 0 && (
                  <ol className="map-steps">
                    {doc.route.steps.map((step, index) =>
                      step.mode ? (
                        <li key={`${index}-${step.mode}-${step.line}`} className="map-step-leg">
                          <span className="map-step-head">
                            {step.line ? (
                              <span
                                className="map-step-badge"
                                style={
                                  step.color
                                    ? { background: step.color, color: '#fff' }
                                    : undefined
                                }
                              >
                                {step.line}
                              </span>
                            ) : (
                              <span className="map-step-walk">{tr('Fußweg')}</span>
                            )}
                            {step.headsign && (
                              <span className="map-step-dest">→ {step.headsign}</span>
                            )}
                          </span>
                          <span className="map-step-sub">
                            {clock(step.startTime)}–{clock(step.endTime)} ·{' '}
                            {formatDuration(step.duration)}
                            {step.stops
                              ? ` · ${step.stops} ${tr('Haltestellen')}`
                              : ''}
                          </span>
                          <span className="map-step-distance mono">
                            {formatDistance(step.distance)}
                          </span>
                        </li>
                      ) : (
                        <li key={`${index}-${step.name}`}>
                          <span className="map-step-text">{stepText(step)}</span>
                          {step.name && (
                            <span className="map-step-name">{step.name}</span>
                          )}
                          {step.distance > 0 && (
                            <span className="map-step-distance mono">
                              {formatDistance(step.distance)}
                            </span>
                          )}
                        </li>
                      ),
                    )}
                  </ol>
                )}
                <div className="map-weather-route">
                  <div className="map-side-head">
                    <span className="map-side-title mono">{tr('Routenwetter')}</span>
                    {routeWeather && (
                      <button className="map-side-link" onClick={() => setRouteWeather(null)}>
                        {tr('Leeren')}
                      </button>
                    )}
                  </div>
                  <label className="map-weather-start">
                    <span>{tr('Startzeit')}</span>
                    <input
                      className="field mono"
                      type="datetime-local"
                      value={routeStart}
                      onChange={(event) => {
                        setRouteStart(event.target.value);
                        setRouteWeather(null);
                      }}
                    />
                  </label>
                  <button
                    className="btn sm"
                    onClick={() => void loadRouteWeather()}
                    disabled={routeWeatherBusy}
                  >
                    {routeWeatherBusy ? (
                      <Loader2 size={12} className="spin" />
                    ) : (
                      <CloudSun size={12} />
                    )}{' '}
                    {tr('Wetter entlang der Route')}
                  </button>
                  {routeWeather && routeWeather.length > 0 && (
                    <ol className="map-weather-list">
                      {routeWeather.map((point, index) => (
                        <li
                          key={`${point.time}-${index}`}
                          title={`${clockOf(point.time)} · ${weatherText(point.code)} · ${Math.round(point.temp)}° · ${tr('Regen')} ${Math.round(point.rain)}% · ${Math.round(point.wind)} km/h`}
                        >
                          <span className="mono">{clockOf(point.time)}</span>
                          <span className="map-weather-list-glyph">
                            <WeatherIcon kind={weatherLook(point.code).icon} size={14} />
                          </span>
                          <span className="mono">{Math.round(point.temp)}°</span>
                          <span className="map-weather-list-rain mono">
                            {Math.round(point.rain)}%
                          </span>
                          <span className="map-weather-list-wind mono">
                            {Math.round(point.wind)} km/h
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </>
            ) : null}
          </div>
          )}

          {mode === 'measure' && (
            <div className="map-side-block">
              <div className="map-side-head">
                <span className="map-side-title mono">{tr('Messung')}</span>
                {measure.length > 0 && (
                  <button className="map-side-link" onClick={() => setMeasure([])}>
                    {tr('Leeren')}
                  </button>
                )}
              </div>
              <div className="map-stat">
                <span>{tr('Strecke')}</span>
                <strong>{formatDistanceExact(measureDistance)}</strong>
              </div>
            </div>
          )}

          {mode === 'lasso' && (
          <div className="map-side-block">
            <span className="map-side-title mono">{tr('Bereich')}</span>
            {doc.area ? (
              <>
                <img className="map-area-thumb" src={doc.area.image} alt="" />
                <p className="map-coords mono">
                  {doc.area.layer === 'satellite'
                    ? 'Esri, Maxar'
                    : doc.area.layer === 'bike'
                      ? 'CyclOSM'
                      : doc.area.layer === 'topo'
                        ? 'OpenTopoMap'
                        : 'OpenStreetMap'}{' '}
                  ·{' '}
                  {tr('Zoom')} {doc.area.zoom} · {tr('gespeichert im Dokument')}
                </p>
                <button
                  className="btn sm"
                  onClick={() => {
                    void fetch(doc.area!.image)
                      .then((response) => response.blob())
                      .then((blob) =>
                        download(
                          `${slugify(title.trim() || 'karte')}-bereich.png`,
                          blob,
                          'image/png',
                        ),
                      );
                  }}
                >
                  <Download size={12} /> {tr('Bereich herunterladen')}
                </button>
                <button className="btn sm" onClick={() => patch({ area: null })}>
                  <Trash2 size={12} /> {tr('Bereich entfernen')}
                </button>
              </>
            ) : (
              <p className="map-hint-side">
                {tr('Mit dem Lasso einen sichtbaren Kartenausschnitt als Bild im Dokument speichern.')}
              </p>
            )}
          </div>
          )}
          </>)}

          {routesOpen && (
          <div className="map-side-block">
            <span className="map-side-title mono">{tr('Gespeicherte Routen')}</span>
            {mode === 'nav' && (
              <>
                <div className="map-side-head">
                  <span className="map-side-title mono">
                    {doc.route ? tr('Navigation') : tr('Aufzeichnung')}
                  </span>
                  {live.active && <span className="map-live-dot mono">{tr('live')}</span>}
                </div>
                <div className="map-nav-actions">
                  {live.active ? (
                    <button className="btn sm" onClick={live.stop}>
                      <Square size={12} /> {tr('Stoppen')}
                    </button>
                  ) : (
                    <button className="btn sm" onClick={startNavigation}>
                      <Navigation size={12} />{' '}
                      {doc.route ? tr('Navigation starten') : tr('Aufzeichnung starten')}
                    </button>
                  )}
                  <button
                    className="btn sm"
                    onClick={() => void saveNavTrack()}
                    disabled={savingTrack || live.samples.length < 2}
                  >
                    <Save size={12} /> {savingTrack ? tr('Speichert …') : tr('Tour speichern')}
                  </button>
                </div>
                {live.error && <p className="map-hint-side">{tr(live.error)}</p>}
                <div className="map-stat">
                  <span>{tr('Geschwindigkeit')}</span>
                  <strong>{formatSpeed(live.speed ?? undefined)}</strong>
                </div>
                <div className="map-stat">
                  <span>{tr('Höhe')}</span>
                  <strong>{formatAltitude(live.altitude ?? undefined)}</strong>
                </div>
                <div className="map-stat">
                  <span>{tr('Genauigkeit')}</span>
                  <strong>±{live.accuracy ? Math.round(live.accuracy) : '—'} m</strong>
                </div>
                <div className="map-stat">
                  <span>{tr('Aufgezeichnet')}</span>
                  <strong>
                    {formatDistance(measureLength(live.samples.map((sample) => sample.point)))}
                  </strong>
                </div>
                {live.samples.length > 1 && (
                  <div className="map-stat">
                    <span>{tr('Dauer')}</span>
                    <strong>
                      {formatDuration(
                        (live.samples[live.samples.length - 1].time - live.samples[0].time) /
                          1000,
                      )}
                    </strong>
                  </div>
                )}
                <p className="map-hint-side">
                  {tr(
                    'Die Karte folgt deinem Standort. Auf dem Handy dreht sich der Pfeil in Blickrichtung.',
                  )}
                </p>
              </>
            )}
            {(doc.tracks ?? []).length === 0 ? (
              <p className="map-hint-side">
                {tr('Speichere eine Route oder Tour, um sie hier zu sehen.')}
              </p>
            ) : (
                  <div className="map-track-list">
                    {[...doc.tracks].reverse().map((track) => (
                      <div className="map-track" key={track.id}>
                        <div className="map-track-head">
                          <button
                            className="map-track-name"
                            onClick={() => fitToPoints(track.points)}
                            title={tr('Auf der Karte zeigen')}
                          >
                            {track.kind === 'navigated' ? (
                              <Navigation size={11} />
                            ) : (
                              <RouteIcon size={11} />
                            )}
                            <span>{track.name}</span>
                          </button>
                          <button
                            className="map-track-remove"
                            onClick={() => navigateTrack(track)}
                            title={tr('Route navigieren')}
                          >
                            <Navigation size={11} />
                          </button>
                          <button
                            className="map-track-remove"
                            onClick={() => setDetailsId(track.id)}
                            title={tr('Tourdetails')}
                          >
                            <Activity size={11} />
                          </button>
                          <button
                            className="map-track-remove"
                            onClick={() => deleteTrack(track.id)}
                            title={tr('Tour entfernen')}
                          >
                            <X size={11} />
                          </button>
                        </div>
                        <div className="map-track-meta mono">
                          <span>{formatDistance(track.distance)}</span>
                          <span>{formatDuration(track.duration)}</span>
                          {track.ascent !== undefined && (
                            <span>↑ {Math.round(track.ascent)} m</span>
                          )}
                          {track.speedAvg !== undefined && (
                            <span>⌀ {Math.round(track.speedAvg * 3.6)} km/h</span>
                          )}
                        </div>
                        <details className="map-track-more">
                          <summary>{tr('Statistik')}</summary>
                          <div className="map-track-stats">
                            {track.startedAt && (
                              <div className="map-stat">
                                <span>{tr('Start')} – {tr('Ende')}</span>
                                <strong className="mono">
                                  {clockTime(track.startedAt)} – {clockTime(track.endedAt)}
                                </strong>
                              </div>
                            )}
                            {track.altitudeMin !== undefined && (
                              <div className="map-stat">
                                <span>{tr('Höhenlage')}</span>
                                <strong className="mono">
                                  {Math.round(track.altitudeMin)} –{' '}
                                  {Math.round(track.altitudeMax ?? track.altitudeMin)} m
                                </strong>
                              </div>
                            )}
                            {track.ascent !== undefined && (
                              <div className="map-stat">
                                <span>{tr('Anstieg')} / {tr('Abstieg')}</span>
                                <strong className="mono">
                                  ↑ {Math.round(track.ascent)} m · ↓{' '}
                                  {Math.round(track.descent ?? 0)} m
                                </strong>
                              </div>
                            )}
                            {track.speedMax !== undefined && (
                              <div className="map-stat">
                                <span>{tr('Spitze')} / {tr('Schnitt')}</span>
                                <strong className="mono">
                                  {Math.round(track.speedMax * 3.6)} /{' '}
                                  {Math.round((track.speedAvg ?? 0) * 3.6)} km/h
                                </strong>
                              </div>
                            )}
                            <ShareList title={tr('Straßentypen')} items={track.streets} />
                            <ShareList title={tr('Oberflächen')} items={track.surfaces} />
                          </div>
                        </details>
                      </div>
                    ))}
                  </div>
            )}
          </div>
          )}
        </aside>
        )}
      </div>
      <RenameDialog
        open={renaming}
        name={title}
        placeholder={tr('Map')}
        onConfirm={(name) => {
          setRenaming(false);
          setTitle(name);
        }}
        onCancel={() => setRenaming(false)}
      />
    </div>
  );
}
