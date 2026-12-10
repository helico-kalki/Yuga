import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpDown,
  Bike,
  CloudSun,
  Download,
  Lasso,
  Loader2,
  LocateFixed,
  Map as MapLayerIcon,
  MapPin,
  Maximize,
  Minus,
  PanelRight,
  Plus,
  Redo2,
  RotateCw,
  Route as RouteIcon,
  Ruler,
  Satellite,
  Save,
  Terminal as TerminalIcon,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  TileMap,
  type MapPin as TilePin,
  type TileMapHandle,
} from '../components/TileMap';
import { PlaceSearch } from '../components/PlaceSearch';
import {
  boundsCenter,
  boundsOf,
  clampZoom,
  fetchRoute,
  formatDistance,
  formatDistanceExact,
  formatDuration,
  measureLength,
  reverseGeocode,
  scaleBarMeters,
  zoomForBounds,
  type GeoPoint,
  type PlaceResult,
  type RouteProfile,
  type RouteStep,
} from '../lib/geo';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { download, slugify } from '../lib/utils';
import { createMapDoc, createMapFile, mapExcerpt, type MapDoc } from '../map/model';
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

type Mode = 'pin' | 'route' | 'lasso' | 'measure';

interface RouteStopDraft {
  point: GeoPoint | null;
  label: string;
}

const coord = (point: GeoPoint | null) =>
  point ? `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : '—';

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
            route: data.route !== undefined ? data.route : current.route,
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
      const data: MapDoc = { ...createMapDoc(), ...f.data };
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
    patch({
      route: {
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
      },
      ...(fit ?? {}),
    });
    setRouteWeather(null);
    setMode('route');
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
        <input
          className="map-title"
          value={title}
          placeholder={tr('Map')}
          aria-label={tr('Kartenname')}
          onChange={(event) => setTitle(event.target.value)}
        />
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
        <div className="map-tools">
          <button
            className="map-top-btn"
            onClick={undo}
            disabled={undoStack.current.length === 0}
            title={tr('Rückgängig (Strg+Z)')}
          >
            <Undo2 size={14} />
          </button>
          <button
            className="map-top-btn"
            onClick={redo}
            disabled={redoStack.current.length === 0}
            title={tr('Wiederholen (Strg+Shift+Z)')}
          >
            <Redo2 size={14} />
          </button>
          <span className="map-sep" />
          <button
            className={`map-top-btn ${mode === 'pin' ? 'on' : ''}`}
            onClick={() => selectMode('pin')}
            title={tr('Marker setzen')}
          >
            <MapPin size={14} />
          </button>
          <button
            className={`map-top-btn ${mode === 'route' ? 'on' : ''}`}
            onClick={() => selectMode('route')}
            title={tr('Route planen')}
          >
            <RouteIcon size={14} />
          </button>
          <button
            className={`map-top-btn ${mode === 'measure' ? 'on' : ''}`}
            onClick={() => selectMode('measure')}
            title={tr('Entfernung messen')}
          >
            <Ruler size={14} />
          </button>
          <button
            className={`map-top-btn ${mode === 'lasso' ? 'on' : ''}`}
            onClick={() => selectMode('lasso')}
            title={tr('Bereich auswählen')}
          >
            <Lasso size={14} />
          </button>
          <span className="map-sep" />
          <button
            className="map-top-btn"
            onClick={locate}
            title={tr('Meinen Standort verwenden')}
            disabled={locating}
          >
            {locating ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <LocateFixed size={14} />
            )}
          </button>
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
      </header>

      <div className="map-body">
        <div className="map-view">
          <TileMap
            ref={mapRef}
            center={doc.center}
            zoom={doc.zoom}
            pins={pins}
            route={doc.route?.points ?? null}
            routeSegments={routeSegments}
            guide={measure.length > 1 ? measure : null}
            polygon={doc.area?.polygon ?? null}
            area={doc.area}
            lasso={mode === 'lasso'}
            layer={doc.layer}
            overlay={doc.overlay}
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
            onView={(center, zoom) => patch({ center, zoom })}
          />
          <div className="map-dock">
            <div className="map-dock-actions">
              <button
                className="map-clear"
                onClick={jumpToMarker}
                disabled={!doc.marker}
                title={tr('Zum Marker springen')}
                aria-label={tr('Zum Marker springen')}
              >
                <LocateFixed size={14} />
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
            </div>
            <div className="map-layers">
            <div className="map-layer-switch">
              <button
                className={doc.layer === 'map' ? 'on' : ''}
                onClick={() => patch({ layer: 'map' })}
                title={tr('Standardkarte anzeigen')}
                aria-label={tr('Standardkarte anzeigen')}
              >
                <MapLayerIcon />
              </button>
              <button
                className={doc.layer === 'satellite' ? 'on' : ''}
                onClick={() => patch({ layer: 'satellite' })}
                title={tr('Satellitenbilder anzeigen')}
                aria-label={tr('Satellitenbilder anzeigen')}
              >
                <Satellite />
              </button>
              <button
                className={doc.layer === 'bike' ? 'on' : ''}
                onClick={() => patch({ layer: 'bike' })}
                title={tr('Fahrradkarte anzeigen')}
                aria-label={tr('Fahrradkarte anzeigen')}
              >
                <Bike />
              </button>
            </div>
            {doc.layer === 'satellite' && (
              <button
                className={`map-overlay-toggle ${doc.overlay ? 'on' : ''}`}
                onClick={() => patch({ overlay: !doc.overlay })}
                aria-pressed={doc.overlay}
                title={tr('Straßen und Beschriftungen der Standardkarte über dem Satellitenbild anzeigen')}
              >
                <span className="map-overlay-dot" />
                {tr('OSM-Infos')}
              </button>
            )}
            </div>
          </div>
          {mode !== 'pin' && (
            <span className="map-hint mono">
              {mode === 'lasso'
                ? tr('Mit der linken Maustaste einen Bereich umfahren')
                : mode === 'measure'
                  ? tr('Klick setzt Messpunkte · mittlere Maustaste verschiebt die Karte')
                  : tr('Linksklick Start · Rechtsklick Ziel · mittlere Maustaste Zwischenstopp')}
            </span>
          )}
          <span className="map-scale mono" title={tr('Maßstab')}>
            <i />
            <span>{formatDistance(scaleMeters)}</span>
          </span>
          <div className="zoom-chip map-zoom-chip">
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
          </div>
        </div>

        {panelOpen && (
        <aside className="map-side">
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
                      {weatherLook(station.report.now.code).glyph}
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
                        <span>{weatherLook(hour.code).glyph}</span>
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
                            {weatherLook(point.code).glyph}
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
        </aside>
        )}
      </div>
    </div>
  );
}
