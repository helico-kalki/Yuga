import {
  Activity,
  Archive,
  Award,
  Bell,
  BookOpen,
  Bookmark,
  Box,
  Briefcase,
  Brush,
  Building2,
  Calculator,
  Calendar,
  Cake,
  Camera,
  ChartColumn,
  Check,
  Clipboard,
  Clock,
  Cloud,
  Code2,
  Coffee,
  Compass,
  CreditCard,
  Crown,
  Database,
  Diamond,
  Dumbbell,
  Feather,
  File as FileIcon,
  FileText,
  Film,
  Flag,
  Flame,
  Folder,
  Gift,
  Globe2,
  GraduationCap,
  Headphones,
  Heart,
  Home,
  Image as ImageIcon,
  Key,
  Laptop,
  Library,
  Leaf,
  Lightbulb,
  Link,
  Lock,
  Mail,
  Map,
  MapPin,
  Mic,
  Moon,
  Music,
  Package,
  Palette,
  Paperclip,
  PenLine,
  Pin,
  Phone,
  Plane,
  Play,
  Presentation,
  Puzzle,
  Rocket,
  Shapes,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Stethoscope,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  Target,
  Terminal,
  Trophy,
  Umbrella,
  User,
  Users,
  Utensils,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { appById } from './apps';
import type { WorkspaceFile } from './storage';

export interface FileIconOption {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const FILE_ICON_OPTIONS: FileIconOption[] = [
  { id: 'file', label: 'Datei', Icon: FileIcon },
  { id: 'file-text', label: 'Dokument', Icon: FileText },
  { id: 'pen-line', label: 'Notiz', Icon: PenLine },
  { id: 'presentation', label: 'Präsentation', Icon: Presentation },
  { id: 'calculator', label: 'Rechnung', Icon: Calculator },
  { id: 'film', label: 'Video', Icon: Film },
  { id: 'music', label: 'Musik', Icon: Music },
  { id: 'image', label: 'Bild', Icon: ImageIcon },
  { id: 'shapes', label: 'Grafik', Icon: Shapes },
  { id: 'map', label: 'Karte', Icon: Map },
  { id: 'folder', label: 'Ordner', Icon: Folder },
  { id: 'star', label: 'Stern', Icon: Star },
  { id: 'bookmark', label: 'Lesezeichen', Icon: Bookmark },
  { id: 'briefcase', label: 'Arbeit', Icon: Briefcase },
  { id: 'code', label: 'Code', Icon: Code2 },
  { id: 'globe', label: 'Web', Icon: Globe2 },
  { id: 'palette', label: 'Farbe', Icon: Palette },
  { id: 'database', label: 'Datenbank', Icon: Database },
  { id: 'camera', label: 'Kamera', Icon: Camera },
  { id: 'sparkles', label: 'Funke', Icon: Sparkles },
  { id: 'activity', label: 'Aktivität', Icon: Activity },
  { id: 'archive', label: 'Archiv', Icon: Archive },
  { id: 'award', label: 'Auszeichnung', Icon: Award },
  { id: 'bell', label: 'Glocke', Icon: Bell },
  { id: 'book-open', label: 'Buch', Icon: BookOpen },
  { id: 'box', label: 'Kiste', Icon: Box },
  { id: 'brush', label: 'Pinsel', Icon: Brush },
  { id: 'building', label: 'Gebäude', Icon: Building2 },
  { id: 'calendar', label: 'Kalender', Icon: Calendar },
  { id: 'chart', label: 'Diagramm', Icon: ChartColumn },
  { id: 'clipboard', label: 'Zwischenablage', Icon: Clipboard },
  { id: 'clock', label: 'Uhr', Icon: Clock },
  { id: 'cloud', label: 'Wolke', Icon: Cloud },
  { id: 'coffee', label: 'Kaffee', Icon: Coffee },
  { id: 'compass', label: 'Kompass', Icon: Compass },
  { id: 'credit-card', label: 'Karte', Icon: CreditCard },
  { id: 'crown', label: 'Krone', Icon: Crown },
  { id: 'diamond', label: 'Diamant', Icon: Diamond },
  { id: 'feather', label: 'Feder', Icon: Feather },
  { id: 'flame', label: 'Feuer', Icon: Flame },
  { id: 'flag', label: 'Flagge', Icon: Flag },
  { id: 'gift', label: 'Geschenk', Icon: Gift },
  { id: 'graduation', label: 'Abschluss', Icon: GraduationCap },
  { id: 'headphones', label: 'Kopfhörer', Icon: Headphones },
  { id: 'heart', label: 'Herz', Icon: Heart },
  { id: 'home', label: 'Zuhause', Icon: Home },
  { id: 'key', label: 'Schlüssel', Icon: Key },
  { id: 'laptop', label: 'Laptop', Icon: Laptop },
  { id: 'leaf', label: 'Blatt', Icon: Leaf },
  { id: 'lightbulb', label: 'Idee', Icon: Lightbulb },
  { id: 'link', label: 'Link', Icon: Link },
  { id: 'lock', label: 'Schloss', Icon: Lock },
  { id: 'mail', label: 'Mail', Icon: Mail },
  { id: 'map-pin', label: 'Ort', Icon: MapPin },
  { id: 'mic', label: 'Mikrofon', Icon: Mic },
  { id: 'moon', label: 'Mond', Icon: Moon },
  { id: 'package', label: 'Paket', Icon: Package },
  { id: 'paperclip', label: 'Klammer', Icon: Paperclip },
  { id: 'phone', label: 'Telefon', Icon: Phone },
  { id: 'plane', label: 'Flug', Icon: Plane },
  { id: 'play', label: 'Wiedergabe', Icon: Play },
  { id: 'puzzle', label: 'Puzzle', Icon: Puzzle },
  { id: 'rocket', label: 'Rakete', Icon: Rocket },
  { id: 'shield', label: 'Schutz', Icon: Shield },
  { id: 'shopping-bag', label: 'Einkauf', Icon: ShoppingBag },
  { id: 'smartphone', label: 'Handy', Icon: Smartphone },
  { id: 'tag', label: 'Etikett', Icon: Tag },
  { id: 'target', label: 'Ziel', Icon: Target },
  { id: 'terminal', label: 'Terminal', Icon: Terminal },
  { id: 'trophy', label: 'Pokal', Icon: Trophy },
  { id: 'umbrella', label: 'Schirm', Icon: Umbrella },
  { id: 'users', label: 'Team', Icon: Users },
  { id: 'wallet', label: 'Geldbeutel', Icon: Wallet },
  { id: 'wrench', label: 'Werkzeug', Icon: Wrench },
  { id: 'zap', label: 'Blitz', Icon: Zap },
  { id: 'pin', label: 'Pin', Icon: Pin },
  { id: 'user', label: 'Person', Icon: User },
  { id: 'library', label: 'Sammlung', Icon: Library },
  { id: 'cake', label: 'Geburtstag', Icon: Cake },
  { id: 'utensils', label: 'Essen', Icon: Utensils },
  { id: 'dumbbell', label: 'Sport', Icon: Dumbbell },
  { id: 'stethoscope', label: 'Arzt', Icon: Stethoscope },
  { id: 'shopping-cart', label: 'Einkaufswagen', Icon: ShoppingCart },
  { id: 'check', label: 'Erledigt', Icon: Check },
];

export const FILE_ICON_MAP: Record<string, FileIconOption> = Object.fromEntries(
  FILE_ICON_OPTIONS.map((option) => [option.id, option]),
);

const APP_ICON: Record<string, string> = {
  text: 'file-text',
  canvas: 'pen-line',
  vid: 'film',
  pics: 'image',
  map: 'map',
  form: 'box',
  code: 'code',
  files: 'folder',
  yuga: 'file',
};

/* Records without their own icon still get a fitting one. */
const YUGA_KIND_ICON: Record<string, string> = {
  appointment: 'calendar',
  task: 'clipboard',
  dbtable: 'database',
  dbentry: 'file-text',
};

type FileLook = {
  app: WorkspaceFile['app'] | string;
  meta?: Record<string, unknown>;
  kind?: string;
  data?: unknown;
};

const customIcon = (file: FileLook) =>
  typeof file.meta?.icon === 'string' ? file.meta.icon : undefined;

/** An appointment or task keeps the icon the user picked in its editor. */
const recordIcon = (file: FileLook) => {
  const data = file.data as { icon?: unknown } | null;
  const icon = typeof data?.icon === 'string' ? data.icon : undefined;
  return icon && FILE_ICON_MAP[icon] ? icon : undefined;
};

export function fileIconKey(file: FileLook): string {
  const key = customIcon(file) ?? recordIcon(file);
  if (key && FILE_ICON_MAP[key]) return key;
  const kindIcon = file.kind ? YUGA_KIND_ICON[file.kind] : undefined;
  if (file.app === 'yuga' && kindIcon) return kindIcon;
  return APP_ICON[file.app] ?? 'file';
}

export function fileIconColor(file: FileLook, fallback: string): string {
  const color = file.meta?.iconColor;
  if (typeof color === 'string' && color) return color;
  const data = file.data as { color?: unknown } | null;
  return typeof data?.color === 'string' && data.color ? data.color : fallback;
}

export function FileGlyph({
  file,
  size = 14,
  color,
  className,
}: {
  file: FileLook;
  size?: number;
  color?: string;
  className?: string;
}) {
  const Icon = FILE_ICON_MAP[fileIconKey(file)]?.Icon ?? FileIcon;
  const fallback = appById(file.app)?.accent ?? 'currentColor';
  return (
    <Icon
      size={size}
      className={className}
      style={{ color: color ?? fileIconColor(file, fallback) }}
    />
  );
}
