import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Circle, Github } from 'lucide-react';
import { APPS } from '../lib/apps';
import { AppGrid } from '../components/Shell';

const orbitNodes = APPS.map((app, i) => {
  const angle = (-90 + i * (360 / APPS.length)) * (Math.PI / 180);
  const r = 138;
  return {
    app,
    x: 200 + Math.cos(angle) * r,
    y: 200 + Math.sin(angle) * r,
  };
});

export function Home() {
  return (
    <main className="home">
      <section className="hero">
        <div>
          <div className="hero-eyebrow">
            <span className="rule" />
            Open Source · Kostenlos · Self-hosted
          </div>
          <h1>
            Werkzeuge
            <br />
            für <em>Gedanken.</em>
          </h1>
          <p className="lead">
            Yuga ist eine offene Suite für alles, was zwischen Kopf und Bildschirm
            passiert. Schreiben, zeichnen, rechnen, präsentieren, ordnen – in
            einer verbundenen Oberfläche statt in sieben Silotools.
          </p>
          <div className="hero-actions">
            <Link className="btn primary lg" to="/gita">
              Gita öffnen <ArrowRight size={15} />
            </Link>
            <Link className="btn ghost lg" to="#apps">
              Alle Werkzeuge <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="hero-note">
            <span>
              <span className="tick">✓</span> Lokal zuerst
            </span>
            <span>
              <span className="tick">✓</span> Kein Konto nötig
            </span>
            <span>
              <span className="tick">✓</span> Terminal inklusive
            </span>
          </div>
        </div>

        <OrbitGraphic />
      </section>

      <div className="ticker" aria-hidden>
        <div className="ticker-inner">
          {[0, 1].map((n) => (
            <span key={n}>
              Gita <i /> Text & Canvas <i /> Stage <i /> Präsentationen <i /> Rama{' '}
              <i /> Mathematik <i /> Vāc <i /> Dateien <i /> Yuga <i /> Organisation
              <i /> Kalki <i /> Bild <i /> Surya <i /> Vektor <i /> Open Source{' '}
              <i /> Cloudflare-ready <i /> Terminal <i /> Offline-first <i />
            </span>
          ))}
        </div>
      </div>

      <section className="section" id="apps">
        <div className="section-head">
          <div>
            <span className="eyebrow">01 — Die Suite</span>
            <h2>Sieben Werkzeuge,<br />ein Gedächtnis.</h2>
          </div>
          <p>
            Jede App hat ihren eigenen Charakter und eine einzige Akzentfarbe.
            Dateien, Verweise und Tastenkürzel teilen sich alle.
          </p>
        </div>
        <AppGrid />
      </section>

      <section className="section" id="gita">
        <div className="split">
          <div>
            <span className="eyebrow">02 — Gita, zuerst</span>
            <h2>
              Text und Raum
              <br />
              im selben Dokument.
            </h2>
            <p style={{ color: 'var(--dim)', fontSize: 13.5, lineHeight: 1.65 }}>
              Gita beginnt als Textdokument und wird zum Canvas, sobald ein
              Gedanke Platz braucht. Formen sind Knoten, Linien verbinden sie,
              Zeichnungen liegen direkt neben Absätzen.
            </p>
            <ul className="feature-list">
              <li>
                <span className="idx">A</span>
                <span>
                  <b>Rich Text</b> — Überschriften, Listen, Tabellen, Code,
                  Aufgaben, Farben, Schriften und Ausrichtung.
                </span>
              </li>
              <li>
                <span className="idx">B</span>
                <span>
                  <b>Infinite Canvas</b> — Stift, Radierer, Formen, Pfeile und
                  verbundene Notizknoten mit Pan & Zoom.
                </span>
              </li>
              <li>
                <span className="idx">C</span>
                <span>
                  <b>Dokument-Terminal</b> — Suche, ersetze und exportiere über
                  klassische Befehle statt über Menüs.
                </span>
              </li>
              <li>
                <span className="idx">D</span>
                <span>
                  <b>Export</b> — HTML, Markdown, JSON und PDF, ohne
                  Serverumweg.
                </span>
              </li>
            </ul>
            <div style={{ marginTop: 26 }}>
              <Link to="/gita?new=page" className="btn primary">
                Dokument erstellen <ArrowRight size={14} />
              </Link>
            </div>
          </div>
          <div className="paper-side">
            <div className="paper-doc">
              <div
                className="mono"
                style={{
                  fontSize: 8,
                  letterSpacing: '0.16em',
                  textTransform: 'uppercase',
                  color: '#a2917c',
                  marginBottom: 18,
                }}
              >
                Paper · 14. Nov
              </div>
              <div className="pt">Über das Denken<br />auf Flächen</div>
              <div className="pline" />
              <div className="pline" />
              <div className="pline short" />
              <div className="pquote">
                „Ein Gedanke ist selten linear. Warum ist unser Papier es?“
              </div>
              <div className="pline" style={{ width: '78%' }} />
              <div className="pline" style={{ width: '42%' }} />
              <div className="pshape" />
            </div>
            <div
              className="mono"
              style={{
                position: 'absolute',
                left: 22,
                bottom: 18,
                fontSize: 8.5,
                letterSpacing: '0.1em',
                color: '#9a8b78',
                textTransform: 'uppercase',
              }}
            >
              Gita — Text first, Canvas second
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="idee">
        <div className="section-head">
          <div>
            <span className="eyebrow">03 — Idee</span>
            <h2>Ruhig, lokal,<br />miteinander.</h2>
          </div>
          <p>
            Kein Tracking, keine Werbung, kein erzwungener Account. Die Suite
            läuft im Browser und kann auf Cloudflare oder auf deinem eigenen
            Server liegen.
          </p>
        </div>
        <div className="principles">
          <div className="principle">
            <div className="num">01 / Daten</div>
            <h3>Lokal zuerst</h3>
            <p>
              Dokumente werden im Browser gespeichert (IndexedDB) und bleiben
              nach einem Reload da. Export und Import sind echte Dateien, keine
              Sperren.
            </p>
            <div className="term">
              <b>$</b> yuga storage status
              <br />
              <span style={{ color: '#666' }}>● IndexedDB · 7 apps · 1 workspace</span>
            </div>
          </div>
          <div className="principle">
            <div className="num">02 / Schnittstelle</div>
            <h3>Terminal statt Menüs</h3>
            <p>
              Jede App kann ihre Funktionen als Befehle anbieten. Wer die
              Tastatur mag, muss nie eine Toolbar suchen.
            </p>
            <div className="term">
              <b>gita&gt;</b> search gedanke
              <br />
              <span style={{ color: '#666' }}>3 Treffer in 2 Abschnitten</span>
            </div>
          </div>
          <div className="principle">
            <div className="num">03 / Verbindung</div>
            <h3>Interconnected</h3>
            <p>
              Ein Link-Chip zeigt in jedes Dokument, ein Datum in den Kalender,
              eine Form auf eine andere. Die Grenzen zwischen Apps sind weich.
            </p>
            <div className="term">
              <b>+</b> element verknüpfen
              <br />
              <span style={{ color: '#666' }}>gita://doc/… → yuga://calendar</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">04 — Status</span>
            <h2>Im Bau, ehrlich.</h2>
          </div>
          <p>
            Gita und Stage sind der Anfang. Die Infrastruktur für die anderen
            Apps steht bereits; sie wird App für App mit echter Funktion
            gefüllt.
          </p>
        </div>
        <div className="roadmap">
          {APPS.map((app) => (
            <Link className="roadmap-item" key={app.id} to={app.path}>
              <div className="label" style={{ color: app.accent }}>
                {app.status === 'live'
                  ? '● Verfügbar'
                  : app.status === 'beta'
                    ? '◐ Beta'
                    : '○ Geplant'}
              </div>
              <div
                style={{
                  fontFamily: 'var(--display)',
                  fontSize: 16,
                  letterSpacing: '-0.02em',
                }}
              >
                {app.name}
              </div>
              <p>{app.tagline}</p>
            </Link>
          ))}
        </div>
      </section>

      <footer className="footer">
        <div>
          <div className="brand" style={{ marginBottom: 14 }}>
            <span className="brand-mark" />
            Yuga
          </div>
          <div className="fine">
            Eine offene Suite für Denken und Machen.
            <br />
            Entworfen aus den Fragmenten von Gita, Stage, Rama & Freunden.
          </div>
        </div>
        <div className="footer-links">
          <Link to="/gita">Gita</Link>
          <Link to="/vac">Vāc</Link>
          <Link to="/#apps">Apps</Link>
          <a href="https://github.com" target="_blank" rel="noreferrer">
            <Github size={13} style={{ display: 'inline', verticalAlign: -2 }} /> GitHub
          </a>
        </div>
      </footer>
    </main>
  );
}

function OrbitGraphic() {
  return (
    <div className="orbit">
      <svg viewBox="0 0 400 400" aria-label="Yuga App-Universum">
        <defs>
          <radialGradient id="core" cx="38%" cy="32%">
            <stop offset="0%" stopColor="#242424" />
            <stop offset="100%" stopColor="#0a0a0a" />
          </radialGradient>
          <radialGradient id="glow" cx="50%" cy="50%">
            <stop offset="0%" stopColor="#f5b23d" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#f5b23d" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="190" fill="url(#glow)" />
        <circle
          cx="200"
          cy="200"
          r="138"
          fill="none"
          stroke="#1d1d1d"
          strokeDasharray="2 6"
        />
        <circle cx="200" cy="200" r="196" fill="none" stroke="#151515" />
        <circle cx="200" cy="200" r="104" fill="none" stroke="#141414" />

        {orbitNodes.map(({ app, x, y }) => (
          <g key={app.id}>
            <line
              x1="200"
              y1="200"
              x2={x}
              y2={y}
              stroke={app.accent}
              strokeOpacity="0.22"
              strokeWidth="1"
            />
            <circle cx={x} cy={y} r="17" fill="#0c0c0c" stroke="#242424" />
            <circle cx={x} cy={y} r="17" fill={app.accent} fillOpacity="0.08" />
            <text
              x={x}
              y={y + 3.5}
              textAnchor="middle"
              fontSize="11"
              fill={app.accent}
              fontFamily="Space Grotesk, sans-serif"
            >
              {app.name[0]}
            </text>
          </g>
        ))}

        {orbitNodes.map(({ app, x, y }) => {
          const labelX = x + (x > 200 ? 24 : x < 200 ? -24 : 0);
          const anchor = x > 200 ? 'start' : x < 200 ? 'end' : 'middle';
          return (
            <text
              key={'l' + app.id}
              x={labelX}
              y={y + (x === 200 ? (y < 200 ? -28 : 32) : 3)}
              textAnchor={anchor}
              className="orbit-label"
            >
              {app.name}
            </text>
          );
        })}

        <circle cx="200" cy="200" r="46" fill="url(#core)" stroke="#242424" />
        <circle
          cx="200"
          cy="200"
          r="46"
          fill="none"
          stroke="#f5b23d"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
        <circle cx="200" cy="200" r="4" fill="#f5b23d" />
        <text
          x="200"
          y="240"
          textAnchor="middle"
          className="orbit-center-label"
        >
          Yuga
        </text>
      </svg>
      <div
        style={{
          position: 'absolute',
          right: 0,
          bottom: 6,
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          fontFamily: 'var(--mono)',
          fontSize: 9,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
        }}
      >
        <Circle size={5} fill="var(--accent)" color="var(--accent)" />
        Ein Workspace · sieben Apps
      </div>
    </div>
  );
}
