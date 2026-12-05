import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:stage/data/material_icons.dart';
import 'package:stage/main.dart';
import 'package:stage/model/deck.dart';
import 'package:stage/state/editor.dart';
import 'package:stage/ui/canvas.dart';
import 'package:stage/ui/controls.dart';
import 'package:stage/ui/present.dart';
import 'package:stage/ui/slide_rail.dart';
import 'package:stage/ui/slide_view.dart';
import 'package:stage/ui/style.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('editor builds, selects type and presents', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    expect(find.text('Stage'), findsOneWidget);
    expect(find.text('Present'), findsOneWidget);

    // A fresh deck is one empty slide, so the slide panel is showing.
    expect(find.text('PALETTE'), findsOneWidget);

    // Add a text element and confirm the typography panel renders.
    controller.addText();
    controller.stopEditing();
    await tester.pumpAndSettle();

    expect(find.text('TYPOGRAPHY'), findsOneWidget);
    expect(find.text('Line height'), findsOneWidget);
    expect(tester.takeException(), isNull);

    // Present mode should open with nothing but the slide.
    await tester.tap(find.text('Present'));
    await tester.pumpAndSettle();
    expect(find.byType(PresentPage), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Present'), findsOneWidget);

    await _tidyUp(tester, controller);
  });

  testWidgets('adding elements and slides stays within the layout', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1280, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addSlide();
    await tester.pumpAndSettle();
    expect(controller.deck.slides.length, 2);

    await tester.tap(find.text('Text'));
    await tester.pumpAndSettle();
    expect(find.text('TYPOGRAPHY'), findsOneWidget);

    controller.stopEditing();
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('icon and color sheets open cleanly', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addIcon('star');
    await tester.pumpAndSettle();
    expect(find.text('ICON'), findsOneWidget);

    await tester.tap(find.byType(PickerField).first);
    await tester.pumpAndSettle();
    expect(find.textContaining('Material icons'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.tap(find.byIcon(Icons.close_rounded).last);
    await tester.pumpAndSettle();

    await tester.tap(find.byType(ColorField).first);
    await tester.pumpAndSettle();
    expect(find.text('PALETTE'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.tap(find.byIcon(Icons.close_rounded).last);
    await tester.pumpAndSettle();

    await _tidyUp(tester, controller);
  });

  testWidgets('narrow windows get a filmstrip and a sheet panel', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(480, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    // Canvas plus a horizontal filmstrip instead of the side rails.
    expect(find.byType(SlideFilmstrip), findsOneWidget);
    expect(find.byType(SlideRail), findsNothing);
    expect(tester.takeException(), isNull);

    // The tune button opens the inspector as a bottom sheet.
    await tester.tap(find.byIcon(Icons.tune_rounded));
    await tester.pumpAndSettle();
    expect(find.text('PALETTE'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('layers, shapes, patterns and custom palettes', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addText();
    controller.stopEditing();
    controller.addIcon('star');
    controller.clearSelection();
    await tester.pumpAndSettle();

    // The layers view lists the stack top-first and selects on tap.
    await tester.tap(find.byIcon(Icons.layers_outlined));
    await tester.pumpAndSettle();
    expect(find.text('STACK'), findsOneWidget);
    expect(find.text('Icon · star'), findsOneWidget);

    await tester.tap(find.text('Icon · star'));
    await tester.pumpAndSettle();
    expect(controller.selectedElement?.kind, ElementKind.icon);

    // Picking a layer jumps straight to that element's design panel.
    expect(controller.panelView, 0);
    expect(find.text('ICON'), findsOneWidget);
    expect(tester.takeException(), isNull);

    // Shape kinds switch with live glyphs.
    controller.addShape();
    await tester.pumpAndSettle();
    expect(find.text('Shape'), findsWidgets);

    await tester.tap(find.byTooltip('Rounded'));
    await tester.pumpAndSettle();
    expect(controller.selectedElement?.shapeKind, ShapeKind.rounded);
    expect(find.text('Corner radius'), findsOneWidget);
    expect(tester.takeException(), isNull);

    // Patterns dress the slide ground.
    controller.clearSelection();
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Dots'));
    await tester.pumpAndSettle();
    expect(controller.slide.pattern, SlidePattern.dots);
    expect(tester.takeException(), isNull);

    // A custom palette captures the deck and applies on creation.
    await tester.scrollUntilVisible(
      find.text('New palette'),
      200.0,
      scrollable: find.ancestor(
        of: find.text('New palette'),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('New palette'));
    await tester.pumpAndSettle();
    expect(find.text('Create palette'), findsOneWidget);

    await tester.tap(find.text('Create palette'));
    await tester.pumpAndSettle();
    expect(controller.deck.customPalettes.length, 1);
    expect(controller.palette.name, 'Custom 1');
    expect(find.text('Edit palette'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('empty canvas drags pan, element drags do not', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    expect(controller.viewPan, Offset.zero);

    // Dragging the empty table pans the view.
    await tester.dragFrom(const Offset(200, 800), const Offset(80, 0));
    await tester.pumpAndSettle();
    expect(controller.viewPan.dx, 80);

    // Even a wild drag can't lose the slide: pan is clamped well short of
    // the requested 2000px.
    await tester.dragFrom(const Offset(200, 800), const Offset(2000, 0));
    await tester.pumpAndSettle();
    expect(controller.viewPan.dx, greaterThan(80));
    expect(controller.viewPan.dx, lessThan(1200));
    controller.resetView();
    await tester.pumpAndSettle();

    // Dragging on top of an element moves the element instead.
    controller.addIcon('star');
    await tester.pumpAndSettle();
    final panBefore = controller.viewPan;
    final xBefore = controller.selectedElement!.x;
    await tester.dragFrom(const Offset(660, 476), const Offset(50, 0));
    await tester.pumpAndSettle();
    expect(controller.viewPan, panBefore);
    expect(controller.selectedElement!.x, greaterThan(xBefore));
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('palette slots work as live color variables', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addText();
    controller.stopEditing();
    await tester.pumpAndSettle();

    await tester.tap(find.byType(ColorField).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Accent'));
    await tester.pumpAndSettle();

    final element = controller.selectedElement!;
    expect(element.colorRole, 'accent');
    expect(element.color, isNull);
    expect(controller.deck.colorFor(element), controller.deck.accent);

    controller.setDeckColor(accent: 0xFFFF0000);
    await tester.pumpAndSettle();
    expect(controller.deck.colorFor(element), 0xFFFF0000);
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('selection handles sit on the element corners', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addIcon('star');
    await tester.pumpAndSettle();

    final icon = find.descendant(
      of: find.byType(EditorCanvas),
      matching: find.byIcon(kMaterialIcons['star']!),
    );
    expect(icon, findsOneWidget);
    final corners = [
      tester.getTopLeft(icon),
      tester.getTopRight(icon),
      tester.getBottomLeft(icon),
      tester.getBottomRight(icon),
    ];

    final handles = find.descendant(
      of: find.byType(EditorCanvas),
      matching: find.byWidgetPredicate(
        (w) =>
            w is Container &&
            w.decoration is BoxDecoration &&
            (w.decoration as BoxDecoration).color == Colors.white,
      ),
    );
    expect(handles, findsNWidgets(4));
    for (var i = 0; i < 4; i++) {
      expect(
        tester.getCenter(handles.at(i)),
        within(distance: 2.0, from: corners[i]),
      );
    }
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('the insert bar splits title from text', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Add Title'));
    await tester.pumpAndSettle();
    final title = controller.selectedElement!;
    expect(title.fontSize, 96);

    await tester.tap(find.byTooltip('Add Text'));
    await tester.pumpAndSettle();
    final text = controller.selectedElement!;
    expect(text.fontSize, lessThan(title.fontSize));
    expect(text.fontWeight, lessThan(title.fontWeight));
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('tables are inserted and their cells are editable',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Add Table'));
    await tester.pumpAndSettle();
    expect(controller.selectedElement!.kind, ElementKind.table);
    expect(find.text('TABLE'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const ValueKey('table-cells')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey('table-cells')),
      'A | B | C\n1 | 2 | 3',
    );
    await tester.pumpAndSettle();
    final table = controller.selectedElement!;
    expect(table.cellAt(0), 'A');
    expect(table.cellAt(1), 'B');
    expect(table.cellAt(4), '2');
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('element defaults open from the top bar', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Element defaults'));
    await tester.pumpAndSettle();
    expect(find.text('Element defaults'), findsOneWidget);
    expect(find.text('TITLE'), findsOneWidget);
    expect(find.text('SHAPE'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();
    expect(find.text('Element defaults'), findsNothing);

    await _tidyUp(tester, controller);
  });

  testWidgets('the inspector can switch the drop shadow off', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addShape();
    await tester.pumpAndSettle();
    expect(controller.selectedElement!.shadow, isTrue);

    await tester.ensureVisible(find.text('Shadow'));
    await tester.pumpAndSettle();
    expect(find.text('EFFECTS'), findsOneWidget);

    await tester.tap(find.text('Off'));
    await tester.pumpAndSettle();
    expect(controller.selectedElement!.shadow, isFalse);
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });

  testWidgets('the selection shows the build step beside the element',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    controller.addText();
    controller.stopEditing();
    controller.addIcon('star');
    await tester.pumpAndSettle();

    final canvas = find.byType(EditorCanvas);
    // Steps are opt-in now, so give the icon one.
    controller.setAppearSelected(2);
    await tester.pumpAndSettle();
    final el = controller.selectedElement!;
    expect(el.appear, 2);

    // The step sits in a blue chip, just left of the selected element.
    final badge = find.descendant(
      of: canvas,
      matching: find.text('${el.appear}'),
    );
    expect(badge, findsOneWidget);
    final chip = tester.widget<Container>(
      find.ancestor(of: badge, matching: find.byType(Container)).first,
    );
    expect((chip.decoration! as BoxDecoration).color, T.blue);

    final icon = find.descendant(
      of: canvas,
      matching: find.byIcon(kMaterialIcons['star']!),
    );
    final badgeRect = tester.getRect(badge);
    final iconRect = tester.getRect(icon);
    expect(badgeRect.right, lessThan(iconRect.left));
    expect(badgeRect.center.dy, closeTo(iconRect.center.dy, 1.0));

    await _tidyUp(tester, controller);
  });

  testWidgets('the canvas slide is laid out at slide size and stays centered', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    final canvas = find.byType(EditorCanvas);
    final slide = find.descendant(of: canvas, matching: find.byType(SlideView));

    // Laid out in slide units, so element positions and fonts are the code's
    // — only the painted scale changes.
    expect(tester.getSize(slide), const Size(kSlideWidth, kSlideHeight));

    // The floating sidebars cover part of the canvas; the slide centers in
    // what they leave free.
    final insets = tester.widget<EditorCanvas>(canvas).insets;
    final canvasRect = tester.getRect(canvas);
    final visible = Rect.fromLTRB(
      canvasRect.left + insets.left,
      canvasRect.top + insets.top,
      canvasRect.right - insets.right,
      canvasRect.bottom - insets.bottom,
    );

    Rect paintedAtCurrentZoom() {
      final scale = controller.viewFit * controller.viewZoom;
      final painted = Rect.fromPoints(
        tester.getTopLeft(slide),
        tester.getBottomRight(slide),
      );
      expect(painted.width, closeTo(kSlideWidth * scale, 0.5));
      expect(painted.height, closeTo(kSlideHeight * scale, 0.5));
      expect(
        painted.center,
        within(distance: 1.0, from: visible.center + controller.viewPan),
      );
      return painted;
    }

    paintedAtCurrentZoom();

    // An element sits where the slide says it does, at every zoom level.
    controller.addIcon('star');
    await tester.pumpAndSettle();
    final el = controller.slide.elements.single;
    final star = find.descendant(
      of: canvas,
      matching: find.byIcon(kMaterialIcons['star']!),
    );

    void expectStarOnSlide() {
      final painted = paintedAtCurrentZoom();
      final scale = controller.viewFit * controller.viewZoom;
      expect(
        tester.getRect(star).center,
        within(
          distance: 1.0,
          from: Offset(
            painted.left + (el.x + el.w / 2) * scale,
            painted.top + (el.y + el.h / 2) * scale,
          ),
        ),
      );
    }

    expectStarOnSlide();

    // Zooming past the viewport keeps the slide whole, centered and in one
    // piece: it must not shrink to the canvas or anchor to its corner.
    controller.zoomStep(2);
    await tester.pumpAndSettle();
    expect(tester.getSize(slide), const Size(kSlideWidth, kSlideHeight));
    expect(
      paintedAtCurrentZoom().width,
      greaterThan(tester.getRect(canvas).width),
    );
    expectStarOnSlide();

    await _tidyUp(tester, controller);
  });

  testWidgets('medium windows float the inspector over the canvas', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(900, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    expect(find.byType(SlideRail), findsOneWidget);
    expect(find.byType(SlideFilmstrip), findsNothing);

    await tester.tap(find.byIcon(Icons.tune_rounded));
    await tester.pumpAndSettle();
    expect(find.text('PALETTE'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await _tidyUp(tester, controller);
  });
}

/// Unmounts the app, cancels the autosave timer and lets it settle so the
/// test binding does not complain about pending timers.
Future<void> _tidyUp(WidgetTester tester, EditorController controller) async {
  await tester.pumpWidget(const SizedBox.shrink());
  controller.dispose();
  await tester.pump(const Duration(milliseconds: 800));
}
