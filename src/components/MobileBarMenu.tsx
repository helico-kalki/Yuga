import { useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { ContextMenu } from './ContextMenu';
import { tr } from '../lib/i18n';

export interface BarMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

/**
 * Menu button that holds the top-bar actions on phones and tablets. On wider
 * screens CSS hides it and the regular top-bar buttons stay visible.
 */
export function MobileBarMenu({
  items,
  label = tr('Menü'),
}: {
  items: BarMenuItem[];
  label?: string;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        type="button"
        className="bar-menu-btn"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.right, y: rect.bottom + 6 });
        }}
      >
        <Menu size={16} />
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={items.map((item) => ({
            id: item.id,
            label: item.label,
            icon: item.icon,
            hint: item.hint,
            disabled: item.disabled,
            danger: item.danger,
            onSelect: item.onSelect,
          }))}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}
