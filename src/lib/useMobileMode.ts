import { useEffect, useState } from 'react';

/** Same breakpoint as the mobile action bar styles in mobile.css. */
export function useMobileMode() {
  const query = '(max-width: 700px), (hover: none) and (pointer: coarse)';
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return matches;
}
