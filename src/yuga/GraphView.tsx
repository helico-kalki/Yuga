import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Maximize2,
  Network,
  RefreshCw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { filePath } from '../lib/fileRoutes';
import { tr } from '../lib/i18n';
import { useWorkspaceData, type WorkspaceData } from '../docs/widgetData';

type NodeKind = 'file' | 'task' | 'event' | 'mail' | 'hub' | 'app' | 'folder';
type Point = { x: number; y: number };

interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  subtitle: string;
  color: string;
  path?: string;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'app' | 'folder' | 'task' | 'event' | 'mail' | 'pin' | 'link';
}

interface ForceSettings {
  center: number;
  repel: number;
  link: number;
  distance: number;
}

const DEFAULT_FORCES: ForceSettings = {
  center: 0.52,
  repel: 10,
  link: 1,
  distance: 250,
};

const VIEW_W = 1200;
const VIEW_H = 800;
const TASK_COLOR = '#5FE0A0';
const EVENT_COLOR = '#F5B23D';
const MAIL_COLOR = '#8B9DFF';
const PIN_COLOR = '#E4B96A';
const HUB_COLOR = '#8A93A6';
const FOLDER_COLOR = '#5FE0A0';

const FILTERS: { kind: NodeKind; label: string; color: string }[] = [
  { kind: 'file', label: 'Dateien', color: '#C084FC' },
  { kind: 'app', label: 'Apps', color: HUB_COLOR },
  { kind: 'folder', label: 'Ordner', color: FOLDER_COLOR },
  { kind: 'task', label: 'Tasks', color: TASK_COLOR },
  { kind: 'event', label: 'Termine', color: EVENT_COLOR },
  { kind: 'mail', label: 'Mail', color: MAIL_COLOR },
  { kind: 'hub', label: 'Struktur', color: HUB_COLOR },
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const short = (value: string, limit = 24) =>
  value.length > limit ? `${value.slice(0, limit - 1)}…` : value;

function buildGraph(data: WorkspaceData): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const filesById = new Map(data.files.map((file) => [file.id, file]));
  const folderIds = new Set(data.folders.map((folder) => folder.id));

  const addHub = (
    id: string,
    label: string,
    color: string,
    path?: string,
    kind: 'hub' | 'app' | 'folder' = 'hub',
    subtitle = tr('Struktur'),
  ) => {
    if (nodes.some((node) => node.id === id)) return;
    nodes.push({ id, kind, label, subtitle, color, path });
  };

  for (const folder of data.folders) {
    addHub(
      `folder:${folder.id}`,
      folder.name,
      FOLDER_COLOR,
      `/files?folder=${folder.id}`,
      'folder',
      tr('Ordner'),
    );
  }

  for (const file of data.files) {
    const app = appById(file.app);
    if (!app) continue;
    const hubId = `hub:app:${app.id}`;
    addHub(hubId, app.name, app.accent, `/?app=${app.id}`, 'app', tr('App'));
    const fileNode: GraphNode = {
      id: `file:${file.id}`,
      kind: 'file',
      label: file.name,
      subtitle: `${app.name} · ${file.kind}`,
      color: app.accent,
      path: filePath(file) ?? undefined,
    };
    nodes.push(fileNode);
    edges.push({
      id: `app:${file.id}`,
      source: fileNode.id,
      target: hubId,
      kind: 'app',
    });
    if (file.folderId && folderIds.has(file.folderId)) {
      edges.push({
        id: `folder:${file.id}`,
        source: fileNode.id,
        target: `folder:${file.folderId}`,
        kind: 'folder',
      });
    }
  }

  if (data.tasks.length) {
    addHub('hub:yuga:tasks', tr('Tasks'), TASK_COLOR, '/yuga/tasks');
    data.tasks.forEach((task) => {
      const id = `task:${task.id}`;
      nodes.push({
        id,
        kind: 'task',
        label: task.title,
        subtitle: task.done ? tr('Erledigt') : tr('Offen'),
        color: task.done ? '#6E7683' : TASK_COLOR,
        path: '/yuga/tasks',
      });
      edges.push({ id: `task-edge:${task.id}`, source: id, target: 'hub:yuga:tasks', kind: 'task' });
    });
  }

  const events = Object.entries(data.events)
    .flatMap(([date, rows]) => rows.map((event) => ({ ...event, date })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 50);
  if (events.length) {
    addHub('hub:yuga:calendar', tr('Kalender'), EVENT_COLOR, '/yuga/calendar');
    events.forEach((event) => {
      const id = `event:${event.id}`;
      nodes.push({
        id,
        kind: 'event',
        label: event.title,
        subtitle: event.date,
        color: EVENT_COLOR,
        path: '/yuga/calendar',
      });
      edges.push({ id: `event-edge:${event.id}`, source: id, target: 'hub:yuga:calendar', kind: 'event' });
    });
  }

  const messages = (data.mailbox?.messages ?? [])
    .slice()
    .sort((a, b) => b.date - a.date)
    .slice(0, 40);
  if (messages.length) {
    addHub('hub:yuga:mail', tr('E-Mail'), MAIL_COLOR, '/yuga/mail');
    messages.forEach((message) => {
      const id = `mail:${message.id}`;
      nodes.push({
        id,
        kind: 'mail',
        label: message.subject || tr('Neue Nachricht'),
        subtitle: message.from.name || message.from.address,
        color: message.read ? '#6E7683' : MAIL_COLOR,
        path: '/yuga/mail',
      });
      edges.push({ id: `mail-edge:${message.id}`, source: id, target: 'hub:yuga:mail', kind: 'mail' });
    });
  }

  const pinned = data.pins.filter((id) => filesById.has(id));
  if (pinned.length) {
    addHub('hub:yuga:pinned', tr('Angepinnt'), PIN_COLOR, '/');
    for (const id of pinned) {
      edges.push({
        id: `pin-edge:${id}`,
        source: `file:${id}`,
        target: 'hub:yuga:pinned',
        kind: 'pin',
      });
    }
  }

  // Canvas "file link" widgets are real connections between files. Draw them
  // as graph edges so the linked files are pulled together by the layout.
  const linkedPairs = new Set<string>();
  for (const host of data.files) {
    if (host.app !== 'canvas') continue;
    const doc = host.data as
      | { elements?: { id?: string; type?: string; widget?: string; fileId?: string }[] }
      | null;
    for (const element of doc?.elements ?? []) {
      if (element.type !== 'widget' || element.widget !== 'file' || !element.fileId) continue;
      if (element.fileId === host.id || !filesById.has(element.fileId)) continue;
      const source = `file:${host.id}`;
      const target = `file:${element.fileId}`;
      const pair = [source, target].sort().join('>');
      if (linkedPairs.has(pair)) continue;
      linkedPairs.add(pair);
      edges.push({
        id: `file-link:${element.id ?? pair}`,
        source,
        target,
        kind: 'link',
      });
    }
  }

  return { nodes, edges };
}

function layoutGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
  forces: ForceSettings,
): Record<string, Point> {
  const positions: Record<string, Point> = {};
  if (!nodes.length) return positions;
  const center: Point = { x: VIEW_W / 2, y: VIEW_H / 2 - 20 };
  let seed = 42;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const radius = Math.min(330, Math.max(100, nodes.length * 10));
  nodes.forEach((node, index) => {
    const angle = (Math.PI * 2 * index) / nodes.length - Math.PI / 2;
    positions[node.id] = {
      x: center.x + Math.cos(angle) * radius + (random() - 0.5) * 50,
      y: center.y + Math.sin(angle) * radius + (random() - 0.5) * 50,
    };
  });

  const nodeIds = nodes.map((node) => node.id);
  const k = Math.sqrt((VIEW_W * VIEW_H * 0.55) / Math.max(1, nodes.length));
  for (let iteration = 0; iteration < 110; iteration += 1) {
    const displacement: Record<string, Point> = {};
    for (const id of nodeIds) displacement[id] = { x: 0, y: 0 };

    for (let i = 0; i < nodeIds.length; i += 1) {
      for (let j = i + 1; j < nodeIds.length; j += 1) {
        const left = positions[nodeIds[i]];
        const right = positions[nodeIds[j]];
        let dx = left.x - right.x;
        let dy = left.y - right.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 1) {
          dx = random() - 0.5;
          dy = random() - 0.5;
          distance = 1;
        }
        const force = ((k * k) / distance) * (forces.repel / 10);
        displacement[nodeIds[i]].x += (dx / distance) * force;
        displacement[nodeIds[i]].y += (dy / distance) * force;
        displacement[nodeIds[j]].x -= (dx / distance) * force;
        displacement[nodeIds[j]].y -= (dy / distance) * force;
      }
    }

    for (const edge of edges) {
      const source = positions[edge.source];
      const target = positions[edge.target];
      if (!source || !target) continue;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const stretch = distance - forces.distance;
      const force = ((Math.abs(stretch) * stretch) / k) * forces.link;
      displacement[edge.source].x += (dx / distance) * force;
      displacement[edge.source].y += (dy / distance) * force;
      displacement[edge.target].x -= (dx / distance) * force;
      displacement[edge.target].y -= (dy / distance) * force;
    }

    const temperature = 24 * (1 - iteration / 110);
    for (const id of nodeIds) {
      const point = positions[id];
      const disp = displacement[id];
      const length = Math.max(1, Math.hypot(disp.x, disp.y));
      point.x += (disp.x / length) * Math.min(length, temperature);
      point.y += (disp.y / length) * Math.min(length, temperature);
      // Centering keeps disconnected objects on screen.
      point.x += (center.x - point.x) * forces.center * 0.012;
      point.y += (center.y - point.y) * forces.center * 0.012;
    }
  }

  const average = nodeIds.reduce(
    (sum, id) => ({ x: sum.x + positions[id].x, y: sum.y + positions[id].y }),
    { x: 0, y: 0 },
  );
  average.x /= nodeIds.length;
  average.y /= nodeIds.length;
  for (const id of nodeIds) {
    positions[id].x += center.x - average.x;
    positions[id].y += center.y - average.y;
  }
  return positions;
}

function fitView(positions: Record<string, Point>) {
  const points = Object.values(positions);
  if (!points.length) return { zoom: 1, pan: { x: 0, y: 0 } };
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const graphWidth = Math.max(80, maxX - minX);
  const graphHeight = Math.max(80, maxY - minY);
  const zoom = clamp(Math.min((VIEW_W - 180) / graphWidth, (VIEW_H - 150) / graphHeight), 0.25, 1.5);
  return {
    zoom,
    pan: {
      x: VIEW_W / 2 - ((minX + maxX) / 2) * zoom,
      y: VIEW_H / 2 - ((minY + maxY) / 2) * zoom,
    },
  };
}

function ForceSlider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="graph-force">
      <span className="graph-force-head">
        <span>{tr(label)}</span>
        <span className="mono">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--fill': `${fill}%` } as CSSProperties}
      />
    </label>
  );
}

export function GraphView() {
  const data = useWorkspaceData();
  const navigate = useNavigate();
  const graph = useMemo(() => buildGraph(data), [data]);
  const [visible, setVisible] = useState<Record<NodeKind, boolean>>({
    file: true,
    task: true,
    event: true,
    mail: true,
    hub: true,
    app: true,
    folder: true,
  });
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [layoutRun, setLayoutRun] = useState(0);
  const [forces, setForces] = useState<ForceSettings>(DEFAULT_FORCES);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const forceHideTimer = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<
    | { kind: 'pan'; start: Point; pan: Point }
    | { kind: 'node'; id: string; offset: Point; moved: boolean }
    | null
  >(null);

  const filteredNodes = graph.nodes.filter((node) => visible[node.kind]);
  const visibleIds = new Set(filteredNodes.map((node) => node.id));
  const filteredEdges = graph.edges.filter(
    (edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target),
  );
  const layoutKey = filteredNodes.map((node) => node.id).join('|');

  useEffect(() => {
    const next = layoutGraph(filteredNodes, filteredEdges, forces);
    setPositions(next);
    const fitted = fitView(next);
    setZoom(fitted.zoom);
    setPan(fitted.pan);
    // The key captures the visible node set; layoutRun and the force values
    // force a re-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey, layoutRun, forces]);

  const pointFromEvent = (event: { clientX: number; clientY: number }): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(matrix.inverse());
  };

  const toWorld = (point: Point): Point => ({
    x: (point.x - pan.x) / zoom,
    y: (point.y - pan.y) / zoom,
  });

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    const target = (event.target as Element).closest('[data-graph-node]');
    const id = target?.getAttribute('data-graph-node');
    const point = pointFromEvent(event);
    if (id && positions[id]) {
      const world = toWorld(point);
      drag.current = {
        kind: 'node',
        id,
        offset: { x: world.x - positions[id].x, y: world.y - positions[id].y },
        moved: false,
      };
    } else {
      drag.current = { kind: 'pan', start: point, pan };
      setHovered(null);
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    const point = pointFromEvent(event);
    setCursor(toWorld(point));
    if (!state) return;
    if (state.kind === 'pan') {
      setPan({
        x: state.pan.x + point.x - state.start.x,
        y: state.pan.y + point.y - state.start.y,
      });
      return;
    }
    const world = toWorld(point);
    state.moved = true;
    setPositions((current) => ({
      ...current,
      [state.id]: { x: world.x - state.offset.x, y: world.y - state.offset.y },
    }));
  };

  /* Opening a node must not replace the graph tab. Inside the desk the iframe
     asks its parent for a new tab; on the bare route it navigates. */
  const openNode = (path: string) => {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'yuga:open-tab', path },
        window.location.origin,
      );
      return;
    }
    navigate(path);
  };

  const onPointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (state?.kind !== 'node') return;
    const node = graph.nodes.find((item) => item.id === state.id);
    if (!state.moved && node?.path) openNode(node.path);
  };

  const cancelForceHide = () => {
    if (forceHideTimer.current !== null) {
      window.clearTimeout(forceHideTimer.current);
      forceHideTimer.current = null;
    }
  };

  const scheduleForceHide = () => {
    cancelForceHide();
    if (!settingsOpen) return;
    forceHideTimer.current = window.setTimeout(() => {
      forceHideTimer.current = null;
      setSettingsOpen(false);
    }, 1200);
  };

  useEffect(() => cancelForceHide, []);

  const onWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const point = pointFromEvent(event);
    const world = toWorld(point);
    const next = clamp(zoom * (event.deltaY < 0 ? 1.12 : 0.89), 0.22, 3.5);
    setZoom(next);
    setPan({ x: point.x - world.x * next, y: point.y - world.y * next });
  };

  const fit = () => {
    const fitted = fitView(positions);
    setZoom(fitted.zoom);
    setPan(fitted.pan);
  };

  const setForce = (key: keyof ForceSettings, value: number) =>
    setForces((current) => ({ ...current, [key]: value }));

  const hoverNode = graph.nodes.find((node) => node.id === hovered);
  // Keep dots and labels legible when the whole graph is zoomed out.
  const nodeScale = 1 / zoom;

  return (
    <section className="graph-view">
      {/* One flat row: counts, filter chips and re-layout share the same line. */}
      <div className="graph-top">
        <p className="graph-counts">
          {filteredNodes.length} {tr('Knoten')} · {filteredEdges.length} {tr('Verbindungen')}
        </p>
        <div className="graph-filters">
        {FILTERS.map((filter) => {
          const count = graph.nodes.filter((node) => node.kind === filter.kind).length;
          return (
            <button
              key={filter.kind}
              className={`graph-filter ${visible[filter.kind] ? 'on' : ''}`}
              onClick={() =>
                setVisible((current) => ({ ...current, [filter.kind]: !current[filter.kind] }))
              }
            >
              <span className="dot" style={{ background: filter.color }} />
              {tr(filter.label)}
              <span className="graph-filter-count mono">{count}</span>
            </button>
          );
        })}
        </div>
        <button
          className="iconbtn"
          onClick={() => setLayoutRun((value) => value + 1)}
          title={tr('Neu anordnen')}
          aria-label={tr('Neu anordnen')}
        >
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="graph-canvas">
        {/* Forces live in the canvas: a small pill that unfolds into the panel. */}
        <div
          className={`graph-forces ${settingsOpen ? 'open' : ''}`}
          onPointerEnter={cancelForceHide}
          onPointerLeave={scheduleForceHide}
        >
          <button
            className={`graph-forces-btn ${settingsOpen ? 'on' : ''}`}
            onClick={() => setSettingsOpen((open) => !open)}
            title={tr('Kräfte')}
            aria-label={tr('Kräfte')}
            aria-expanded={settingsOpen}
          >
            <SlidersHorizontal size={13} />
            {!settingsOpen && <span>{tr('Kräfte')}</span>}
          </button>
          {settingsOpen && (
          <aside className="graph-settings">
            <div className="graph-settings-head">
              <span className="graph-settings-title mono">{tr('Kräfte')}</span>
              <button
                className="iconbtn"
                onClick={() => setSettingsOpen(false)}
                title={tr('Schließen')}
              >
                <X size={12} />
              </button>
            </div>
            <ForceSlider
              label="Zentrierkraft"
              value={forces.center}
              display={forces.center.toFixed(2)}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => setForce('center', value)}
            />
            <ForceSlider
              label="Abstoßungskraft"
              value={forces.repel}
              display={forces.repel.toFixed(2)}
              min={1}
              max={30}
              step={0.1}
              onChange={(value) => setForce('repel', value)}
            />
            <ForceSlider
              label="Linkkraft"
              value={forces.link}
              display={forces.link.toFixed(2)}
              min={0.1}
              max={4}
              step={0.05}
              onChange={(value) => setForce('link', value)}
            />
            <ForceSlider
              label="Linkabstand"
              value={forces.distance}
              display={String(Math.round(forces.distance))}
              min={40}
              max={600}
              step={10}
              onChange={(value) => setForce('distance', value)}
            />
          </aside>
          )}
        </div>

        {!data.loaded ? (
          <div className="graph-empty">{tr('Graph wird geladen …')}</div>
        ) : !filteredNodes.length ? (
          <div className="graph-empty">
            <Network size={24} />
            <strong>{tr('Noch keine Knoten')}</strong>
            <span>{tr('Lege Dateien, Tasks oder Termine an, um den Graph zu füllen.')}</span>
          </div>
        ) : (
          <svg
            ref={svgRef}
            className="graph-svg"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="xMidYMid meet"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={() => setCursor(null)}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onWheel={onWheel}
          >
            <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
              {filteredEdges.map((edge) => {
                const source = positions[edge.source];
                const target = positions[edge.target];
                if (!source || !target) return null;
                return (
                  <line
                    key={edge.id}
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                    className={`graph-edge ${edge.kind}`}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              {filteredNodes.map((node) => {
                const position = positions[node.id];
                if (!position) return null;
                const isHub = node.kind === 'hub' || node.kind === 'app' || node.kind === 'folder';
                const isHovered = hovered === node.id;
                const radius = isHub ? 10.5 : 5.6;
                // Like Obsidian, keep the wide view clean and reveal names on hover or zoom.
                const labelVisible = isHub || isHovered || (zoom > 0.55 && filteredNodes.length < 90);
                return (
                  <g
                    key={node.id}
                    data-graph-node={node.id}
                    className={`graph-node ${node.kind} ${isHovered ? 'hover' : ''}`}
                    transform={`translate(${position.x} ${position.y}) scale(${nodeScale})`}
                    onPointerEnter={() => setHovered(node.id)}
                    onPointerLeave={() => setHovered((current) => (current === node.id ? null : current))}
                  >
                    <circle
                      className="graph-node-hit"
                      r={isHub ? 19 : 13}
                      fill="transparent"
                    />
                    {isHub && (
                      <circle
                        r={radius + 7}
                        fill="none"
                        stroke={node.color}
                        strokeOpacity={0.22}
                        strokeWidth={1}
                      />
                    )}
                    {isHovered && (
                      <circle
                        r={radius + 5}
                        fill="none"
                        stroke={node.color}
                        strokeOpacity={0.65}
                        strokeWidth={1.2}
                      />
                    )}
                    <circle
                      r={radius}
                      fill={node.color}
                      fillOpacity={isHub ? 0.95 : 0.9}
                      stroke="var(--bg)"
                      strokeWidth={1.5}
                    />
                    {labelVisible && (
                      <text
                        y={radius + 12}
                        textAnchor="middle"
                        className="graph-node-label"
                      >
                        {short(node.label, isHub ? 18 : 22)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {hoverNode && (
          <div className="graph-hover">
            <span className="dot" style={{ background: hoverNode.color }} />
            <span className="graph-hover-text">
              <strong>{hoverNode.label}</strong>
              <span>{hoverNode.subtitle}</span>
            </span>
            <span className="mono">{hoverNode.kind}</span>
          </div>
        )}

        <div className="zoom-chip graph-zoom-chip">
          <button
            className="iconbtn"
            onClick={() => setZoom((value) => clamp(value / 1.2, 0.22, 3.5))}
            title={tr('Verkleinern')}
          >
            <ZoomOut />
          </button>
          <span className="zval">{Math.round(zoom * 100)}%</span>
          <button
            className="iconbtn"
            onClick={() => setZoom((value) => clamp(value * 1.2, 0.22, 3.5))}
            title={tr('Vergrößern')}
          >
            <ZoomIn />
          </button>
          <button className="iconbtn" onClick={fit} title={tr('Einpassen')}>
            <Maximize2 />
          </button>
          <span className="zoom-sep" />
          <span className="zoom-pos mono">
            x {cursor ? Math.round(cursor.x) : '—'} · y {cursor ? Math.round(cursor.y) : '—'}
          </span>
        </div>
      </div>
    </section>
  );
}
