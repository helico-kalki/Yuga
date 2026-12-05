import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Construction } from 'lucide-react';
import { appById } from '../lib/apps';

const CONTENT: Record<
  string,
  { intro: string; features: { label: string; text: string }[]; note: string }
> = {
  rama: {
    intro:
      'Die Mathematikengine der Suite. Rechnen, umrechnen, lösen, plotten – und Ergebnisse als Element in Gita oder Stage weiterverwenden.',
    note: 'Die Engine wird als eigenständiges Paket gebaut, damit Gita Formeln, Diagramme und Einheiten direkt einbetten kann. Ein Taschenrechner-Prototyp ist in Arbeit.',
    features: [
      { label: 'Taschenrechner', text: 'Ausdrücke, Variablen, Einheiten und Verlauf.' },
      { label: 'Gleichungen', text: 'Lineare und quadratische Löser mit Rechenweg.' },
      { label: 'Graphen', text: 'Funktionsplotter mit Pan, Zoom und mehreren Kurven.' },
      { label: 'Tabellen', text: 'Wertepaare, Regression und Export nach CSV.' },
    ],
  },
  yuga: {
    intro:
      'Der ruhige Mittelpunkt: Dashboard, Kalender, Aufgaben, Datenbanken und Zeitwerkzeuge. Yuga verbindet die Apps, statt sie zu ersetzen.',
    note: 'Viele Bausteine existieren bereits als Flutter-Inspiration (Kalender, Tasks, Wörterbuch, Zeit). Sie werden auf das Web-Modell portiert.',
    features: [
      { label: 'Dashboard', text: 'Heute, Fälligkeiten, aktive Timer, zuletzt geöffnet.' },
      { label: 'Kalender', text: 'Termine, Wiederholungen und Gita-Verweise.' },
      { label: 'Tasks', text: 'Projekte, Prioritäten, Unteraufgaben und Fokusmodus.' },
      { label: 'Datenbanken', text: 'Eigene Objekttypen mit Feldern, Ansichten und Filtern.' },
    ],
  },
  kalki: {
    intro:
      'Bildbearbeitung, die sich wie Zeichnen anfühlt: Ebenen, Masken, Auswahlen und Filter – vollständig lokal, ohne Upload.',
    note: 'Kalki wird auf Canvas/WebGL aufsetzen. Die geteilte Dateiablage erlaubt es, Bilder direkt aus Gita zu öffnen und zurückzugeben.',
    features: [
      { label: 'Ebenen', text: 'Gruppen, Masken, Deckkraft und Mischmodi.' },
      { label: 'Auswahl', text: 'Lasso, Zauberstab, Kantenverfeinerung.' },
      { label: 'Filter', text: 'Nicht-destruktive Anpassungen und Verläufe.' },
      { label: 'Export', text: 'PNG, JPEG, WebP mit Transparenz.' },
    ],
  },
  surya: {
    intro:
      'Vektoren ohne Ballast. Pfade, Ankerpunkte, Boolesche Operationen und ein sauberer SVG-Export – nah an der Gita-Formensprache.',
    note: 'Surya teilt sich Geometrie und Inspector mit Gita. Der nächste Schritt sind Bezier-Pfade, Kontur-Offset und echte Boolesche Operationen.',
    features: [
      { label: 'Pfade', text: 'Bezier-Werkzeug mit Anker- und Griffpunkten.' },
      { label: 'Formen', text: 'Vereinigen, subtrahieren, schneiden, ausschließen.' },
      { label: 'Typografie', text: 'Text auf Pfad und Umriss-Konvertierung.' },
      { label: 'Export', text: 'Optimiertes SVG, PDF und PNG in wählbarer Auflösung.' },
    ],
  },
};

export function AppPage({ appId }: { appId: string }) {
  const app = appById(appId);
  const content = CONTENT[appId];
  if (!app || !content) return null;

  return (
    <main
      className="fit-page"
      style={{ ['--accent' as string]: app.accent, ['--app-soft' as string]: app.accentSoft }}
    >
      <div className="fit-hero">
        <div>
          <span className="eyebrow" style={{ color: app.accent }}>
            {app.name} · {app.category}
          </span>
          <h1>
            {app.name}
            <span style={{ color: app.accent }}>.</span>
          </h1>
          <p>{content.intro}</p>
        </div>
        <span className="chip" style={{ flex: 'none' }}>
          <Clock size={11} /> {app.status === 'beta' ? 'Beta' : 'In Arbeit'}
        </span>
      </div>

      <div className="roadmap">
        {content.features.map((f, i) => (
          <div className="roadmap-item" key={f.label}>
            <div className="label" style={{ color: app.accent }}>
              {String(i + 1).padStart(2, '0')} / {f.label}
            </div>
            <p>{f.text}</p>
          </div>
        ))}
      </div>

      <div className="soon-banner">
        <Construction size={20} style={{ color: app.accent, flex: 'none' }} />
        <div style={{ flex: 1 }}>
          <div className="big">Infrastruktur steht, App folgt.</div>
          <p>{content.note}</p>
        </div>
        <Link to="/gita" className="btn sm" style={{ flex: 'none' }}>
          Gita ansehen <ArrowRight size={12} />
        </Link>
      </div>

      <div
        style={{
          marginTop: 42,
          display: 'flex',
          gap: 26,
          alignItems: 'flex-start',
          borderTop: '1px solid var(--line)',
          paddingTop: 22,
        }}
      >
        <p
          className="mono"
          style={{ fontSize: 9, color: 'var(--muted)', lineHeight: 1.9, letterSpacing: '0.05em', textTransform: 'uppercase', maxWidth: 520 }}
        >
          {app.tagline}. Geplant im Rahmen von Yuga — Open Source, kostenlos,
          Cloudflare- oder self-hosted. Dateien liegen im gemeinsamen
          Vāc-Workspace.
        </p>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 14 }}>
          <Link className="btn ghost sm" to="/vac">
            Vāc-Dateien
          </Link>
          <Link className="btn ghost sm" to="/">
            Alle Apps
          </Link>
        </div>
      </div>
    </main>
  );
}
