import {
  CalendarDays,
  CheckSquare,
  Database,
  FolderOpen,
  Mail,
  Network,
  Settings,
  SquareTerminal,
} from 'lucide-react';
import type { MessageKey } from '../lib/i18n';

export const DOCK_LABEL_KEYS: Record<string, MessageKey> = {
  graph: 'nav.graph',
  files: 'nav.files',
  calendar: 'nav.calendar',
  tasks: 'nav.tasks',
  databases: 'nav.databases',
  mail: 'nav.mail',
  terminal: 'nav.terminal',
  settings: 'nav.settings',
};

export const DOCK_ITEMS = [
  { id: 'files', label: 'Files', path: '/', icon: FolderOpen },
  { id: 'calendar', label: 'Calendar', path: '/yuga/calendar', icon: CalendarDays },
  { id: 'tasks', label: 'Tasks', path: '/yuga/tasks', icon: CheckSquare },
  { id: 'databases', label: 'Databases', path: '/yuga/databases', icon: Database },
  { id: 'mail', label: 'Mail', path: '/yuga/mail', icon: Mail },
  { id: 'terminal', label: 'Terminal', path: '/terminal', icon: SquareTerminal },
  { id: 'graph', label: 'Graph', path: '/yuga/graph', icon: Network },
  { id: 'settings', label: 'Settings', path: '/settings', icon: Settings },
] as const;
