import { useCallback, useEffect, useRef, useState } from 'react';
import { haversine, type GeoPoint } from '../lib/geo';

export interface NavSample {
  point: GeoPoint;
  time: number;
  /** Metres per second, only when speed collection is enabled. */
  speed: number | null;
  /** Metres above sea level, only when altitude collection is enabled. */
  altitude: number | null;
}

interface Options {
  collectSpeed: boolean;
  collectAltitude: boolean;
}

interface LiveNav {
  active: boolean;
  point: GeoPoint | null;
  /** Degrees clockwise from north: the direction the device is pointing. */
  heading: number | null;
  accuracy: number | null;
  speed: number | null;
  altitude: number | null;
  samples: NavSample[];
  error: string | null;
  start: () => void;
  stop: () => void;
  reset: () => void;
}

/** Live GPS tracking for the navigation mode, including the compass heading. */
export function useLiveNav(options: Options): LiveNav {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const watch = useRef<number | null>(null);
  const samplesRef = useRef<NavSample[]>([]);
  const deviceHeading = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [point, setPoint] = useState<GeoPoint | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const [altitude, setAltitude] = useState<number | null>(null);
  const [samples, setSamples] = useState<NavSample[]>([]);
  const [error, setError] = useState<string | null>(null);

  const clearWatch = useCallback(() => {
    if (watch.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watch.current);
    }
    watch.current = null;
  }, []);

  useEffect(() => clearWatch, [clearWatch]);

  /* Phone compass. iOS reports webkitCompassHeading, Android needs the
     absolute orientation event. */
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const handler = (event: DeviceOrientationEvent) => {
      const extra = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let next: number | null = null;
      if (typeof extra.webkitCompassHeading === 'number' && Number.isFinite(extra.webkitCompassHeading)) {
        next = extra.webkitCompassHeading;
      } else if (event.absolute && typeof event.alpha === 'number') {
        next = (360 - event.alpha) % 360;
      }
      if (next === null) return;
      deviceHeading.current = next;
      setHeading(next);
    };
    window.addEventListener('deviceorientationabsolute', handler);
    window.addEventListener('deviceorientation', handler);
    return () => {
      window.removeEventListener('deviceorientationabsolute', handler);
      window.removeEventListener('deviceorientation', handler);
    };
  }, [active]);

  const start = useCallback(() => {
    if (!navigator.geolocation) {
      setError('Standort nicht verfügbar');
      return;
    }
    /* iOS only hands out compass data after an explicit request. */
    const orientation = window.DeviceOrientationEvent as
      | (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> })
      | undefined;
    if (typeof orientation?.requestPermission === 'function') {
      void orientation.requestPermission().catch(() => undefined);
    }
    samplesRef.current = [];
    setSamples([]);
    setError(null);
    setActive(true);
    setPoint(null);
    setAccuracy(null);
    setSpeed(null);
    setAltitude(null);
    clearWatch();
    watch.current = navigator.geolocation.watchPosition(
      (position) => {
        const coords = position.coords;
        const next = { lat: coords.latitude, lon: coords.longitude };
        const now = Date.now();
        const collectSpeed = optionsRef.current.collectSpeed;
        const collectAltitude = optionsRef.current.collectAltitude;
        const nextSpeed =
          collectSpeed && typeof coords.speed === 'number' && Number.isFinite(coords.speed)
            ? coords.speed
            : null;
        const nextAltitude =
          collectAltitude && typeof coords.altitude === 'number' && Number.isFinite(coords.altitude)
            ? coords.altitude
            : null;
        const last = samplesRef.current[samplesRef.current.length - 1];
        /* Drop jitter: a new point needs a couple of metres of movement. */
        if (!last || haversine(last.point, next) >= 2) {
          samplesRef.current = [
            ...samplesRef.current,
            { point: next, time: now, speed: nextSpeed, altitude: nextAltitude },
          ];
          setSamples(samplesRef.current);
        }
        setPoint(next);
        setAccuracy(typeof coords.accuracy === 'number' ? coords.accuracy : null);
        setSpeed(nextSpeed);
        setAltitude(nextAltitude);
        if (deviceHeading.current === null && typeof coords.heading === 'number' && Number.isFinite(coords.heading)) {
          setHeading((current) => current ?? coords.heading);
        }
      },
      (failure) => {
        setError(failure.message || 'Standort nicht verfügbar');
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
  }, [clearWatch]);

  const stop = useCallback(() => {
    clearWatch();
    setActive(false);
  }, [clearWatch]);

  const reset = useCallback(() => {
    clearWatch();
    samplesRef.current = [];
    setSamples([]);
    setActive(false);
    setPoint(null);
    setError(null);
    setAccuracy(null);
    setSpeed(null);
    setAltitude(null);
  }, [clearWatch]);

  return {
    active,
    point,
    heading,
    accuracy,
    speed,
    altitude,
    samples,
    error,
    start,
    stop,
    reset,
  };
}
