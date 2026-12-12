import type { Tri } from './geometry';
import type { FormSliceSettings } from './types';

/** Minimal ZIP writer using stored (uncompressed) entries. */
function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function zipStore(entries: ZipEntry[]) {
  const encoder = new TextEncoder();
  const prepared = entries.map((entry) => {
    const name = encoder.encode(entry.name);
    return { ...entry, name, crc: crc32(entry.data) };
  });
  const localSize = prepared.reduce((sum, entry) => sum + 30 + entry.name.length + entry.data.length, 0);
  const centralSize = prepared.reduce((sum, entry) => sum + 46 + entry.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let offset = 0;
  const central: { entry: (typeof prepared)[number]; offset: number }[] = [];

  for (const entry of prepared) {
    central.push({ entry, offset });
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true);
    view.setUint16(offset + 8, 0, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 33, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.data.length, true);
    view.setUint32(offset + 22, entry.data.length, true);
    view.setUint16(offset + 26, entry.name.length, true);
    view.setUint16(offset + 28, 0, true);
    offset += 30;
    out.set(entry.name, offset);
    offset += entry.name.length;
    out.set(entry.data, offset);
    offset += entry.data.length;
  }

  const centralStart = offset;
  for (const { entry, offset: localOffset } of central) {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 0, true);
    view.setUint16(offset + 14, 33, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.data.length, true);
    view.setUint32(offset + 24, entry.data.length, true);
    view.setUint16(offset + 28, entry.name.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, localOffset, true);
    offset += 46;
    out.set(entry.name, offset);
    offset += entry.name.length;
  }

  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, central.length, true);
  view.setUint16(offset + 10, central.length, true);
  view.setUint32(offset + 12, centralSize, true);
  view.setUint32(offset + 16, centralStart, true);
  view.setUint16(offset + 20, 0, true);
  return out;
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * 3MF package with every body as its own object, so a slicer lists all parts.
 */
export function meshTo3mf(
  tris: Tri[],
  title = 'Yuga 3D',
  names?: Record<string, string>,
  slice?: FormSliceSettings,
): Blob {
  const encoder = new TextEncoder();

  /* One mesh object per body, in the order the triangles arrive. */
  const groups = new Map<string, Tri[]>();
  for (const tri of tris) {
    const key = tri.objectId || 'part';
    const list = groups.get(key);
    if (list) list.push(tri);
    else groups.set(key, [tri]);
  }

  const resources: string[] = [];
  const items: string[] = [];
  let objectId = 1;
  for (const [key, group] of groups) {
    const vertices: string[] = [];
    const triangles: string[] = [];
    const index = new Map<string, number>();
    const vertex = (point: { x: number; y: number; z: number }) => {
      const label = `${point.x.toFixed(4)},${point.y.toFixed(4)},${point.z.toFixed(4)}`;
      const known = index.get(label);
      if (known !== undefined) return known;
      const next = vertices.length;
      index.set(label, next);
      vertices.push(
        `<vertex x="${point.x.toFixed(4)}" y="${point.y.toFixed(4)}" z="${point.z.toFixed(4)}"/>`,
      );
      return next;
    };
    for (const tri of group) {
      triangles.push(
        `<triangle v1="${vertex(tri.a)}" v2="${vertex(tri.b)}" v3="${vertex(tri.c)}"/>`,
      );
    }
    if (!triangles.length) continue;
    const name = names?.[key] ?? `Part ${objectId}`;
    resources.push(
      `<object id="${objectId}" type="model" name="${escapeXml(name)}">
<mesh>
<vertices>${vertices.join('')}</vertices>
<triangles>${triangles.join('')}</triangles>
</mesh>
</object>`,
    );
    items.push(`<item objectid="${objectId}"/>`);
    objectId += 1;
  }

  /* Slice settings ride along as metadata and as their own parts. */
  const settingLines = slice
    ? [
        ['LayerHeight', slice.layerHeight],
        ['NozzleWidth', slice.nozzleWidth],
        ['Infill', slice.infill],
        ['InfillPattern', slice.infillPattern],
        ['WallLoops', slice.wallLoops],
        ['TopLayers', slice.topLayers],
        ['BottomLayers', slice.bottomLayers],
        ['Supports', slice.supports ? 'on' : 'off'],
        ['SupportAngle', slice.supportAngle],
        ['Material', slice.material],
      ]
    : [];
  const metadata = settingLines
    .map(([key, value]) => `<metadata name="Yuga:${key}">${escapeXml(String(value))}</metadata>`)
    .join('');

  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${escapeXml(title)}</metadata>
<metadata name="Application">Yuga</metadata>${metadata}
<resources>${resources.join('\n')}
</resources>
<build>${items.join('')}</build>
</model>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
<Default Extension="json" ContentType="application/json"/>
<Default Extension="config" ContentType="text/plain"/>
</Types>`;

  const relationships = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  const zipEntries = [
    { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
    { name: '_rels/.rels', data: encoder.encode(relationships) },
    { name: '3D/3dmodel.model', data: encoder.encode(model) },
  ];

  if (slice) {
    const settings = {
      application: 'Yuga 3D',
      layerHeight: slice.layerHeight,
      nozzleWidth: slice.nozzleWidth,
      infill: slice.infill,
      infillPattern: slice.infillPattern,
      wallLoops: slice.wallLoops,
      topLayers: slice.topLayers,
      bottomLayers: slice.bottomLayers,
      supports: slice.supports,
      supportAngle: slice.supportAngle,
      material: slice.material,
      pricePerKg: slice.pricePerKg,
    };
    const config = [
      `layer_height = ${slice.layerHeight}`,
      `nozzle_diameter = ${slice.nozzleWidth}`,
      `perimeters = ${slice.wallLoops}`,
      `top_solid_layers = ${slice.topLayers}`,
      `bottom_solid_layers = ${slice.bottomLayers}`,
      `fill_density = ${slice.infill}%`,
      `fill_pattern = ${slice.infillPattern}`,
      `support_material = ${slice.supports ? 1 : 0}`,
      `support_material_threshold = ${slice.supportAngle}`,
      `filament_type = ${slice.material}`,
    ].join('\n');
    const modelRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/Metadata/slice_settings.json" Id="rel1" Type="http://schemas.yuga.app/3mf/2024/slice-settings"/>
<Relationship Target="/Metadata/Slic3r_PE.config" Id="rel2" Type="http://schemas.slic3r.org/3mf/2017/06/config"/>
</Relationships>`;
    zipEntries.push(
      { name: '3D/_rels/3dmodel.model.rels', data: encoder.encode(modelRels) },
      { name: 'Metadata/slice_settings.json', data: encoder.encode(JSON.stringify(settings, null, 2)) },
      { name: 'Metadata/Slic3r_PE.config', data: encoder.encode(config) },
    );
  }

  const zip = zipStore(zipEntries);
  return new Blob([zip], { type: 'model/3mf' });
}
