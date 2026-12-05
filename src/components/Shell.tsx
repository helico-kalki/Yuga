import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Command, Github, Plus } from 'lucide-react';
import { APPS, appById } from '../lib/apps';
import { CommandPalette } from './CommandPalette';
import { ToastHost } from './Toast';

export function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [cmdkOpen, setCmdkOpen] = useState(false);

  const appId = location.pathname.split('/')[1] || 'home';
  const app = appById(appId);
  const isEditor = /^\/(gita|stage)\/[^/]+/.test(location.pathname);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div
      className="shell"
      style={{ ['--accent' as string]: app?.accent ?? '#F5B23D' }}
    >
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark" />
          Yuga
        </Link>
        {app && (
          <>
            <span className="muted" style={{ opacity: 0.4 }}>
              /
            </span>
            <NavLink to={app.path} className="app-switch">
              <span className="dot" />
              {app.name}
            </NavLink>
          </>
        )}
        <div className="spacer" />
        <nav className="topbar-links">
          <Link to="/#apps">Produkte</Link>
          <Link to="/gita">Gita</Link>
          <Link to="/stage">Stage</Link>
          <Link to="/vac">Vāc</Link>
          <Link to="/#idee">Idee</Link>
        </nav>
        <button
          className="btn ghost sm"
          onClick={() => setCmdkOpen(true)}
          title="Befehlspalette"
        >
          <Command size={13} />
          <span className="mono" style={{ fontSize: 10, letterSpacing: '0.06em' }}>
            K
          </span>
        </button>
        <a
          className="iconbtn"
          href="https://github.com"
          target="_blank"
          rel="noreferrer"
          title="Quellcode"
        >
          <Github />
        </a>
        {!isEditor && (
          <button
            className="btn primary sm"
            onClick={() => navigate('/gita?new=page')}
          >
            <Plus size={14} />
            Neues Dokument
          </button>
        )}
      </header>

      <Outlet />

      {cmdkOpen && <CommandPalette onClose={() => setCmdkOpen(false)} />}
      <ToastHost />
    </div>
  );
}

export function AppGrid({ compact = false }: { compact?: boolean }) {
  return (
    <div className="app-grid">
      {APPS.map((app) => (
        <Link
          key={app.id}
          to={app.path}
          className={`app-card ${app.id === 'gita' ? 'feature' : ''}`}
          style={{
            ['--app-accent' as string]: app.accent,
            ['--app-soft' as string]: app.accentSoft,
          }}
        >
          <div className="top">
            <span className="app-glyph">{app.name[0]}</span>
            <span className={`status ${app.status === 'live' ? 'live' : ''}`}>
              {app.status === 'live' ? 'Verfügbar' : app.status === 'beta' ? 'Beta' : 'Geplant'}
            </span>
          </div>
          <h3>{app.name}</h3>
          <p>{compact ? app.tagline : app.description}</p>
          {app.id === 'gita' && !compact && (
            <div className="feature-visual" aria-hidden>
              <div className="fv-label">Gita · Infinite Canvas</div>
              <h4>Ein Gedanke,<br />der Platz bekommt.</h4>
              <p>
                Text, Striche, Formen und Verbindungen auf einer Fläche. Kein
                Moduswechsel, kein Kontextverlust.
              </p>
              <Doodle />
            </div>
          )}
          <span className="arrow">
            <ArrowUpRight size={15} />
          </span>
        </Link>
      ))}
    </div>
  );
}

function Doodle() {
  return (
    <svg className="fv-doodle" viewBox="0 0 180 150" fill="none" aria-hidden>
      <path
        d="M8 108c18-34 38 5 52-15s17-52 38-44 6 45 26 47 24-30 40-36"
        stroke="#1b1712"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <rect x="100" y="22" width="56" height="42" rx="9" stroke="#b4472a" strokeWidth="1.6" />
      <circle cx="34" cy="30" r="14" stroke="#b4472a" strokeWidth="1.6" />
      <path d="M40 72l22 18-26 5z" stroke="#1b1712" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
