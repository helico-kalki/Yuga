export type AppId =
  | 'text'
  | 'canvas'
  | 'math'
  | 'stage'
  | 'vid'
  | 'files'
  | 'pics'
  | 'vector'
  | 'terminal'
  | 'settings'
  | 'yuga';

export interface AppMeta {
  id: AppId;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  accent: string;
  accentSoft: string;
  path: string;
  status: 'live' | 'beta' | 'planned';
  glyph: string;
  category: string;
}

export const APPS: AppMeta[] = [
  {
    id: 'text',
    slug: 'text',
    name: 'Text',
    tagline: 'Schreiben und formatieren',
    description:
      'Rich-Text-Dokumente mit Formatierung, Tabellen, Bildern, Aufgabenlisten und lokalem Autosave.',
    accent: '#F5B23D',
    accentSoft: 'rgba(245, 178, 61, 0.14)',
    path: '/text',
    status: 'live',
    glyph: 'T',
    category: 'Schreiben',
  },
  {
    id: 'canvas',
    slug: 'canvas',
    name: 'Canvas',
    tagline: 'Denken auf der Fläche',
    description:
      'Canvas mit Notizen, Formen, Strichen, Verbindungen und frei verschiebbaren Elementen.',
    accent: '#8B9DFF',
    accentSoft: 'rgba(139, 157, 255, 0.14)',
    path: '/canvas',
    status: 'live',
    glyph: 'C',
    category: 'Denken & Zeichnen',
  },
  {
    id: 'math',
    slug: 'math',
    name: 'Math',
    tagline: 'Rechnen und plotten',
    description:
      'Ausdrucksrechner mit Variablen und Verlauf, dazu ein Funktionsplotter mit mehreren Kurven.',
    accent: '#5B8CFF',
    accentSoft: 'rgba(91, 140, 255, 0.14)',
    path: '/math',
    status: 'beta',
    glyph: 'M',
    category: 'Mathematik',
  },
  {
    id: 'stage',
    slug: 'stage',
    name: 'Stage',
    tagline: 'Präsentieren wie Design',
    description:
      'Designorientiertes Präsentationsprogramm näher an Figma als an PowerPoint. Folien als Canvas, nicht als Platzhalter.',
    accent: '#FF5C38',
    accentSoft: 'rgba(255, 92, 56, 0.14)',
    path: '/stage',
    status: 'beta',
    glyph: 'S',
    category: 'Präsentieren',
  },
  {
    id: 'vid',
    slug: 'vid',
    name: 'Vid',
    tagline: 'Video und Audio schneiden',
    description:
      'Einfache Timeline für Video, Audio und Bilder: Clips anordnen, Vorschau abspielen und das Ergebnis als WebM rendern.',
    accent: '#C084FC',
    accentSoft: 'rgba(192, 132, 252, 0.14)',
    path: '/vid',
    status: 'beta',
    glyph: 'V',
    category: 'Medien',
  },
  {
    id: 'files',
    slug: 'files',
    name: 'Files',
    tagline: 'Deine Dateien',
    description:
      'Der gemeinsame Speicher der Suite: Dateien anlegen, suchen, öffnen, importieren und exportieren.',
    accent: '#5FE0A0',
    accentSoft: 'rgba(95, 224, 160, 0.14)',
    path: '/',
    status: 'live',
    glyph: 'F',
    category: 'Dateien',
  },
  {
    id: 'pics',
    slug: 'pix',
    name: 'Pix',
    tagline: 'Bilder bearbeiten',
    description:
      'Rasterbilder lokal bearbeiten: malen, Formen, Text, Auswahl und Zuschnitt, Effekte, Verlauf sowie PNG/JPG-Export.',
    accent: '#E0679A',
    accentSoft: 'rgba(224, 103, 154, 0.14)',
    path: '/pix',
    status: 'beta',
    glyph: 'P',
    category: 'Bild',
  },
  {
    id: 'vector',
    slug: 'vector',
    name: 'Vector',
    tagline: 'Vektoren zeichnen',
    description:
      'Formen, Linien und Text auf einer Fläche, mit Inspector, Ebenen und sauberem SVG-Export.',
    accent: '#35D6C4',
    accentSoft: 'rgba(53, 214, 196, 0.14)',
    path: '/vector',
    status: 'beta',
    glyph: 'V',
    category: 'Vektor',
  },
  {
    id: 'terminal',
    slug: 'terminal',
    name: 'Terminal',
    tagline: 'Workspace im Prompt',
    description:
      'Kleines Workspace-Terminal: Dateien auflisten, öffnen und lesen, neue Dokumente anlegen und die wichtigsten Shell-Befehle nutzen.',
    accent: '#8FE3A8',
    accentSoft: 'rgba(143, 227, 168, 0.14)',
    path: '/terminal',
    status: 'live',
    glyph: '>_',
    category: 'System',
  },
  {
    id: 'settings',
    slug: 'settings',
    name: 'Einstellungen',
    tagline: 'Suite anpassen',
    description:
      'Farbschema, UI-Größe und globale Tastenkürzel der Suite an einer Stelle ändern.',
    accent: '#E4B96A',
    accentSoft: 'rgba(228, 185, 106, 0.14)',
    path: '/settings',
    status: 'live',
    glyph: 'S',
    category: 'System',
  },
  {
    id: 'yuga',
    slug: 'yuga',
    name: 'Yuga',
    tagline: 'Dashboard & Alltag',
    description:
      'Dashboard mit angepinnten Dateien, Kalender, Tasks, Datenbankansicht und lokale Mail-Entwürfe – der ruhige Mittelpunkt der Suite.',
    accent: '#B08CFF',
    accentSoft: 'rgba(176, 140, 255, 0.14)',
    path: '/yuga',
    status: 'live',
    glyph: 'Y',
    category: 'Organisation',
  },
];

export const appById = (id: string) =>
  APPS.find((a) => a.id === id || a.slug === id);

export const appBySlug = (slug: string) => APPS.find((a) => a.slug === slug);
