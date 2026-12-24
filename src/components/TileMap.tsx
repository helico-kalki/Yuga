import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  MAP_INFO_LAYERS,
  MAX_ZOOM,
  clampLat,
  clampZoom,
  latToY,
  lonToX,
  mapInfoTileUrl,
  mapOverlayTileUrl,
  TILE_SIZE,
  tileUrl,
  wrapLon,
  xToLon,
  yToLat,
  type GeoBounds,
  type GeoPoint,
  type MapLayer,
  type MapOverlayLayer,
} from '../lib/geo';
import { osmTileFilter, useSettings } from '../lib/settings';
import { attachPinchZoom } from '../lib/pinchZoom';

export interface MapPin {
  point: GeoPoint;
  label?: string;
  tone?: 'pin' | 'from' | 'to' | 'via';
}

export interface MapAreaImage {
  polygon: GeoPoint[];
  /** PNG of the area as it was visible when captured. */
  image: string;
  bounds: GeoBounds;
  zoom: number;
  layer?: MapLayer;
}

export interface TileMapHandle {
  /** Rasterises the visible tiles inside `polygon` – no extra downloads. */
  capture: (polygon: GeoPoint[]) => MapAreaImage | null;
}

export interface MapCursorInfo {
  point: GeoPoint;
  /** Cursor position in the map's local layout pixels. */
  x: number;
  y: number;
  center: GeoPoint;
  zoom: number;
}

interface View {
  center: GeoPoint;
  zoom: number;
}

interface Size {
  w: number;
  h: number;
}

interface Props {
  center: GeoPoint;
  zoom: number;
  pins?: MapPin[];
  route?: GeoPoint[] | null;
  /** Transit legs of the route: walked legs stay dashed, rides use line colour. */
  routeSegments?: { points: GeoPoint[]; mode?: string; color?: string }[] | null;
  /** Saved planned/navigated routes drawn as thin secondary lines. */
  tracks?: { points: GeoPoint[]; tone?: 'saved' | 'planned' }[] | null;
  /** Live navigation position; `heading` points the pin along the device. */
  position?: { point: GeoPoint; heading: number | null } | null;
  /** Extra guide line, e.g. the measure tool. */
  guide?: GeoPoint[] | null;
  polygon?: GeoPoint[] | null;
  area?: MapAreaImage | null;
  interactive?: boolean;
  lasso?: boolean;
  layer?: MapLayer;
  /** Overlays above the base layer, e.g. bike and transit together. */
  overlayLayers?: MapOverlayLayer[];
  /** Map uses middle-drag; the canvas widget keeps left-drag. */
  panWith?: 'left' | 'middle';
  reloadKey?: number;
  className?: string;
  onView?: (center: GeoPoint, zoom: number) => void;
  onPick?: (point: GeoPoint) => void;
  /** Right click, e.g. the destination of a route. */
  onPickEnd?: (point: GeoPoint) => void;
  /** Middle click without dragging, e.g. an intermediate route stop. */
  onPickVia?: (point: GeoPoint) => void;
  onCursor?: (info: MapCursorInfo | null) => void;
  /** Makes the marker pin draggable and reports every drag step. */
  onMarkerMove?: (point: GeoPoint) => void;
  onMarkerDragStart?: () => void;
  onLasso?: (polygon: GeoPoint[]) => void;
}

const offsetFor = (view: View, size: Size) => {
  const cx = lonToX(view.center.lon, view.zoom);
  const cy = latToY(view.center.lat, view.zoom);
  return { left: cx - size.w / 2, top: cy - size.h / 2 };
};

/**
 * Guard against invalid coordinates, pole overshoot and whole-world jumps.
 * The centre stays inside the Mercator world vertically, so a stray gesture
 * cannot park the map on Antarctica at low zoom.
 */
const normalizeView = (view: View, size: Size): View | null => {
  const { lat, lon } = view.center;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(view.zoom)) {
    return null;
  }
  const zoom = clampZoom(view.zoom);
  let nextLat = clampLat(lat);
  const world = TILE_SIZE * 2 ** zoom;
  if (Number.isFinite(world) && world > 0 && size.h > 0) {
    const half = size.h / 2;
    const y = latToY(nextLat, zoom);
    const clamped = world <= half * 2 ? world / 2 : Math.min(world - half, Math.max(half, y));
    nextLat = yToLat(clamped, zoom);
  }
  return { center: { lat: nextLat, lon: wrapLon(lon) }, zoom };
};

/** Longitude close to `reference`, so overlays do not jump at the date line. */
const alignLon = (lon: number, reference: number) => reference + wrapLon(lon - reference);

interface RenderTile {
  key: string;
  src: string;
  left: number;
  top: number;
  size: number;
}

/**
 * Tiles for the viewport, optionally fetched one level deeper (`shift > 0`)
 * or shallower (`shift < 0`) and scaled accordingly. This keeps imagery
 * sharp without the slow export API, and lets label tiles grow or shrink.
 */
const buildTileGrid = (
  prefix: string,
  tileZoom: number,
  shift: number,
  left: number,
  top: number,
  size: Size,
  source: (x: number, y: number, zoom: number) => string,
): RenderTile[] => {
  const scale = 2 ** shift;
  const perSide = 2 ** tileZoom;
  const renderLeft = left * scale;
  const renderTop = top * scale;
  const x0 = Math.floor(renderLeft / TILE_SIZE);
  const x1 = Math.floor((renderLeft + size.w * scale - 1) / TILE_SIZE);
  const y0 = Math.max(0, Math.floor(renderTop / TILE_SIZE));
  const y1 = Math.min(
    perSide - 1,
    Math.floor((renderTop + size.h * scale - 1) / TILE_SIZE),
  );
  const tiles: RenderTile[] = [];
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const wrapped = ((x % perSide) + perSide) % perSide;
      tiles.push({
        key: `${prefix}/${tileZoom}/${wrapped}/${y}`,
        src: source(wrapped, y, tileZoom),
        left: (x * TILE_SIZE) / scale - left,
        top: (y * TILE_SIZE) / scale - top,
        size: TILE_SIZE / scale,
      });
    }
  }
  return tiles;
};

export const TileMap = forwardRef<TileMapHandle, Props>(function TileMap(
  {
    center,
    zoom,
    pins = [],
    route = null,
    routeSegments = null,
    tracks = null,
    position = null,
    guide = null,
    polygon = null,
    area = null,
    interactive = true,
    lasso = false,
    layer = 'map',
    overlayLayers = [],
    panWith = 'left',
    reloadKey = 0,
    className = '',
    onView,
    onPick,
    onPickEnd,
    onPickVia,
    onCursor,
    onMarkerMove,
    onMarkerDragStart,
    onLasso,
  },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tileEls = useRef(new Map<string, HTMLImageElement>());
  const drag = useRef<{
    startX: number;
    startY: number;
    /** Geographic point grabbed at pointer-down; keeps panning stable if zoom changes. */
    anchor: GeoPoint;
    moved: boolean;
  } | null>(null);
  const lassoPoints = useRef<{ x: number; y: number }[] | null>(null);
  /* Active touch pointers: the second finger belongs to pinch zoom. */
  const activeTouches = useRef(0);
  const clickStart = useRef<{ x: number; y: number } | null>(null);
  const rightClick = useRef<{ x: number; y: number } | null>(null);
  const markerDrag = useRef(false);
  const viewRef = useRef<View>({ center, zoom });
  const sizeRef = useRef<Size>({ w: 0, h: 0 });
  const layerRef = useRef<MapLayer>(layer);
  layerRef.current = layer;
  const overlayLayersRef = useRef(overlayLayers);
  overlayLayersRef.current = overlayLayers;
  const tilesRef = useRef<RenderTile[]>([]);
  const overlayTilesRef = useRef<RenderTile[]>([]);
  const settings = useSettings();
  const osmFilter = osmTileFilter(settings);
  const opacityRef = useRef({ streets: 1, labels: 1 });
  opacityRef.current = {
    streets: settings.mapStreetOpacity / 100,
    labels: settings.mapLabelOpacity / 100,
  };

  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [view, setView] = useState<View>(
    () => normalizeView({ center, zoom }, { w: 0, h: 0 }) ?? { center, zoom },
  );
  const [draftLasso, setDraftLasso] = useState<{ x: number; y: number }[]>([]);

  viewRef.current = view;
  sizeRef.current = size;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (!box) return;
      setSize({ w: Math.max(1, Math.round(box.width)), h: Math.max(1, Math.round(box.height)) });
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  /* Parent-driven centre/zoom (search, fit, route) wins unless dragging. */
  useEffect(() => {
    const next = normalizeView({ center, zoom }, sizeRef.current);
    if (!next) return;
    setView((current) =>
      current.zoom === next.zoom &&
      Math.abs(current.center.lat - next.center.lat) < 1e-9 &&
      Math.abs(current.center.lon - next.center.lon) < 1e-9
        ? current
        : next,
    );
  }, [center.lat, center.lon, zoom, size.h]);

  const toScreen = (point: GeoPoint) => {
    const { left, top } = offsetFor(view, size);
    return {
      x: lonToX(alignLon(point.lon, view.center.lon), view.zoom) - left,
      y: latToY(point.lat, view.zoom) - top,
    };
  };

  /* The app root is CSS-zoomed (--ui) and the canvas widget can be scaled by
     its parent canvas; convert screen pixels to layout pixels first. */
  const localScale = () => {
    const root = rootRef.current;
    if (!root || !sizeRef.current.w) return 1;
    return root.getBoundingClientRect().width / sizeRef.current.w || 1;
  };

  const localPoint = (clientX: number, clientY: number) => {
    const root = rootRef.current;
    const rect = root?.getBoundingClientRect();
    const scale = localScale();
    return {
      x: (clientX - (rect?.left ?? 0)) / scale,
      y: (clientY - (rect?.top ?? 0)) / scale,
    };
  };

  const fromClient = (
    clientX: number,
    clientY: number,
    forView = viewRef.current,
    forSize = sizeRef.current,
  ): GeoPoint => {
    const local = localPoint(clientX, clientY);
    const { left, top } = offsetFor(forView, forSize);
    const x = left + local.x;
    const y = top + local.y;
    return { lat: clampLat(yToLat(y, forView.zoom)), lon: wrapLon(xToLon(x, forView.zoom)) };
  };

  const reportCursor = (
    clientX: number,
    clientY: number,
    forView = viewRef.current,
    forSize = sizeRef.current,
  ) => {
    if (!onCursor) return;
    const local = localPoint(clientX, clientY);
    const { left, top } = offsetFor(forView, forSize);
    onCursor({
      point: {
        lat: clampLat(yToLat(top + local.y, forView.zoom)),
        lon: wrapLon(xToLon(left + local.x, forView.zoom)),
      },
      x: local.x,
      y: local.y,
      center: forView.center,
      zoom: forView.zoom,
    });
  };

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || !rootRef.current) return;
    if (event.pointerType === 'touch') {
      const others = activeTouches.current;
      activeTouches.current += 1;
      if (others > 0) return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('a, button')) return;
    if (event.button === 2) {
      rightClick.current = { x: event.clientX, y: event.clientY };
      /* Capture keeps the matching pointerup on the map, not on a tile edge. */
      rootRef.current.setPointerCapture(event.pointerId);
      return;
    }
    const drawing = lasso && event.button === 0;
    const panning =
      panWith === 'middle' ? event.button === 1 : event.button === 0;
    if (!drawing && !panning) {
      /* Left click is still a map click when panning lives on the middle button. */
      if (event.button === 0) clickStart.current = { x: event.clientX, y: event.clientY };
      return;
    }
    if (event.button === 1) event.preventDefault();
    rootRef.current.setPointerCapture(event.pointerId);
    if (drawing) {
      lassoPoints.current = [localPoint(event.clientX, event.clientY)];
      setDraftLasso([...lassoPoints.current]);
      return;
    }
    const currentView = viewRef.current;
    const currentSize = sizeRef.current;
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      anchor: fromClient(event.clientX, event.clientY, currentView, currentSize),
      moved: false,
    };
  };

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lassoPoints.current) {
      reportCursor(event.clientX, event.clientY);
      const next = localPoint(event.clientX, event.clientY);
      const last = lassoPoints.current[lassoPoints.current.length - 1];
      if (Math.hypot(next.x - last.x, next.y - last.y) > 3) {
        lassoPoints.current.push(next);
        setDraftLasso([...lassoPoints.current]);
      }
      return;
    }
    const current = drag.current;
    if (!current) {
      reportCursor(event.clientX, event.clientY);
      return;
    }
    const scale = localScale();
    const dx = (event.clientX - current.startX) / scale;
    const dy = (event.clientY - current.startY) / scale;
    if (!current.moved && Math.hypot(dx, dy) < 3) return;
    current.moved = true;
    const currentView = viewRef.current;
    const currentSize = sizeRef.current;
    const local = localPoint(event.clientX, event.clientY);
    const left = lonToX(current.anchor.lon, currentView.zoom) - local.x;
    const top = latToY(current.anchor.lat, currentView.zoom) - local.y;
    const next = normalizeView(
      {
        zoom: currentView.zoom,
        center: {
          lat: yToLat(top + currentSize.h / 2, currentView.zoom),
          lon: xToLon(left + currentSize.w / 2, currentView.zoom),
        },
      },
      currentSize,
    );
    if (next) {
      viewRef.current = next;
      setView(next);
    }
    reportCursor(event.clientX, event.clientY, next ?? currentView, currentSize);
  };

  const handleUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      activeTouches.current = Math.max(0, activeTouches.current - 1);
    }
    const right = rightClick.current;
    rightClick.current = null;
    if (right) {
      if (lassoPoints.current) {
        lassoPoints.current = null;
        setDraftLasso([]);
      }
      if (
        event.button === 2 &&
        Math.hypot(event.clientX - right.x, event.clientY - right.y) < 4
      ) {
        onPickEnd?.(fromClient(event.clientX, event.clientY));
      }
      return;
    }
    if (lassoPoints.current) {
      const points = lassoPoints.current;
      lassoPoints.current = null;
      setDraftLasso([]);
      if (points.length > 8) {
        const currentView = viewRef.current;
        const currentSize = sizeRef.current;
        const { left, top } = offsetFor(currentView, currentSize);
        const geo = points.map((point) => ({
          lat: yToLat(top + point.y, currentView.zoom),
          lon: wrapLon(xToLon(left + point.x, currentView.zoom)),
        }));
        onLasso?.(geo);
      }
      return;
    }
    const current = drag.current;
    drag.current = null;
    if (!current) {
      const start = clickStart.current;
      clickStart.current = null;
      if (
        event.button === 0 &&
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4
      ) {
        onPick?.(fromClient(event.clientX, event.clientY));
      }
      return;
    }
    clickStart.current = null;
    if (current.moved) {
      onView?.(viewRef.current.center, viewRef.current.zoom);
      return;
    }
    if (event.button === 0) {
      onPick?.(fromClient(event.clientX, event.clientY));
    } else if (event.button === 1) {
      /* A middle click that did not drag adds an intermediate stop. */
      onPickVia?.(fromClient(event.clientX, event.clientY));
    }
  };

  /* Wheel zoom keeps the point under the cursor in place. */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !interactive) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const current = viewRef.current;
      const currentSize = sizeRef.current;
      if (!currentSize.w || !currentSize.h) return;
      const anchor = fromClient(event.clientX, event.clientY, current, currentSize);
      const nextZoom = clampZoom(current.zoom + (event.deltaY < 0 ? 1 : -1));
      if (nextZoom === current.zoom) return;
      const cursor = localPoint(event.clientX, event.clientY);
      const cursorX = cursor.x;
      const cursorY = cursor.y;
      const left = lonToX(anchor.lon, nextZoom) - cursorX;
      const top = latToY(anchor.lat, nextZoom) - cursorY;
      const next = normalizeView(
        {
          zoom: nextZoom,
          center: {
            lat: yToLat(top + currentSize.h / 2, nextZoom),
            lon: xToLon(left + currentSize.w / 2, nextZoom),
          },
        },
        currentSize,
      );
      if (!next) return;
      /* A wheel event should never teleport across the world. Keep the anchor
         under the cursor; anything beyond a generous viewport jump is bogus. */
      const world = TILE_SIZE * 2 ** next.zoom;
      const rawDx = Math.abs(
        lonToX(next.center.lon, next.zoom) - lonToX(current.center.lon, next.zoom),
      );
      const dx = Math.min(rawDx, Math.max(0, world - rawDx));
      const dy = Math.abs(
        latToY(next.center.lat, next.zoom) - latToY(current.center.lat, next.zoom),
      );
      if (Math.hypot(dx, dy) > Math.hypot(currentSize.w, currentSize.h) * 2) return;
      viewRef.current = next;
      setView(next);
      reportCursor(event.clientX, event.clientY, next, currentSize);
      onView?.(next.center, next.zoom);
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, view.zoom, view.center.lat, view.center.lon, size.w, size.h]);

  /* Two-finger pinch zooms one tile level per ~1.6x spread around the
     previous midpoint, so dragging the fingers also pans the map. */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !interactive) return;
    let startZoom = viewRef.current.zoom;
    const zoomAt = (
      prevX: number,
      prevY: number,
      clientX: number,
      clientY: number,
      nextZoom: number,
    ) => {
      const current = viewRef.current;
      const currentSize = sizeRef.current;
      if (!currentSize.w || !currentSize.h) return;
      const anchor = fromClient(prevX, prevY, current, currentSize);
      const cursor = localPoint(clientX, clientY);
      const left = lonToX(anchor.lon, nextZoom) - cursor.x;
      const top = latToY(anchor.lat, nextZoom) - cursor.y;
      const next = normalizeView(
        {
          zoom: nextZoom,
          center: {
            lat: yToLat(top + currentSize.h / 2, nextZoom),
            lon: xToLon(left + currentSize.w / 2, nextZoom),
          },
        },
        currentSize,
      );
      if (!next) return;
      viewRef.current = next;
      setView(next);
      reportCursor(clientX, clientY, next, currentSize);
      onView?.(next.center, next.zoom);
    };
    return attachPinchZoom(root, {
      ignore: (target) => !!(target as HTMLElement | null)?.closest('a, button'),
      onStart: () => {
        drag.current = null;
        lassoPoints.current = null;
        setDraftLasso([]);
        clickStart.current = null;
        startZoom = viewRef.current.zoom;
      },
      onZoom: ({ total, clientX, clientY, dx, dy }) => {
        const nextZoom = clampZoom(startZoom + Math.round(Math.log2(total) * 1.5));
        zoomAt(clientX - dx, clientY - dy, clientX, clientY, nextZoom);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);

  useImperativeHandle(
    ref,
    () => ({
      capture: (shape: GeoPoint[]) => {
        const root = rootRef.current;
        const current = viewRef.current;
        const currentSize = sizeRef.current;
        if (!root || !currentSize.w || !currentSize.h || shape.length < 3) return null;
        const { left, top } = offsetFor(current, currentSize);
        const screen = shape.map((point) => ({
          x: lonToX(point.lon, current.zoom) - left,
          y: latToY(point.lat, current.zoom) - top,
        }));
        const xs = screen.map((point) => point.x);
        const ys = screen.map((point) => point.y);
        const minX = Math.max(0, Math.floor(Math.min(...xs)));
        const minY = Math.max(0, Math.floor(Math.min(...ys)));
        const maxX = Math.min(currentSize.w, Math.ceil(Math.max(...xs)));
        const maxY = Math.min(currentSize.h, Math.ceil(Math.max(...ys)));
        if (maxX - minX < 2 || maxY - minY < 2) return null;
        const canvas = document.createElement('canvas');
        canvas.width = maxX - minX;
        canvas.height = maxY - minY;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.save();
        ctx.beginPath();
        screen.forEach((point, index) => {
          const x = point.x - minX;
          const y = point.y - minY;
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.clip();
        /* Reuse the positions of the currently rendered tile grids. */
        ctx.filter = layerRef.current === 'map' ? (osmFilter ?? 'none') : 'none';
        for (const tile of tilesRef.current) {
          const image = tileEls.current.get(tile.key);
          if (!image?.complete || !image.naturalWidth) continue;
          ctx.drawImage(image, tile.left - minX, tile.top - minY, tile.size, tile.size);
        }
        /* The visible reference overlay is part of the captured picture too. */
        if (layerRef.current === 'satellite' && overlayLayersRef.current.includes('map')) {
          ctx.filter = 'none';
          for (const tile of overlayTilesRef.current) {
            const image = tileEls.current.get(tile.key);
            if (!image?.complete || !image.naturalWidth) continue;
            ctx.globalAlpha = tile.key.startsWith('info/World_Transportation/')
              ? opacityRef.current.streets
              : opacityRef.current.labels;
            ctx.drawImage(image, tile.left - minX, tile.top - minY, tile.size, tile.size);
          }
          ctx.globalAlpha = 1;
        }
        ctx.restore();
        let image: string;
        try {
          image = canvas.toDataURL('image/png');
        } catch {
          return null;
        }
        return {
          polygon: shape,
          image,
          zoom: current.zoom,
          layer: layerRef.current,
          bounds: {
            north: yToLat(top + minY, current.zoom),
            south: yToLat(top + maxY, current.zoom),
            west: xToLon(left + minX, current.zoom),
            east: xToLon(left + maxX, current.zoom),
          },
        };
      },
    }),
    [],
  );

  const { left, top } = offsetFor(view, size);
  /* CyclOSM is an opaque base map, so it would simply hide OpenTopoMap.
     Treat topo + bike as unsupported even in older saved documents. */
  const activeOverlays = new Set(
    layer === 'topo' ? overlayLayers.filter((id) => id !== 'bike') : overlayLayers,
  );
  const showOverlay = layer === 'satellite' && activeOverlays.has('map');
  /* Satellite imagery has no text, so tiles one level deeper stay sharp when
     the UI scale enlarges them. OSM tiles keep their native zoom so labels
     do not shrink. */
  const baseShift = layer === 'satellite' && view.zoom < MAX_ZOOM ? 1 : 0;
  const baseZoom = view.zoom + baseShift;
  const tiles: RenderTile[] =
    size.w > 0 && size.h > 0
      ? buildTileGrid(String(layer), baseZoom, baseShift, left, top, size, (x, y, z) =>
          tileUrl(x, y, z, layer),
        )
      : [];
  const overlayTiles: RenderTile[] =
    showOverlay && size.w > 0 && size.h > 0
      ? MAP_INFO_LAYERS.flatMap((infoLayer) =>
          buildTileGrid(
            `info/${infoLayer}`,
            view.zoom,
            0,
            left,
            top,
            size,
            (x, y, z) => mapInfoTileUrl(x, y, z, infoLayer),
          ),
        )
      : [];
  const overlayMapLayers = (['bike', 'transit'] as const)
    .filter((mode) => activeOverlays.has(mode))
    .map((mode) => ({
      mode,
      tiles:
        size.w > 0 && size.h > 0
          ? buildTileGrid(
              `${mode}-overlay`,
              view.zoom,
              0,
              left,
              top,
              size,
              (x, y, z) => mapOverlayTileUrl(x, y, z, mode),
            )
          : [],
    }));
  const creditParts =
    layer === 'satellite'
      ? ['© Esri, Maxar']
      : layer === 'topo'
        ? ['© OpenTopoMap', '© OpenStreetMap contributors']
        : ['© OpenStreetMap contributors'];
  if (activeOverlays.has('bike')) {
    creditParts.push('© CyclOSM');
    if (!creditParts.includes('© OpenStreetMap contributors')) {
      creditParts.push('© OpenStreetMap contributors');
    }
  }
  if (activeOverlays.has('transit')) {
    creditParts.push('© OpenPTMap · FacilMap');
    if (!creditParts.includes('© OpenStreetMap contributors')) {
      creditParts.push('© OpenStreetMap contributors');
    }
  }
  if (showOverlay) creditParts.push('© Esri Reference');
  const credit = creditParts.join(' · ');
  const creditHref = activeOverlays.has('transit')
    ? 'https://pt.facilmap.org/'
    : activeOverlays.has('bike')
      ? 'https://www.cyclosm.org/'
      : layer === 'topo'
        ? 'https://opentopomap.org/about'
        : layer === 'satellite'
          ? 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9'
          : 'https://www.openstreetmap.org/copyright';
  tilesRef.current = tiles;
  overlayTilesRef.current = overlayTiles;

  const routePoints = route?.map((point) => toScreen(point));
  const isRide = (mode?: string) => Boolean(mode) && mode !== 'WALK' && mode !== 'BIKE';
  const segmentLines = (routeSegments ?? [])
    .map((segment) => ({ ...segment, screen: segment.points.map((point) => toScreen(point)) }))
    .filter((segment) => segment.screen.length > 1);
  /* Between two rides the traveller changes: mark where to get off and on.
     A platform walk in between does not remove the transfer. */
  const rideLines = segmentLines.filter((segment) => isRide(segment.mode));
  const transferMarks = rideLines.slice(1).flatMap((segment, index) => {
    const previous = rideLines[index];
    const alight = previous.screen[previous.screen.length - 1];
    const board = segment.screen[0];
    const sameStop = Math.hypot(alight.x - board.x, alight.y - board.y) < 8;
    return sameStop ? [alight] : [alight, board];
  });
  const trackLines = (tracks ?? [])
    .map((track) => ({ ...track, screen: track.points.map((point) => toScreen(point)) }))
    .filter((track) => track.screen.length > 1);
  const navPoint = position ? toScreen(position.point) : null;
  const guidePoints = guide?.map((point) => toScreen(point));
  const polygonPoints = polygon?.map((point) => toScreen(point));
  const areaBox = area
    ? {
        x: lonToX(area.bounds.west, view.zoom) - left,
        y: latToY(area.bounds.north, view.zoom) - top,
        w: lonToX(area.bounds.east, view.zoom) - lonToX(area.bounds.west, view.zoom),
        h: latToY(area.bounds.south, view.zoom) - latToY(area.bounds.north, view.zoom),
      }
    : null;

  return (
    <div
      ref={rootRef}
      className={`tilemap${layer === 'satellite' ? ' tilemap-satellite' : ''} ${className}`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onPointerLeave={() => onCursor?.(null)}
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onContextMenu={(event) => {
        if (interactive) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      style={{
        cursor: lasso
          ? 'crosshair'
          : !interactive
            ? 'default'
            : panWith === 'middle'
              ? 'default'
              : 'grab',
      }}
    >
      {tiles.map((tile) => (
        <img
          key={`${tile.key}:${reloadKey}`}
          className="tilemap-tile"
          src={tile.src}
          alt=""
          draggable={false}
          crossOrigin="anonymous"
          loading="eager"
          style={{
            left: tile.left,
            top: tile.top,
            width: tile.size,
            height: tile.size,
            filter: layer === 'map' ? osmFilter : undefined,
          }}
          ref={(node) => {
            if (!node) return;
            tileEls.current.set(tile.key, node);
            return () => {
              if (tileEls.current.get(tile.key) === node) tileEls.current.delete(tile.key);
            };
          }}
        />
      ))}

      {areaBox && area && (
        <img
          className="tilemap-area"
          src={area.image}
          alt=""
          draggable={false}
          style={{ left: areaBox.x, top: areaBox.y, width: areaBox.w, height: areaBox.h }}
        />
      )}

      {overlayMapLayers.map(({ mode, tiles: overlayMapTiles }) =>
        overlayMapTiles.map((tile) => (
          <img
            key={`${tile.key}:${reloadKey}`}
            className={`tilemap-tile tilemap-open-overlay tilemap-${mode}-overlay${
              layer === 'satellite' && mode === 'bike' ? ' over-satellite' : ''
            }`}
            src={tile.src}
            alt=""
            draggable={false}
            crossOrigin={mode === 'bike' ? 'anonymous' : undefined}
            loading="eager"
            style={{
              left: tile.left,
              top: tile.top,
              width: tile.size,
              height: tile.size,
              opacity:
                layer === 'satellite' && mode === 'bike'
                  ? settings.mapBikeOpacity / 100
                  : undefined,
            }}
          />
        )),
      )}
      {overlayTiles.map((tile) => (
        <img
          key={`${tile.key}:${reloadKey}`}
          className="tilemap-tile tilemap-info-overlay"
          src={tile.src}
          alt=""
          draggable={false}
          crossOrigin="anonymous"
          loading="eager"
          style={{
            left: tile.left,
            top: tile.top,
            width: tile.size,
            height: tile.size,
            opacity: tile.key.startsWith('info/World_Transportation/')
              ? settings.mapStreetOpacity / 100
              : settings.mapLabelOpacity / 100,
          }}
          ref={(node) => {
            if (!node) return;
            tileEls.current.set(tile.key, node);
            return () => {
              if (tileEls.current.get(tile.key) === node) tileEls.current.delete(tile.key);
            };
          }}
        />
      ))}

      {segmentLines.length > 0 ? (
        <>
          {segmentLines.map((segment, index) => (
            <svg
              key={`${index}-${segment.mode}`}
              className="tilemap-overlay"
              width={size.w}
              height={size.h}
            >
              {!isRide(segment.mode) && (
                <polyline
                  className="tilemap-route walk-casing"
                  points={segment.screen.map((point) => `${point.x},${point.y}`).join(' ')}
                />
              )}
              <polyline
                className={`tilemap-route ${isRide(segment.mode) ? 'ride' : 'walk'}`}
                stroke={isRide(segment.mode) && segment.color ? segment.color : undefined}
                points={segment.screen.map((point) => `${point.x},${point.y}`).join(' ')}
              />
            </svg>
          ))}
          {transferMarks.length > 0 && (
            <svg className="tilemap-overlay" width={size.w} height={size.h}>
              {transferMarks.map((point, index) => (
                <circle
                  key={index}
                  className="tilemap-transfer"
                  cx={point.x}
                  cy={point.y}
                  r={5}
                />
              ))}
            </svg>
          )}
        </>
      ) : routePoints && routePoints.length > 1 ? (
        <svg className="tilemap-overlay" width={size.w} height={size.h}>
          <polyline
            className="tilemap-route"
            points={routePoints.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
      ) : null}

      {trackLines.map((track, index) => (
        <svg
          key={`track-${index}`}
          className="tilemap-overlay"
          width={size.w}
          height={size.h}
        >
          <polyline
            className={`tilemap-track ${track.tone ?? 'saved'}`}
            points={track.screen.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
      ))}

      {navPoint && (
        <div className="tilemap-nav" style={{ left: navPoint.x, top: navPoint.y }}>
          <span
            className="tilemap-nav-arrow"
            style={{ transform: `rotate(${position?.heading ?? 0}deg)` }}
          />
        </div>
      )}

      {guidePoints && guidePoints.length > 1 && (
        <svg className="tilemap-overlay" width={size.w} height={size.h}>
          <polyline
            className="tilemap-guide"
            points={guidePoints.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
      )}

      {polygonPoints && polygonPoints.length > 1 && (
        <svg className="tilemap-overlay" width={size.w} height={size.h}>
          <polygon
            className="tilemap-lasso"
            points={polygonPoints.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
      )}

      {draftLasso.length > 1 && (
        <svg className="tilemap-overlay" width={size.w} height={size.h}>
          <polygon
            className="tilemap-lasso drawing"
            points={draftLasso.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
      )}

      {pins.map((pin, index) => {
        const point = toScreen(pin.point);
        /* Only the plain marker pin (no label) can be dragged. */
        const draggable = !!onMarkerMove && pin.tone !== 'from' && pin.tone !== 'to' &&
          pin.tone !== 'via' && !pin.label;
        return (
          <div
            key={draggable ? 'marker' : `${pin.point.lat}:${pin.point.lon}:${index}`}
            className={`tilemap-pin ${pin.tone ?? 'pin'}${draggable ? ' draggable' : ''}`}
            style={{ left: point.x, top: point.y }}
            onPointerDown={
              draggable
                ? (event) => {
                    if (event.button !== 0) return;
                    event.stopPropagation();
                    markerDrag.current = true;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    onMarkerDragStart?.();
                  }
                : undefined
            }
            onPointerMove={
              draggable
                ? (event) => {
                    if (!markerDrag.current) return;
                    onMarkerMove?.(fromClient(event.clientX, event.clientY));
                  }
                : undefined
            }
            onPointerUp={
              draggable
                ? () => {
                    markerDrag.current = false;
                  }
                : undefined
            }
            onPointerCancel={
              draggable
                ? () => {
                    markerDrag.current = false;
                  }
                : undefined
            }
          >
            {pin.label && <span>{pin.label}</span>}
          </div>
        );
      })}

      <a
        className="tilemap-credit"
        href={creditHref}
        target="_blank"
        rel="noreferrer"
        onPointerDown={(event) => event.stopPropagation()}
        title={credit}
      >
        {credit}
      </a>
    </div>
  );
});
