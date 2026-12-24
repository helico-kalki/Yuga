import { useEffect, useRef } from 'react';
import type { AppId } from './apps';
import {
  createFile,
  deleteFile,
  getFile,
  getPref,
  listFiles,
  putFile,
  renameFile,
  setPref,
  type WorkspaceFile,
} from './storage';
import { getPalettes } from './palettes';
import { fetchRoute, geocode, haversine, type GeoPoint, type RouteProfile } from './geo';
import type { MapRouteDoc } from '../map/model';
import { updateSettings } from './settings';
import { PINS_KEY } from '../yuga/types';
import {
  createAppointment,
  createTask,
  ensureCalendarFolders,
  loadAppointmentFiles,
  loadTaskFiles,
  migrateYugaRecords,
  saveTask,
  taskFromFile,
  trashAppointment,
  trashTask,
} from '../yuga/records';
import {
  addEntry,
  createDatabase,
  createTable,
  findTable,
  loadDatabases,
  patchEntry,
  saveDatabases,
  templateById,
  type DbEntry,
  type YugaDatabase,
} from '../yuga/databases';
import { MAILBOX_KEY, type Mailbox, type MailMessage } from '../mail/types';
import { seedMailbox } from '../mail/model';
import { uid } from './utils';
import { createDocFile } from '../docs/model';
import { createMapFile } from '../map/model';
import { createFormFile, createFormDoc, createObject, createSketchObject } from '../form/model';
import {
  combineObjects,
  loftSketches,
  loftToPoint,
  mirrorObject,
  revolveSketch,
  splitObject,
} from '../form/ops';
import type { FormDoc, FormObject, FormSketch } from '../form/types';
import { createPicsFile } from '../pics/model';
import { createVidFile } from '../vid/model';
import { INSTRUMENT_GROUPS } from '../vid/soundLibrary';
import { createCodeFile } from '../code/model';
import { PICS_DEFAULTS } from '../pics/types';

/** One thing the local model can change in the file it is looking at. */
export interface AiAction {
  type: string;
  value?: string;
  /** Attribute syntax: [[set-route from="Berlin" to="Copenhagen"]]. */
  attrs?: Record<string, string>;
}

export interface FileUpdate {
  id: string;
  name?: string;
  data?: unknown;
}

export const FILE_UPDATED_EVENT = 'yuga:file-updated';
const CHANNEL = 'yuga:file-updated';

const KNOWN = new Set([
  'set-theme',
  'set-title',
  'set-layer',
  'set-adjustment',
  'set-route',
  'add-marker',
  'clear-map',
  'remove-element',
  'set-element',
  'add-note',
  'set-field',
  'set-page-setup',
  'add-page',
  'remove-page',
  'set-font',
  'add-shape',
  'add-scene',
  'clear-canvas',
  'add-track',
  'remove-track',
  'rename-track',
  'mute-track',
  'set-track',
  'quantize-clip',
  'insert-chord',
  'toggle-favorite',
  'set-background',
  'set-size',
  'remove-clip',
  'set-clip',
  'add-text',
  'split-clip',
  'extract-audio',
  'clear-timeline',
  'set-zoom',
  'set-center',
  'toggle-overlay',
  'clear-route',
  'reset-adjustments',
  'rotate',
  'flip',
  'create-file',
  'rename-file',
  'delete-file',
  'duplicate-file',
  'pin-file',
  'add-task',
  'complete-task',
  'remove-task',
  'add-event',
  'remove-event',
  'add-mail',
  'set-setting',
  'add-database',
  'add-table',
  'add-entry',
  'add-object',
  'remove-object',
  'set-object',
  'clear-model',
  'combine-objects',
  'split-object',
  'mirror-object',
  'round-object',
  'bevel-object',
  'loft-sketches',
  'revolve-sketch',
  'extrude-sketch',
  'add-sketch',
  'set-sketch',
]);

const attrOf = (action: AiAction, ...names: string[]): string | undefined => {
  for (const name of names) {
    const hit = action.attrs?.[name];
    if (hit !== undefined && hit.trim() !== '') return hit.trim();
  }
  return undefined;
};

/** The main string of an action, whichever syntax the model used. */
export function actionValue(action: AiAction): string {
  return (
    action.value?.trim() ||
    attrOf(action, 'value', 'name', 'palette', 'theme', 'layer', 'degrees', 'place', 'match', 'text') ||
    ''
  );
}

/** Parses the attribute part of a tag, accepting single or double quotes. */
function parseAttrs(body: string): Record<string, string> {
  const attrs: Record<string, string> = {};
    const re = /["']?([a-z][\w-]*)["']?\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))/gi;
  for (const match of body.matchAll(re)) {
    attrs[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4] ?? '')
      .trim()
      .replace(/,$/, '');
  }
  return attrs;
}

/** Best-effort action recovery from malformed JSON the model sometimes emits. */
function salvageActions(raw: string): AiAction[] {
  const actions: AiAction[] = [];
  const types = [...raw.matchAll(/["']?type["']?\s*:\s*["']([a-z][\w-]+)["']/gi)]
    .map((match) => match[1].toLowerCase())
    .filter((type) => KNOWN.has(type));
  for (const type of types) {
    if (type === 'set-route') {
      const attrs: Record<string, string> = {};
      let pairs: string[][] = [
        ...raw.matchAll(
          /["']?lat["']?\s*:\s*["']?(-?\d+(?:\.\d+)?)["']?[\s,]*["']?lon["']?\s*:\s*["']?(-?\d+(?:\.\d+)?)/gi,
        ),
      ].map((match) => [match[1], match[2]]);
      if (!pairs.length) {
        pairs = [
          ...raw.matchAll(
            /["']?lon["']?\s*:\s*["']?(-?\d+(?:\.\d+)?)["']?[\s,]*["']?lat["']?\s*:\s*["']?(-?\d+(?:\.\d+)?)/gi,
          ),
        ].map((match) => [match[2], match[1]]);
      }
      const points = pairs.map(([lat, lon]) => `${lat},${lon}`);
      if (points.length >= 2) attrs.points = points.join(';');
      else {
        const from = raw.match(/["']?from["']?\s*:\s*["']([^"']+)["']/i)?.[1];
        const to = raw.match(/["']?to["']?\s*:\s*["']([^"']+)["']/i)?.[1];
        if (from) attrs.from = from;
        if (to) attrs.to = to;
      }
      if (attrs.points || (attrs.from && attrs.to)) actions.push({ type, attrs });
      continue;
    }
    const value = raw.match(/["']?value["']?\s*:\s*["']([^"']+)["']/i)?.[1];
    const name = raw.match(/["']?name["']?\s*:\s*["']([^"']+)["']/i)?.[1];
    actions.push({ type, value: (value ?? name ?? '').trim() || undefined });
  }
  return actions;
}

/** Ranges of `<think>…</think>` blocks, including one still streaming. */
function thinkRanges(text: string): Array<[number, number]> {
  const re = /<(think|thinking)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/gi;
  return [...text.matchAll(re)].map((match) => [
    match.index ?? 0,
    (match.index ?? 0) + match[0].length,
  ]);
}

const inRanges = (index: number, ranges: Array<[number, number]>) =>
  ranges.some(([start, end]) => index >= start && index < end);

/**
 * One chip per distinct action. The model may repeat an action, or write the
 * same target once as `id` and once as `value`, so compare what the action
 * does rather than the raw attribute names.
 */
function dedupeActions(actions: AiAction[]): AiAction[] {
  const seen = new Set<string>();
  return actions.filter((action) => {
    const target = (
      attrOf(action, 'id', 'match', 'text', 'value') ?? actionValue(action)
    ).toLowerCase();
    const alias = new Set(['id', 'match', 'text', 'value']);
    const rest = Object.entries(action.attrs ?? {})
      .filter(([key]) => !alias.has(key))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value.toLowerCase()}`)
      .join(',');
    const key = `${action.type}|${target}|${rest}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Pulls actions out of a model answer. Primary syntax is a line of the form
 * `[[set-route from="Berlin" to="Copenhagen"]]`; fenced JSON is still accepted
 * for older prompts. Malformed action blocks are hidden too, never shown raw.
 * Anything the model writes inside its ` Think ` reasoning is ignored: it is a
 * draft, not an instruction, and used to produce duplicate chips.
 */
export function splitActions(text: string): { text: string; actions: AiAction[] } {
  const actions: AiAction[] = [];
  const cuts: Array<[number, number]> = [];
  const guarded = thinkRanges(text);

  /* 1. Attribute tags. */
  const tagRe = /\[\[\s*([a-z][\w-]*)\s*([^\]]*?)\s*\]\]/gi;
  for (const match of text.matchAll(tagRe)) {
    const start = match.index ?? 0;
    if (inRanges(start, guarded)) continue;
    const type = match[1].toLowerCase();
    if (!KNOWN.has(type)) continue;
    const body = match[2];
    const attrs = parseAttrs(body);
    if (type === 'set-route' && !Object.keys(attrs).length && body.trim()) {
      attrs.value = body.trim();
    }
    /* A route without endpoints cannot be applied; drop it so the fallback
       from the user's request can supply the real values. */
    if (type === 'set-route') {
      const ends = routeEnds({ type, attrs });
      if (!ends.from || !ends.to) continue;
    }
    actions.push({
      type,
      ...(Object.keys(attrs).length ? { attrs } : {}),
    });
    cuts.push([start, start + match[0].length]);
  }

  /* 2. Fenced JSON blocks (and their broken cousins). */
  for (const block of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    if (block.index === undefined) continue;
    if (inRanges(block.index, guarded)) continue;
    const raw = block[1];
    let found: AiAction[] = [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { actions?: unknown }).actions)
          ? (parsed as { actions: unknown[] }).actions
          : [parsed];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const row = item as { type?: unknown; value?: unknown; name?: unknown; theme?: unknown };
        const type = typeof row.type === 'string' ? row.type.toLowerCase() : '';
        if (!KNOWN.has(type)) continue;
        const rawValue = row.value ?? row.theme ?? row.name;
        const action: AiAction = {
          type,
          value: rawValue === undefined ? undefined : String(rawValue),
        };
        if (type === 'set-route') {
          const ends = routeEnds(action);
          if (!ends.from || !ends.to) continue;
        }
        found.push(action);
      }
    } catch {
      found = salvageActions(raw);
    }
    const looksLikeActions =
      found.length > 0 ||
      /["']?actions["']?\s*:/i.test(raw) ||
      [...KNOWN].some((type) => raw.includes(type));
    if (!looksLikeActions) continue;
    cuts.push([block.index, block.index + block[0].length]);
    actions.push(...found);
  }

  const unique = dedupeActions(actions);
  if (!cuts.length) return { text, actions: unique };

  cuts.sort((a, b) => a[0] - b[0]);
  let visible = '';
  let last = 0;
  for (const [start, end] of cuts) {
    if (start < last) continue;
    visible += text.slice(last, start);
    last = end;
  }
  visible += text.slice(last);
  return { text: visible.replace(/\n{3,}/g, '\n\n').trim(), actions: unique };
}

function describeValue(action: AiAction): string {
  return actionValue(action) || '—';
}

/**
 * Endpoints of a route action. Models may write from/to separately, or pack
 * both into value: "Berlin -> Kopenhagen", "Berlin nach Kopenhagen" etc.
 */
function routeEnds(action: AiAction): { from?: string; to?: string } {
  let from = attrOf(action, 'from', 'start', 'origin', 'von')?.trim();
  let to = attrOf(action, 'to', 'end', 'destination', 'ziel', 'nach')?.trim();
  const raw = attrOf(action, 'value', 'route') ?? action.value ?? '';
  if (!from || !to) {
    const labelled =
      raw.match(/\bfrom\s+(.+?)\s+\bto\s+(.+)/i) ??
      raw.match(/\bvon\s+(.+?)\s+\bnach\s+(.+)/i);
    if (labelled) {
      from = from || labelled[1].trim();
      to = to || labelled[2].trim();
    } else {
      const parts = raw.split(/\s*(?:→|->|=>|\bto\b|\bnach\b|\bbis\b)\s*/i);
      if (parts.length >= 2) {
        from = from || parts[0].trim();
        to = to || parts.slice(1).join(' ').trim();
      }
    }
  }
  return { from: from || undefined, to: to || undefined };
}

export function describeAiAction(action: AiAction): string {
  switch (action.type) {
    case 'set-theme':
      return `Theme: ${describeValue(action)}`;
    case 'set-title':
      return `Rename: ${describeValue(action)}`;
    case 'set-layer':
      return `Map: ${describeValue(action)}`;
    case 'set-adjustment':
      return describeValue(action);
    case 'set-route': {
      const points = (attrOf(action, 'points') ?? '').split(';').filter(Boolean);
      const ends = routeEnds(action);
      const from = ends.from || points[0] || '…';
      const to = ends.to || points[points.length - 1] || '…';
      return `Route: ${from} → ${to}`;
    }
    case 'add-marker':
      return `Marker: ${attrOf(action, 'place', 'label', 'value') || '…'}`;
    case 'clear-map':
      return 'Clear map';
    case 'remove-element':
      return `Remove: ${attrOf(action, 'id', 'match', 'text') || describeValue(action)}`;
    case 'set-element':
      return `Element: ${attrOf(action, 'property', 'prop') || '?'} = ${attrOf(action, 'value') || '?'}`;
    case 'add-note':
      return `Note: ${(attrOf(action, 'text', 'value') || '').slice(0, 28)}`;
    case 'set-field':
      return `Field: ${attrOf(action, 'path') || '?'} = ${attrOf(action, 'value') || '?'}`;
    case 'set-page-setup':
      return `Page: ${['format', 'orientation', 'margin']
        .map((key) => attrOf(action, key))
        .filter(Boolean)
        .join(', ') || 'setup'}`;
    case 'add-page':
      return 'Add page';
    case 'remove-page':
      return `Remove page ${attrOf(action, 'index') || '?'}`;
    case 'set-font':
      return `Font: ${describeValue(action)}`;
    case 'add-shape': {
      const label = attrOf(action, 'text', 'label');
      return `Shape: ${attrOf(action, 'shape') || 'rect'}${label ? ` — ${label}` : ''}`;
    }
    case 'add-scene':
      return `Scene: ${attrOf(action, 'name') || '…'}`;
    case 'clear-canvas':
      return 'Clear canvas';
    case 'add-track':
      return `Track: ${attrOf(action, 'name') || '…'}`;
    case 'remove-track':
      return `Remove track: ${attrOf(action, 'name', 'match') || '…'}`;
    case 'rename-track':
      return `Track: ${attrOf(action, 'name') || '…'}`;
    case 'mute-track':
      return `Mute: ${attrOf(action, 'name', 'match') || '…'}`;
    case 'toggle-favorite':
      return `Favorite: ${attrOf(action, 'name', 'value') || '…'}`;
    case 'set-track':
      return `Track: ${attrOf(action, 'name', 'match') || '…'} ${attrOf(action, 'property') || '?'} = ${attrOf(action, 'value') || '?'}`;
    case 'quantize-clip':
      return `Quantize: ${attrOf(action, 'match', 'name') || '…'}`;
    case 'insert-chord':
      return `Chord: ${attrOf(action, 'root', 'value') || 'C'} ${attrOf(action, 'type') || 'major'}`;
    case 'set-background':
      return `Background: ${describeValue(action)}`;
    case 'set-size':
      return `Size: ${attrOf(action, 'width') || '?'} × ${attrOf(action, 'height') || '?'}`;
    case 'remove-clip':
      return `Remove clip: ${attrOf(action, 'match', 'name') || '…'}`;
    case 'set-clip':
      return `Clip: ${attrOf(action, 'match', 'name') || '…'} ${attrOf(action, 'property') || '?'} = ${attrOf(action, 'value') || '?'}`;
    case 'add-text':
      return `Text: ${(attrOf(action, 'text', 'label', 'value') || '').slice(0, 28)}`;
    case 'split-clip':
      return `Split: ${attrOf(action, 'match', 'name') || '…'} @ ${attrOf(action, 'at') || '?'}s`;
    case 'extract-audio':
      return `Extract audio: ${attrOf(action, 'match', 'name') || '…'}`;
    case 'clear-timeline':
      return 'Clear timeline';
    case 'set-zoom':
      return `Zoom: ${describeValue(action)}`;
    case 'set-center':
      return `Center: ${attrOf(action, 'place', 'value') || '…'}`;
    case 'toggle-overlay':
      return `Overlay: ${attrOf(action, 'value') || 'toggle'}`;
    case 'clear-route':
      return 'Clear route';
    case 'reset-adjustments':
      return 'Reset adjustments';
    case 'rotate':
      return `Rotate: ${attrOf(action, 'angle') || describeValue(action)}°`;
    case 'flip':
      return `Flip: ${attrOf(action, 'axis') || 'horizontal'}`;
    case 'create-file': {
      const palette = attrOf(action, 'palette', 'theme');
      return `Create: ${attrOf(action, 'name') || attrOf(action, 'app') || 'file'}${palette ? ` (${palette})` : ''}`;
    }
    case 'rename-file':
      return `Rename: ${attrOf(action, 'name') || '…'}`;
    case 'delete-file':
      return `Delete: ${attrOf(action, 'match', 'name') || '…'}`;
    case 'duplicate-file':
      return `Duplicate: ${attrOf(action, 'match', 'name') || '…'}`;
    case 'pin-file':
      return `Pin: ${attrOf(action, 'match', 'name') || '…'}`;
    case 'add-task':
      return `Task: ${attrOf(action, 'title', 'text') || '…'}`;
    case 'complete-task':
      return `Done: ${attrOf(action, 'match', 'title') || '…'}`;
    case 'remove-task':
      return `Remove task: ${attrOf(action, 'match', 'title') || '…'}`;
    case 'add-event':
      return `Event: ${attrOf(action, 'title', 'text') || '…'}`;
    case 'remove-event':
      return `Remove event: ${attrOf(action, 'match', 'title') || '…'}`;
    case 'add-mail':
      return `Mail: ${attrOf(action, 'subject', 'to') || '…'}`;
    case 'set-setting':
      return `Setting: ${attrOf(action, 'key') || '?'} = ${attrOf(action, 'value') || '?'}`;
    case 'add-database':
      return `Database: ${attrOf(action, 'name', 'title') || '…'}`;
    case 'add-table':
      return `Table: ${attrOf(action, 'name', 'title') || attrOf(action, 'template') || '…'}`;
    case 'add-entry':
      return `Entry: ${attrOf(action, 'name', 'title', 'value') || '…'}`;
    case 'add-object':
      return `Model: + ${attrOf(action, 'kind', 'shape') || 'box'} ${attrOf(action, 'name') || ''}`.trim();
    case 'remove-object':
      return `Model: remove ${attrOf(action, 'match', 'name', 'id') || '…'}`;
    case 'set-object':
      return `Model: ${attrOf(action, 'match', 'name', 'id') || '…'} ${attrOf(action, 'property', 'key') || 'edit'}`;
    case 'clear-model':
      return 'Clear model';
    case 'combine-objects':
      return `Combine: ${attrOf(action, 'match', 'name') || '…'} + ${attrOf(action, 'with', 'target') || '…'}`;
    case 'split-object':
      return `Split: ${attrOf(action, 'match', 'name', 'id') || '…'}`;
    case 'mirror-object':
      return `Mirror: ${attrOf(action, 'match', 'name', 'id') || '…'}`;
    case 'round-object':
      return `Round: ${attrOf(action, 'match', 'name', 'id') || '…'}`;
    case 'bevel-object':
      return `Bevel: ${attrOf(action, 'match', 'name', 'id') || '…'}`;
    case 'loft-sketches':
      return 'Loft sketches';
    case 'loft-point':
      return `Loft to point: ${attrOf(action, 'x') ?? 0}, ${attrOf(action, 'y') ?? 0}, ${attrOf(action, 'z', 'height') ?? 40}`;
    case 'revolve-sketch':
      return `Revolve: ${attrOf(action, 'angle') || '360'}°`;
    case 'extrude-sketch': {
      const op = (attrOf(action, 'op', 'mode', 'operation') ?? 'new').toLowerCase();
      const size = attrOf(action, 'h', 'height') || '20';
      return `Extrude: ${size} mm${op === 'cut' ? ' (cut)' : op === 'join' ? ' (join)' : ''}`;
    }
    case 'add-sketch':
      return 'Add sketch';
    case 'set-sketch':
      return 'Set sketch';
    default:
      return action.type;
  }
}

/** Actions the current app understands, for the system prompt. */
export function appActionHelp(app: AppId): string[] | null {
  const title = '[[set-title name="New name"]] — rename the file.';
  const field =
    '[[set-field path="zoom" value="10"]] — set any stored field of this file, dotted paths allowed (e.g. pageSetup.format). Numbers and true/false are stored as numbers/booleans.';
  switch (app) {
    case 'text':
      return [
        `[[set-theme palette="Ink"]] — switch the palette. Palettes: ${getPalettes()
          .map((palette) => palette.name)
          .join(', ')}.`,
        '[[set-page-setup format="letter" orientation="landscape" margin="wide"]] — page format, orientation or margins.',
        '[[add-page]] — append an empty page. [[remove-page index="2"]] — remove a page (1-based).',
        '[[set-font value="Georgia"]] — default font of the document.',
        '[[remove-element id="..."]] / [[set-element id="..." property="fill" value="#ff0000"]] — delete or change one canvas element on a page. Use match="some text" instead of id. Properties: text, fill, fillAlpha, color, colorAlpha, accent, accentAlpha, stroke, borderColor, borderStyle (solid|dashed|dotted|none), borderAlpha, borderWidth, shadowColor, shadowAlpha, shadowRadius, strokeWidth, fontSize, x, y, w, h, radius, align, bold, italic, anim (none|fade|slide-up|slide-left|zoom), animDuration, rows (JSON array), colWidths (JSON array), rowHeights (JSON array). Table cell colours and per-cell text formatting use set-field with cellFills and cellRich.',
        '[[add-note text="..."]] — add a note block below the page content.',
        field,
        title,
      ];
    case 'canvas':
      return [
        `[[set-theme palette="Ink"]] — switch the palette. Palettes: ${getPalettes()
          .map((palette) => palette.name)
          .join(', ')}.`,
        '[[add-note text="..."]] — add a sticky note (optional x, y, w, h).',
        '[[add-shape shape="ellipse" fill="#E8DFD0" x="80" y="80" w="240" h="160" text="Label"]] — add a shape with a centered label; shape is rect, ellipse, triangle, diamond, star, ngon, drop, heart, speech, thought, lightning, moon, scroll, scrollHorizontal, flag, arrow, rightTriangle, parallelogram, trapezoid, cuboid, ellipsoid, cylinder, beveledRect, isoCuboid, gear, prism or nhedron (4 tetrahedron, 6 cube, 8 octahedron, 12 dodecahedron, 20 icosahedron). [[set-element id="..." property="text" value="Label"]] changes the label of a shape.',
        '[[remove-element id="..."]] / [[set-element id="..." property="fill" value="#ff0000"]] — delete or change one element. match="some text" works instead of id. Set property="minimizable" value="true" on a closed vector shape or shape element to make it minimizable, or property="cornerRadius" value="12" on a vector line to round its corners.',
        '[[add-scene name="Intro" x="0" y="0" w="1280" h="720"]] — add a presentation frame.',
        '[[clear-canvas]] — delete all elements and scenes.',
        field,
        title,
      ];
    case 'map':
      return [
        '[[set-route from="Berlin" to="Copenhagen"]] — geocode both places and draw the route. Optional profile="car", "bike" or "foot". Latitude,longitude also works: from="52.52,13.40".',
        '[[add-marker place="Berlin"]] — place the marker (coordinates work too).',
        '[[clear-map]] — remove marker, route and captured area.',
        '[[clear-route]] — remove only the route.',
        '[[set-layer layer="satellite"]] — layer is map, satellite, topo or bike.',
        '[[set-zoom value="9"]] — zoom level 2–19.',
        '[[set-center place="Berlin"]] — center the map (coordinates work too).',
        '[[toggle-overlay value="false"]] — OSM overlay on the satellite layer.',
        field,
        title,
      ];
    case 'vid':
      return [
        '[[add-track name="Voice"]] — add a timeline track.',
        '[[rename-track name="Music" match="Audio 1"]] / [[remove-track match="Audio 1"]] / [[mute-track match="Audio 1" value="true"]] — edit tracks.',
        '[[set-background value="#101010"]] — stage background.',
        '[[set-size width="1920" height="1080"]] — project size.',
        '[[set-clip match="clip name" property="volume" value="0.5"]] — property is volume, opacity, start, duration, inPoint, speed, fit (contain/cover), brightness, contrast, saturation, hue, fadeIn, fadeOut, x, y, scale, rotation, text, fontSize, color, background or sound. sound is a sound-library id such as hs-kick, techno-peak-kick, fc-kick, 808-core or piano.',
        '[[add-text text="Title" at="0" duration="3"]] — add a text clip; optional size, color, background and track.',
        '[[split-clip match="clip name" at="2.5"]] — split a clip at a timeline time in seconds.',
        '[[extract-audio match="clip name"]] — move the sound of a video clip onto its own audio clip.',
        '[[set-clip match="MIDI clip" property="effects.reverb.on" value="true"]] — MIDI effects: master, distortion, bitcrush, sidechain, chorus, flanger, reverb, delay, autotune, filter, compressor. Params include on, mix, drive, amount, rate, depth, size, time, feedback, speed, strength, cutoff, resonance, threshold, ratio, attack, release, gain.',
        '[[set-field path="previewMinimized" value="true"]] — collapse the clip preview to an audio-only bar that keeps play/pause and length.',
        '[[set-field path="bpm" value="128"]] — project tempo. Other fields: beatsPerBar and beatUnit (time signature), metronome and countIn (true/false), swing (0–0.6), key (C, D, …), scale (off, major, minor), loop.start, loop.end, loop.on.',
        '[[set-track match="Track 1" property="volume" value="0.8"]] — track property is name, volume (0–2), pan (-1–1), solo or mute.',
        '[[quantize-clip match="MIDI clip" grid="0.125"]] — snap the notes of a MIDI clip to the grid in seconds.',
        '[[insert-chord match="MIDI clip" root="C" type="major" at="0"]] — add a major or minor triad; optional duration in seconds.',
        '[[toggle-favorite kind="kit" name="Hardstyle Kits"]] — pin or unpin a sound kit (kind="kit") or a MIDI effect (kind="effect", name="reverb"). Favorites appear first in the pickers.',
        '[[remove-clip match="clip name"]] — delete a clip.',
        '[[clear-timeline]] — remove all clips.',
        field,
        title,
      ];
    case 'pics':
      return [
        '[[set-adjustment name="brightness" value="1.2"]] — name is brightness, contrast, saturation, blur, grayscale, sepia, red, blue, yellow, temp or tint.',
        '[[reset-adjustments]] — back to neutral colors.',
        '[[rotate angle="90"]] — rotate by 90, 180 or 270.',
        '[[flip axis="horizontal"]] — flip horizontally, vertically or both.',
        field,
        title,
      ];
    case 'form':
      return [
        '[[add-object kind="box" w="40" d="40" h="20" x="0" y="0" z="10" name="Base"]] — kind is box, cylinder, sphere or cone. Sizes and positions in millimetres.',
        '[[remove-object match="Box 1"]] — delete a form part. match may be its name or id.',
        '[[set-object match="Box 1" property="w" value="60"]] — change x, y, z, w, d, h, rx, ry, rz, name, color or bevel. Use bevelmode="round" or "bevel" with bevel.',
        '[[clear-model]] — remove every form part and sketch.',
        '[[combine-objects match="Base" with="Riser"]] — boolean union of two form parts.',
        '[[split-object match="Base"]] — cut a body with the active construction plane (sketchPlane/sketchOffset fields).',
        '[[mirror-object match="Base"]] — add a mirrored copy across the active construction plane.',
        '[[round-object match="Box 1" radius="3"]] / [[bevel-object match="Box 1" radius="2"]] — round or chamfer the edges.',
        '[[loft-sketches]] — loft between the last two saved sketches.',
        '[[loft-point z="40"]] — loft the current sketch to one point (a cone). Optional: x, y, name, color.',
        '[[revolve-sketch axis="v" angle="360"]] — revolve the current sketch around its u or v axis.',
        '[[set-sketch name="Sketch 1" hidden="true"]] — hide a sketch, and with it its points, lines and shapes. hidden="false" shows it again. Without a name every sketch changes.',
        '[[add-sketch sides="5" radius="20"]] — put a regular polygon in the current sketch (sides 3–64, radius in millimetres). points="x,y; x,y; …" works too.',
        '[[extrude-sketch h="20"]] — extrude the current (or last saved) sketch into a body. Optional: name, centered="true", color, op="new|join|cut" and target="name or id" for join/cut.',
        'A hollow part is two steps: an outer polygon with [[extrude-sketch h="20" name="Prism"]], then an inner polygon with [[extrude-sketch h="20" op="cut" target="Prism"]].',
        field,
        title,
      ];
    case 'code':
      return [title];
    case 'files':
    case 'yuga':
    case 'settings':
    case 'terminal':
      return workspaceActionHelp();
    default:
      return null;
  }
}

/** Workspace-wide actions: files, tasks, calendar, mail and settings. */
export function workspaceActionHelp(compact = false, additiveOnly = false): string[] {
  /* Without file context the model cannot see what already exists, so actions
     that rename, delete or complete an item only invite invented targets. */
  const palettes = getPalettes()
    .map((palette) => palette.name)
    .join(', ');
  if (additiveOnly) {
    return [
      `[[create-file app="canvas" name="Notes" palette="Signal"]] — create a file. app is dox, canvas, trax, map, form, pix or code. dox and canvas accept palette: ${palettes}.`,
      '[[add-task title="Call Mira"]] — add a Yuga task.',
      '[[add-event title="Dentist" date="YYYY-MM-DD"]] — add a Yuga calendar event (date defaults to today).',
      '[[add-mail to="mira@example.com" subject="Hi" body="..."]] — save a mail draft.',
      '[[set-setting key="theme" value="light"]] — change a setting.',
      '[[add-database name="Rezepte"]] — create a database.',
      '[[add-table database="Rezepte" name="Kochbuch" template="cookbook"]] — add a table to a database; template is tags, contacts, dictionary, priorities, cookbook or none.',
      '[[add-entry table="Kochbuch" name="Pasta" values="Portionen=2"]] — add an entry to a table.',
    ];
  }
  if (compact) {
    return [
      `Workspace (optional): [[create-file app="dox|canvas|trax|map|form|pix|code" name="..." palette="..."]] — dox and canvas accept palette: ${palettes}.`,
      '[[rename-file match="..." name="..."]] [[delete-file match="..."]] [[pin-file match="..."]]',
      '[[add-task title="..."]] [[add-event title="..." date="YYYY-MM-DD"]]',
      '[[add-mail to="..." subject="..." body="..."]] [[set-setting key="theme" value="light"]]',
      'Databases: [[add-database name="..."]] [[add-table database="..." name="..." template="tags|contacts|dictionary|priorities|cookbook"]]',
      '[[add-entry table="..." name="..." icon="..." color="#4a7bd0" values="Field=Value;Field=Value"]]',
    ];
  }
  return [
    `[[create-file app="canvas" name="Notes" palette="Signal"]] — app is dox, canvas, trax, map, form, pix or code. dox and canvas accept palette: ${palettes}.`,
    '[[rename-file match="Notes" name="New name"]] — rename a workspace file by name/id.',
    '[[duplicate-file match="Notes"]] — copy a file.',
    '[[delete-file match="Notes"]] — delete a file.',
    '[[pin-file match="Notes"]] — pin or unpin a file in Files.',
    '[[add-task title="Call Mira"]] / [[complete-task match="Mira"]] / [[remove-task match="Mira"]] — Yuga tasks.',
    '[[add-event title="Dentist" date="2026-12-12"]] / [[remove-event match="Dentist"]] — Yuga calendar (date defaults to today).',
    '[[add-mail to="mira@example.com" subject="Hi" body="..."]] — save a mail draft in Yuga Mail.',
    '[[add-database name="Rezepte" icon="🍳" color="#c0507a"]] — create a database in the database app.',
    '[[add-table database="Rezepte" name="Kochbuch" template="cookbook"]] — add a table to the named database (first database when omitted); template is tags, contacts, dictionary, priorities or cookbook.',
    '[[add-entry table="Kochbuch" name="Pasta" icon="🍝" values="Portionen=2"]] — add an entry to the named table (the only table when omitted); values sets field values, semicolons separate them.',
    '[[set-setting key="theme" value="light"]] — theme, language, uiFont, displayFont, codeFont, monoFont, displayFontWeight, uiScale, undoLimit, pressureMin/Max/Curve, stylusOnlyOnIpad, navCollectSpeed/Altitude/Ascent/Times, osmHue/Saturation/Brightness/Contrast, mapStreetOpacity/mapLabelOpacity/mapBikeOpacity or snapRadiusX/snapRadiusY/snapCandidateRadius (use infinite for no candidate limit).',
  ];
}

/**
 * A compact description of the open file for the system prompt: current map
 * state and the ids of editable elements, so the model can reference them.
 */
export function fileChatSummary(file: WorkspaceFile): string[] {
  const data = (file.data ?? {}) as Record<string, unknown>;
  if (file.app === 'map') {
    const center = data.center as GeoPoint | undefined;
    const marker = data.marker as GeoPoint | undefined;
    const route = data.route as
      | { fromLabel?: string; toLabel?: string; from?: GeoPoint; to?: GeoPoint }
      | null
      | undefined;
    const coord = (point?: GeoPoint) =>
      point ? `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : 'none';
    return [
      `Map state: layer=${String(data.layer ?? 'map')}, zoom=${String(data.zoom ?? '?')}, center=${coord(center)}, marker=${coord(marker)}.`,
      route?.from && route?.to
        ? `Route: ${route.fromLabel ?? coord(route.from)} → ${route.toLabel ?? coord(route.to)}.`
        : 'Route: none.',
    ];
  }
  if (file.app === 'vid') {
    const tracks = Array.isArray(data.tracks) ? (data.tracks as Record<string, unknown>[]) : [];
    const clips = Array.isArray(data.clips) ? (data.clips as Record<string, unknown>[]) : [];
    return [
      `Timeline state: ${String(data.width)}×${String(data.height)}, background ${String(data.background)}.`,
      tracks.length
        ? `Tracks: ${tracks.map((track) => `${String(track.name)}${track.muted ? ' (muted)' : ''}`).join(', ')}.`
        : 'Tracks: none.',
      clips.length
        ? `Clips: ${clips
            .map((clip) => `${String(clip.name)} @${String(clip.start)}s (${String(clip.duration)}s)`)
            .slice(0, 16)
            .join(', ')}.`
        : 'Clips: none.',
    ];
  }
  if (file.app === 'form') {
    const objects = Array.isArray(data.objects)
      ? (data.objects as Record<string, unknown>[])
      : [];
    const sketches = Array.isArray(data.sketches)
      ? (data.sketches as Record<string, unknown>[])
      : [];
    const lines = [
      `Model state: ${objects.length} form part(s), plane=${String(data.sketchPlane ?? 'xy')} at ${String(data.sketchOffset ?? 0)} mm.`,
    ];
    if (objects.length) {
      lines.push('Form parts (use these exact ids in actions):');
      for (const object of objects.slice(0, 24)) {
        lines.push(
          `- id="${String(object.id)}" name="${String(object.name ?? '')}" kind=${String(object.kind)} at x=${Math.round(Number(object.x) || 0)} y=${Math.round(Number(object.y) || 0)} z=${Math.round(Number(object.z) || 0)} size ${Math.round(Number(object.w) || 0)}×${Math.round(Number(object.d) || 0)}×${Math.round(Number(object.h) || 0)}${object.bevel ? ` bevel=${String(object.bevel)}` : ''}`,
        );
      }
    } else {
      lines.push('Form parts: none.');
    }
    const sketch = data.sketch as { points?: unknown[] } | null | undefined;
    lines.push(
      sketch && Array.isArray(sketch.points) && sketch.points.length
        ? `Active sketch: ${sketch.points.length} points on plane ${String(data.sketchPlane ?? 'xy')}.`
        : 'Active sketch: none.',
    );
    lines.push(
      sketches.length
        ? `Saved sketches: ${sketches.length} (loft uses the last two).`
        : 'Saved sketches: none.',
    );
    return lines;
  }
  if (file.app === 'pics') {
    return [
      `Picture state: ${String(data.width)}×${String(data.height)}, rotate ${String(data.rotate)}°, flipX=${String(data.flipX)}, flipY=${String(data.flipY)}.`,
      'Adjustments: ' +
        ['brightness', 'contrast', 'saturation', 'blur', 'grayscale', 'sepia', 'red', 'blue', 'yellow', 'temp', 'tint']
          .map((key) => `${key}=${String(data[key] ?? 0)}`)
          .join(', ') +
        '.',
    ];
  }
  if (file.app === 'text' || file.app === 'canvas') {
    const elements = allElements(data);
    const lines = [
      `Document state: mode=${String(data.mode ?? 'page')}, palette=${String(data.palette ?? 'paper')}.`,
    ];
    if (!elements.length) {
      lines.push('Editable canvas elements: none.');
    } else {
      lines.push('Editable canvas elements (use these exact ids in actions):');
      for (const element of elements.slice(0, 24)) {
        lines.push(
          `- id="${String(element.id)}" type=${String(element.type)}${element.type === 'widget' ? ':' + String(element.widget) : ''} label="${elementLabel(element).slice(0, 28)}"`,
        );
      }
      if (elements.length > 24) {
        lines.push(
          `${elements.length - 24} more elements exist but are not listed; do not guess their ids.`,
        );
      }
    }
    return lines;
  }
  return [];
}

function broadcast(update: FileUpdate) {
  window.dispatchEvent(new CustomEvent(FILE_UPDATED_EVENT, { detail: update }));
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(update);
    channel.close();
  } catch {
    /* older browsers keep the same-document event */
  }
}

async function patchData(fileId: string, patch: (data: Record<string, unknown>) => Record<string, unknown>) {
  const file = await getFile(fileId);
  if (!file) return null;
  const data = patch((file.data ?? {}) as Record<string, unknown>);
  await putFile({ ...file, data });
  broadcast({ id: file.id, data });
  return file.id;
}

/* ------------------------------------------------------------------ *
 * Dox / canvas elements
 * ------------------------------------------------------------------ */

type AnyRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is AnyRecord =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function elementLabel(element: AnyRecord): string {
  if (element.type === 'widget') {
    const kind = String(element.widget ?? 'widget');
    const title = typeof element.title === 'string' ? element.title.trim() : '';
    const text = typeof element.text === 'string' ? element.text.trim() : '';
    return `${kind} ${title || text}`.trim().slice(0, 42);
  }
  if (typeof element.text === 'string' && element.text.trim()) {
    return element.text.trim().replace(/\s+/g, ' ').slice(0, 42);
  }
  if (element.type === 'table' && Array.isArray(element.rows)) {
    const text = (element.rows as unknown[][])
      .flat()
      .filter((cell) => typeof cell === 'string')
      .join(' ')
      .trim();
    return text ? text.slice(0, 42) : 'Table';
  }
  if (typeof element.code === 'string' && element.code.trim()) {
    return element.code.trim().split('\n')[0]?.slice(0, 42) || 'Code';
  }
  if (typeof element.title === 'string' && element.title.trim()) {
    return element.title.trim().slice(0, 42);
  }
  return String(element.type ?? 'Element');
}

/** Every canvas element of a document, including ones inside text pages. */
function allElements(data: AnyRecord): AnyRecord[] {
  const found: AnyRecord[] = [];
  if (Array.isArray(data.elements)) {
    found.push(...(data.elements as AnyRecord[]).filter(isRecord));
  }
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isRecord(node)) return;
    if (node.type === 'canvasBlock' && isRecord(node.attrs) && Array.isArray(node.attrs.elements)) {
      found.push(...(node.attrs.elements as AnyRecord[]).filter(isRecord));
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  if (isRecord(data.page)) walk(data.page);
  if (Array.isArray(data.pages)) walk(data.pages);
  return found;
}

/** Rebuilds the data with every element list passed through `fn`. */
function patchElements(data: AnyRecord, fn: (elements: AnyRecord[]) => AnyRecord[]): AnyRecord {
  let next = data;
  if (Array.isArray(data.elements)) {
    next = { ...next, elements: fn((data.elements as AnyRecord[]).filter(isRecord)) };
  }
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk).filter((item) => item !== null);
    if (!isRecord(node)) return node;
    let out: AnyRecord = node;
    if (node.type === 'canvasBlock' && isRecord(node.attrs) && Array.isArray(node.attrs.elements)) {
      const elements = fn((node.attrs.elements as AnyRecord[]).filter(isRecord));
      /* Deleting the last element removes the canvas area itself. */
      if (!elements.length) return null;
      out = { ...out, attrs: { ...node.attrs, elements } };
    }
    if (Array.isArray(out.content)) {
      out = {
        ...out,
        content: (out.content as unknown[]).map(walk).filter((item) => item !== null),
      };
    }
    return out;
  };
  if (isRecord(data.page)) next = { ...next, page: walk(data.page) };
  if (Array.isArray(data.pages)) next = { ...next, pages: data.pages.map(walk) };
  return next;
}

/**
 * Finds the element an action points at. Small models often guess an id from
 * the element's title (`video1` instead of `w_kx9…`), so a missing id falls
 * back to the label, the widget kind and finally the element type.
 */
function targetElement(elements: AnyRecord[], action: AiAction): AnyRecord | null {
  const id = attrOf(action, 'id');
  const match = attrOf(action, 'match', 'text', 'value') ?? (id ? undefined : actionValue(action));
  const needles = [id, match]
    .map((value) => value?.trim().toLowerCase())
    .filter((value): value is string => !!value);
  for (const needle of needles) {
    const exact = elements.find((element) => String(element.id).toLowerCase() === needle);
    if (exact) return exact;
  }
  for (const needle of needles) {
    const byLabel = elements.find((element) =>
      elementLabel(element).toLowerCase().includes(needle),
    );
    if (byLabel) return byLabel;
    const byKind = elements.find((element) =>
      elementMatchesKind(element, needle),
    );
    if (byKind) return byKind;
  }
  /* `video1` names no element, but it does name the kind. Accept that only
     when a single element of that kind exists, so nothing wrong is removed. */
  const tokens = new Set<string>();
  for (const needle of needles) {
    for (const token of needle.split(/[^a-z0-9äöüß]+/).filter(Boolean)) {
      tokens.add(token);
      const bare = token.replace(/\d+$/, '');
      if (bare) tokens.add(bare);
    }
  }
  for (const token of tokens) {
    if (token.length < 3) continue;
    const candidates = elements.filter(
      (element) =>
        elementMatchesKind(element, token) ||
        elementLabel(element).toLowerCase().includes(token),
    );
    if (candidates.length === 1) return candidates[0];
  }
  return null;
}

function elementMatchesKind(element: AnyRecord, kind: string): boolean {
  return (
    String(element.type ?? '').toLowerCase() === kind ||
    String(element.widget ?? '').toLowerCase() === kind
  );
}

const TEXT_PROPS = new Set([
  'text',
  'fill',
  'color',
  'stroke',
  'borderColor',
  'borderStyle',
  'shadowColor',
  'fontFamily',
  'align',
  'language',
  'title',
  'code',
  'anim',
]);
const NUMBER_PROPS = new Set([
  'x',
  'y',
  'w',
  'h',
  'fontSize',
  'strokeWidth',
  'radius',
  'cornerRadius',
  'padding',
  'sides',
  'alpha',
  'fillAlpha',
  'colorAlpha',
  'accentAlpha',
  'borderAlpha',
  'borderWidth',
  'shadowAlpha',
  'shadowRadius',
  'size',
  'animDuration',
  'rotation',
  'arrowRatio',
  'moonPhase',
]);
const BOOL_PROPS = new Set([
  'bold',
  'italic',
  'border',
  'dashed',
  'startArrow',
  'endArrow',
  'closed',
  'minimizable',
  'collapsed',
  'flipX',
  'flipY',
]);

function applyProperty(element: AnyRecord, property: string, raw: string): AnyRecord {
  if (TEXT_PROPS.has(property)) return { ...element, [property]: raw };
  if (NUMBER_PROPS.has(property)) {
    const amount = Number(raw.replace(',', '.'));
    if (!Number.isFinite(amount)) return element;
    return { ...element, [property]: amount };
  }
  if (BOOL_PROPS.has(property)) {
    const on = ['true', 'yes', 'on', '1'].includes(raw.toLowerCase());
    return { ...element, [property]: on };
  }
  return element;
}

const FILE_APPS: Record<string, AppId> = {
  dox: 'text',
  text: 'text',
  doc: 'text',
  canvas: 'canvas',
  trax: 'vid',
  vid: 'vid',
  map: 'map',
  form: 'form',
  '3d': 'form',
  cad: 'form',
  pix: 'pics',
  pics: 'pics',
  code: 'code',
};

async function findWorkspaceFile(match?: string): Promise<WorkspaceFile | null> {
  if (!match) return null;
  const wanted = match.trim().toLowerCase();
  if (!wanted) return null;
  const files = await listFiles();
  return (
    files.find((file) => file.id.toLowerCase() === wanted) ??
    files.find((file) => file.name.toLowerCase() === wanted) ??
    files.find((file) => file.name.toLowerCase().includes(wanted)) ??
    null
  );
}

function coerceValue(raw: string): unknown {
  const value = raw.trim();
  if (!value) return '';
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true';
  if (/^-?\d+(?:[.,]\d+)?$/.test(value)) return Number(value.replace(',', '.'));
  if (/^(null|none)$/i.test(value)) return null;
  if (/^[\[{]/.test(value)) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function setPath(data: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const keys = path.split('.').map((key) => key.trim()).filter(Boolean);
  if (!keys.length) return data;
  if (keys.some((key) => ['__proto__', 'prototype', 'constructor'].includes(key))) return data;
  const next: Record<string, unknown> = { ...data };
  let cursor = next;
  for (let index = 0; index < keys.length - 1; index += 1) {
    const key = keys[index];
    const child = cursor[key];
    cursor[key] = child && typeof child === 'object' && !Array.isArray(child) ? { ...child } : {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[keys[keys.length - 1]] = value;
  return next;
}

const SETTING_KEYS = new Set([
  'theme',
  'language',
  'uiFont',
  'displayFont',
  'codeFont',
  'monoFont',
  'displayFontWeight',
  'uiScale',
  'undoLimit',
  'pressureMin',
  'pressureMax',
  'pressureCurve',
  'stylusOnlyOnIpad',
  'navCollectSpeed',
  'navCollectAltitude',
  'navCollectAscent',
  'navCollectTimes',
  'osmHue',
  'osmSaturation',
  'osmBrightness',
  'osmContrast',
  'mapStreetOpacity',
  'mapLabelOpacity',
  'mapBikeOpacity',
  'snapRadiusX',
  'snapRadiusY',
  'snapCandidateRadius',
]);

/** File-system, task, calendar, mail and settings actions (no context file). */
async function applyWorkspaceAction(action: AiAction): Promise<string | null> {
  if (action.type === 'create-file') {
    const appKey = (attrOf(action, 'app') ?? 'dox').toLowerCase();
    const app = FILE_APPS[appKey];
    if (!app) return null;
    const name = attrOf(action, 'name') ?? undefined;
    const wantedPalette = attrOf(action, 'palette', 'theme', 'colorscheme');
    const palette = wantedPalette
      ? getPalettes().find(
          (item) =>
            item.id.toLowerCase() === wantedPalette.toLowerCase() ||
            item.name.toLowerCase() === wantedPalette.toLowerCase(),
        )
      : undefined;
    const file =
      app === 'text'
        ? await createDocFile('page', name, palette?.id)
        : app === 'canvas'
          ? await createDocFile('canvas', name, palette?.id)
          : app === 'vid'
              ? await createVidFile(name)
              : app === 'map'
                ? await createMapFile(name)
                : app === 'form'
                  ? await createFormFile(name)
                  : app === 'pics'
                  ? await createPicsFile(name)
                  : app === 'code'
                    ? await createCodeFile(name)
                    : null;
    return file ? file.name : null;
  }

  if (action.type === 'rename-file') {
    const target = await findWorkspaceFile(attrOf(action, 'match', 'name'));
    const name = attrOf(action, 'name')?.slice(0, 80);
    if (!target || !name) return null;
    await renameFile(target.id, name);
    return name;
  }

  if (action.type === 'duplicate-file') {
    const target = await findWorkspaceFile(attrOf(action, 'match', 'name'));
    if (!target) return null;
    const copy = await createFile({
      app: target.app,
      name: attrOf(action, 'value') || `${target.name} Kopie`,
      kind: target.kind,
      data: target.data,
      meta: target.meta,
    });
    return copy.name;
  }

  if (action.type === 'delete-file') {
    const target = await findWorkspaceFile(attrOf(action, 'match', 'name'));
    if (!target) return null;
    await deleteFile(target.id);
    return target.name;
  }

  if (action.type === 'pin-file') {
    const target = await findWorkspaceFile(attrOf(action, 'match', 'name'));
    if (!target) return null;
    const pins = await getPref<string[]>(PINS_KEY, []);
    const has = pins.includes(target.id);
    await setPref(PINS_KEY, has ? pins.filter((id) => id !== target.id) : [...pins, target.id]);
    return target.name;
  }

  if (action.type === 'add-task') {
    const title = (attrOf(action, 'title', 'text', 'value') ?? '').trim();
    if (!title) return null;
    await migrateYugaRecords();
    await createTask(title);
    return title;
  }

  if (action.type === 'complete-task' || action.type === 'remove-task') {
    const match = (attrOf(action, 'match', 'title', 'value') ?? '').trim().toLowerCase();
    if (!match) return null;
    await migrateYugaRecords();
    const files = await loadTaskFiles();
    const target = files.find((file) => file.name.toLowerCase().includes(match));
    if (!target) return null;
    if (action.type === 'remove-task') await trashTask(target.id);
    else await saveTask({ ...taskFromFile(target), done: true });
    return target.name;
  }

  if (action.type === 'add-event') {
    const title = (attrOf(action, 'title', 'text', 'value') ?? '').trim();
    if (!title) return null;
    const date = attrOf(action, 'date') ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    await migrateYugaRecords();
    const calendars = await ensureCalendarFolders();
    await createAppointment({
      id: uid('event_'),
      date,
      title,
      calendarId: calendars[0]?.id,
      start: attrOf(action, 'start') ?? undefined,
      duration: Number(attrOf(action, 'duration')) || undefined,
    });
    return `${title} (${date})`;
  }

  if (action.type === 'remove-event') {
    const match = (attrOf(action, 'match', 'title', 'value') ?? '').trim().toLowerCase();
    if (!match) return null;
    await migrateYugaRecords();
    const target = (await loadAppointmentFiles()).find((file) =>
      file.name.toLowerCase().includes(match),
    );
    if (!target) return null;
    await trashAppointment(target.id);
    return target.name;
  }

  if (action.type === 'add-mail') {
    const mailbox =
      (await getPref<Mailbox | null>(MAILBOX_KEY, null)) ?? seedMailbox();
    const to = (attrOf(action, 'to') ?? '').trim();
    const subject = (attrOf(action, 'subject') ?? '').trim() || 'Ohne Betreff';
    if (!to) return null;
    const message: MailMessage = {
      id: uid('mail_'),
      folder: 'drafts',
      from: mailbox.account,
      to: [to],
      cc: [],
      subject,
      body: attrOf(action, 'body') ?? '',
      date: Date.now(),
      read: true,
      starred: false,
    };
    await setPref(MAILBOX_KEY, { ...mailbox, messages: [message, ...mailbox.messages] });
    return subject;
  }

  if (action.type === 'add-database') {
    const name = (attrOf(action, 'name', 'title', 'value') ?? '').trim();
    if (!name) return null;
    const database = await createDatabase(name, attrOf(action, 'icon'), attrOf(action, 'color'));
    return database.name;
  }

  if (action.type === 'add-table') {
    const databases = await loadDatabases();
    const database = matchDatabase(databases, attrOf(action, 'database', 'db'));
    if (!database) return null;
    const template = templateById(attrOf(action, 'template')?.toLowerCase());
    const name = attrOf(action, 'name', 'title', 'value') ?? template?.name ?? '';
    if (!name.trim()) return null;
    const result = createTable(databases, database.id, name, template);
    await saveDatabases(result.databases);
    return `${result.table.name} → ${database.name}`;
  }

  if (action.type === 'add-entry') {
    const databases = await loadDatabases();
    const table = matchTable(databases, attrOf(action, 'table'));
    const name = (attrOf(action, 'name', 'title', 'text', 'value') ?? '').trim();
    if (!table || !name) return null;
    let next = addEntry(databases, table.id, name);
    const added = findTable(next, table.id)?.table.entries ?? [];
    const entry = added[added.length - 1];
    if (!entry) return null;
    const patch: Partial<DbEntry> = {};
    const icon = attrOf(action, 'icon');
    const color = attrOf(action, 'color');
    if (icon) patch.icon = icon;
    if (color) patch.color = color;
    const values = parseFieldPairs(attrOf(action, 'values', 'fields'));
    if (Object.keys(values).length) patch.values = { ...entry.values, ...values };
    if (Object.keys(patch).length) next = patchEntry(next, table.id, entry.id, patch);
    await saveDatabases(next);
    return `${entry.name} → ${table.name}`;
  }

  if (action.type === 'set-setting') {
    const key = attrOf(action, 'key');
    const raw = attrOf(action, 'value');
    if (!key || raw === undefined || !SETTING_KEYS.has(key)) return null;
    const parsed =
      key === 'snapCandidateRadius' && /^(infinite|inf|∞)$/i.test(raw)
        ? -1
        : coerceValue(raw);
    const patch: Record<string, unknown> = { [key]: parsed === null ? raw : parsed };
    updateSettings(patch as never);
    return `${key} = ${raw}`;
  }

  return null;
}

function matchDatabase(
  databases: YugaDatabase[],
  needle?: string,
): YugaDatabase | undefined {
  const key = (needle ?? '').trim().toLowerCase();
  if (!key) return databases[0];
  return (
    databases.find((database) => database.id === key) ??
    databases.find((database) => database.name.toLowerCase() === key) ??
    databases.find((database) => database.name.toLowerCase().includes(key))
  );
}

/** A table by id or name; without a needle the only table is used. */
function matchTable(databases: YugaDatabase[], needle?: string) {
  const key = (needle ?? '').trim().toLowerCase();
  const tables = databases.flatMap((database) => database.tables);
  if (!key) return tables.length === 1 ? tables[0] : undefined;
  return (
    tables.find((table) => table.id === key) ??
    tables.find((table) => table.name.toLowerCase() === key) ??
    tables.find((table) => table.name.toLowerCase().includes(key))
  );
}

/** "Portionen=2; Zutaten=Nudeln" → field values. */
function parseFieldPairs(raw?: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const part of (raw ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) values[name] = value;
  }
  return values;
}

function parsePoint(raw?: string): GeoPoint | null {
  if (!raw) return null;
  const pair = raw.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (pair) {
    const lat = Number(pair[1].replace(',', '.'));
    const lon = Number(pair[2].replace(',', '.'));
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Form / 3D models
 * ------------------------------------------------------------------ */

const FORM_KINDS: Record<string, 'box' | 'cylinder' | 'sphere' | 'cone'> = {
  box: 'box',
  cube: 'box',
  quader: 'box',
  würfel: 'box',
  wuerfel: 'box',
  cylinder: 'cylinder',
  zylinder: 'cylinder',
  sphere: 'sphere',
  kugel: 'sphere',
  ball: 'sphere',
  cone: 'cone',
  kegel: 'cone',
};

function formNumber(action: AiAction, ...names: string[]): number | undefined {
  const raw = attrOf(action, ...names);
  if (raw === undefined) return undefined;
  const value = Number(raw.replace(',', '.'));
  return Number.isFinite(value) ? value : undefined;
}

function asFormDoc(data: unknown): FormDoc {
  const raw = (data ?? {}) as Partial<FormDoc>;
  return {
    ...createFormDoc(),
    ...raw,
    sketch: raw.sketch ?? null,
    sketches: raw.sketches ?? [],
  } as FormDoc;
}

function formTarget(objects: FormObject[], action: AiAction): FormObject | null {
  const needle = (attrOf(action, 'id', 'object', 'match', 'name', 'value') ?? '').toLowerCase();
  if (!needle) return null;
  return (
    objects.find((object) => object.id.toLowerCase() === needle) ??
    objects.find((object) => object.name.toLowerCase() === needle) ??
    objects.find((object) => object.name.toLowerCase().includes(needle)) ??
    null
  );
}

/** Regular polygon profile, e.g. a pentagon for a prism. */
function polygonPoints(sides: number, radius: number): FormSketch['points'] {
  const count = Math.max(3, Math.min(64, Math.round(sides)));
  const r = Math.max(1, radius);
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    return {
      x: Math.round(Math.cos(angle) * r * 100) / 100,
      y: Math.round(Math.sin(angle) * r * 100) / 100,
    };
  });
}

function parseSketchPoints(raw: string): FormSketch['points'] {
  const points: FormSketch['points'] = [];
  for (const pair of raw.split(/[;|]/)) {
    const numbers = pair.match(/-?\d+(?:[.,]\d+)?/g);
    if (!numbers || numbers.length < 2) continue;
    points.push({ x: Number(numbers[0].replace(',', '.')), y: Number(numbers[1].replace(',', '.')) });
  }
  return points;
}

/** Form-specific actions; returns undefined when the action is not one of ours. */
async function applyFormAction(
  file: WorkspaceFile,
  action: AiAction,
): Promise<string | null | undefined> {
  const handled = [
    'add-object',
    'remove-object',
    'set-object',
    'clear-model',
    'combine-objects',
    'split-object',
    'mirror-object',
    'round-object',
    'bevel-object',
    'loft-sketches',
    'loft-point',
    'revolve-sketch',
    'extrude-sketch',
    'add-sketch',
    'set-sketch',
  ];
  if (!handled.includes(action.type)) return undefined;

  let note: string | null = null;
  const done = await patchData(file.id, (data) => {
    const doc = asFormDoc(data);
    const plane = doc.sketchPlane ?? 'xy';
    const offset = doc.sketchOffset ?? 0;

    if (action.type === 'add-object') {
      const requested = (attrOf(action, 'kind', 'shape', 'type') ?? 'box').toLowerCase();
      const kind = FORM_KINDS[requested] ?? 'box';
      const object = createObject(kind, doc.objects.length + 1);
      const name = attrOf(action, 'name');
      if (name) object.name = name;
      object.w = Math.max(1, formNumber(action, 'w', 'width', 'breite') ?? object.w);
      object.d = Math.max(1, formNumber(action, 'd', 'depth', 'tiefe') ?? object.d);
      object.h = Math.max(1, formNumber(action, 'h', 'height', 'höhe', 'hoehe') ?? object.h);
      object.x = formNumber(action, 'x') ?? object.x;
      object.y = formNumber(action, 'y') ?? object.y;
      object.z = formNumber(action, 'z') ?? object.z;
      const color = attrOf(action, 'color', 'colour', 'fill');
      if (color) object.color = color;
      note = object.name;
      return { ...doc, objects: [...doc.objects, object] };
    }

    if (action.type === 'clear-model') {
      note = 'model';
      return { ...doc, objects: [], sketch: null, sketches: [], workFrame: null };
    }

    if (action.type === 'add-sketch') {
      const raw = attrOf(action, 'points', 'profile', 'value');
      let points = raw ? parseSketchPoints(raw) : [];
      /* `sides` draws a regular polygon, so a pentagon needs no coordinates. */
      if (points.length < 3) {
        const sides = formNumber(action, 'sides', 'edges', 'count');
        if (sides && sides >= 3) {
          points = polygonPoints(sides, formNumber(action, 'radius', 'r', 'size') ?? 20);
        }
      }
      if (points.length < 3) return data;
      const sketch: FormSketch = { points, plane, offset };
      note = `${points.length}`;
      return { ...doc, sketch, sketches: [...(doc.sketches ?? []), sketch].slice(-12) };
    }

    if (action.type === 'set-sketch') {
      const groups = doc.sketchGroups ?? [];
      if (!groups.length) return data;
      const wanted = attrOf(action, 'name', 'sketch')?.toLowerCase();
      const flag = attrOf(action, 'hidden', 'hide', 'visible');
      if (flag === undefined) return data;
      const hidden = /^(true|1|yes|hide|hidden|off)$/i.test(flag);
      const targets = wanted
        ? groups.filter((group) => group.name.toLowerCase() === wanted)
        : groups;
      if (!targets.length) return data;
      note = targets.map((group) => group.name).join(', ');
      return {
        ...doc,
        sketchGroups: groups.map((group) =>
          targets.some((target) => target.id === group.id) ? { ...group, hidden } : group,
        ),
      };
    }

    if (action.type === 'loft-sketches') {
      const sketches = doc.sketches ?? [];
      if (sketches.length < 2) return data;
      const body = loftSketches(sketches[sketches.length - 2], sketches[sketches.length - 1], {
        name: attrOf(action, 'name') ?? `Loft ${doc.objects.length + 1}`,
        color: '#8B9DFF',
      });
      if (!body) return data;
      note = body.name;
      return { ...doc, objects: [...doc.objects, body] };
    }

    /* A cone: loft the sketch to one point in space. */
    if (action.type === 'loft-point') {
      const saved = doc.sketches ?? [];
      const sketch = doc.sketch ?? saved[saved.length - 1] ?? null;
      if (!sketch || sketch.points.length < 3) return data;
      const apex: FormSketch = {
        points: [{ x: 0, y: 0 }],
        plane: 'xy',
        offset: 0,
        frame: {
          origin: {
            x: formNumber(action, 'x') ?? 0,
            y: formNumber(action, 'y') ?? 0,
            z: formNumber(action, 'z', 'height') ?? 40,
          },
          u: { x: 1, y: 0, z: 0 },
          v: { x: 0, y: 1, z: 0 },
          n: { x: 0, y: 0, z: 1 },
        },
      };
      const body = loftToPoint(sketch, apex, {
        name: attrOf(action, 'name') ?? `Cone ${doc.objects.length + 1}`,
        color: attrOf(action, 'color') ?? '#8B9DFF',
      });
      if (!body) return data;
      note = body.name;
      return { ...doc, objects: [...doc.objects, body] };
    }

    if (action.type === 'revolve-sketch') {
      const saved = doc.sketches ?? [];
      const sketch = doc.sketch ?? saved[saved.length - 1] ?? null;
      if (!sketch || sketch.points.length < 3) return data;
      const axis = (attrOf(action, 'axis') ?? 'v').toLowerCase() === 'u' ? 'u' : 'v';
      const angle = formNumber(action, 'angle', 'degrees', 'winkel') ?? 360;
      const body = revolveSketch(sketch, axis, angle, {
        name: attrOf(action, 'name') ?? `Rotation ${doc.objects.length + 1}`,
        color: '#8B9DFF',
      });
      if (!body) return data;
      note = body.name;
      return { ...doc, objects: [...doc.objects, body], sketch: null };
    }

    if (action.type === 'extrude-sketch') {
      /* Extrude the current sketch, or the last saved one, like the
         "Extrudieren" tool in the Form app. */
      const saved = doc.sketches ?? [];
      const sketch = doc.sketch ?? saved[saved.length - 1] ?? null;
      if (!sketch || sketch.points.length < 3) return data;
      const source = createSketchObject(sketch, doc.objects.length + 1);
      const object: FormObject = {
        ...source,
        kind: 'extrude',
        closed: true,
        h: Math.max(0.5, formNumber(action, 'h', 'height', 'höhe', 'hoehe') ?? 20),
        centered:
          (attrOf(action, 'centered', 'symmetric') ?? '').toLowerCase() === 'true',
        name: attrOf(action, 'name') ?? `Extrusion ${doc.objects.length + 1}`,
      };
      const color = attrOf(action, 'color', 'colour', 'fill');
      if (color) object.color = color;
      const op = (attrOf(action, 'op', 'mode', 'operation') ?? 'new').toLowerCase();
      if (op === 'cut' || op === 'join') {
        /* A hole needs a target body; the newest body is the default. */
        const needle = (
          attrOf(action, 'target', 'into', 'on') ?? ''
        ).toLowerCase();
        const bodies = doc.objects.filter((item) => item.kind !== 'sketch');
        const target =
          (needle
            ? bodies.find((item) => item.id.toLowerCase() === needle) ??
              bodies.find((item) => item.name.toLowerCase() === needle) ??
              bodies.find((item) => item.name.toLowerCase().includes(needle))
            : undefined) ?? bodies[bodies.length - 1];
        if (target) {
          object.op = op;
          object.target = target.id;
        }
      }
      note = object.name;
      return { ...doc, objects: [...doc.objects, object], sketch: null };
    }

    const target = formTarget(doc.objects, action);
    if (!target) return data;
    const rest = doc.objects.filter((object) => object.id !== target.id);

    if (action.type === 'remove-object') {
      note = target.name;
      return { ...doc, objects: rest };
    }

    if (action.type === 'set-object') {
      const next: FormObject = { ...target };
      const name = attrOf(action, 'name');
      if (name) next.name = name;
      const color = attrOf(action, 'color', 'colour', 'fill');
      if (color) next.color = color;
      for (const key of ['x', 'y', 'z', 'w', 'd', 'h', 'rx', 'ry', 'rz', 'bevel'] as const) {
        const value = formNumber(action, key);
        if (value !== undefined) next[key] = value;
      }
      const property = attrOf(action, 'property', 'key');
      const raw = attrOf(action, 'value');
      if (property && raw !== undefined) {
        const numeric = ['x', 'y', 'z', 'w', 'd', 'h', 'rx', 'ry', 'rz', 'bevel'];
        if (numeric.includes(property)) {
          const parsed = Number(raw.replace(',', '.'));
          if (Number.isFinite(parsed)) (next as unknown as Record<string, number>)[property] = parsed;
        } else if (property === 'name') next.name = raw;
        else if (property === 'color' || property === 'colour') next.color = raw;
        else if (property === 'bevelmode' && (raw === 'round' || raw === 'bevel'))
          next.bevelMode = raw;
      }
      const mode = attrOf(action, 'bevelmode', 'mode');
      if (mode === 'round' || mode === 'bevel') next.bevelMode = mode;
      note = next.name;
      return {
        ...doc,
        objects: doc.objects.map((object) => (object.id === target.id ? next : object)),
      };
    }

    if (action.type === 'combine-objects') {
      const otherName = attrOf(action, 'with', 'target', 'second', 'match2');
      const other = otherName
        ? formTarget(rest, { type: action.type, attrs: { match: otherName } })
        : null;
      if (!other) return data;
      const merged = combineObjects([target, other], {
        name: attrOf(action, 'name') ?? `${target.name} + ${other.name}`,
        color: target.color,
      });
      if (!merged) return data;
      note = merged.name;
      return {
        ...doc,
        objects: [
          ...doc.objects.filter(
            (object) => object.id !== target.id && object.id !== other.id,
          ),
          merged,
        ],
      };
    }

    if (action.type === 'split-object') {
      const parts = splitObject(target, plane, offset, target.name);
      if (parts.length < 2) return data;
      note = parts.map((part) => part.name).join(', ');
      return {
        ...doc,
        objects: doc.objects.flatMap((object) =>
          object.id === target.id ? parts : [object],
        ),
      };
    }

    if (action.type === 'mirror-object') {
      const mirrored = mirrorObject(
        target,
        plane,
        offset,
        attrOf(action, 'name') ?? `${target.name} mirrored`,
      );
      if (!mirrored) return data;
      note = mirrored.name;
      return { ...doc, objects: [...doc.objects, mirrored] };
    }

    if (action.type === 'round-object' || action.type === 'bevel-object') {
      const radius = Math.max(0.2, formNumber(action, 'radius', 'value') ?? 3);
      note = `${target.name} ${radius} mm`;
      return {
        ...doc,
        objects: doc.objects.map((object) =>
          object.id === target.id
            ? {
                ...object,
                bevel: radius,
                bevelMode: action.type === 'round-object' ? 'round' : 'bevel',
              }
            : object,
        ),
      };
    }

    return data;
  });
  return done ? note : null;
}

const WORKSPACE_TYPES = new Set([
  'create-file',
  'rename-file',
  'duplicate-file',
  'delete-file',
  'pin-file',
  'add-task',
  'complete-task',
  'remove-task',
  'add-event',
  'remove-event',
  'add-mail',
  'set-setting',
  'add-database',
  'add-table',
  'add-entry',
]);

/** Applies one action; returns a short note for the toast, or null on failure. */
export async function applyAiAction(
  fileId: string | null,
  action: AiAction,
): Promise<string | null> {
  if (WORKSPACE_TYPES.has(action.type)) return applyWorkspaceAction(action);
  if (!fileId) return null;
  const file = await getFile(fileId);
  if (!file) return null;
  const value = actionValue(action);

  if (file.app === 'form') {
    const handled = await applyFormAction(file, action);
    if (handled !== undefined) return handled;
  }

  if (action.type === 'set-field') {
    const path = attrOf(action, 'path', 'key');
    const raw = attrOf(action, 'value');
    if (!path || raw === undefined) return null;
    if (['id', 'app', 'kind', 'updatedAt', 'createdAt'].includes(path)) return null;
    const next = coerceValue(raw);
    const done = await patchData(file.id, (data) => setPath(data, path, next));
    return done ? `${path} = ${raw}` : null;
  }

  if (action.type === 'set-page-setup') {
    if (file.app !== 'text') return null;
    const setup: Record<string, string> = {};
    const allowed: Record<string, string[]> = {
      format: ['a4', 'letter', 'a5'],
      orientation: ['portrait', 'landscape'],
      margin: ['narrow', 'normal', 'wide'],
    };
    for (const [key, values] of Object.entries(allowed)) {
      const raw = attrOf(action, key)?.toLowerCase();
      if (raw && values.includes(raw)) setup[key] = raw;
    }
    if (!Object.keys(setup).length) return null;
    const done = await patchData(file.id, (data) => ({
      ...data,
      pageSetup: { ...((data.pageSetup as Record<string, unknown>) ?? {}), ...setup },
    }));
    return done ? Object.entries(setup).map(([key, raw]) => `${key}=${raw}`).join(', ') : null;
  }

  if (action.type === 'add-page' || action.type === 'remove-page') {
    if (file.app !== 'text') return null;
    const done = await patchData(file.id, (data) => {
      const pages = Array.isArray(data.pages)
        ? [...(data.pages as unknown[])]
        : [data.page];
      let nextPages = pages;
      if (action.type === 'add-page') {
        nextPages = [...pages, { type: 'doc', content: [{ type: 'paragraph' }] }];
      } else {
        const index = Number(attrOf(action, 'index') ?? '0');
        if (!Number.isInteger(index) || index < 1 || index > pages.length) return data;
        nextPages = pages.filter((_, position) => position !== index - 1);
        if (!nextPages.length) nextPages = [{ type: 'doc', content: [{ type: 'paragraph' }] }];
      }
      return { ...data, pages: nextPages, page: nextPages[0] };
    });
    return done ? 'ok' : null;
  }

  if (action.type === 'set-font') {
    if (file.app !== 'text' && file.app !== 'canvas') return null;
    const font = attrOf(action, 'font', 'value') ?? value;
    if (!font) return null;
    const done = await patchData(file.id, (data) => ({ ...data, defaultFont: font }));
    return done ? font : null;
  }

  if (action.type === 'add-shape') {
    if (file.app !== 'canvas') return null;
    const aliases: Record<string, string> = {
      rect: 'rect',
      ellipse: 'ellipse',
      triangle: 'triangle',
      diamond: 'diamond',
      star: 'star',
      ngon: 'ngon',
      drop: 'drop',
      heart: 'heart',
      speech: 'speech',
      thought: 'thought',
      lightning: 'lightning',
      moon: 'moon',
      scroll: 'scroll',
      scrollhorizontal: 'scrollHorizontal',
      flag: 'flag',
      arrow: 'arrow',
      arrows: 'arrow',
      righttriangle: 'rightTriangle',
      parallelogram: 'parallelogram',
      trapezoid: 'trapezoid',
      cuboid: 'cuboid',
      ellipsoid: 'ellipsoid',
      cylinder: 'cylinder',
      beveledrect: 'beveledRect',
      isocuboid: 'isoCuboid',
      gear: 'gear',
      prism: 'prism',
      ngonalprism: 'prism',
      nhedron: 'nhedron',
      tetrahedron: 'nhedron',
      octahedron: 'nhedron',
      dodecahedron: 'nhedron',
      icosahedron: 'nhedron',
      cube: 'nhedron',
    };
    const requested = (attrOf(action, 'shape') ?? 'rect').toLowerCase();
    const kind = aliases[requested];
    if (!kind) return null;
    const solidFaces: Record<string, number> = {
      tetrahedron: 4,
      cube: 6,
      octahedron: 8,
      dodecahedron: 12,
      icosahedron: 20,
    };
    const requestedSides = Number(attrOf(action, 'sides')) || 0;
    const shape = {
      id: uid('shape_'),
      type: 'shape',
      shape: kind,
      x: Number(attrOf(action, 'x')) || 80,
      y: Number(attrOf(action, 'y')) || 80,
      w: Number(attrOf(action, 'w')) || 220,
      h: Number(attrOf(action, 'h')) || 160,
      fill: attrOf(action, 'fill') || '#E8DFD0',
      stroke: attrOf(action, 'stroke') || '#1B1712',
      strokeWidth: 1.5,
      dashed: false,
      radius: 8,
      sides:
        kind === 'gear'
          ? 10
          : kind === 'nhedron'
            ? solidFaces[requested] ?? (requestedSides || 8)
            : kind === 'prism'
              ? requestedSides || 8
              : 5,
      ...(attrOf(action, 'text', 'label')
        ? { text: attrOf(action, 'text', 'label') as string }
        : {}),
    };
    const done = await patchData(file.id, (data) => ({
      ...data,
      elements: [...(Array.isArray(data.elements) ? (data.elements as unknown[]) : []), shape],
    }));
    return done ? kind : null;
  }

  if (action.type === 'add-scene') {
    if (file.app !== 'canvas') return null;
    const name = attrOf(action, 'name') ?? 'Scene';
    const scene = {
      id: uid('scene_'),
      name,
      x: Number(attrOf(action, 'x')) || 0,
      y: Number(attrOf(action, 'y')) || 0,
      w: Number(attrOf(action, 'w')) || 1280,
      h: Number(attrOf(action, 'h')) || 720,
      background: attrOf(action, 'background') || '#070707',
      transition: 'jump',
      sequence: [] as string[],
    };
    const done = await patchData(file.id, (data) => ({
      ...data,
      scenes: [...(Array.isArray(data.scenes) ? (data.scenes as unknown[]) : []), scene],
    }));
    return done ? name : null;
  }

  if (action.type === 'clear-canvas') {
    if (file.app !== 'canvas') return null;
    const done = await patchData(file.id, (data) => ({
      ...data,
      elements: [],
      connections: [],
      scenes: [],
    }));
    return done ? 'canvas' : null;
  }

  if (action.type === 'set-title') {
    if (!value) return null;
    const name = value.slice(0, 80);
    await renameFile(file.id, name);
    broadcast({ id: file.id, name });
    return name;
  }

  if (action.type === 'set-theme') {
    if (file.app !== 'text' && file.app !== 'canvas') return null;
    const wanted = (attrOf(action, 'palette', 'theme') ?? value).toLowerCase();
    if (!wanted) return null;
    const palette = getPalettes().find(
      (item) => item.id.toLowerCase() === wanted || item.name.toLowerCase() === wanted,
    );
    if (!palette) return null;
    const done = await patchData(file.id, (data) => ({ ...data, palette: palette.id }));
    return done ? palette.name : null;
  }

  if (action.type === 'set-layer') {
    if (file.app !== 'map') return null;
    const layer = (attrOf(action, 'layer') ?? value).toLowerCase();
    if (!['map', 'satellite', 'bike'].includes(layer)) return null;
    const done = await patchData(file.id, (data) => ({ ...data, layer }));
    return done ? layer : null;
  }

  if (action.type === 'add-track') {
    if (file.app !== 'vid') return null;
    const name = attrOf(action, 'name') ?? 'Track';
    const done = await patchData(file.id, (data) => ({
      ...data,
      tracks: [
        ...(Array.isArray(data.tracks) ? (data.tracks as unknown[]) : []),
        { id: uid('track_'), name, muted: false },
      ],
    }));
    return done ? name : null;
  }

  if (action.type === 'remove-track' || action.type === 'rename-track' || action.type === 'mute-track') {
    if (file.app !== 'vid') return null;
    const match = (attrOf(action, 'match', 'name', 'value') ?? '').trim().toLowerCase();
    if (!match) return null;
    let note: string | null = null;
    const done = await patchData(file.id, (data) => {
      const tracks = Array.isArray(data.tracks) ? (data.tracks as Record<string, unknown>[]) : [];
      const target = tracks.find(
        (track) =>
          String(track.id ?? '').toLowerCase() === match ||
          String(track.name ?? '').toLowerCase().includes(match),
      );
      if (!target) return data;
      if (action.type === 'remove-track') {
        note = String(target.name ?? '');
        return {
          ...data,
          tracks: tracks.filter((track) => track.id !== target.id),
          clips: (Array.isArray(data.clips) ? (data.clips as Record<string, unknown>[]) : []).filter(
            (clip) => clip.trackId !== target.id,
          ),
        };
      }
      if (action.type === 'rename-track') {
        const name = attrOf(action, 'name');
        if (!name) return data;
        note = name;
        return {
          ...data,
          tracks: tracks.map((track) => (track.id === target.id ? { ...track, name } : track)),
        };
      }
      const on = !['false', 'off', 'no', '0'].includes((attrOf(action, 'value') ?? 'toggle').toLowerCase());
      note = `${String(target.name ?? '')} ${on ? 'muted' : 'on'}`;
      return {
        ...data,
        tracks: tracks.map((track) => (track.id === target.id ? { ...track, muted: on } : track)),
      };
    });
    return done ? note : null;
  }

  if (action.type === 'toggle-favorite') {
    if (file.app !== 'vid') return null;
    const kindRaw = (attrOf(action, 'kind') ?? '').toLowerCase();
    const kind = kindRaw.startsWith('kit')
      ? 'kits'
      : kindRaw.startsWith('effect')
        ? 'effects'
        : null;
    if (!kind) return null;
    const wanted = (attrOf(action, 'name', 'value') ?? '').trim();
    if (!wanted) return null;
    let resolved: string | null = null;
    if (kind === 'kits') {
      const match = INSTRUMENT_GROUPS.find(
        (group) =>
          group.kit &&
          (group.label.toLowerCase() === wanted.toLowerCase() ||
            group.label.toLowerCase().startsWith(wanted.toLowerCase())),
      );
      if (match) resolved = match.label;
    } else {
      const effects = [
        'master',
        'distortion',
        'bitcrush',
        'sidechain',
        'chorus',
        'flanger',
        'reverb',
        'delay',
        'autotune',
        'filter',
        'compressor',
      ];
      resolved = effects.find((id) => id === wanted.toLowerCase()) ?? null;
    }
    if (!resolved) return null;
    const name = resolved;
    let added = false;
    const done = await patchData(file.id, (data) => {
      const favorites = {
        ...((data.favorites as Record<string, unknown> | undefined) ?? {}),
      };
      const list = Array.isArray(favorites[kind])
        ? (favorites[kind] as string[])
        : [];
      added = !list.includes(name);
      favorites[kind] = added
        ? [...list, name]
        : list.filter((entry) => entry !== name);
      return { ...data, favorites };
    });
    return done
      ? `${added ? 'Favorite' : 'Unfavorite'} ${kind === 'kits' ? 'kit' : 'effect'}: ${name}`
      : null;
  }

  if (action.type === 'set-track') {
    if (file.app !== 'vid') return null;
    const match = (attrOf(action, 'match', 'name') ?? '').trim().toLowerCase();
    if (!match) return null;
    const property = (attrOf(action, 'property', 'prop') ?? '').toLowerCase();
    const raw = attrOf(action, 'value') ?? '';
    let note: string | null = null;
    const done = await patchData(file.id, (data) => {
      const tracks = Array.isArray(data.tracks)
        ? (data.tracks as Record<string, unknown>[])
        : [];
      const target = tracks.find(
        (track) =>
          String(track.id ?? '').toLowerCase() === match ||
          String(track.name ?? '').toLowerCase().includes(match),
      );
      if (!target) return data;
      const nextTrack: Record<string, unknown> = { ...target };
      if (property === 'name') {
        if (!raw.trim()) return data;
        nextTrack.name = raw.trim();
        note = raw.trim();
      } else if (property === 'volume' || property === 'pan') {
        const num = Number(raw.replace(',', '.'));
        if (!Number.isFinite(num)) return data;
        nextTrack[property] =
          property === 'volume'
            ? Math.min(2, Math.max(0, num))
            : Math.min(1, Math.max(-1, num));
        note = `${property} = ${String(nextTrack[property])}`;
      } else if (property === 'solo' || property === 'mute' || property === 'muted') {
        const on = !['false', 'off', 'no', '0'].includes(raw.toLowerCase());
        const key = property === 'mute' ? 'muted' : property;
        nextTrack[key] = on;
        note = `${key} = ${on ? 'true' : 'false'}`;
      } else {
        return data;
      }
      return {
        ...data,
        tracks: tracks.map((track) => (track.id === target.id ? nextTrack : track)),
      };
    });
    return done ? note : null;
  }

  if (action.type === 'quantize-clip' || action.type === 'insert-chord') {
    if (file.app !== 'vid') return null;
    const match = (attrOf(action, 'match', 'name') ?? '').trim().toLowerCase();
    if (!match) return null;
    let note: string | null = null;
    const done = await patchData(file.id, (data) => {
      const clips = Array.isArray(data.clips)
        ? (data.clips as Record<string, unknown>[])
        : [];
      const target = clips.find(
        (clip) =>
          clip.kind === 'midi' &&
          (String(clip.id ?? '').toLowerCase() === match ||
            String(clip.name ?? '').toLowerCase().includes(match)),
      );
      if (!target) return data;
      const notes = Array.isArray(target.notes)
        ? (target.notes as Record<string, unknown>[])
        : [];
      if (action.type === 'quantize-clip') {
        const grid = Number(attrOf(action, 'grid', 'value') ?? '0.25');
        if (!Number.isFinite(grid) || grid <= 0) return data;
        const quantized = notes.map((item) => {
          const start = Math.round(Number(item.start ?? 0) / grid) * grid;
          const duration = Math.max(
            grid,
            Math.round(Number(item.duration ?? grid) / grid) * grid,
          );
          return {
            ...item,
            start: Number(start.toFixed(4)),
            duration: Number(duration.toFixed(4)),
          };
        });
        note = `quantized ${quantized.length} notes`;
        return {
          ...data,
          clips: clips.map((clip) =>
            clip.id === target.id ? { ...clip, notes: quantized } : clip,
          ),
        };
      }
      const rootNames: Record<string, number> = {
        C: 0,
        'C#': 1,
        D: 2,
        'D#': 3,
        E: 4,
        F: 5,
        'F#': 6,
        G: 7,
        'G#': 8,
        A: 9,
        'A#': 10,
        B: 11,
      };
      const rootRaw = (attrOf(action, 'root', 'key') ?? 'C').toUpperCase();
      const root = rootNames[rootRaw];
      if (root === undefined) return data;
      const kind = (attrOf(action, 'type', 'value') ?? 'major').toLowerCase();
      const steps = kind.startsWith('min') ? [0, 3, 7] : [0, 4, 7];
      const at = Math.max(0, Number(attrOf(action, 'at') ?? '0') || 0);
      const duration = Math.max(
        0.05,
        Number(attrOf(action, 'duration') ?? '0.5') || 0.5,
      );
      const added = steps.map((step, index) => ({
        id: `note_${Date.now().toString(36)}_${index}`,
        pitch: 60 + root + step,
        start: at,
        duration,
        velocity: 0.8,
      }));
      note = `${kind.startsWith('min') ? 'minor' : 'major'} chord on ${rootRaw}`;
      return {
        ...data,
        clips: clips.map((clip) =>
          clip.id === target.id ? { ...clip, notes: [...notes, ...added] } : clip,
        ),
      };
    });
    return done ? note : null;
  }

  if (action.type === 'set-background') {
    if (file.app !== 'vid') return null;
    const color = attrOf(action, 'color', 'value') ?? value;
    if (!color) return null;
    const done = await patchData(file.id, (data) => ({ ...data, background: color }));
    return done ? color : null;
  }

  if (action.type === 'set-size') {
    if (file.app !== 'vid') return null;
    const width = Number(attrOf(action, 'width') ?? attrOf(action, 'w'));
    const height = Number(attrOf(action, 'height') ?? attrOf(action, 'h'));
    if (!Number.isFinite(width) && !Number.isFinite(height)) return null;
    const safeWidth = Number.isFinite(width) ? Math.min(7680, Math.max(16, width)) : null;
    const safeHeight = Number.isFinite(height) ? Math.min(4320, Math.max(16, height)) : null;
    const done = await patchData(file.id, (data) => ({
      ...data,
      ...(safeWidth ? { width: safeWidth } : {}),
      ...(safeHeight ? { height: safeHeight } : {}),
    }));
    return done ? `${width || '?'} × ${height || '?'}` : null;
  }

  if (action.type === 'add-text') {
    if (file.app !== 'vid') return null;
    const text = (attrOf(action, 'text', 'label', 'value') ?? 'Title').slice(0, 200);
    const at = Math.max(0, Number(attrOf(action, 'at') ?? '0') || 0);
    const duration = Math.max(0.5, Number(attrOf(action, 'duration') ?? '3') || 3);
    const done = await patchData(file.id, (data) => {
      const clips = Array.isArray(data.clips) ? (data.clips as Record<string, unknown>[]) : [];
      const tracks = Array.isArray(data.tracks) ? (data.tracks as Record<string, unknown>[]) : [];
      const trackName = (attrOf(action, 'track', 'trackId') ?? '').toLowerCase();
      const track =
        tracks.find(
          (item) =>
            String(item.id ?? '').toLowerCase() === trackName ||
            String(item.name ?? '').toLowerCase().includes(trackName),
        ) ?? tracks[0];
      const clip = {
        id: uid('clip_'),
        kind: 'text',
        name: text.slice(0, 40),
        text,
        src: '',
        trackId: track?.id,
        start: at,
        duration,
        volume: 1,
        opacity: 1,
        fontSize: Math.min(400, Math.max(8, Number(attrOf(action, 'size', 'fontSize') ?? '64') || 64)),
        color: attrOf(action, 'color') ?? '#ffffff',
        background: attrOf(action, 'background') ?? 'transparent',
        x: 0,
        y: 0,
        scale: 1,
        rotation: 0,
      };
      return { ...data, clips: [...clips, clip] };
    });
    return done ? `text: ${text.slice(0, 28)}` : null;
  }

  if (action.type === 'split-clip') {
    if (file.app !== 'vid') return null;
    const match = (attrOf(action, 'match', 'name') ?? '').trim().toLowerCase();
    const at = Number(attrOf(action, 'at', 'value') ?? '');
    if (!match || !Number.isFinite(at)) return null;
    let note: string | null = null;
    const done = await patchData(file.id, (data) => {
      const clips = Array.isArray(data.clips) ? (data.clips as Record<string, unknown>[]) : [];
      const target = clips.find(
        (clip) =>
          String(clip.id ?? '').toLowerCase() === match ||
          String(clip.name ?? '').toLowerCase().includes(match),
      );
      if (!target) return data;
      const start = Number(target.start ?? 0);
      const duration = Number(target.duration ?? 0);
      if (at <= start + 0.05 || at >= start + duration - 0.05) return data;
      const offset = at - start;
      const timed = target.kind === 'video' || target.kind === 'audio';
      const speed = Number(target.speed ?? 1) || 1;
      const left = { ...target, duration: offset, fadeOut: 0 };
      const right = {
        ...target,
        id: uid('clip_'),
        start: at,
        duration: duration - offset,
        fadeIn: 0,
        ...(timed ? { inPoint: Number(target.inPoint ?? 0) + offset * speed } : {}),
      };
      note = `split at ${at}s`;
      return {
        ...data,
        clips: clips.flatMap((clip) => (clip.id === target.id ? [left, right] : [clip])),
      };
    });
    return done ? note : null;
  }

  if (action.type === 'extract-audio') {
    if (file.app !== 'vid') return null;
    const match = (attrOf(action, 'match', 'name') ?? '').trim().toLowerCase();
    if (!match) return null;
    let note: string | null = null;
    const done = await patchData(file.id, (data) => {
      const clips = Array.isArray(data.clips) ? (data.clips as Record<string, unknown>[]) : [];
      const tracks = Array.isArray(data.tracks) ? (data.tracks as Record<string, unknown>[]) : [];
      const target = clips.find(
        (clip) =>
          clip.kind === 'video' &&
          (String(clip.id ?? '').toLowerCase() === match ||
            String(clip.name ?? '').toLowerCase().includes(match)),
      );
      if (!target) return data;
      let track = tracks.find((item) => item.id !== target.trackId);
      const nextTracks = [...tracks];
      if (!track) {
        track = { id: uid('track_'), name: 'Audio', muted: false, volume: 1, pan: 0, solo: false };
        nextTracks.push(track);
      }
      const audio = {
        ...target,
        id: uid('clip_'),
        kind: 'audio',
        name: `${String(target.name ?? 'Video')} (Audio)`,
        trackId: track.id,
        opacity: 1,
        x: undefined,
        y: undefined,
        scale: undefined,
        rotation: undefined,
        notes: undefined,
        effects: undefined,
        project: undefined,
        brightness: undefined,
        contrast: undefined,
        saturation: undefined,
        hue: undefined,
        fit: undefined,
      };
      note = `extracted audio from ${String(target.name ?? 'video')}`;
      return {
        ...data,
        tracks: nextTracks,
        clips: [
          ...clips.map((clip) =>
            clip.id === target.id ? { ...clip, volume: 0 } : clip,
          ),
          audio,
        ],
      };
    });
    return done ? note : null;
  }

  if (action.type === 'remove-clip' || action.type === 'set-clip') {
    if (file.app !== 'vid') return null;
    const match = (attrOf(action, 'match', 'name', 'value') ?? '').trim().toLowerCase();
    if (!match) return null;
    let note: string | null = null;
    const done = await patchData(file.id, (data) => {
      const clips = Array.isArray(data.clips) ? (data.clips as Record<string, unknown>[]) : [];
      const target = clips.find(
        (clip) =>
          String(clip.id ?? '').toLowerCase() === match ||
          String(clip.name ?? '').toLowerCase().includes(match),
      );
      if (!target) return data;
      if (action.type === 'remove-clip') {
        note = String(target.name ?? '');
        return { ...data, clips: clips.filter((clip) => clip.id !== target.id) };
      }
      const property = (attrOf(action, 'property', 'prop') ?? '').toLowerCase();
      const rawValue = attrOf(action, 'value') ?? '';
      if (property.startsWith('effects.')) {
        if (target.kind !== 'midi') return data;
        const [, effect, field] = property.split('.');
        if (
          !effect ||
          !field ||
          !/^[a-z0-9]+$/.test(effect) ||
          !/^[a-z0-9]+$/.test(field)
        ) {
          return data;
        }
        const effects = {
          ...((target.effects as Record<string, unknown> | undefined) ?? {}),
        };
        const bucket = {
          ...((effects[effect] as Record<string, unknown> | undefined) ?? {}),
        };
        bucket[field] = coerceValue(rawValue);
        effects[effect] = bucket;
        note = `effects.${effect}.${field} = ${rawValue}`;
        return {
          ...data,
          clips: clips.map((clip) =>
            clip.id === target.id ? { ...clip, effects } : clip,
          ),
        };
      }
      if (property === 'sound') {
        if (target.kind !== 'midi') return data;
        const sound = rawValue.trim().toLowerCase();
        if (!/^[a-z0-9-]+$/.test(sound)) return data;
        note = `sound = ${sound}`;
        return {
          ...data,
          clips: clips.map((clip) =>
            clip.id === target.id ? { ...clip, sound } : clip,
          ),
        };
      }
      if (property === 'fit') {
        const fit = rawValue.trim().toLowerCase();
        if (!['contain', 'cover'].includes(fit)) return data;
        note = `fit = ${fit}`;
        return {
          ...data,
          clips: clips.map((clip) =>
            clip.id === target.id ? { ...clip, fit } : clip,
          ),
        };
      }
      if (property === 'text' || property === 'color' || property === 'background') {
        note = `${property} = ${rawValue}`;
        return {
          ...data,
          clips: clips.map((clip) =>
            clip.id === target.id ? { ...clip, [property]: rawValue } : clip,
          ),
        };
      }
      const raw = Number(rawValue.replace(',', '.'));
      if (
        ![
          'volume',
          'opacity',
          'start',
          'duration',
          'inPoint',
          'speed',
          'fadeIn',
          'fadeOut',
          'x',
          'y',
          'scale',
          'rotation',
          'fontSize',
          'brightness',
          'contrast',
          'saturation',
          'hue',
        ].includes(property) ||
        !Number.isFinite(raw)
      ) {
        return data;
      }
      const safe =
        property === 'volume' || property === 'opacity'
          ? Math.min(1, Math.max(0, raw))
          : property === 'duration'
            ? Math.max(0.1, raw)
            : property === 'speed'
              ? Math.min(4, Math.max(0.25, raw))
              : property === 'scale'
                ? Math.min(4, Math.max(0.1, raw))
                : property === 'x' || property === 'y'
                  ? Math.min(100, Math.max(-100, raw))
                  : property === 'rotation'
                    ? Math.min(180, Math.max(-180, raw))
                    : property === 'fontSize'
                      ? Math.min(400, Math.max(8, raw))
                      : property === 'brightness' || property === 'contrast'
                        ? Math.min(3, Math.max(0.2, raw))
                        : property === 'saturation'
                          ? Math.min(3, Math.max(0, raw))
                          : property === 'hue'
                            ? Math.min(180, Math.max(-180, raw))
                            : Math.max(0, raw);
      note = `${property} = ${safe}`;
      return {
        ...data,
        clips: clips.map((clip) =>
          clip.id === target.id ? { ...clip, [property]: safe } : clip,
        ),
      };
    });
    return done ? note : null;
  }

  if (action.type === 'clear-timeline') {
    if (file.app !== 'vid') return null;
    const done = await patchData(file.id, (data) => ({ ...data, clips: [] }));
    return done ? 'clips' : null;
  }

  if (action.type === 'set-zoom') {
    if (file.app !== 'map') return null;
    const zoom = Number((attrOf(action, 'value', 'zoom') ?? value).replace(',', '.'));
    if (!Number.isFinite(zoom)) return null;
    const next = Math.min(19, Math.max(2, Math.round(zoom)));
    const done = await patchData(file.id, (data) => ({ ...data, zoom: next }));
    return done ? String(next) : null;
  }

  if (action.type === 'set-center') {
    if (file.app !== 'map') return null;
    const place = attrOf(action, 'place', 'value') ?? value;
    const point = parsePoint(attrOf(action, 'lat') && attrOf(action, 'lon')
      ? `${attrOf(action, 'lat')},${attrOf(action, 'lon')}`
      : place) ?? (place ? await geocode(place) : null);
    if (!point) return null;
    const done = await patchData(file.id, (data) => ({ ...data, center: point }));
    return done ? place || `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : null;
  }

  if (action.type === 'toggle-overlay') {
    if (file.app !== 'map') return null;
    const raw = (attrOf(action, 'value') ?? 'toggle').toLowerCase();
    const done = await patchData(file.id, (data) => {
      const current = (Array.isArray(data.overlayLayers)
        ? data.overlayLayers
        : typeof data.overlayLayer === 'string' && data.overlayLayer !== 'none'
          ? [data.overlayLayer]
          : data.overlay
            ? ['map']
            : []) as string[];
      const enabled =
        raw === 'toggle' ? !current.includes('map') : ['true', 'on', 'yes', '1'].includes(raw);
      const overlayLayers = enabled
        ? Array.from(new Set([...current, 'map']))
        : current.filter((id) => id !== 'map');
      return {
        ...data,
        overlayLayers,
        overlayLayer: overlayLayers[0] ?? 'none',
        overlay: enabled,
      };
    });
    return done ? 'overlay' : null;
  }

  if (action.type === 'clear-route') {
    if (file.app !== 'map') return null;
    const done = await patchData(file.id, (data) => ({ ...data, route: null }));
    return done ? 'route' : null;
  }

  if (action.type === 'reset-adjustments') {
    if (file.app !== 'pics') return null;
    const done = await patchData(file.id, (data) => ({ ...data, ...PICS_DEFAULTS }));
    return done ? 'adjustments' : null;
  }

  if (action.type === 'rotate') {
    if (file.app !== 'pics') return null;
    const angle = Number(attrOf(action, 'angle', 'value') ?? value);
    if (![90, 180, 270].includes(angle)) return null;
    const done = await patchData(file.id, (data) => ({ ...data, rotate: angle }));
    return done ? `${angle}°` : null;
  }

  if (action.type === 'flip') {
    if (file.app !== 'pics') return null;
    const axis = (attrOf(action, 'axis') ?? 'horizontal').toLowerCase();
    const done = await patchData(file.id, (data) => ({
      ...data,
      flipX: axis === 'horizontal' || axis === 'both' ? !data.flipX : data.flipX,
      flipY: axis === 'vertical' || axis === 'both' ? !data.flipY : data.flipY,
    }));
    return done ? axis : null;
  }

  if (action.type === 'set-adjustment') {
    if (file.app !== 'pics') return null;
    const composite = attrOf(action, 'name')
      ? `${attrOf(action, 'name')}=${attrOf(action, 'value') ?? ''}`
      : value;
    const match = composite.match(/^([a-z]+)\s*=\s*(-?[\d.]+)$/i);
    if (!match) return null;
    const key = match[1].toLowerCase();
    const amount = Number(match[2]);
    if (!Number.isFinite(amount)) return null;
    if (
      ![
        'brightness',
        'contrast',
        'saturation',
        'blur',
        'grayscale',
        'sepia',
        'red',
        'blue',
        'yellow',
        'temp',
        'tint',
      ].includes(key)
    ) {
      return null;
    }
    const done = await patchData(file.id, (data) => ({ ...data, [key]: amount }));
    return done ? `${key} ${amount}` : null;
  }

  if (action.type === 'set-route') {
    if (file.app !== 'map') return null;
    const ends = routeEnds(action);
    const fromLabel = ends.from;
    const toLabel = ends.to;
    const explicit = (attrOf(action, 'points') ?? '')
      .split(';')
      .map(parsePoint)
      .filter((point): point is GeoPoint => !!point);
    let from = parsePoint(fromLabel);
    let to = parsePoint(toLabel);
    if (!from && fromLabel) from = await geocode(fromLabel);
    if (!to && toLabel) to = await geocode(toLabel);
    if (!from && explicit.length) from = explicit[0];
    if (!to && explicit.length) to = explicit[explicit.length - 1];
    if (!from || !to) return null;

    const profileRaw = (attrOf(action, 'profile') ?? 'car').toLowerCase();
    const profile: RouteProfile = ['car', 'bike', 'foot'].includes(profileRaw)
      ? (profileRaw as RouteProfile)
      : 'car';
    const flat = haversine(from, to);
    let route: MapRouteDoc | null = await fetchRoute(from, to, profile).catch(() => null);
    if (!route) {
      route = {
        points: [from, ...explicit.slice(1, -1), to],
        distance: flat,
        duration: Math.round(flat / (profile === 'foot' ? 1.4 : profile === 'bike' ? 4.2 : 13.9)),
        from,
        to,
        profile,
      };
    }
    route.fromLabel = fromLabel || route.fromLabel;
    route.toLabel = toLabel || route.toLabel;
    const distance = route.distance || flat;
    const zoom = distance > 400_000 ? 5 : distance > 120_000 ? 6 : distance > 40_000 ? 7 : distance > 12_000 ? 9 : 11;
    const center = { lat: (from.lat + to.lat) / 2, lon: (from.lon + to.lon) / 2 };
    const done = await patchData(file.id, (data) => ({ ...data, route, center, zoom }));
    if (!done) return null;
    return `${route.fromLabel ?? fromLabel ?? 'Start'} → ${route.toLabel ?? toLabel ?? 'Ziel'}`;
  }

  if (action.type === 'add-marker') {
    if (file.app !== 'map') return null;
    const place = attrOf(action, 'place', 'label', 'value') ?? value;
    const point = parsePoint(place) ?? (place ? await geocode(place) : null);
    if (!point) return null;
    const done = await patchData(file.id, (data) => ({ ...data, marker: point, center: point }));
    return done ? place || `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : null;
  }

  if (action.type === 'clear-map') {
    if (file.app !== 'map') return null;
    const done = await patchData(file.id, (data) => ({
      ...data,
      marker: null,
      route: null,
      area: null,
    }));
    return done ? 'map' : null;
  }

  if (action.type === 'remove-element') {
    if (file.app !== 'text' && file.app !== 'canvas') return null;
    const elements = allElements((file.data ?? {}) as AnyRecord);
    const target = targetElement(elements, action);
    if (!target) return null;
    const done = await patchData(file.id, (data) =>
      patchElements(data, (list) => list.filter((element) => element.id !== target.id)),
    );
    return done ? elementLabel(target) : null;
  }

  if (action.type === 'set-element') {
    if (file.app !== 'text' && file.app !== 'canvas') return null;
    const property = attrOf(action, 'property', 'prop')?.toLowerCase();
    const nextValue = attrOf(action, 'value') ?? '';
    if (!property || !nextValue) return null;
    if (!TEXT_PROPS.has(property) && !NUMBER_PROPS.has(property) && !BOOL_PROPS.has(property)) return null;
    const elements = allElements((file.data ?? {}) as AnyRecord);
    const target = targetElement(elements, action);
    if (!target) return null;
    const done = await patchData(file.id, (data) =>
      patchElements(data, (list) =>
        list.map((element) =>
          element.id === target.id ? applyProperty(element, property, nextValue) : element,
        ),
      ),
    );
    return done ? `${property} = ${nextValue}` : null;
  }

  if (action.type === 'add-note') {
    if (file.app !== 'canvas' && file.app !== 'text') return null;
    const text = (attrOf(action, 'text', 'value') ?? value).trim();
    if (!text) return null;
    const note = {
      id: `note-${Date.now().toString(36)}`,
      type: 'note',
      text,
      x: Number(attrOf(action, 'x')) || 80,
      y: Number(attrOf(action, 'y')) || 80,
      w: Number(attrOf(action, 'w')) || 280,
      h: Number(attrOf(action, 'h')) || 140,
      fontSize: 18,
      fontFamily: 'Geist',
      color: '#1A1A1A',
      fill: '#FFF4B8',
      radius: 10,
      padding: 14,
      align: 'left',
      bold: false,
      italic: false,
      border: false,
    };
    const done = await patchData(file.id, (data) => {
      if (file.app === 'text' && data.mode === 'page') {
        const pages = Array.isArray(data.pages)
          ? [...(data.pages as AnyRecord[])]
          : [data.page as AnyRecord];
        const index = pages.length - 1;
        const target = pages[index] ?? { type: 'doc', content: [] };
        pages[index] = {
          ...target,
          content: [
            ...(Array.isArray(target.content) ? (target.content as unknown[]) : []),
            { type: 'canvasBlock', attrs: { elements: [note], height: 200 } },
          ],
        };
        return { ...data, pages, page: pages[0] };
      }
      return {
        ...data,
        elements: [
          ...(Array.isArray(data.elements) ? (data.elements as AnyRecord[]) : []),
          note,
        ],
      };
    });
    return done ? text.slice(0, 40) : null;
  }

  return null;
}

/**
 * When the model answers a clear "remove X" request without an action, find
 * the single element the user meant by its label, kind or type. Ambiguous
 * matches are left alone rather than removing the wrong thing.
 */
export function fallbackRemoveActionForPrompt(
  answer: string,
  prompt: string,
  file: WorkspaceFile,
): string | null {
  if (file.app !== 'text' && file.app !== 'canvas') return null;
  if (!/(remove|delete|drop|entfern|lösch|loschen|weg)/i.test(prompt)) return null;
  if (splitActions(answer).actions.length) return null;
  const elements = allElements((file.data ?? {}) as AnyRecord);
  if (!elements.length) return null;
  const words = prompt
    .toLowerCase()
    .split(/[^a-z0-9äöüß_]+/i)
    .filter((word) => word.length > 2)
    .filter(
      (word) =>
        !/^(remove|delete|drop|entfern|lösch|loschen|weg|the|das|den|die|der|please|bitte|element|block)$/i.test(
          word,
        ),
    );
  if (!words.length) return null;
  const scored = elements
    .map((element) => {
      const haystack = `${elementLabel(element)} ${String(element.type ?? '')} ${String(
        element.widget ?? '',
      )}`.toLowerCase();
      return { element, score: words.filter((word) => haystack.includes(word)).length };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  if (scored.length > 1 && scored[1].score === scored[0].score) return null;
  return `[[remove-element id="${String(scored[0].element.id)}"]]`;
}

/**
 * Small local models sometimes answer a clear route request without emitting
 * the action. This recovers the two place names from the user's own message so
 * the route can still be applied with one click.
 */
export function fallbackActionForPrompt(
  answer: string,
  prompt: string,
  file: WorkspaceFile,
): string | null {
  if (file.app !== 'map') return null;
  if (splitActions(answer).actions.some((action) => action.type === 'set-route')) return null;
  if (!/(route|strecke|fahrt|weg|verbindung|directions?|drive)/i.test(prompt)) return null;
  const match =
    prompt.match(/(?:von|from)\s+([^\n,.;!?]+?)\s+(?:nach|to)\s+([^\n,.;!?]+)/i) ??
    prompt.match(/([A-ZÄÖÜ][\wÄÖÜäöüß-]+(?:\s+[A-ZÄÖÜ][\wÄÖÜäöüß-]+)*)\s*(?:→|->|nach|to)\s*([A-ZÄÖÜ][\wÄÖÜäöüß-]+(?:\s+[A-ZÄÖÜ][\wÄÖÜäöüß-]+)*)/);
  if (!match) return null;
  const clean = (value: string) =>
    value
      .replace(/["“”']/g, '')
      .replace(/\b(bitte|please|mal|the|a|an)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  const from = clean(match[1]);
  const to = clean(match[2]);
  if (!from || !to) return null;
  return `[[set-route from="${from}" to="${to}"]]`;
}

/** Keeps an open editor in sync when another tab (the chat) changes the file. */
export function useFileUpdated(
  fileId: string | undefined | null,
  handler: (update: FileUpdate) => void,
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    if (!fileId) return;
    const accept = (update: FileUpdate | undefined | null) => {
      if (update?.id === fileId) handlerRef.current(update);
    };
    const onEvent = (event: Event) =>
      accept((event as CustomEvent<FileUpdate>).detail);
    window.addEventListener(FILE_UPDATED_EVENT, onEvent);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (event: MessageEvent<FileUpdate>) => accept(event.data);
    } catch {
      /* older browsers still get the same-document event */
    }
    return () => {
      window.removeEventListener(FILE_UPDATED_EVENT, onEvent);
      channel?.close();
    };
  }, [fileId]);
}
