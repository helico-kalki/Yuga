export type AppId = 'gita' | 'stage' | 'rama' | 'yuga' | 'vac' | 'kalki' | 'surya';

export interface AppMeta {
  id: AppId;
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
    name: 'Gita',
    tagline: 'Denken in Text und Raum',
    description:
      'Multimedialer Texteditor und Infinite Canvas. Schreibe Dokumente, zeichne daneben, verbinde Gedanken zu einem Netz.',
    accent: '#F5B23D',
    accentSoft: 'rgba(245, 178, 61, 0.14)',
    path: '/gita',
    status: 'live',
    glyph: 'G',
    category: 'Schreiben & Denken',
  },
  {
    id: 'stage',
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
    id: 'rama',
    name: 'Rama',
    tagline: 'Rechnen, plotten, verstehen',
    description:
      'Mathematikengine mit Taschenrechner, Umrechner, Gleichungslöser, Funktionsgraphen und Tabellen.',
    accent: '#5B8CFF',
    accentSoft: 'rgba(91, 140, 255, 0.14)',
    path: '/rama',
    status: 'planned',
    glyph: 'R',
    category: 'Mathematik',
  },
  {
    id: 'yuga',
    name: 'Yuga',
    tagline: 'Der Ort für alles',
    description:
      'Organisation, Dashboard, Kalender, Tasks, Datenbanken und Screentime – der ruhige Mittelpunkt der Suite.',
    accent: '#B08CFF',
    accentSoft: 'rgba(176, 140, 255, 0.14)',
    path: '/yuga',
    status: 'planned',
    glyph: 'Y',
    category: 'Organisation',
  },
  {
    id: 'vac',
    name: 'Vāc',
    tagline: 'Deine Dateien, überall',
    description:
      'Cloud, Dateimanager und Viewer. Liest alles, was die Suite erzeugt, und verbindet Dokumente miteinander.',
    accent: '#5FE0A0',
    accentSoft: 'rgba(95, 224, 160, 0.14)',
    path: '/vac',
    status: 'beta',
    glyph: 'V',
    category: 'Dateien',
  },
  {
    id: 'kalki',
    name: 'Kalki',
    tagline: 'Bilder, die man formt',
    description:
      'Bildmanipulation mit Ebenen, Masken und Filtern – lokal im Browser, ohne Upload.',
    accent: '#E0679A',
    accentSoft: 'rgba(224, 103, 154, 0.14)',
    path: '/kalki',
    status: 'planned',
    glyph: 'K',
    category: 'Bild',
  },
  {
    id: 'surya',
    name: 'Surya',
    tagline: 'Vektoren ohne Ballast',
    description:
      'Vektorprogramm mit Pfaden, Booleschen Operationen und präzisem Ausrichten. Export nach SVG.',
    accent: '#35D6C4',
    accentSoft: 'rgba(53, 214, 196, 0.14)',
    path: '/surya',
    status: 'planned',
    glyph: 'S',
    category: 'Vektor',
  },
];

export const appById = (id: string) => APPS.find((a) => a.id === id);
