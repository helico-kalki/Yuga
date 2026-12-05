import { useProgressTask } from '../lib/progress';

/** Suspense fallback: keeps the top bar moving while a chunk is fetched. */
export function PageFallback({ label = 'Seite wird geladen' }: { label?: string }) {
  useProgressTask('chunk', true);
  return (
    <div className="page-loading" aria-busy="true" aria-live="polite">
      <span className="eyebrow">{label}</span>
      <div className="page-loading-dots" aria-hidden>
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

/** Placeholder cards used by the libraries while IndexedDB is read. */
export function LibrarySkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="skeleton-grid" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div className="skeleton-card" key={i}>
          <span className="skeleton-preview" />
          <span className="skeleton-line" style={{ width: '62%' }} />
          <span className="skeleton-line" style={{ width: '38%' }} />
        </div>
      ))}
    </div>
  );
}
