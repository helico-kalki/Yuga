import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { Home } from './routes/Home';
import { GitaLibrary } from './routes/GitaLibrary';
import { VacPage } from './routes/VacPage';
import { StageLibrary } from './routes/StageLibrary';
import { AppPage } from './routes/AppPage';

// The editor (TipTap + canvas engine) is the heaviest part of the site.
const GitaEditor = lazy(() =>
  import('./routes/GitaEditor').then((m) => ({ default: m.GitaEditor })),
);
const StageEditor = lazy(() =>
  import('./routes/StageEditor').then((m) => ({ default: m.StageEditor })),
);

export function App() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            height: 'calc(100vh - 52px)',
            display: 'grid',
            placeItems: 'center',
            fontFamily: 'var(--mono)',
            fontSize: 10,
            letterSpacing: '0.14em',
            color: 'var(--muted)',
          }}
        >
          GITA WIRD GELADEN …
        </div>
      }
    >
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<Home />} />
        <Route path="/gita" element={<GitaLibrary />} />
        <Route path="/gita/:id" element={<GitaEditor />} />
        <Route path="/vac" element={<VacPage />} />
        <Route path="/stage" element={<StageLibrary />} />
        <Route path="/stage/:id" element={<StageEditor />} />
        <Route path="/rama" element={<AppPage appId="rama" />} />
        <Route path="/yuga" element={<AppPage appId="yuga" />} />
        <Route path="/kalki" element={<AppPage appId="kalki" />} />
        <Route path="/surya" element={<AppPage appId="surya" />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
