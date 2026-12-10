import type { ReactNode } from 'react';
import { Pop } from '../components/Pop';
import { TEXT_FONTS, fontFamilyValue, fontStack, type FontDef } from '../lib/fonts';

/** All text faces, plus the current value when it is not one of them. */
export function fontChoices(current: string): FontDef[] {
  const list = TEXT_FONTS.map((font) => ({ ...font }));
  if (!list.some((font) => font.family === current)) {
    list.unshift({
      family: current,
      label: current,
      group: 'Sans',
      stack: fontStack(current),
    });
  }
  return list;
}

/**
 * The font menu of the text app, shared with the other editors so every app
 * offers the same faces in the same preview list.
 */
export function FontMenu({
  value,
  onPick,
  trigger,
  align = 'left',
}: {
  value: string;
  onPick: (family: string) => void;
  trigger: (open: boolean) => ReactNode;
  align?: 'left' | 'right';
}) {
  const choices = fontChoices(value);
  return (
    <Pop align={align} className="font-menu" trigger={trigger}>
      {(close) => (
        <div className="font-menu-list">
          {choices.map((font) => (
            <button
              key={font.family}
              className={`menu-item font-preview ${font.family === value ? 'active' : ''}`}
              style={{ fontFamily: font.stack }}
              onClick={() => {
                onPick(font.family);
                close();
              }}
            >
              {font.label}
            </button>
          ))}
        </div>
      )}
    </Pop>
  );
}

/** `fontFamily` mark value for a face, quoted when CSS needs it. */
export const fontMark = (family: string) => fontFamilyValue(family);
