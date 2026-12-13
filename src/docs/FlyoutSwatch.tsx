import { useState } from 'react';
import { ColorPanel } from './ColorPicker';

/** A colour chip that opens the palette panel, like the pen overlay. */
export function FlyoutSwatch({
  value,
  onChange,
  title,
  ring = false,
  allowTransparent = false,
  showVariables = false,
  alpha,
  onAlpha,
  swatches,
  swatchAlpha,
  center,
  centerAlpha,
  popup,
  open,
  onToggle,
}: {
  value: string;
  onChange: (value: string) => void;
  title: string;
  /** Draw a ring instead of a solid chip, for outline colours. */
  ring?: boolean;
  allowTransparent?: boolean;
  /** The panel lists the document palette's variables. */
  showVariables?: boolean;
  alpha?: number;
  onAlpha?: (value: number) => void;
  /** Other standard colours, e.g. the highlighter inks. */
  swatches?: string[];
  /** Opacity used when a standard swatch is picked. */
  swatchAlpha?: number;
  /** Colour shown inside the ring, normally the fill under the outline. */
  center?: string;
  /** 0–1 opacity of the centre colour. */
  centerAlpha?: number;
  /** Name shared with the overlay, so only one panel is open at a time. */
  popup?: string;
  open?: boolean;
  onToggle?: () => void;
}) {
  /* Also works alone, with its own open state. */
  const [own, setOwn] = useState(false);
  const isOpen = open ?? own;
  const toggle = () => (onToggle ? onToggle() : setOwn((current) => !current));
  const solid = value !== 'transparent';
  const mix = Math.round((alpha ?? 1) * 100);
  const checker = 'repeating-conic-gradient(#2a2a2a 0% 25%, #1c1c1c 0% 50%)';
  const middle =
    center && center !== 'transparent'
      ? `color-mix(in srgb, ${center} ${Math.round((centerAlpha ?? 1) * 100)}%, transparent)`
      : null;
  /* Outline chip: the stroke as a ring around the fill colour. */
  const ringImage = `radial-gradient(circle, ${
    middle ? `${middle} 0 50%` : 'transparent 0 50%'
  }${
    solid ? `, color-mix(in srgb, ${value} ${mix}%, transparent) 52%` : ''
  }), ${checker}`;
  return (
    <span className="pen-swatch-wrap" data-popup={popup}>
      <button
        type="button"
        className={`pen-swatch${isOpen ? ' on' : ''}${ring ? ' is-ring' : ''}`}
        style={{
          /* A plain colour is a background colour; only the ring is an image. */
          backgroundColor: solid && !ring ? value : undefined,
          backgroundImage: ring
            ? ringImage
            : solid
              ? alpha !== undefined
                ? `linear-gradient(0deg, color-mix(in srgb, ${value} ${mix}%, transparent), color-mix(in srgb, ${value} ${mix}%, transparent)), ${checker}`
                : undefined
              : checker,
          backgroundSize:
            ring || (solid && alpha !== undefined) || !solid
              ? '100% 100%, 8px 8px'
              : '100% 100%',
        }}
        title={title}
        aria-label={title}
        aria-expanded={isOpen}
        onClick={toggle}
      />
      {isOpen && (
        <div className="popover pen-color-panel" onPointerDown={(e) => e.stopPropagation()}>
          <ColorPanel
            value={value}
            onChange={onChange}
            allowTransparent={allowTransparent}
            showVariables={showVariables}
            alpha={alpha}
            onAlpha={onAlpha}
            swatches={swatches}
            swatchAlpha={swatchAlpha}
          />
        </div>
      )}
    </span>
  );
}
