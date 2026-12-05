import { Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { FilesPage } from './routes/FilesPage';
import { YugaPage } from './routes/YugaPage';
import { DeskPage } from './routes/DeskPage';
import { ProgressBar } from './components/ProgressBar';
import { PageFallback } from './components/PageFallback';
import { CanvasEditor, MathApp, PicsApp, StageEditor, TextEditor, VectorApp } from './lib/lazyRoutes';
import { useRouteProgress } from './lib/progress';

/**
 * Suspense sits inside the shell, so the topbar and navigation stay usable
 * while an editor chunk loads instead of blanking the whole page.
 */
function Lazy({ children, label }: { children: ReactNode; label?: string }) {
  return <Suspense fallback={<PageFallback label={label} />}>{children}</Suspense>;
}

export function App() {
  const location = useLocation();
  useRouteProgress(location.pathname);

  return (
    <>
      <ProgressBar />
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<FilesPage />} />
          <Route path="/files" element={<FilesPage />} />

          <Route path="/text" element={<Navigate to="/?app=text" replace />} />
          <Route
            path="/text/:id"
            element={
              <Lazy label="Text wird geöffnet">
                <TextEditor />
              </Lazy>
            }
          />

          <Route path="/canvas" element={<Navigate to="/?app=canvas" replace />} />
          <Route
            path="/canvas/:id"
            element={
              <Lazy label="Canvas wird geöffnet">
                <CanvasEditor />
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

          <Route path="*" element={<FilesPage />} />
        </Route>
      </Routes>
    </>
  );
}
