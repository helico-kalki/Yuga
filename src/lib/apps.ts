export type AppId =
  | 'text'
  | 'canvas'
  | 'vid'
  | 'files'
  | 'pics'
  | 'map'
  | 'form'
  | 'code'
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
    name: 'Dox',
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
    id: 'vid',
    slug: 'vid',
    name: 'Trax',
    tagline: 'Video und Audio schneiden',
    description:
      'Einfache Timeline für Video, Audio und Bilder: Clips anordnen, Vorschau abspielen und das Ergebnis als WebM rendern.',
    accent: '#C084FC',
    accentSoft: 'rgba(192, 132, 252, 0.14)',
    path: '/vid',
    status: 'beta',
    glyph: 'T',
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
    id: 'map',
    slug: 'map',
    name: 'Map',
    tagline: 'Karten und Routen',
    description:
      'OpenStreetMap mit Suche und Routing: Marker setzen, Strecken planen und mit dem Lasso einen Kartenausschnitt im Dokument speichern.',
    accent: '#5CC8A1',
    accentSoft: 'rgba(92, 200, 161, 0.14)',
    path: '/map',
    status: 'beta',
    glyph: '⌖',
    category: 'Orientierung',
  },
  {
    id: 'form',
    slug: 'form',
    name: '3D',
    tagline: 'Skizzieren, extrudieren, slicen',
    description:
      '2D-Skizze auf die Platte zeichnen und per Extrusion zum Körper machen: drehen, bemaßen, als STL exportieren und für den 3D-Druck in Schichten und G-code zerlegen.',
    accent: '#66C8E8',
    accentSoft: 'rgba(102, 200, 232, 0.14)',
    path: '/form',
    status: 'beta',
    glyph: '3D',
    category: 'Modellieren',
  },
  {
    id: 'code',
    slug: 'code',
    name: 'Code',
    tagline: 'Code schreiben',
    description:
      'Code-Editor mit Sprachpaketen, Syntax-Hervorhebung, Suche und lokalem KI-Assistenten für Dateien wie main.py oder app.dart.',
    accent: '#7CC5FF',
    accentSoft: 'rgba(124, 197, 255, 0.14)',
    path: '/code',
    status: 'beta',
    glyph: '</>',
    category: 'Entwickeln',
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
    tagline: 'Alltag organisieren',
    description:
      'Kalender, Tasks, Datenbankansicht, lokale Mail und der Graph aller Workspace-Inhalte – der ruhige Mittelpunkt der Suite.',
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
