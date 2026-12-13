/**
 * Statistics for a route polyline: elevation profile, ascent/descent and the
 * share of street types and surfaces. Elevations come from Open-Meteo, the
 * OSM tags for each stretch from Overpass; both are cached per geometry so
 * re-rendering the same route does not hammer the public endpoints.
 */

import { haversine, measureLength, type GeoPoint } from './geo';

export interface RouteShare {
  label: string;
  distance: number;
}

export interface RouteElevationPoint {
  distance: number;
  elevation: number;
}

export interface RouteSpeedPoint {
  /** Metres from the start. */
  distance: number;
  /** Seconds from the start. */
  time: number;
  /** Metres per second. */
  speed: number;
}

/** Speed samples from OSRM steps, used for the profile of a planned route. */
export function speedsFromSteps(
  steps: { distance: number; duration: number }[],
): RouteSpeedPoint[] {
  const points: RouteSpeedPoint[] = [];
  let distance = 0;
  let time = 0;
  for (const step of steps) {
    const length = Number(step.distance) || 0;
    const seconds = Number(step.duration) || 0;
    if (length <= 0 || seconds <= 0) {
      distance += length;
      continue;
    }
    const speed = length / seconds;
    points.push({ distance, time, speed });
    distance += length;
    time += seconds;
    points.push({ distance, time, speed });
  }
  return points;
}

export interface RouteStats {
  surfaces: RouteShare[];
  streets: RouteShare[];
  ascent: number | null;
  descent: number | null;
  altitudeMin: number | null;
  altitudeMax: number | null;
  elevation: RouteElevationPoint[];
}

interface Sample {
  point: GeoPoint;
  distance: number;
}

interface OsmWay {
  tags: Record<string, string>;
  geometry: GeoPoint[];
}

const cache = new Map<string, RouteStats>();
/* Public Overpass mirrors come and go; try them in order and skip an
   endpoint for the rest of the session once it fails. */
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const deadEndpoints = new Set<string>();
const ELEVATION_ENDPOINT = 'https://api.open-meteo.com/v1/elevation';

const cacheKey = (points: GeoPoint[]) => {
  if (points.length < 2) return '';
  const first = points[0];
  const last = points[points.length - 1];
  return [
    points.length,
    first.lat.toFixed(5),
    first.lon.toFixed(5),
    last.lat.toFixed(5),
    last.lon.toFixed(5),
    measureLength(points).toFixed(0),
  ].join('|');
};

/** Evenly spaced points along the route, with their distance from the start. */
function resample(points: GeoPoint[], max: number): Sample[] {
  if (points.length < 2) return [];
  const cumulative: number[] = [0];
  for (let index = 1; index < points.length; index += 1) {
    cumulative.push(cumulative[index - 1] + haversine(points[index - 1], points[index]));
  }
  const total = cumulative[cumulative.length - 1];
  if (!(total > 0)) return [];
  const count = Math.max(2, Math.min(max, Math.ceil(total / 60)));
  const samples: Sample[] = [];
  let segment = 0;
  for (let index = 0; index < count; index += 1) {
    const target = (index / (count - 1)) * total;
    while (segment < points.length - 2 && cumulative[segment + 1] < target) segment += 1;
    const a = points[segment];
    const b = points[segment + 1] ?? a;
    const span = cumulative[segment + 1] - cumulative[segment];
    const t = span > 0 ? (target - cumulative[segment]) / span : 0;
    samples.push({
      point: { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t },
      distance: target,
    });
  }
  return samples;
}

async function fetchElevations(points: GeoPoint[]): Promise<number[] | null> {
  const values: number[] = [];
  for (let start = 0; start < points.length; start += 100) {
    const chunk = points.slice(start, start + 100);
    const latitude = chunk.map((point) => point.lat.toFixed(5)).join(',');
    const longitude = chunk.map((point) => point.lon.toFixed(5)).join(',');
    try {
      const response = await fetch(
        `${ELEVATION_ENDPOINT}?latitude=${latitude}&longitude=${longitude}`,
      );
      if (!response.ok) return null;
      const data = (await response.json()) as { elevation?: unknown };
      if (!Array.isArray(data.elevation) || data.elevation.length !== chunk.length) {
        return null;
      }
      values.push(...data.elevation.map(Number));
    } catch {
      return null;
    }
  }
  return values;
}

/** Ascents ignore micro-noise so a flat road does not add fake metres. */
function elevationStats(samples: Sample[], elevations: number[]) {
  const smooth = elevations.map((value, index) => {
    const window = elevations.slice(Math.max(0, index - 1), Math.min(elevations.length, index + 2));
    return window.reduce((sum, entry) => sum + entry, 0) / window.length;
  });
  let ascent = 0;
  let descent = 0;
  for (let index = 1; index < smooth.length; index += 1) {
    const delta = smooth[index] - smooth[index - 1];
    if (delta > 0.5) ascent += delta;
    else if (delta < -0.5) descent -= delta;
  }
  return {
    ascent: Math.round(ascent),
    descent: Math.round(descent),
    altitudeMin: Math.round(Math.min(...smooth)),
    altitudeMax: Math.round(Math.max(...smooth)),
    elevation: samples.map((sample, index) => ({
      distance: Math.round(sample.distance),
      elevation: Math.round(smooth[index]),
    })),
  };
}

/** Distance in metres from `point` to the segment `a`–`b` (local flat map). */
function segmentDistance(point: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const scale = Math.cos((point.lat * Math.PI) / 180) * 111320;
  const ax = (a.lon - point.lon) * scale;
  const ay = (a.lat - point.lat) * 110540;
  const bx = (b.lon - point.lon) * scale;
  const by = (b.lat - point.lat) * 110540;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq)) : 0;
  return Math.hypot(ax + dx * t, ay + dy * t);
}

function nearestWay(point: GeoPoint, ways: OsmWay[]): OsmWay | null {
  let best: OsmWay | null = null;
  let bestDistance = 28;
  for (const way of ways) {
    for (let index = 1; index < way.geometry.length; index += 1) {
      const distance = segmentDistance(point, way.geometry[index - 1], way.geometry[index]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = way;
      }
    }
  }
  return best;
}

async function overpass(query: string): Promise<{ elements?: unknown[] } | null> {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    if (deadEndpoints.has(endpoint)) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`, {
        signal: controller.signal,
      });
      if (!response.ok) {
        deadEndpoints.add(endpoint);
        continue;
      }
      const text = await response.text();
      /* Errors arrive as an HTML page or a JSON error object. */
      if (!text.trim().startsWith('{')) {
        deadEndpoints.add(endpoint);
        continue;
      }
      const data = JSON.parse(text) as { elements?: unknown[]; error?: string };
      if (data.error || !Array.isArray(data.elements)) {
        deadEndpoints.add(endpoint);
        continue;
      }
      return data;
    } catch {
      deadEndpoints.add(endpoint);
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchWays(samples: Sample[]): Promise<OsmWay[]> {
  const stride = Math.max(1, Math.ceil(samples.length / 40));
  const picked = samples.filter((_, index) => index % stride === 0).slice(0, 40);
  const ways = new Map<string, OsmWay>();
  for (let start = 0; start < picked.length; start += 12) {
    const batch = picked.slice(start, start + 12);
    const query = `[out:json][timeout:20];(${batch
      .map((sample) => `way(around:25,${sample.point.lat},${sample.point.lon})["highway"];`)
      .join('')});out tags geom;`;
    const data = await overpass(query);
    if (!data) continue;
    const elements = data.elements as {
      type?: string;
      id?: number;
      tags?: Record<string, string>;
      geometry?: { lat: number; lon: number }[];
    }[];
    for (const element of elements) {
      if (element.type !== 'way' || !element.id || !element.geometry?.length) continue;
      ways.set(String(element.id), {
        tags: element.tags ?? {},
        geometry: element.geometry.map((node) => ({ lat: node.lat, lon: node.lon })),
      });
    }
  }
  return [...ways.values()];
}

const STREET_TYPES: { label: string; match: (highway: string) => boolean }[] = [
  { label: 'Schnellstraße', match: (h) => h.startsWith('motorway') || h.startsWith('trunk') },
  { label: 'Hauptstraße', match: (h) => h === 'primary' || h === 'primary_link' },
  { label: 'Nebenstraße', match: (h) => h === 'secondary' || h === 'secondary_link' },
  { label: 'Kreisstraße', match: (h) => h === 'tertiary' || h === 'tertiary_link' },
  { label: 'Anliegerstraße', match: (h) => h === 'residential' || h === 'unclassified' },
  { label: 'Wohnstraße', match: (h) => h === 'living_street' },
  { label: 'Zufahrt', match: (h) => h === 'service' || h === 'road' },
  { label: 'Fußgängerzone', match: (h) => h === 'pedestrian' },
  { label: 'Fußweg', match: (h) => h === 'footway' || h === 'steps' || h === 'path' },
  { label: 'Radweg', match: (h) => h === 'cycleway' },
  { label: 'Feldweg', match: (h) => h === 'track' || h === 'bridleway' },
  { label: 'Baustelle', match: (h) => h === 'construction' },
];

const SURFACE_TYPES: { label: string; tags: string[] }[] = [
  { label: 'Asphalt', tags: ['asphalt'] },
  { label: 'Beton', tags: ['concrete', 'concrete:plates', 'concrete:lanes'] },
  { label: 'Pflastersteine', tags: ['paving_stones', 'paved', 'tartan'] },
  { label: 'Kopfsteinpflaster', tags: ['cobblestone', 'sett', 'unhewn_cobblestone'] },
  { label: 'Schotter', tags: ['gravel', 'fine_gravel', 'pebblestone', 'compacted'] },
  { label: 'Unbefestigt', tags: ['unpaved', 'dirt', 'earth', 'ground', 'mud', 'grass'] },
  { label: 'Sand', tags: ['sand'] },
  { label: 'Holz', tags: ['wood'] },
];

const streetLabel = (way: OsmWay | null) => {
  const highway = way?.tags.highway?.toLowerCase() ?? '';
  if (!highway) return 'Unbekannt';
  return STREET_TYPES.find((type) => type.match(highway))?.label ?? 'Straße';
};

const surfaceLabel = (way: OsmWay | null) => {
  const surface = way?.tags.surface?.toLowerCase() ?? '';
  if (!surface) return 'Unbekannt';
  const match = SURFACE_TYPES.find((type) => type.tags.includes(surface));
  return match?.label ?? 'Sonstige';
};

function toShares(values: Map<string, number>): RouteShare[] {
  const total = [...values.values()].reduce((sum, value) => sum + value, 0);
  if (!total) return [];
  return [...values.entries()]
    .map(([label, distance]) => ({ label, distance: (distance / total) * 100 }))
    .sort((a, b) => b.distance - a.distance);
}

function classify(samples: Sample[], ways: OsmWay[]): Pick<RouteStats, 'surfaces' | 'streets'> {
  const surfaces = new Map<string, number>();
  const streets = new Map<string, number>();
  for (let index = 0; index < samples.length - 1; index += 1) {
    const weight = samples[index + 1].distance - samples[index].distance;
    if (weight <= 0) continue;
    const way = nearestWay(samples[index].point, ways);
    const surface = surfaceLabel(way);
    const street = streetLabel(way);
    surfaces.set(surface, (surfaces.get(surface) ?? 0) + weight);
    streets.set(street, (streets.get(street) ?? 0) + weight);
  }
  return { surfaces: toShares(surfaces), streets: toShares(streets) };
}

/** Elevation, ascent, surfaces and street types for a polyline. */
export async function computeRouteStats(points: GeoPoint[]): Promise<RouteStats> {
  const key = cacheKey(points);
  if (!key) {
    return {
      surfaces: [],
      streets: [],
      ascent: null,
      descent: null,
      altitudeMin: null,
      altitudeMax: null,
      elevation: [],
    };
  }
  const cached = cache.get(key);
  if (cached) return cached;
  const samples = resample(points, 100);
  const [elevations, ways] = await Promise.all([
    fetchElevations(samples.map((sample) => sample.point)).catch(() => null),
    fetchWays(samples).catch(() => [] as OsmWay[]),
  ]);
  const heights =
    elevations && elevations.length === samples.length ? elevationStats(samples, elevations) : null;
  const shares = ways.length
    ? classify(samples, ways)
    : { surfaces: [] as RouteShare[], streets: [] as RouteShare[] };
  const stats: RouteStats = {
    surfaces: shares.surfaces,
    streets: shares.streets,
    ascent: heights?.ascent ?? null,
    descent: heights?.descent ?? null,
    altitudeMin: heights?.altitudeMin ?? null,
    altitudeMax: heights?.altitudeMax ?? null,
    elevation: heights?.elevation ?? [],
  };
  if (heights || ways.length) cache.set(key, stats);
  return stats;
}
