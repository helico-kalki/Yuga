/**
 * Weather data for the map and the weather widget.
 *
 * Open-Meteo is used directly from the browser: it needs no key, sends CORS
 * headers and returns WMO weather codes. Place names come from Open-Meteo's
 * geocoder (search) and BigDataCloud (reverse), both keyless as well.
 *
 * All requests are cached per rounded coordinate so a marker drag or a
 * re-render never hammers the API.
 */

import { tr } from './i18n';

export interface WeatherNow {
  temp: number;
  feels: number;
  code: number;
  wind: number;
  humidity: number;
  high: number;
  low: number;
  /** ISO time of the observation (UTC). */
  time: string;
}

export interface WeatherHour {
  /** ISO time (UTC). */
  time: string;
  temp: number;
  code: number;
  rain: number;
  wind: number;
}

export interface WeatherReport {
  now: WeatherNow;
  hours: WeatherHour[];
}

export interface PlaceHit {
  name: string;
  lat: number;
  lon: number;
  detail?: string;
}

export interface RouteWeatherPoint {
  lat: number;
  lon: number;
  /** ISO time the route reaches this point. */
  time: string;
  temp: number;
  code: number;
  rain: number;
  wind: number;
}

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const REVERSE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

const cache = new Map<string, Promise<unknown>>();

const cached = <T,>(key: string, run: () => Promise<T>): Promise<T> => {
  const hit = cache.get(key) as Promise<T> | undefined;
  if (hit) return hit;
  const promise = run().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, promise);
  return promise;
};

const key = (lat: number, lon: number) => `${lat.toFixed(3)},${lon.toFixed(3)}`;

const getJson = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

/* ------------------------------------------------------------------ */
/* Weather codes                                                      */
/* ------------------------------------------------------------------ */

/** The drawn icon of a weather condition; see `WeatherIcon`. */
export type WeatherIconKind =
  | 'clear'
  | 'clear-night'
  | 'mostly'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'snow'
  | 'shower'
  | 'storm';

export interface WeatherLook {
  label: string;
  icon: WeatherIconKind;
  /** 0 = clear … 3 = storm, used for the tint. */
  tone: number;
}

const CODES: Record<number, WeatherLook> = {
  0: { label: 'Klar', icon: 'clear', tone: 0 },
  1: { label: 'Überwiegend klar', icon: 'mostly', tone: 0 },
  2: { label: 'Teils bewölkt', icon: 'mostly', tone: 1 },
  3: { label: 'Bewölkt', icon: 'cloudy', tone: 1 },
  45: { label: 'Nebel', icon: 'fog', tone: 1 },
  48: { label: 'Reifnebel', icon: 'fog', tone: 1 },
  51: { label: 'Leichter Niesel', icon: 'drizzle', tone: 2 },
  53: { label: 'Niesel', icon: 'drizzle', tone: 2 },
  55: { label: 'Starker Niesel', icon: 'rain', tone: 2 },
  56: { label: 'Gefrierender Niesel', icon: 'rain', tone: 2 },
  57: { label: 'Gefrierender Niesel', icon: 'rain', tone: 2 },
  61: { label: 'Leichter Regen', icon: 'drizzle', tone: 2 },
  63: { label: 'Regen', icon: 'rain', tone: 2 },
  65: { label: 'Starker Regen', icon: 'heavy-rain', tone: 3 },
  66: { label: 'Gefrierender Regen', icon: 'rain', tone: 3 },
  67: { label: 'Gefrierender Regen', icon: 'rain', tone: 3 },
  71: { label: 'Leichter Schnee', icon: 'snow', tone: 2 },
  73: { label: 'Schnee', icon: 'snow', tone: 2 },
  75: { label: 'Starker Schnee', icon: 'snow', tone: 3 },
  77: { label: 'Schneegriesel', icon: 'snow', tone: 2 },
  80: { label: 'Regenschauer', icon: 'shower', tone: 2 },
  81: { label: 'Schauer', icon: 'rain', tone: 2 },
  82: { label: 'Heftige Schauer', icon: 'storm', tone: 3 },
  85: { label: 'Schneeschauer', icon: 'snow', tone: 2 },
  86: { label: 'Starke Schneeschauer', icon: 'snow', tone: 3 },
  95: { label: 'Gewitter', icon: 'storm', tone: 3 },
  96: { label: 'Gewitter mit Hagel', icon: 'storm', tone: 3 },
  99: { label: 'Schweres Hagelgewitter', icon: 'storm', tone: 3 },
};

export const weatherLook = (code: number): WeatherLook =>
  CODES[code] ?? { label: 'Unbekannt', icon: 'cloudy', tone: 1 };

/** Translated condition text for a WMO code, e.g. "Teils bewölkt". */
export const weatherText = (code: number) => tr(weatherLook(code).label);

/* ------------------------------------------------------------------ */
/* Forecast                                                           */
/* ------------------------------------------------------------------ */

interface ForecastPayload {
  current?: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    weather_code: number[];
    precipitation_probability: number[];
    wind_speed_10m: number[];
  };
  daily?: {
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

const forecastUrl = (lat: number, lon: number) =>
  `${FORECAST}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
  '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
  '&hourly=temperature_2m,weather_code,precipitation_probability,wind_speed_10m' +
  '&daily=temperature_2m_max,temperature_2m_min&forecast_days=2&timezone=UTC';

/** Current conditions plus the next 24 hourly steps. */
export function fetchWeather(lat: number, lon: number): Promise<WeatherReport | null> {
  return cached(`w:${key(lat, lon)}`, async () => {
    const data = (await getJson(forecastUrl(lat, lon))) as ForecastPayload;
    if (!data.current || !data.hourly) return null;
    const now: WeatherNow = {
      temp: data.current.temperature_2m,
      feels: data.current.apparent_temperature,
      code: data.current.weather_code,
      wind: data.current.wind_speed_10m,
      humidity: data.current.relative_humidity_2m,
      high: data.daily?.temperature_2m_max?.[0] ?? data.current.temperature_2m,
      low: data.daily?.temperature_2m_min?.[0] ?? data.current.temperature_2m,
      time: data.current.time,
    };
    const stamp = Date.parse(`${data.current.time}Z`);
    const hours: WeatherHour[] = [];
    data.hourly.time.forEach((time, index) => {
      const at = Date.parse(`${time}Z`);
      if (!Number.isFinite(at) || at < stamp - 3600_000) return;
      if (hours.length >= 24) return;
      hours.push({
        time,
        temp: data.hourly!.temperature_2m[index],
        code: data.hourly!.weather_code[index],
        rain: data.hourly!.precipitation_probability?.[index] ?? 0,
        wind: data.hourly!.wind_speed_10m[index],
      });
    });
    return { now, hours };
  });
}

/* ------------------------------------------------------------------ */
/* Places                                                             */
/* ------------------------------------------------------------------ */

export function geocodePlace(name: string): Promise<PlaceHit[]> {
  const query = name.trim();
  if (!query) return Promise.resolve([]);
  return cached(`g:${query.toLowerCase()}`, async () => {
    const data = (await getJson(
      `${GEOCODE}?name=${encodeURIComponent(query)}&count=5&language=de&format=json`,
    )) as { results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[] };
    return (data.results ?? []).map((hit) => ({
      name: hit.name,
      lat: hit.latitude,
      lon: hit.longitude,
      detail: [hit.admin1, hit.country].filter(Boolean).join(', '),
    }));
  });
}

/** Nearest named place, used as the label of the closest weather station. */
export function reversePlace(lat: number, lon: number): Promise<string | null> {
  return cached(`r:${key(lat, lon)}`, async () => {
    try {
      const data = (await getJson(
        `${REVERSE}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&localityLanguage=de`,
      )) as { city?: string; locality?: string; principalSubdivision?: string; countryName?: string };
      const place = data.city || data.locality || data.principalSubdivision;
      if (!place) return null;
      return data.countryName ? `${place}, ${data.countryName}` : place;
    } catch {
      return null;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Route weather                                                      */
/* ------------------------------------------------------------------ */

const distanceKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Evenly spaced samples along a polyline, at most `max` of them. */
export function sampleRoute(
  points: { lat: number; lon: number }[],
  max = 6,
): { lat: number; lon: number; fraction: number }[] {
  if (points.length < 2) return points.map((p) => ({ ...p, fraction: 0 }));
  const legs: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const leg = distanceKm(points[i - 1], points[i]);
    legs.push(leg);
    total += leg;
  }
  if (total <= 0) return [{ ...points[0], fraction: 0 }];
  const count = Math.max(2, Math.min(max, points.length));
  const out: { lat: number; lon: number; fraction: number }[] = [];
  for (let step = 0; step < count; step++) {
    const target = (total * step) / (count - 1);
    let walked = 0;
    let index = 0;
    while (index < legs.length - 1 && walked + legs[index] < target) {
      walked += legs[index];
      index++;
    }
    const leg = legs[index] || 1;
    const t = Math.max(0, Math.min(1, (target - walked) / leg));
    const a = points[index];
    const b = points[index + 1] ?? a;
    out.push({
      lat: a.lat + (b.lat - a.lat) * t,
      lon: a.lon + (b.lon - a.lon) * t,
      fraction: target / total,
    });
  }
  return out;
}

/** Hourly value closest to `at` (ISO string) from a report. */
const hourAt = (report: WeatherReport, at: string): WeatherHour | null => {
  const target = Date.parse(at);
  if (!Number.isFinite(target)) return null;
  let best: WeatherHour | null = null;
  let bestDelta = Infinity;
  for (const hour of report.hours) {
    const delta = Math.abs(Date.parse(`${hour.time}Z`) - target);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = hour;
    }
  }
  return best;
};

/**
 * Weather at each sampled route point for the time the route reaches it.
 * `start` is the departure time, `duration` the travel time in seconds.
 */
export async function fetchRouteWeather(
  points: { lat: number; lon: number }[],
  start: Date,
  duration: number,
): Promise<RouteWeatherPoint[]> {
  const samples = sampleRoute(points, 6);
  const reports = await Promise.all(
    samples.map((sample) => fetchWeather(sample.lat, sample.lon).catch(() => null)),
  );
  const out: RouteWeatherPoint[] = [];
  samples.forEach((sample, index) => {
    const report = reports[index];
    if (!report) return;
    const at = new Date(start.getTime() + duration * 1000 * sample.fraction);
    const hour = hourAt(report, at.toISOString()) ?? {
      time: at.toISOString(),
      temp: report.now.temp,
      code: report.now.code,
      rain: 0,
      wind: report.now.wind,
    };
    out.push({
      lat: sample.lat,
      lon: sample.lon,
      time: at.toISOString(),
      temp: hour.temp,
      code: hour.code,
      rain: hour.rain,
      wind: hour.wind,
    });
  });
  return out;
}

/** `HH:MM` in the reader's timezone for an ISO string. */
export const clockOf = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};
