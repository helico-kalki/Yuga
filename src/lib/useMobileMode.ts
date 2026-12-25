import { useEffect, useState } from 'react';
import { isIPad, isTouchUi } from './settings';

/** Narrow layout. Same breakpoint as the mobile action bar styles in mobile.css. */
const MOBILE_QUERY = '(max-width: 700px)';
const TOUCH_QUERY = '(hover: none) and (pointer: coarse)';

export function useMobileMode() {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return matches;
}

/** Touchscreen input, independent of the window width. */
export function useTouchMode() {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && isTouchUi(),
  );
  useEffect(() => {
    const mq = window.matchMedia(TOUCH_QUERY);
    const sync = () => setMatches(isIPad() || mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return matches;
}
