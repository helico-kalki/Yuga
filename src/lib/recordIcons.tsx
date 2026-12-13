/**
 * Icon set for Yuga records (tasks, appointments, database entries).
 *
 * Icons are stored as ids from the same Lucide set the rest of the app uses.
 * Older records still carry emoji; `normalizeRecordIcon` maps those onto the
 * closest icon id so rendering never falls back to an emoji.
 */
import {
  Cake,
  Check,
  Dumbbell,
  Library,
  Pin,
  ShoppingCart,
  Stethoscope,
  User,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import { FILE_ICON_OPTIONS, type FileIconOption } from './fileIcons';

export const RECORD_ICON_OPTIONS: FileIconOption[] = [
  ...FILE_ICON_OPTIONS,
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

export const RECORD_ICON_MAP: Record<string, FileIconOption> = Object.fromEntries(
  RECORD_ICON_OPTIONS.map((option) => [option.id, option]),
);

const LEGACY_ICONS: Record<string, string> = {
  '🗄️': 'database',
  '🏷️': 'tag',
  '👤': 'user',
  '📖': 'book-open',
  '🎯': 'target',
  '🍳': 'utensils',
  '📌': 'pin',
  '⭐': 'star',
  '💼': 'briefcase',
  '🏠': 'home',
  '❤️': 'heart',
  '📞': 'phone',
  '✉️': 'mail',
  '🛒': 'shopping-cart',
  '📚': 'library',
  '💡': 'lightbulb',
  '🏋️': 'dumbbell',
  '🎵': 'music',
  '📷': 'camera',
  '✅': 'check',
  '🔥': 'flame',
  '🌱': 'leaf',
  '📄': 'file-text',
  '🎂': 'cake',
  '✈️': 'plane',
  '🍽️': 'utensils',
  '🎓': 'graduation',
  '🩺': 'stethoscope',
};

/** Id of a stored icon value; old emoji are converted to their icon id. */
export function normalizeRecordIcon(value?: string | null): string {
  if (!value) return '';
  if (RECORD_ICON_MAP[value]) return value;
  return LEGACY_ICONS[value] ?? '';
}

export function RecordIcon({
  icon,
  size = 14,
  color,
  className,
  fallback,
}: {
  icon?: string | null;
  size?: number;
  color?: string;
  className?: string;
  fallback?: string;
}) {
  const id = normalizeRecordIcon(icon) || fallback;
  const option = id ? RECORD_ICON_MAP[id] : undefined;
  if (!option) return null;
  const Icon: LucideIcon = option.Icon;
  return <Icon size={size} className={className} style={color ? { color } : undefined} />;
}

export function recordIconLabel(value?: string | null): string {
  const id = normalizeRecordIcon(value);
  return id ? RECORD_ICON_MAP[id]?.label ?? id : '';
}
