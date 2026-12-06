import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  clampLat,
  clampZoom,
  latToY,
  lonToX,
  TILE_SIZE,
  tileUrl,
  wrapLon,
  xToLon,
  yToLat,
  type GeoBounds,
  type GeoPoint,
  type MapLayer,
} from '../lib/geo';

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
  /** Extra guide line, e.g. the measure tool. */
  guide?: GeoPoint[] | null;
  polygon?: GeoPoint[] | null;
  area?: MapAreaImage | null;
  interactive?: boolean;
  lasso?: boolean;
  layer?: MapLayer;
  /** Map uses middle-drag; the canvas widget keeps left-drag. */
  panWith?: 'left' | 'middle';
  reloadKey?: number;
  className?: string;
  onView?: (center: GeoPoint, zoom: number) => void;
  onPick?: (point: GeoPoint) => void;
  onLasso?: (polygon: GeoPoint[]) => void;
}

const offsetFor = (view: View, size: Size) => {
  const cx = lonToX(view.center.lon, view.zoom);
  const cy = latToY(view.center.lat, view.zoom);
  return { left: cx - size.w / 2, top: cy - size.h / 2 };
};

export const TileMap = forwardRef<TileMapHandle, Props>(function TileMap(
  {
    center,
    zoom,
    pins = [],
    route = null,
    guide = null,
    polygon = null,
    area = null,
    interactive = true,
    lasso = false,
    layer = 'map',
    panWith = 'left',
    reloadKey = 0,
    className = '',
    onView,
    onPick,
    onLasso,
  },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tileEls = useRef(new Map<string, HTMLImageElement>());
  const drag = useRef<{
    startX: number;
    startY: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const lassoPoints = useRef<{ x: number; y: number }[] | null>(null);
  const clickStart = useRef<{ x: number; y: number } | null>(null);
  const viewRef = useRef<View>({ center, zoom });
  const sizeRef = useRef<Size>({ w: 0, h: 0 });
  const layerRef = useRef<MapLayer>(layer);
  layerRef.current = layer;

  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ center, zoom });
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
    setView((current) =>
      current.zoom === zoom &&
      Math.abs(current.center.lat - center.lat) < 1e-9 &&
      Math.abs(current.center.lon - center.lon) < 1e-9
        ? current
        : { center, zoom },
    );
  }, [center.lat, center.lon, zoom]);

  const toScreen = (point: GeoPoint) => {
    const { left, top } = offsetFor(view, size);
    return {
      x: lonToX(point.lon, view.zoom) - left,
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

  const fromClient = (clientX: number, clientY: number): GeoPoint => {
    const local = localPoint(clientX, clientY);
    const { left, top } = offsetFor(view, size);
    const x = left + local.x;
    const y = top + local.y;
    return { lat: yToLat(y, view.zoom), lon: wrapLon(xToLon(x, view.zoom)) };
  };

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || !rootRef.current) return;
    const target = event.target as HTMLElement;
    if (target.closest('a, button')) return;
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
    const { left, top } = offsetFor(view, size);
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      left,
      top,
      moved: false,
    };
  };

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lassoPoints.current) {
      const next = localPoint(event.clientX, event.clientY);
      const last = lassoPoints.current[lassoPoints.current.length - 1];
      if (Math.hypot(next.x - last.x, next.y - last.y) > 3) {
        lassoPoints.current.push(next);
        setDraftLasso([...lassoPoints.current]);
      }
      return;
    }
    const current = drag.current;
    if (!current) return;
    const scale = localScale();
    const dx = (event.clientX - current.startX) / scale;
    const dy = (event.clientY - current.startY) / scale;
    if (!current.moved && Math.hypot(dx, dy) < 3) return;
    current.moved = true;
    const left = current.left - dx;
    const top = current.top - dy;
    setView({
      zoom: view.zoom,
      center: {
        lat: clampLat(yToLat(top + size.h / 2, view.zoom)),
        lon: wrapLon(xToLon(left + size.w / 2, view.zoom)),
      },
    });
  };

  const handleUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lassoPoints.current) {
      const points = lassoPoints.current;
      lassoPoints.current = null;
      setDraftLasso([]);
      if (points.length > 8) {
        const { left, top } = offsetFor(view, size);
        const geo = points.map((point) => ({
          lat: yToLat(top + point.y, view.zoom),
          lon: wrapLon(xToLon(left + point.x, view.zoom)),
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
      const anchor = fromClient(event.clientX, event.clientY);
      const nextZoom = clampZoom(current.zoom + (event.deltaY < 0 ? 1 : -1));
      if (nextZoom === current.zoom) return;
      const cursor = localPoint(event.clientX, event.clientY);
      const cursorX = cursor.x;
      const cursorY = cursor.y;
      const left = lonToX(anchor.lon, nextZoom) - cursorX;
      const top = latToY(anchor.lat, nextZoom) - cursorY;
      const next = {
        zoom: nextZoom,
        center: {
          lat: clampLat(yToLat(top + currentSize.h / 2, nextZoom)),
          lon: wrapLon(xToLon(left + currentSize.w / 2, nextZoom)),
        },
      };
      setView(next);
      onView?.(next.center, next.zoom);
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, view.zoom, view.center.lat, view.center.lon, size.w, size.h]);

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
        const tilesPerSide = 2 ** current.zoom;
        const x0 = Math.floor((left + minX) / TILE_SIZE);
        const x1 = Math.floor((left + maxX - 1) / TILE_SIZE);
        const y0 = Math.max(0, Math.floor((top + minY) / TILE_SIZE));
        const y1 = Math.min(tilesPerSide - 1, Math.floor((top + maxY - 1) / TILE_SIZE));
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            const wrapped = ((x % tilesPerSide) + tilesPerSide) % tilesPerSide;
            const image = tileEls.current.get(
              `${layerRef.current}/${current.zoom}/${wrapped}/${y}`,
            );
            if (!image?.complete || !image.naturalWidth) continue;
            ctx.drawImage(
              image,
              x * TILE_SIZE - left - minX,
              y * TILE_SIZE - top - minY,
              TILE_SIZE,
              TILE_SIZE,
            );
          }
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
  const tilesPerSide = 2 ** view.zoom;
  const tiles: { key: string; src: string; left: number; top: number }[] = [];
  if (size.w > 0 && size.h > 0) {
    const x0 = Math.floor(left / TILE_SIZE);
    const x1 = Math.floor((left + size.w - 1) / TILE_SIZE);
    const y0 = Math.max(0, Math.floor(top / TILE_SIZE));
    const y1 = Math.min(tilesPerSide - 1, Math.floor((top + size.h - 1) / TILE_SIZE));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const wrapped = ((x % tilesPerSide) + tilesPerSide) % tilesPerSide;
        tiles.push({
          key: `${layer}/${view.zoom}/${wrapped}/${y}`,
          src: tileUrl(wrapped, y, view.zoom, layer),
          left: x * TILE_SIZE - left,
          top: y * TILE_SIZE - top,
        });
      }
    }
  }

  const routePoints = route?.map((point) => toScreen(point));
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
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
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
          style={{ left: tile.left, top: tile.top }}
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

      {routePoints && routePoints.length > 1 && (
        <svg className="tilemap-overlay" width={size.w} height={size.h}>
          <polyline
            className="tilemap-route"
            points={routePoints.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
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
        return (
          <div
            key={`${pin.point.lat}:${pin.point.lon}:${index}`}
            className={`tilemap-pin ${pin.tone ?? 'pin'}`}
            style={{ left: point.x, top: point.y }}
          >
            {pin.label && <span>{pin.label}</span>}
          </div>
        );
      })}

      <a
        className="tilemap-credit"
        href={
          layer === 'satellite'
            ? 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9'
            : 'https://www.openstreetmap.org/copyright'
        }
        target="_blank"
        rel="noreferrer"
        onPointerDown={(event) => event.stopPropagation()}
        title={
          layer === 'satellite'
            ? 'Esri, Maxar, Earthstar Geographics, and the GIS User Community'
            : '© OpenStreetMap contributors'
        }
      >
        {layer === 'satellite'
          ? '© Esri, Maxar, Earthstar Geographics'
          : '© OpenStreetMap contributors'}
      </a>
    </div>
  );
});
