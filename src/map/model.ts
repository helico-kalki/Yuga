import { createFile, type WorkspaceFile } from '../lib/storage';
import type { GeoPoint, MapLayer, RouteProfile, RouteStep } from '../lib/geo';
import type { MapAreaImage } from '../components/TileMap';

export interface MapRouteStop {
  point: GeoPoint;
  label: string;
}

export interface MapRouteDoc {
  points: GeoPoint[];
  distance: number;
  duration: number;
  from: GeoPoint;
  to: GeoPoint;
  fromLabel?: string;
  toLabel?: string;
  /** Ordered intermediate stops between start and destination. */
  via?: MapRouteStop[];
  profile?: RouteProfile;
  steps?: RouteStep[];
  /** Transit itineraries: departure/arrival and transfer count. */
  startTime?: string;
  endTime?: string;
  transfers?: number;
}

export interface MapDoc {
  version: 1;
  center: GeoPoint;
  zoom: number;
  marker: GeoPoint | null;
  layer: MapLayer;
  /** Draw the OSM street and label tiles over the satellite layer. */
  overlay: boolean;
  route: MapRouteDoc | null;
  /** Rasterised area captured with the lasso, saved with the file. */
  area: MapAreaImage | null;
}

export function createMapDoc(): MapDoc {
  return {
    version: 1,
    center: { lat: 52.520008, lon: 13.404954 },
    zoom: 13,
    marker: null,
    layer: 'map',
    overlay: true,
    route: null,
    area: null,
  };
}

export async function createMapFile(name = 'Map'): Promise<WorkspaceFile<MapDoc>> {
  return createFile<MapDoc>({
    app: 'map',
    name,
    kind: 'map.map',
    data: createMapDoc(),
    meta: { hasArea: false },
  });
}

export const mapExcerpt = (doc: MapDoc) =>
  doc.area ? 'Gespeicherter Bereich' : `Zoom ${doc.zoom}`;
