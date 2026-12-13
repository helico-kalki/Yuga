/**
 * Weather widget: current conditions and the next hours for a place.
 *
 * The place is stored as `text` (name) plus `lat`/`lon` once resolved, so the
 * card keeps working offline-ish from the cache and never re-geocodes.
 */
import { useEffect, useState } from 'react';
import { tr } from '../lib/i18n';
import {
  clockOf,
  fetchWeather,
  geocodePlace,
  weatherLook,
  weatherText,
  type WeatherReport,
} from '../lib/weather';
import { WeatherIcon } from '../components/WeatherIcon';
import type { WidgetElement } from './types';

export function WeatherView({ el }: { el: WidgetElement }) {
  const [report, setReport] = useState<WeatherReport | null>(null);
  const [place, setPlace] = useState(el.text || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        let lat = el.lat;
        let lon = el.lon;
        if (lat === undefined || lon === undefined) {
          const hits = await geocodePlace(el.text || 'Berlin');
          if (!hits.length) {
            if (alive) {
              setError(tr('Ort nicht gefunden'));
              setLoading(false);
            }
            return;
          }
          lat = hits[0].lat;
          lon = hits[0].lon;
          if (alive) setPlace(hits[0].name);
        }
        const data = await fetchWeather(lat, lon);
        if (!alive) return;
        setReport(data);
        if (!data) setError(tr('Keine Wetterdaten'));
      } catch {
        if (alive) setError(tr('Wetter nicht erreichbar'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [el.lat, el.lon, el.text]);

  if (loading && !report) {
    return (
      <div className="w-weather" data-widget-hit>
        <p className="w-weather-empty">{tr('Wetter wird geladen …')}</p>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="w-weather" data-widget-hit>
        <p className="w-weather-empty">{error || tr('Keine Wetterdaten')}</p>
      </div>
    );
  }

  const look = weatherLook(report.now.code);
  return (
    <div className={`w-weather tone-${look.tone}`} data-widget-hit>
      <div className="w-weather-head">
        <span className="w-weather-place">{place || el.text || tr('Ort')}</span>
        <WeatherIcon className="w-weather-glyph" kind={look.icon} size={26} />
      </div>
      <div className="w-weather-main">
        <span className="w-weather-temp">{Math.round(report.now.temp)}°</span>
        <span className="w-weather-label">{weatherText(report.now.code)}</span>
      </div>
      <div className="w-weather-meta mono">
        <span>
          ↑ {Math.round(report.now.high)}° · ↓ {Math.round(report.now.low)}°
        </span>
        <span>{Math.round(report.now.wind)} km/h</span>
        <span>{Math.round(report.now.humidity)}%</span>
      </div>
      <div className="w-weather-hours">
        {report.hours.slice(0, 6).map((hour) => (
          <div className="w-weather-hour" key={hour.time}>
            <span className="mono">{clockOf(`${hour.time}Z`)}</span>
            <WeatherIcon
              className="w-weather-hour-glyph"
              kind={weatherLook(hour.code).icon}
              size={17}
            />
            <span className="mono">{Math.round(hour.temp)}°</span>
          </div>
        ))}
      </div>
    </div>
  );
}
