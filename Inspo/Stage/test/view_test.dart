import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stage/model/deck.dart';
import 'package:stage/model/palettes.dart';
import 'package:stage/state/editor.dart';

void main() {
  test('canvas zoom clamps, steps and resets', () {
    final controller = EditorController.inMemory();

    expect(controller.viewZoom, 1.0);

    controller.setZoom(99);
    expect(controller.viewZoom, 5.0);

    controller.setZoom(0.01);
    expect(controller.viewZoom, 0.2);

    controller.setZoom(1.0);
    controller.zoomStep(1.25);
    expect(controller.viewZoom, 1.25);

    controller.panBy(const Offset(10, 20));
    controller.resetView();
    expect(controller.viewZoom, 1.0);
    expect(controller.viewPan, Offset.zero);

    controller.dispose();
  });

  test('element order follows a top-first id list', () {
    final controller = EditorController.inMemory();
    controller.addText();
    controller.stopEditing();
    controller.addIcon('star');
    controller.clearSelection();
    final bottom = controller.slide.elements.first.id;
    final top = controller.slide.elements.last.id;

    // Flip the stack: top-first means the text goes on top.
    controller.setElementOrder([bottom, top]);
    expect(controller.slide.elements.first.id, top);
    expect(controller.slide.elements.last.id, bottom);

    controller.dispose();
  });

  test('custom palettes are created, applied and removed', () {
    final controller = EditorController.inMemory();
    const custom = StagePalette(
      id: 'pal-1',
      name: 'Mine',
      background: 0xFF112233,
      surface: 0xFF445566,
      ink: 0xFF778899,
      muted: 0xFFAABBCC,
      accent: 0xFFDDEEFF,
      custom: true,
    );

    controller.addCustomPalette(custom);
    expect(controller.allPalettes.first.id, 'pal-1');
    expect(controller.palette.name, 'Mine');
    expect(controller.deck.background, 0xFF112233);

    controller.updateCustomPalette(custom.copyWith(name: 'Renamed'));
    expect(controller.palette.name, 'Renamed');
    expect(controller.deck.customPalettes.single.name, 'Renamed');

    controller.deleteCustomPalette('pal-1');
    expect(controller.deck.customPalettes, isEmpty);
    expect(controller.deck.paletteId, 'mono');
    // The deck keeps the custom colors even after the swatch is gone.
    expect(controller.deck.background, 0xFF112233);

    controller.dispose();
  });

  test('new elements carry no build step until one is set', () {
    final controller = EditorController.inMemory();
    controller.addTitle();
    controller.stopEditing();
    controller.addText();
    controller.stopEditing();
    controller.addIcon();
    controller.clearSelection();
    controller.addShape();
    controller.clearSelection();
    controller.addTable();

    // Inserting is not sequencing: everything is on the slide from the start.
    expect(controller.slide.elements.map((e) => e.appear), [0, 0, 0, 0, 0]);

    // A step is opt-in, and can be cleared again.
    controller.select(controller.slide.elements.first.id);
    controller.setAppearSelected(2);
    expect(controller.selectedElement?.appear, 2);
    controller.setAppearSelected(0);
    expect(controller.selectedElement?.appear, 0);

    // A duplicate keeps the step it copied.
    controller.setAppearSelected(3);
    controller.duplicateSelected();
    expect(controller.selectedElement?.appear, 3);

    controller.dispose();
  });

  test('title and text presets follow the deck defaults', () {
    final controller = EditorController.inMemory();

    controller.addTitle();
    final title = controller.selectedElement!;
    expect(title.fontSize, 96);
    expect(title.fontWeight, 600);
    controller.stopEditing();

    controller.addText();
    final text = controller.selectedElement!;
    expect(text.fontSize, lessThan(title.fontSize));
    expect(text.fontWeight, lessThan(title.fontWeight));

    // Defaults are editable, undoable and saved with the deck.
    controller.updateDefaults((d) {
      d.titleSize = 120;
      d.textSize = 24;
      d.textWeight = 300;
      d.iconSize = 120;
      d.shapeWidth = 400;
      d.shapeHeight = 240;
    });
    controller.addTitle();
    expect(controller.selectedElement!.fontSize, 120);
    controller.addText();
    expect(controller.selectedElement!.fontSize, 24);
    expect(controller.selectedElement!.fontWeight, 300);
    controller.addIcon();
    expect(controller.selectedElement!.w, 120);
    controller.addShape();
    expect(controller.selectedElement!.w, 400);
    expect(controller.selectedElement!.h, 240);

    final restored = StageDeck.fromJson(controller.deck.toJson());
    expect(restored.defaults.textSize, 24);
    expect(restored.defaults.shapeHeight, 240);

    controller.dispose();
  });

  test('arrows are shapes and survive a round trip', () {
    final controller = EditorController.inMemory();

    controller.addShape(ShapeKind.arrow);
    expect(controller.selectedElement!.kind, ElementKind.shape);
    expect(controller.selectedElement!.shapeKind, ShapeKind.arrow);
    controller.addShape(ShapeKind.doubleArrow);
    expect(controller.selectedElement!.shapeKind, ShapeKind.doubleArrow);

    final restored = StageDeck.fromJson(controller.deck.toJson());
    final last = restored.slides.first.elements.last;
    expect(last.shapeKind, ShapeKind.doubleArrow);

    controller.dispose();
  });

  test('tables keep their grid through edits and a round trip', () {
    final controller = EditorController.inMemory();

    controller.addTable();
    final table = controller.selectedElement!;
    expect(table.kind, ElementKind.table);
    expect(table.tableRows, 3);
    expect(table.tableCols, 3);
    expect(table.tableHeader, isTrue);
    expect(table.cellAt(0), 'Column 1');

    controller.mutateSelected((el) {
      el.setCell(0, 'Name');
      el.setCell(4, 'Ada');
      el.resizeTable(4, 2);
    });
    expect(table.tableRows, 4);
    expect(table.tableCols, 2);
    expect(table.cellAt(0), 'Name');
    expect(table.cellAt(1), 'Column 2');
    expect(table.cellAt(3), 'Ada');
    expect(table.cellAt(6), '');

    final restored = StageDeck.fromJson(controller.deck.toJson());
    final right = restored.slides.first.elements.single;
    expect(right.tableRows, 4);
    expect(right.tableCols, 2);
    expect(right.cellAt(0), 'Name');
    expect(right.cellAt(3), 'Ada');

    controller.dispose();
  });

  test('elements carry a drop shadow unless it is switched off', () {
    final controller = EditorController.inMemory();

    controller.addText();
    controller.stopEditing();
    expect(controller.selectedElement!.shadow, isTrue);
    controller.addIcon('star');
    expect(controller.selectedElement!.shadow, isTrue);
    controller.addShape();
    final shape = controller.selectedElement!;
    expect(shape.shadow, isTrue);

    // Off is saved, and stays off through a round trip.
    controller.mutateSelected((el) => el.shadow = false);
    final restored = StageDeck.fromJson(controller.deck.toJson());
    expect(restored.slides.first.elements.last.shadow, isFalse);
    expect(restored.slides.first.elements.first.shadow, isTrue);

    controller.dispose();
  });

  test('icons default to the accent slot', () {
    final controller = EditorController.inMemory();
    controller.addIcon('star');
    final icon = controller.selectedElement!;

    expect(icon.colorRole, 'accent');
    expect(controller.deck.colorFor(icon), controller.deck.accent);

    // Icons saved before the slot existed still read as accent.
    controller.mutateSelected((el) => el.colorRole = null);
    expect(controller.deck.colorFor(icon), controller.deck.accent);

    controller.dispose();
  });

  test('palette slots behave as live variables', () {
    final controller = EditorController.inMemory();
    controller.addText();
    controller.stopEditing();

    controller.mutateSelected((el) {
      el.color = null;
      el.colorRole = 'accent';
    });
    final el = controller.selectedElement!;
    expect(controller.deck.colorFor(el), controller.deck.accent);

    // Recoloring the palette repaints the element with no further edits.
    controller.setDeckColor(accent: 0xFFFF0000);
    expect(controller.deck.colorFor(el), 0xFFFF0000);

    // An explicit hex value still beats the slot.
    controller.mutateSelected((el) => el.color = 0xFF00FF00);
    expect(controller.deck.colorFor(el), 0xFF00FF00);

    controller.dispose();
  });

  test('slide ground and pattern can follow palette slots', () {
    final controller = EditorController.inMemory();

    controller.setSlideBackground(null, 'surface');
    expect(controller.slide.backgroundRole, 'surface');
    expect(
      controller.deck.slideBackground(controller.slide),
      controller.deck.surface,
    );

    controller.setPatternColor(null, 'accent');
    expect(
      controller.deck.patternColorFor(controller.slide),
      controller.deck.accent,
    );

    // Hex still wins and clears the slot.
    controller.setSlideBackground(0xFF123456);
    expect(controller.slide.backgroundRole, isNull);
    expect(controller.deck.slideBackground(controller.slide), 0xFF123456);

    controller.dispose();
  });

  test('pattern setters stick to the current slide', () {
    final controller = EditorController.inMemory();

    controller.setSlidePattern(SlidePattern.dots);
    controller.setPatternColor(0xFF123456);
    controller.setPatternScale(2.0);

    expect(controller.slide.pattern, SlidePattern.dots);
    expect(controller.slide.patternColor, 0xFF123456);
    expect(controller.slide.patternScale, 2.0);

    controller.dispose();
  });

  test('pan clamping keeps the slide on screen', () {
    const viewport = Size(972, 848);
    const fit = 0.5325;
    const scale = fit; // zoom 1
    // A modest pan passes straight through.
    expect(
      clampViewPan(const Offset(80, 0), scale, viewport),
      const Offset(80, 0),
    );
    // A wild pan stops with 120px of slide still visible.
    expect(clampViewPan(const Offset(5000, 0), scale, viewport).dx, 792);
    expect(clampViewPan(const Offset(-5000, 0), scale, viewport).dx, -792);
    // Zoomed-out slides still can't leave the viewport.
    expect(
      clampViewPan(const Offset(5000, 40), 0.02, viewport),
      const Offset(382, 40),
    );
    // In a viewport narrower than the margin budget, pan locks centered.
    expect(
      clampViewPan(const Offset(80, 0), 0.02, const Size(200, 848)),
      Offset.zero,
    );
  });

  test('zoom extremes are tamed', () {
    final controller = EditorController.inMemory();
    controller.viewFit = 0.5325;
    controller.viewSize = const Size(972, 848);
    const viewport = Size(972, 848);
    const center = Offset(486, 424);

    // A single x5 event only doubles the zoom.
    controller.zoomAt(center, 5.0, 0.5325, viewport);
    expect(controller.viewZoom, 2.0);

    // Stepped zoom holds the view center.
    controller.resetView();
    controller.setPan(const Offset(100, 50));
    controller.zoomStep(1.25);
    expect(controller.viewZoom, 1.25);
    expect(controller.viewPan, const Offset(125, 62.5));

    controller.dispose();
  });

  test('actual size derives from the reported fit scale', () {
    final controller = EditorController.inMemory();

    controller.viewFit = 0.5;
    controller.zoomActual();
    expect(controller.viewZoom, 2.0);
    expect(controller.viewPan, Offset.zero);

    controller.dispose();
  });
}
