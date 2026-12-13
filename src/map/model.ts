import { createFile, type WorkspaceFile } from '../lib/storage';
import type {
  GeoPoint,
  MapLayer,
  MapOverlayLayer,
  RouteProfile,
  RouteStep,
} from '../lib/geo';
import type {
  RouteElevationPoint,
  RouteShare,
  RouteSpeedPoint,
  RouteStats,
} from '../lib/routeStats';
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
  /** Elevation, surfaces and street types of the polyline. */
  stats?: RouteStats | null;
}

/**
 * A route stored inside a map: either planned ahead or recorded while
 * navigating. Recorded tours carry only the values the user allowed in
 * Settings, so speed/altitude/time fields stay optional.
 */
export interface MapTrackDoc {
  id: string;
  kind: 'planned' | 'navigated';
  name: string;
  createdAt: string;
  points: GeoPoint[];
  distance: number;
  duration: number;
  startedAt?: string;
  endedAt?: string;
  speedMax?: number;
  speedAvg?: number;
  altitudeMin?: number;
  altitudeMax?: number;
  ascent?: number;
  descent?: number;
  surfaces: RouteShare[];
  streets: RouteShare[];
  profile?: RouteProfile;
  /** Elevation samples for the profile chart. */
  elevation?: RouteElevationPoint[];
  /** Recorded or estimated speed samples for the speed chart. */
  speedProfile?: RouteSpeedPoint[];
  /** Time actually moving, in seconds. */
  movingDuration?: number;
}

export type MapOverlayId = Exclude<MapOverlayLayer, 'none'>;

export interface MapDoc {
  version: 1;
  center: GeoPoint;
  zoom: number;
  marker: GeoPoint | null;
  layer: MapLayer;
  /** Draw the OSM street and label tiles over the satellite layer. */
  overlay: boolean;
  /** Legacy single-overlay value; use `overlayLayers` for new maps. */
  overlayLayer?: MapOverlayLayer;
  /** Every overlay drawn above the base layer. Order is normalised. */
  overlayLayers?: MapOverlayId[];
  route: MapRouteDoc | null;
  /** Planned and navigated routes saved with this map. */
  tracks: MapTrackDoc[];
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
    overlayLayer: 'map',
    overlayLayers: ['map'],
    route: null,
    tracks: [],
    area: null,
  };
}

const OVERLAY_ORDER: MapOverlayId[] = ['map', 'bike', 'transit'];

/** Active overlays for old and new map documents, in a stable paint order. */
export function mapOverlays(
  doc: Pick<MapDoc, 'overlayLayers' | 'overlayLayer' | 'overlay'>,
): MapOverlayId[] {
  const stored = Array.isArray(doc.overlayLayers)
    ? doc.overlayLayers
    : doc.overlayLayer && doc.overlayLayer !== 'none'
      ? [doc.overlayLayer]
      : doc.overlay
        ? ['map' as const]
        : [];
  return OVERLAY_ORDER.filter((id) => stored.includes(id));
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

export const mapExcerpt = (doc: MapDoc) => {
  const tracks = doc.tracks ?? [];
  if (doc.area) return 'Gespeicherter Bereich';
  if (tracks.length) return `${tracks.length} ${tracks.length === 1 ? 'Tour' : 'Touren'}`;
  return `Zoom ${doc.zoom}`;
};
