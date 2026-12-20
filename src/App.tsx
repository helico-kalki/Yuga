import { tr } from './lib/i18n';
import { Suspense, useEffect, type ReactNode } from 'react';
import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { Shell } from './components/Shell';
import { FilesPage } from './routes/FilesPage';
import { YugaPage } from './routes/YugaPage';
import { DeskPage } from './routes/DeskPage';
import { SettingsPage } from './routes/SettingsPage';
import { PageFallback } from './components/PageFallback';
import {
  CanvasEditor,
  CodeApp,
  VidApp,
  PicsApp,
  TerminalApp,
  TextEditor,
  MapApp,
  FormApp,
  preloadRoute,
} from './lib/lazyRoutes';
import { deskPath } from './lib/desk';

/**
 * Suspense sits inside the shell, so the topbar and navigation stay usable
 * while an editor chunk loads instead of blanking the whole page.
 */
function Lazy({ children, label }: { children: ReactNode; label?: string }) {
  return <Suspense fallback={<PageFallback label={label} />}>{children}</Suspense>;
}

/**
 * The desk is the shell, not a mode behind a button. Any top-level route is
 * opened as a tab; only the iframes inside the desk render pages directly.
 */
function LegacyPixRedirect() {
  const { id } = useParams<{ id?: string }>();
  return <Navigate to={id ? `/pix/${id}` : '/pix'} replace />;
}

/** Old Vector and Stage files were migrated to Canvas; keep their ids. */
function LegacyCanvasRedirect() {
  const { id } = useParams<{ id?: string }>();
  return <Navigate to={id ? `/canvas/${id}` : '/?app=canvas'} replace />;
}

function WorkspaceGate() {
  const location = useLocation();
  const [search] = useSearchParams();
  const inFrame = typeof window !== 'undefined' && window.self !== window.top;
  if (location.pathname === '/desk' || search.get('embed') === '1' || inFrame) {
    return <Outlet />;
  }
  return <Navigate to={deskPath(1, location.pathname + location.search)} replace />;
}

export function App() {
  // Warm the document editor chunk right after the first paint, so opening a
  // document from a tab, menu or the library never shows a loading state.
  useEffect(() => {
    const timer = window.setTimeout(() => preloadRoute('/text'), 900);
    return () => window.clearTimeout(timer);
  }, []);

  /* Tasks, appointments and calendars arrived as workspaces preferences; turn
     them into library files and folders once, before any view reads them. */
  useEffect(() => {
    void import('./yuga/records').then((records) => records.migrateYugaRecords());
  }, []);

  /* Keep mobile action bars above the on-screen keyboard. In the desk, the
     editors live in frames: the keyboard resizes the outer visual viewport,
     so the frame measures the overlap against its own box. */
  useEffect(() => {
    const root = document.documentElement;
    const inFrame = window.self !== window.top;
    let parentWin: Window | null = null;
    if (inFrame) {
      try {
        parentWin = window.parent;
      } catch {
        parentWin = null;
      }
    }
    const sync = () => {
      let inset = 0;
      if (inFrame) {
        try {
          const frame = window.frameElement as HTMLElement | null;
          const rect = frame?.getBoundingClientRect();
          const view = parentWin?.visualViewport;
          if (rect && view) {
            const overlap = Math.max(0, rect.bottom - (view.offsetTop + view.height));
            const ratio = window.innerHeight / Math.max(1, rect.height);
            inset = overlap * ratio;
          } else if (rect && parentWin) {
            const overlap = Math.max(0, rect.bottom - parentWin.innerHeight);
            const ratio = window.innerHeight / Math.max(1, rect.height);
            inset = overlap * ratio;
          }
        } catch {
          inset = 0;
        }
      } else {
        const vv = window.visualViewport;
        inset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      }
      root.style.setProperty('--kb-inset', `${Math.round(inset)}px`);
    };
    const vv = window.visualViewport;
    const parentView = parentWin?.visualViewport;
    sync();
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    parentView?.addEventListener('resize', sync);
    parentView?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', sync);
    return () => {
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      parentView?.removeEventListener('resize', sync);
      parentView?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', sync);
    };
  }, []);

  /* Start automatic background cloud sync. */
  useEffect(() => {
    void import('./lib/cloudSync').then((cloud) => cloud.initCloudSync());
  }, []);

  /* Ctrl + wheel is a common editor gesture here, so it should never turn
     into the browser's page zoom as well. Non-passive on purpose: browsers
     ignore preventDefault for wheel otherwise. */
  useEffect(() => {
    const blockBrowserZoom = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault();
    };
    /* Capture phase: an editor handler that stops propagation should not let
       the browser start zooming behind its back. */
    window.addEventListener('wheel', blockBrowserZoom, { passive: false, capture: true });
    return () =>
      window.removeEventListener('wheel', blockBrowserZoom, { capture: true });
  }, []);

  return (
    <>
      <Routes>
        <Route element={<WorkspaceGate />}>
          <Route element={<Shell />}>
            <Route path="/" element={<FilesPage />} />
            <Route path="/files" element={<FilesPage />} />

          <Route path="/text" element={<Navigate to="/?app=text" replace />} />
          <Route
            path="/text/:id"
            element={
              <Lazy label={tr('Text wird geöffnet')}>
                <TextEditor />
              </Lazy>
            }
          />

          <Route path="/canvas" element={<Navigate to="/?app=canvas" replace />} />
          <Route
            path="/canvas/:id"
            element={
              <Lazy label={tr('Canvas wird geöffnet')}>
                <CanvasEditor />
              </Lazy>
            }
          />

          <Route path="/stage" element={<LegacyCanvasRedirect />} />
          <Route path="/stage/:id" element={<LegacyCanvasRedirect />} />

          <Route path="/vid" element={<Navigate to="/?app=vid" replace />} />
          <Route
            path="/vid/:id"
            element={
              <Lazy label={tr('Trax wird geöffnet')}>
                <VidApp />
              </Lazy>
            }
          />

          <Route path="/pix" element={<Navigate to="/?app=pix" replace />} />
          <Route
            path="/pix/:id"
            element={
              <Lazy label={tr('Pix wird geöffnet')}>
                <PicsApp />
              </Lazy>
            }
          />
          <Route path="/pics" element={<Navigate to="/pix" replace />} />
          <Route path="/pics/:id" element={<LegacyPixRedirect />} />

          <Route path="/vector" element={<LegacyCanvasRedirect />} />
          <Route path="/vector/:id" element={<LegacyCanvasRedirect />} />

          <Route path="/map" element={<Navigate to="/?app=map" replace />} />
          <Route
            path="/map/view"
            element={
              <Lazy label={tr('Karte wird geöffnet')}>
                <MapApp />
              </Lazy>
            }
          />
          <Route
            path="/map/:id"
            element={
              <Lazy label={tr('Karte wird geöffnet')}>
                <MapApp />
              </Lazy>
            }
          />

          <Route path="/form" element={<Navigate to="/?app=form" replace />} />
          <Route
            path="/form/:id"
            element={
              <Lazy label={tr('Modell wird geöffnet')}>
                <FormApp />
              </Lazy>
            }
          />

          <Route path="/code" element={<Navigate to="/?app=code" replace />} />
          <Route
            path="/code/:id"
            element={
              <Lazy label={tr('Code wird geöffnet')}>
                <CodeApp />
              </Lazy>
            }
          />

          <Route
            path="/terminal"
            element={
              <Lazy label={tr('Terminal wird geöffnet')}>
                <TerminalApp />
              </Lazy>
            }
          />

          <Route path="/settings" element={<SettingsPage />} />

          <Route path="/yuga" element={<YugaPage />} />
          <Route path="/yuga/:section" element={<YugaPage />} />
          <Route path="/desk" element={<DeskPage />} />

            <Route path="*" element={<FilesPage />} />
          </Route>
        </Route>
      </Routes>
    </>
  );
}
