/**
 * Small web-Mercator helpers shared by the Map app and the canvas place
 * widget: projection, OpenStreetMap tiles, Photon search and OSRM routes.
 */

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export type MapLayer = 'map' | 'satellite' | 'bike' | 'topo';
export type MapOverlayLayer = 'none' | 'map' | 'bike' | 'transit';

export const TILE_SIZE = 256;
export const MIN_ZOOM = 2;
export const MAX_ZOOM = 19;

export const clampLat = (lat: number) => Math.max(-85.05112878, Math.min(85.05112878, lat));
export const clampZoom = (zoom: number) =>
  Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));

export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export const lonToX = (lon: number, zoom: number) =>
  ((lon + 180) / 360) * TILE_SIZE * 2 ** zoom;

export const latToY = (lat: number, zoom: number) => {
  const rad = (clampLat(lat) * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    2 ** zoom
  );
};

export const xToLon = (x: number, zoom: number) => (x / (TILE_SIZE * 2 ** zoom)) * 360 - 180;

export const yToLat = (y: number, zoom: number) => {
  const n = Math.PI - (2 * Math.PI * y) / (TILE_SIZE * 2 ** zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

/**
 * Raster tile for a layer. All sources send CORS headers, so rendered tiles
 * can be captured into a canvas without tainting it.
 */
export const tileUrl = (x: number, y: number, zoom: number, layer: MapLayer = 'map') => {
  if (layer === 'satellite') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`;
  }
  if (layer === 'bike') {
    /* CyclOSM, hosted by OpenStreetMap France; rotate subdomains by tile x. */
    const host = ['a', 'b', 'c'][Math.abs(x) % 3];
    return `https://${host}.tile-cyclosm.openstreetmap.fr/cyclosm/${zoom}/${x}/${y}.png`;
  }
  if (layer === 'topo') {
    /* OpenTopoMap; rotate subdomains by tile x. */
    const host = ['a', 'b', 'c'][Math.abs(x) % 3];
    return `https://${host}.tile.opentopomap.org/${zoom}/${x}/${y}.png`;
  }
  return `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
};

/** Transparent Esri reference tiles drawn over the satellite imagery. */
export const MAP_INFO_LAYERS = ['World_Transportation', 'World_Boundaries_and_Places'] as const;
export type MapInfoLayer = (typeof MAP_INFO_LAYERS)[number];

export const mapInfoTileUrl = (
  x: number,
  y: number,
  zoom: number,
  layer: MapInfoLayer,
) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/${layer}/MapServer/tile/${zoom}/${y}/${x}`;

/**
 * Transparent open-data overlays. FacilMap hosts the OpenPTMap transit style
 * (transparent background) and CyclOSM bike tiles are blended over satellite.
 */
export const mapOverlayTileUrl = (
  x: number,
  y: number,
  zoom: number,
  layer: Exclude<MapOverlayLayer, 'none' | 'map'>,
) => {
  if (layer === 'transit') {
    return `https://pt.facilmap.org/tile/${zoom}/${x}/${y}.png`;
  }
  return tileUrl(x, y, zoom, 'bike');
};

export const boundsOf = (points: GeoPoint[]): GeoBounds => {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  return {
    north: Math.max(...lats),
    south: Math.min(...lats),
    east: Math.max(...lons),
    west: Math.min(...lons),
  };
};

export const boundsCenter = (bounds: GeoBounds): GeoPoint => ({
  lat: (bounds.north + bounds.south) / 2,
  lon: (bounds.east + bounds.west) / 2,
});

/** Zoom that fits a box into a viewport of `width × height` pixels. */
export const zoomForBounds = (bounds: GeoBounds, width: number, height: number) => {
  const lonSpan = Math.max(0.0001, bounds.east - bounds.west);
  const latSpan = Math.max(0.0001, bounds.north - bounds.south);
  const zx = Math.log2((360 * Math.max(1, width)) / (lonSpan * TILE_SIZE));
  const zy = Math.log2((360 * Math.max(1, height)) / (latSpan * TILE_SIZE));
  return clampZoom(Math.min(zx, zy) - 1);
};

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

/**
 * Exact length for the ruler: metres below one kilometre, otherwise three
 * decimals so 1498 m reads as 1.498 km instead of a rounded 1.5 km.
 */
export function formatDistanceExact(meters: number): string {
  if (!Number.isFinite(meters)) return '–';
  if (meters < 1000) return `${meters < 10 ? meters.toFixed(1) : Math.round(meters)} m`;
  const decimals = meters < 100_000 ? 3 : 1;
  const value = (meters / 1000).toFixed(decimals).replace(/\.?0+$/, '');
  return `${value} km`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`;
}

const geocodeCache = new Map<string, GeoPoint | null>();

/** Photon lookup with a tiny cache; `null` means "not found". */
export async function geocode(query: string, refresh = false): Promise<GeoPoint | null> {
  const cleaned = query.trim();
  if (!cleaned) return null;
  if (!refresh && geocodeCache.has(cleaned)) return geocodeCache.get(cleaned) ?? null;
  const results = await searchPlaces(cleaned, 1);
  const point = results[0]?.point ?? null;
  if (point) geocodeCache.set(cleaned, point);
  else geocodeCache.delete(cleaned);
  return point;
}

export type RouteProfile = 'car' | 'bike' | 'foot' | 'transit';

export interface RouteStep {
  type: string;
  modifier: string;
  name: string;
  distance: number;
  duration: number;
  /** Transit legs only: MOTIS mode, line, destination, times and colour. */
  mode?: string;
  line?: string;
  headsign?: string;
  /** ISO timestamps of the leg in transit itineraries. */
  startTime?: string;
  endTime?: string;
  /** Line colour from the operator feed, e.g. `8c6dab`. */
  color?: string;
  /** Number of stops ridden on a transit leg. */
  stops?: number;
  /** Index of this leg's last point in the concatenated route polyline. */
  endIndex?: number;
}

export interface GeoRoute {
  points: GeoPoint[];
  distance: number;
  duration: number;
  from: GeoPoint;
  to: GeoPoint;
  profile: RouteProfile;
  steps: RouteStep[];
  /** Transit itineraries: departure/arrival as ISO strings. */
  startTime?: string;
  endTime?: string;
  transfers?: number;
}

interface OsrmStep {
  distance?: number;
  duration?: number;
  name?: string;
  ref?: string;
  maneuver?: { type?: string; modifier?: string };
}

/** Transit profile: the community-run MOTIS instance behind transitous.org. */
export const TRANSIT_ENDPOINT = 'https://api.transitous.org/api/v6/plan';

interface MotisPlace {
  name?: string;
  lat?: number;
  lon?: number;
}

interface MotisLeg {
  mode?: string;
  duration?: number;
  distance?: number;
  startTime?: string;
  endTime?: string;
  headsign?: string;
  displayName?: string;
  routeShortName?: string;
  routeColor?: string;
  intermediateStops?: unknown[];
  from?: MotisPlace;
  to?: MotisPlace;
  legGeometry?: { points?: string; precision?: number };
}

interface MotisItinerary {
  duration?: number;
  startTime?: string;
  endTime?: string;
  transfers?: number;
  legs?: MotisLeg[];
}

/** Decode a Google-style polyline (MOTIS returns precision 6 by default). */
export function decodePolyline(encoded: string, precision = 6): GeoPoint[] {
  const factor = 10 ** precision;
  const points: GeoPoint[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    for (const pair of [0, 1]) {
      let result = 0;
      let shift = 0;
      let byte = 0;
      do {
        byte = encoded.charCodeAt(index) - 63;
        index += 1;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (pair === 0) lat += delta;
      else lon += delta;
    }
    points.push({ lat: lat / factor, lon: lon / factor });
  }
  return points;
}

async function fetchTransitRoute(from: GeoPoint, to: GeoPoint): Promise<GeoRoute | null> {
  const params = new URLSearchParams({
    fromPlace: `${from.lat},${from.lon}`,
    toPlace: `${to.lat},${to.lon}`,
    numItineraries: '1',
    detailedTransfers: 'false',
    transitModes: 'TRAM,BUS,SUBWAY,RAIL,REGIONAL_RAIL,SUBURBAN,FERRY,COACH,AIRPLANE',
  });
  try {
    const response = await fetch(`${TRANSIT_ENDPOINT}?${params}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      itineraries?: MotisItinerary[];
      direct?: MotisItinerary[];
    };
    const itinerary = data.itineraries?.[0] ?? data.direct?.[0];
    if (!itinerary?.legs?.length) return null;
    const points: GeoPoint[] = [];
    let distance = 0;
    /* MOTIS leaves `distance` at 0 for ride legs, so measure the geometry. */
    const legCounts: number[] = [];
    const legMeters = itinerary.legs.map((leg) => {
      const legPoints = leg.legGeometry?.points
        ? decodePolyline(leg.legGeometry.points, leg.legGeometry.precision ?? 6)
        : [];
      points.push(...legPoints);
      legCounts.push(legPoints.length);
      const meters = Number(leg.distance) || measureLength(legPoints);
      distance += meters;
      return meters;
    });
    if (points.length < 2) return null;
    /* Last polyline index per leg, so the map can colour each leg. */
    let cursor = -1;
    const legEnds = legCounts.map((count) => {
      cursor += count;
      return cursor;
    });
    const duration = itinerary.duration ??
      (itinerary.startTime && itinerary.endTime
        ? (Date.parse(itinerary.endTime) - Date.parse(itinerary.startTime)) / 1000
        : 0);
    return {
      points,
      distance: distance || measureLength(points),
      duration,
      from,
      to,
      profile: 'transit',
      startTime: itinerary.startTime,
      endTime: itinerary.endTime,
      transfers: itinerary.transfers ?? 0,
      steps: itinerary.legs.map((leg, index) => ({
        type: leg.mode ?? '',
        modifier: '',
        name:
          leg.mode === 'WALK' || leg.mode === 'BIKE'
            ? ''
            : leg.displayName || leg.routeShortName || '',
        distance: legMeters[index],
        duration: Number(leg.duration) || 0,
        mode: leg.mode ?? '',
        line: leg.displayName || leg.routeShortName || '',
        /* Walking legs point at the stop they lead to; START/END are noise. */
        headsign:
          leg.headsign ||
          (leg.to?.name && !/^(START|END)$/.test(leg.to.name) ? leg.to.name : ''),
        startTime: leg.startTime,
        endTime: leg.endTime,
        color: leg.routeColor ? `#${leg.routeColor}` : undefined,
        stops: leg.intermediateStops?.length,
        endIndex: legEnds[index],
      })),
    };
  } catch {
    return null;
  }
}

/**
 * Route from the FOSSGIS OSRM instances. They expose the car, bike and foot
 * profiles under the same API; the demo server only routes cars, so it is a
 * fallback for the car profile.
 */
export async function fetchRoute(
  from: GeoPoint,
  to: GeoPoint,
  profile: RouteProfile = 'car',
  via: GeoPoint[] = [],
): Promise<GeoRoute | null> {
  if (profile === 'transit') return fetchTransitRoute(from, to);
  const coords = [from, ...via, to]
    .map((point) => `${point.lon},${point.lat}`)
    .join(';');
  const query = 'overview=full&geometries=geojson&steps=true&alternatives=false';
  const servers = [
    `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${coords}?${query}`,
    ...(profile === 'car'
      ? [`https://router.project-osrm.org/route/v1/driving/${coords}?${query}`]
      : []),
  ];
  for (const url of servers) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const data = (await response.json()) as {
        code?: string;
        routes?: {
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: [number, number][] };
          legs?: { steps?: OsrmStep[] }[];
        }[];
      };
      const route = data.routes?.[0];
      const coordinates = route?.geometry?.coordinates;
      if (data.code !== 'Ok' || !route || !coordinates?.length) continue;
      return {
        points: coordinates.map(([lon, lat]) => ({ lat, lon })),
        distance: Number(route.distance) || 0,
        duration: Number(route.duration) || 0,
        from,
        to,
        profile,
        steps: (route.legs ?? [])
          .flatMap((leg) => leg.steps ?? [])
          .map((step) => ({
            type: step.maneuver?.type ?? '',
            modifier: step.maneuver?.modifier ?? '',
            name: step.name || step.ref || '',
            distance: Number(step.distance) || 0,
            duration: Number(step.duration) || 0,
          })),
      };
    } catch {
      /* try the next server */
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Search                                                             */
/* ------------------------------------------------------------------ */

export interface PlaceResult {
  point: GeoPoint;
  name: string;
  context: string;
  type: string;
}

const searchCache = new Map<string, PlaceResult[]>();

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    district?: string;
    locality?: string;
    state?: string;
    country?: string;
    osm_value?: string;
    type?: string;
  };
}

/**
 * Photon (komoot) is built for type-ahead, has browser CORS and does not need
 * a key. It replaces Nominatim for searching, which rate-limits heavily.
 */
export async function searchPlaces(query: string, limit = 6): Promise<PlaceResult[]> {
  const cleaned = query.trim();
  if (cleaned.length < 2) return [];
  if (searchCache.has(cleaned)) return searchCache.get(cleaned) ?? [];
  try {
    const response = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(cleaned)}&limit=${limit}&lang=de`,
      { headers: { Accept: 'application/json' } },
    );
    if (!response.ok) return [];
    const data = (await response.json()) as { features?: PhotonFeature[] };
    const seen = new Set<string>();
    const results = (data.features ?? [])
      .map((feature) => {
        const coords = feature.geometry?.coordinates;
        if (!coords) return null;
        const [lon, lat] = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        const props = feature.properties ?? {};
        const name =
          props.name ||
          [props.street, props.housenumber].filter(Boolean).join(' ') ||
          props.city ||
          cleaned;
        const key = `${name}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
        if (seen.has(key)) return null;
        seen.add(key);
        const context = [
          props.street,
          props.district || props.locality,
          props.city,
          props.country,
        ]
          .filter((part): part is string => !!part && part !== name)
          .filter((part, index, all) => all.indexOf(part) === index)
          .join(', ');
        return {
          point: { lat, lon },
          name,
          context,
          type: props.osm_value || props.type || '',
        };
      })
      .filter((row): row is PlaceResult => row !== null);
    if (results.length) searchCache.set(cleaned, results);
    return results;
  } catch {
    return [];
  }
}

/** Short place name for a coordinate (Photon reverse lookup). */
export async function reverseGeocode(point: GeoPoint): Promise<string | null> {
  try {
    const response = await fetch(
      `https://photon.komoot.io/reverse?lon=${point.lon}&lat=${point.lat}&lang=de`,
      { headers: { Accept: 'application/json' } },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { features?: PhotonFeature[] };
    const props = data.features?.[0]?.properties;
    if (!props) return null;
    return (
      props.name ||
      [props.street, props.housenumber].filter(Boolean).join(' ') ||
      props.city ||
      null
    );
  } catch {
    return null;
  }
}

/** Great-circle distance in metres. */
export function haversine(a: GeoPoint, b: GeoPoint): number {
  const radius = 6371000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(h));
}

export function measureLength(points: GeoPoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += haversine(points[index - 1], points[index]);
  }
  return total;
}

/** Length in metres that a pixel bar covers at a latitude and zoom. */
export function scaleBarMeters(lat: number, zoom: number, pixels: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180) * pixels) / 2 ** zoom;
}

/** Reads `marker=52.5,13.4` or a bbox from an OpenStreetMap embed URL. */
export function centerFromEmbed(url: string): { center: GeoPoint; zoom: number } | null {
  const marker = /marker=(-?\d+(?:\.\d+)?)(?:,|%2C)(-?\d+(?:\.\d+)?)/i.exec(url);
  const bbox = /bbox=(-?\d+(?:\.\d+)?)(?:,|%2C)(-?\d+(?:\.\d+)?)(?:,|%2C)(-?\d+(?:\.\d+)?)(?:,|%2C)(-?\d+(?:\.\d+)?)/i.exec(
    url,
  );
  if (!marker && !bbox) return null;
  if (marker) {
    return {
      center: { lat: Number(marker[1]), lon: Number(marker[2]) },
      zoom: 15,
    };
  }
  const west = Number(bbox![1]);
  const south = Number(bbox![2]);
  const east = Number(bbox![3]);
  const north = Number(bbox![4]);
  const span = Math.max(0.0001, east - west);
  return {
    center: { lat: (north + south) / 2, lon: (east + west) / 2 },
    zoom: clampZoom(Math.log2(360 / span) - 1),
  };
}
