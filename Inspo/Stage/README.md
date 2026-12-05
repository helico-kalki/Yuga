# Stage

A quiet editor for slides that look designed. Built with Flutter for the web.

Stage deliberately has no design templates. You get type, icons, shapes and
curated palettes, and a right-hand sidebar that exposes every decision —
family, weight, tracking, leading, alignment, color, opacity, radius.

## What's inside

- **2,146 Flutter icons.** Generated from the Flutter SDK's `Icons` class
  (`tool/gen_icons.mjs`), searchable in a grid and sized like type.
- **Every Google Font.** The full family list comes from the `google_fonts`
  package, previewed in its own typeface. Geist and Geist Mono are bundled so
  the interface never waits on the network.
- **10 palettes, plus your own.** Mono, Ink, Paper, Cobalt, Forest, Clay,
  Signal, Rose, Sky, Slate — or capture the deck's current colors as a custom
  palette, saved with the deck. Palette entries are live variables: point any
  element, slide ground or pattern at Ground, Surface, Ink, Muted or Accent
  and editing the palette repaints everything that references it.
- **Background patterns.** Dots, grid, lines, diagonal and checker dress the
  slide ground, with automatic contrast or a color of your choosing.
- **Six shape kinds.** Rectangle, rounded rectangle (adjustable corners),
  ellipse, pill, triangle and diamond. Outlines dress the fill instead of
  knocking it out.
- **No templates.** Slides are blank canvases in a 1600×900 space, scaled to
  whatever screen you're on.
- **Smart guides.** Dragging snaps to slide edges, centers and other elements'
  edges.
- **Layers panel.** The sidebar lists the slide's elements top-first: click to
  jump straight into editing that element, drag to restack.
- **Build sequences.** Every element carries a number (1, 2, 3 …) for the order
  it enters on a slide; present mode fades them in one after another.
- **PDF export.** One full-bleed page per slide, rendered at 2× and handed to
  the browser as a download.
- **In-place text editing.** Double-click any text block.
- **Undo/redo and autosave.** The deck is stored in local storage as you work.
- **Present mode.** Arrow keys, space or click to advance; Esc to exit.

## Run it

```bash
flutter pub get
flutter run -d chrome
```

## Build

```bash
flutter build web --release --no-tree-shake-icons
```

`--no-tree-shake-icons` is required: the icon picker resolves `IconData` by name
at runtime, so the compiler cannot statically prune the icon font.

## Layout of the code

```
lib/model/         deck, slide and element model + palettes (pure Dart, JSON)
lib/state/         EditorController: selection, history, autosave
lib/ui/canvas.dart interactive slide surface (drag, resize, snap, text edit)
lib/ui/inspector.dart  the right sidebar
lib/ui/pickers.dart    font, icon and color sheets
lib/ui/present.dart    presentation mode
lib/ui/export_pdf.dart slide capture and PDF assembly
lib/data/          generated Material icon catalog
```

## Shortcuts

| Action | Keys |
| --- | --- |
| Undo / redo | ⌘Z / ⇧⌘Z (Ctrl on Windows) |
| Duplicate element | ⌘D |
| Delete element | ⌫ or Delete |
| Nudge | Arrow keys (⇧ for 10px) |
| Add text / icon / shape | T / I / S |
| Zoom in / out / fit / actual | + / − / 0 / 1 |
| Pan | Drag empty canvas, wheel, middle-drag, or Space + drag |
| Deselect / stop editing | Esc |
| Present | ⌘↵ |
| Advance / go back | → / space, ← |

To regenerate the icon catalog after a Flutter upgrade: `node tool/gen_icons.mjs`.
