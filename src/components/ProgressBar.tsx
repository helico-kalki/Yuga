import { useEffect, useState } from 'react';
import { subscribeProgress, type ProgressState } from '../lib/progress';

/** Slim, non-blocking loading bar pinned to the top of the viewport. */
export function ProgressBar() {
  const [state, setState] = useState<ProgressState>({ active: false, value: 0 });

  useEffect(() => subscribeProgress(setState), []);

  return (
    <div
      className={`route-progress ${state.active ? 'is-active' : ''}`}
      role="progressbar"
      aria-label="Seite wird geladen"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(state.value)}
      aria-hidden={state.active ? undefined : true}
    >
      <span
        className="route-progress-fill"
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, state.value / 100))})` }}
      />
    </div>
  );
}
