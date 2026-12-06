import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpDown,
  Copy,
  Download,
  Lasso,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize,
  Minus,
  Plus,
  Redo2,
  RotateCw,
  Route as RouteIcon,
  Ruler,
  Save,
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
import { download, slugify } from '../lib/utils';
import { createMapDoc, createMapFile, mapExcerpt, type MapDoc } from '../map/model';
import { tr } from '../lib/i18n';
import { toast } from '../lib/toast';

type Mode = 'pin' | 'route' | 'lasso' | 'measure';

interface RouteStopDraft {
  point: GeoPoint | null;
  label: string;
}

const coord = (point: GeoPoint | null) =>
  point ? `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : '—';

const PROFILES: { id: RouteProfile; label: string }[] = [
  { id: 'car', label: 'Auto' },
  { id: 'bike', label: 'Fahrrad' },
  { id: 'foot', label: 'Fuß' },
];

/** Turn-by-turn text for an OSRM step. */
function stepText(step: RouteStep): string {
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
      setTitle((placeParam || '').trim() || 'Karte');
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
        name: title.trim() || 'Karte',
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

  const embedParam = searchParams.get('embed');
  const saveAsFile = async () => {
    const current = docRef.current;
    if (!current) return;
    const created = await createMapFile(title.trim() || 'Karte');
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
      },
      ...(fit ?? {}),
    });
    setMode('route');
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
    if (!from) {
      setFrom(point);
      labelPoint(point, setFromLabel);
      if (to) void runRoute(point, to);
      return;
    }
    if (!to) {
      setTo(point);
      labelPoint(point, setToLabel);
      void runRoute(from, point, profile, stops, {
        from: fromLabel,
        to: coord(point),
      });
      return;
    }
    /* Both ends are set: further clicks add intermediate stops. */
    const emptyIndex = stops.findIndex((stop) => !stop.point);
    const stopIndex = emptyIndex >= 0 ? emptyIndex : stops.length;
    const nextStops =
      emptyIndex >= 0
        ? stops.map((stop, index) =>
            index === emptyIndex ? { point, label: coord(point) } : stop,
          )
        : [...stops, { point, label: coord(point) }];
    setStops(nextStops);
    void reverseGeocode(point).then((name) => {
      if (!name) return;
      setStops((current) =>
        current.map((stop, index) =>
          index === stopIndex && stop.point === point
            ? { ...stop, label: name }
            : stop,
        ),
      );
    });
    void runRoute(from, to, profile, nextStops, {
      from: fromLabel,
      to: toLabel,
    });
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

  const copyCenter = () => {
    void navigator.clipboard
      ?.writeText(coord(doc.center))
      .then(() => toast(tr('Koordinaten kopiert')))
      .catch(() => toast(tr('Kopieren nicht möglich'), 'error'));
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
          placeholder={tr('Karte')}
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
            className={`map-top-btn ${doc.layer === 'satellite' ? 'on' : ''}`}
            onClick={() =>
              patch({ layer: doc.layer === 'satellite' ? 'map' : 'satellite' })
            }
            title={
              doc.layer === 'satellite'
                ? tr('Standardkarte anzeigen')
                : tr('Satellitenbilder anzeigen')
            }
          >
            <Layers size={14} />
          </button>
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
            guide={measure.length > 1 ? measure : null}
            polygon={doc.area?.polygon ?? null}
            area={doc.area}
            lasso={mode === 'lasso'}
            layer={doc.layer}
            panWith="middle"
            reloadKey={reloadKey}
            onPick={onPick}
            onLasso={onLasso}
            onView={(center, zoom) => patch({ center, zoom })}
          />
          <span className="map-hint mono">
            {mode === 'lasso'
              ? tr('Mit der linken Maustaste einen Bereich umfahren')
              : mode === 'measure'
                ? tr('Klick setzt Messpunkte · mittlere Maustaste verschiebt die Karte')
                : mode === 'route'
                  ? tr('Klick setzt Start und Ziel · weitere Klicks fügen Zwischenstopps hinzu')
                  : tr('Klick setzt einen Marker · mittlere Maustaste verschiebt die Karte')}
          </span>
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

        <aside className="map-side">
          <div className="map-side-block">
            <span className="map-side-title mono">{tr('Suchen')}</span>
            <PlaceSearch
              value={query}
              onChange={setQuery}
              onPick={pickSearch}
              placeholder={tr('Adresse oder Ort')}
            />
            <p className="map-hint-side">
              {tr('Treffer auswählen setzt Marker und Ansicht. Das geht auch im Start-, Ziel- und Zwischenstoppfeld der Route.')}
            </p>
          </div>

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
                  >
                    {tr(item.label)}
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
                    {doc.route.steps.map((step, index) => (
                      <li key={`${index}-${step.name}`}>
                        <span className="map-step-text">{stepText(step)}</span>
                        {step.name && <span className="map-step-name">{step.name}</span>}
                        {step.distance > 0 && (
                          <span className="map-step-distance mono">
                            {formatDistance(step.distance)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </>
            ) : (
              <p className="map-hint-side">
                {tr('Start und Ziel als Adresse suchen oder auf die Karte klicken. Weitere Kartenklicks fügen Zwischenstopps hinzu. Ein gesetzter Marker wird beim Öffnen der Route zum Start.')}
              </p>
            )}
          </div>

          {(mode === 'measure' || measure.length > 0) && (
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
                <strong>{formatDistance(measureDistance)}</strong>
              </div>
              <p className="map-coords mono">
                {measure.length} {tr(measure.length === 1 ? 'Punkt' : 'Punkte')}
              </p>
              <p className="map-hint-side">
                {tr('Klicken setzt Messpunkte; die Luftlinie wird laufend summiert.')}
              </p>
            </div>
          )}

          <div className="map-side-block">
            <span className="map-side-title mono">{tr('Bereich')}</span>
            {doc.area ? (
              <>
                <img className="map-area-thumb" src={doc.area.image} alt="" />
                <p className="map-coords mono">
                  {doc.area.layer === 'satellite' ? 'Esri, Maxar' : 'OpenStreetMap'} ·{' '}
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

          <div className="map-side-block">
            <span className="map-side-title mono">{tr('Ebene')}</span>
            <div className="map-layer-switch">
              <button
                className={doc.layer === 'satellite' ? '' : 'on'}
                onClick={() => patch({ layer: 'map' })}
              >
                {tr('Karte')}
              </button>
              <button
                className={doc.layer === 'satellite' ? 'on' : ''}
                onClick={() => patch({ layer: 'satellite' })}
              >
                {tr('Satellit')}
              </button>
            </div>
          </div>

          <div className="map-side-block">
            <span className="map-side-title mono">{tr('Ansicht')}</span>
            <div className="map-stat">
              <span>{tr('Mittelpunkt')}</span>
              <strong className="mono">{coord(doc.center)}</strong>
              <button
                className="map-copy"
                onClick={copyCenter}
                title={tr('Koordinaten kopieren')}
              >
                <Copy size={11} />
              </button>
            </div>
            <div className="map-stat">
              <span>{tr('Marker')}</span>
              <strong className="mono">{coord(doc.marker)}</strong>
            </div>
            <p className="map-hint-side">
              {tr('Karte © OpenStreetMap contributors · Satellit © Esri, Maxar, Earthstar Geographics · Routing über OSRM.')}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
