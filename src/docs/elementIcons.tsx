import {
  AlarmClock,
  Axis3d,
  ArrowLeftRight,
  BarChart3,
  Calculator,
  CalendarDays,
  ChartLine,
  Circle,
  CircleHelp,
  Code2,
  CloudSun,
  Coins,
  Contact,
  Crown,
  Diamond,
  Dices,
  Disc3,
  Earth,
  FileStack,
  FileText,
  Film,
  FolderOpen,
  StickyNote,
  GalleryHorizontalEnd,
  Globe2,
  Hexagon,
  History,
  Image as ImageIcon,
  Link2,
  Mail,
  MapPin,
  Minus,
  Pin,
  Music2,
  PenTool,
  Play,
  Quote,
  Repeat2,
  Shapes,
  Smile,
  Square,
  SquareCheckBig,
  Sigma,
  Star,
  Table2,
  Timer,
  TimerReset,
  TrendingUp,
  Triangle,
  Type,
  Vote,
  type LucideIcon,
} from 'lucide-react';
import type { DocElement, ShapeKind, WidgetKind } from './types';

const WIDGET_ICONS: Record<WidgetKind, LucideIcon> = {
  link: Link2,
  file: FileText,
  filecard: FolderOpen,
  site: Globe2,
  pdf: FileStack,
  date: CalendarDays,
  contact: Contact,
  place: MapPin,
  quote: Quote,
  task: SquareCheckBig,
  emoji: Smile,
  symbol: Shapes,
  timer: Timer,
  interval: Repeat2,
  stopwatch: TimerReset,
  alarm: AlarmClock,
  worldclock: Earth,
  metronome: Music2,
  tuner: Music2,
  weather: CloudSun,
  stock: TrendingUp,
  calculator: Calculator,
  unit: ArrowLeftRight,
  equation: Sigma,
  graph: ChartLine,
  graph3d: Axis3d,
  chart: BarChart3,
  mathtable: Table2,
  flashcard: GalleryHorizontalEnd,
  quiz: CircleHelp,
  poll: Vote,
  wheel: Disc3,
  dice: Dices,
  coin: Coins,
  chess: Crown,
  audio: Play,
  video: Film,
  pinned: Pin,
  recent: History,
  tasks: SquareCheckBig,
  mail: Mail,
  minimizable: StickyNote,
  compromised: StickyNote,
};

const SHAPE_ICONS: Record<ShapeKind, LucideIcon> = {
  rect: Square,
  ellipse: Circle,
  triangle: Triangle,
  diamond: Diamond,
  star: Star,
  ngon: Hexagon,
};

export function WidgetIcon({ kind, size = 12 }: { kind: WidgetKind; size?: number }) {
  const Icon = WIDGET_ICONS[kind];
  return <Icon size={size} />;
}

export function ElementIcon({ el }: { el: DocElement }) {
  const size = 12;
  if (el.type === 'note') return <Type size={size} />;
  if (el.type === 'shape') {
    const Icon = SHAPE_ICONS[el.shape];
    return <Icon size={size} />;
  }
  if (el.type === 'stroke') return <PenTool size={size} />;
  if (el.type === 'line') return <Minus size={size} />;
  if (el.type === 'image') return <ImageIcon size={size} />;
  if (el.type === 'table') return <Table2 size={size} />;
  if (el.type === 'widget') return <WidgetIcon kind={el.widget} />;
  return <Code2 size={size} />;
}
