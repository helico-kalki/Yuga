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
    tagline: 'Write and format',
    description:
      'Rich text documents with formatting, tables, images, task lists and local autosave.',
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
    tagline: 'Thinking on the canvas',
    description:
      'Canvas with notes, shapes, strokes, connections and freely movable elements.',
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
      'A simple timeline for video, audio and images: arrange clips, play the preview and render the result as WebM.',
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
    tagline: 'Your files',
    description:
      'The shared storage of the suite: create, find, open, import and export files.',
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
    tagline: 'Edit images',
    description:
      'Edit bitmaps locally: paint, shapes, text, selection and crop, effects, gradient and PNG/JPG export.',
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
    tagline: 'Maps and routes',
    description:
      'OpenStreetMap with search and routing: set markers, plan routes and save a map area into the document with the lasso.',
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
      'Draw a 2D sketch on the plate and extrude it into a body: rotate, dimension, export as STL and slice it into layers and G-code for 3D printing.',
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
      'Code editor with language packs, syntax highlighting, search and a local AI assistant for files like main.py or app.dart.',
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
      'A small workspace terminal: list, open and read files, create new documents and use the main shell commands.',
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
      'Change the color scheme, UI size and global shortcuts of the suite in one place.',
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
      'Calendar, Tasks, database view, local mail and the graph of all workspace content – the quiet center of the suite.',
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
