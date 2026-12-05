export type AppId = 'gita' | 'stage' | 'rama' | 'yuga' | 'vac' | 'kalki' | 'surya';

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
    id: 'gita',
    slug: 'notes',
    name: 'Notes',
    tagline: 'Schreiben und zeichnen',
    description:
      'Textdokumente und Infinite Canvas in einem Workspace. Tippen, zeichnen, verbinden – lokal gespeichert.',
    accent: '#F5B23D',
    accentSoft: 'rgba(245, 178, 61, 0.14)',
    path: '/notes',
    status: 'live',
    glyph: 'N',
    category: 'Schreiben & Denken',
  },
  {
    id: 'rama',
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
    id: 'vac',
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
    id: 'kalki',
    slug: 'pics',
    name: 'Pics',
    tagline: 'Bilder bearbeiten',
    description:
      'Bilder lokal anpassen: Helligkeit, Kontrast, Sättigung, Weichzeichnen, Drehen und als PNG exportieren.',
    accent: '#E0679A',
    accentSoft: 'rgba(224, 103, 154, 0.14)',
    path: '/pics',
    status: 'beta',
    glyph: 'P',
    category: 'Bild',
  },
  {
    id: 'surya',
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
