import { Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Shell } from './components/Shell';
import { VacPage } from './routes/VacPage';
import { YugaPage } from './routes/YugaPage';
import { DeskPage } from './routes/DeskPage';
import { ProgressBar } from './components/ProgressBar';
import { PageFallback } from './components/PageFallback';
import { MathApp, NotesEditor, PicsApp, StageEditor, VectorApp } from './lib/lazyRoutes';
import { useRouteProgress } from './lib/progress';

/**
 * Suspense sits inside the shell, so the topbar and navigation stay usable
 * while an editor chunk loads instead of blanking the whole page.
 */
function Lazy({ children, label }: { children: ReactNode; label?: string }) {
  return <Suspense fallback={<PageFallback label={label} />}>{children}</Suspense>;
}

/** Keeps old editor URLs working after the rename. */
function LegacyEditor({ base }: { base: string }) {
  const { id } = useParams<{ id?: string }>();
  return <Navigate to={id ? `${base}/${id}` : base} replace />;
}

export function App() {
  const location = useLocation();
  useRouteProgress(location.pathname);

  return (
    <>
      <ProgressBar />
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<VacPage />} />
          <Route path="/files" element={<VacPage />} />

          <Route path="/notes" element={<Navigate to="/?app=notes" replace />} />
          <Route
            path="/notes/:id"
            element={
              <Lazy label="Notes wird geöffnet">
                <NotesEditor />
              </Lazy>
            }
          />

          <Route
            path="/math"
            element={
              <Lazy label="Math wird geöffnet">
                <MathApp />
              </Lazy>
            }
          />
          <Route
            path="/math/:id"
            element={
              <Lazy label="Math wird geöffnet">
                <MathApp />
              </Lazy>
            }
          />

          <Route path="/stage" element={<Navigate to="/?app=stage" replace />} />
          <Route
            path="/stage/:id"
            element={
              <Lazy label="Stage wird geöffnet">
                <StageEditor />
              </Lazy>
            }
          />

          <Route path="/pics" element={<Navigate to="/?app=pics" replace />} />
          <Route
            path="/pics/:id"
            element={
              <Lazy label="Pics wird geöffnet">
                <PicsApp />
              </Lazy>
            }
          />

          <Route path="/vector" element={<Navigate to="/?app=vector" replace />} />
          <Route
            path="/vector/:id"
            element={
              <Lazy label="Vector wird geöffnet">
                <VectorApp />
              </Lazy>
            }
          />

          <Route path="/yuga" element={<YugaPage />} />
          <Route path="/yuga/:section" element={<YugaPage />} />
          <Route path="/desk" element={<DeskPage />} />

          {/* Old URLs */}
          <Route path="/gita" element={<Navigate to="/?app=notes" replace />} />
          <Route path="/gita/:id" element={<LegacyEditor base="/notes" />} />
          <Route path="/rama" element={<Navigate to="/math" replace />} />
          <Route path="/rama/:id" element={<LegacyEditor base="/math" />} />
          <Route path="/kalki" element={<Navigate to="/?app=pics" replace />} />
          <Route path="/surya" element={<Navigate to="/?app=vector" replace />} />
          <Route path="/vac" element={<Navigate to="/" replace />} />

          <Route path="*" element={<VacPage />} />
        </Route>
      </Routes>
    </>
  );
}
