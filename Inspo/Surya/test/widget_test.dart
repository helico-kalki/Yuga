import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vector/models/vector_object.dart';
import 'package:vector/services/document_io.dart';
import 'package:vector/state/canvas_state.dart';

void main() {
  group('CanvasState viewport', () {
    test('zoomAt keeps the point under the cursor fixed', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      const cursor = Offset(300, 200);
      final before = s.toWorld(cursor);
      s.zoomAt(cursor, 2.5);
      expect(s.zoom, closeTo(2.5, 1e-9));
      final after = s.toWorld(cursor);
      expect(after.dx, closeTo(before.dx, 1e-6));
      expect(after.dy, closeTo(before.dy, 1e-6));
    });

    test('zoom is clamped to the allowed range', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      s.zoomAt(Offset.zero, 1e6);
      expect(s.zoom, CanvasState.maxZoom);
      s.zoomAt(Offset.zero, 1e-9);
      expect(s.zoom, CanvasState.minZoom);
    });

    test('panBy moves the view', () {
      final s = CanvasState();
      s.panBy(const Offset(10, -5));
      expect(s.pan, const Offset(10, -5));
      expect(s.toScreen(Offset.zero), const Offset(10, -5));
    });

    test('zoomToScreenRect fits the marquee into the viewport', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      const marquee = Rect.fromLTWH(100, 100, 200, 100);
      final worldCentre = s.toWorld(marquee.center);
      s.zoomToScreenRect(marquee);
      // Width limits the fit: 800 / 200 = 4x.
      expect(s.zoom, closeTo(4, 1e-9));
      final centre = s.toScreen(worldCentre);
      expect(centre.dx, closeTo(400, 1e-6));
      expect(centre.dy, closeTo(300, 1e-6));
    });
  });

  group('Shape construction', () {
    test('centre-radius method draws a circle whose radius is the drag distance', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      s.setShapeKind(ShapeKind.ellipse);
      s.setShapeMethod(ShapeMethod.centreRadius);
      s.beginDraft(const Offset(10, 10));
      s.updateDraft(const Offset(13, 14));
      final draft = s.draft as ShapeObject;
      expect(draft.rect.center.dx, closeTo(10, 1e-9));
      expect(draft.rect.center.dy, closeTo(10, 1e-9));
      expect(draft.rect.width, closeTo(10, 1e-9));
      expect(draft.rect.height, closeTo(10, 1e-9));
    });

    test('nut and washer have a hole, so the centre is outside the outline', () {
      const rect = Rect.fromLTWH(0, 0, 100, 100);
      for (final kind in [ShapeKind.nut, ShapeKind.washer]) {
        final path = shapePath(kind, rect);
        expect(path.contains(rect.center), isFalse, reason: kind.name);
        expect(path.contains(const Offset(10, 50)), isTrue, reason: kind.name);
      }
    });

    test('layers selection picks one object by id', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      s.addPoint(const Offset(0, 0));
      s.addPoint(const Offset(20, 20));
      final first = s.objects.first.id;
      s.selectById(first);
      expect(s.selectedIds, {first});
    });
  });

  group('CanvasState objects', () {
    test('line tool places points and finishes with finishPath', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      s.setTool(ToolType.line);
      s.addLinePoint(const Offset(0, 0));
      s.addLinePoint(const Offset(50, 50));
      expect(s.isDrawingLine, isTrue);
      s.finishPath();
      expect(s.objects.length, 1);
      expect(s.objects.first, isA<LineObject>());
      expect(s.isDrawingLine, isFalse);
    });

    test('a click without drag places a default-size shape centred on the click', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      s.setTool(ToolType.shape);
      s.beginDraft(const Offset(50, 50));
      s.updateDraft(const Offset(50.5, 50.5));
      s.commitDraft();
      expect(s.objects, hasLength(1));
      final shape = s.objects.single as ShapeObject;
      expect(shape.rect.center, const Offset(50, 50));
      expect(shape.rect.size, CanvasState.defaultShapeSize);
      expect(s.selectedIds, isEmpty, reason: 'drawn shapes must not show a selection box');
    });

    test('shape tool cycles through every kind and wraps around', () {
      final s = CanvasState();
      final seen = <ShapeKind>[];
      for (var i = 0; i < ShapeKind.values.length; i++) {
        s.activateShapeTool();
        seen.add(s.shapeKind);
      }
      expect(s.tool, ToolType.shape);
      expect(seen.toSet(), ShapeKind.values.toSet());
      expect(s.shapeKind, ShapeKind.values.last);
      s.activateShapeTool();
      expect(s.shapeKind, ShapeKind.rectangle);
    });

    test('drawn lines and shapes are not selected after release', () {
      final s = CanvasState();
      s.setTool(ToolType.line);
      s.beginDraft(const Offset(0, 0));
      s.updateDraft(const Offset(100, 0));
      s.commitDraft();
      expect(s.selectedIds, isEmpty);
    });

    test('spline is placed point by point and finished without selection', () {
      final s = CanvasState();
      s.setTool(ToolType.spline);
      s.addSplinePoint(const Offset(0, 0));
      s.addSplinePoint(const Offset(50, 80));
      s.addSplinePoint(const Offset(120, 20));
      expect(s.isDrawingSpline, isTrue);
      s.finishSpline();
      expect(s.isDrawingSpline, isFalse);
      expect(s.objects.single, isA<SplineObject>());
      expect(s.selectedIds, isEmpty);
    });

    test('new shape kinds have outlines inside their bounds', () {
      const rect = Rect.fromLTWH(0, 0, 100, 60);
      for (final kind in ShapeKind.values) {
        final bounds = shapePath(kind, rect).getBounds();
        expect(rect.inflate(0.5).contains(bounds.topLeft), isTrue, reason: kind.name);
        expect(rect.inflate(0.5).contains(bounds.bottomRight), isTrue, reason: kind.name);
      }
    });

    test('selected shape changes kind when another kind is picked, and is undoable', () {
      final s = CanvasState();
      s.setTool(ToolType.shape);
      s.beginDraft(const Offset(0, 0));
      s.updateDraft(const Offset(80, 80));
      s.commitDraft();
      s.selectAll();
      s.setShapeKind(ShapeKind.star);
      expect((s.objects.single as ShapeObject).kind, ShapeKind.star);
      s.undo();
      expect((s.objects.single as ShapeObject).kind, ShapeKind.rectangle);
    });

    test('select, move and delete a point', () {
      final s = CanvasState();
      s.addPoint(const Offset(100, 100));
      s.selectAt(const Offset(101, 100));
      expect(s.selectedObjects.single, isA<PointObject>());
      s.beginMove(const Offset(101, 100));
      s.dragMove(const Offset(121, 100));
      s.endMove();
      expect((s.objects.single as PointObject).position, const Offset(120, 100));
      s.deleteSelected();
      expect(s.objects, isEmpty);
    });

    test('undo and redo restore the document', () {
      final s = CanvasState();
      s.addPoint(const Offset(10, 10));
      s.addPoint(const Offset(20, 20));
      expect(s.objects.length, 2);
      s.undo();
      expect(s.objects.length, 1);
      s.redo();
      expect(s.objects.length, 2);
    });

    test('a click without movement leaves no undo step', () {
      final s = CanvasState();
      s.addPoint(const Offset(100, 100));
      s.selectAt(const Offset(100, 100));
      s.beginMove(const Offset(100, 100));
      s.endMove();
      s.undo();
      expect(s.objects, isEmpty);
    });

    test('marquee selects touching objects, shift adds to selection', () {
      final s = CanvasState();
      s.addPoint(const Offset(10, 10));
      s.addPoint(const Offset(200, 200));
      s.selectInRect(const Rect.fromLTRB(0, 0, 50, 50));
      expect(s.selectedIds.length, 1);
      s.selectInRect(const Rect.fromLTRB(150, 150, 250, 250), additive: true);
      expect(s.selectedIds.length, 2);
    });

    test('snapping rounds points to the grid', () {
      // At zoom 1.5 the grid step is 1 mm.
      final s = CanvasState()
        ..snapToGrid = true
        ..zoom = 1.5;
      expect(s.snapPoint(const Offset(12.4, 27.6)), const Offset(12, 28));
    });

    test('shift constrains lines to 45 degree steps', () {
      final s = CanvasState();
      s.setTool(ToolType.line);
      s.addLinePoint(Offset.zero);
      s.addLinePoint(const Offset(100, 10), constrain: true);
      final end = s.linePoints.last;
      expect(end.dy, closeTo(0, 1e-6));
      expect(end.dx, closeTo(Offset(100, 10).distance, 1e-6));
    });

    test('colour change restyles the selection and is undoable', () {
      final s = CanvasState();
      s.addPoint(const Offset(10, 10));
      s.setColor(stylePalette[3]);
      expect(s.objects.single.color, stylePalette[3]);
      s.undo();
      expect(s.objects.single.color, isNot(stylePalette[3]));
    });

    test('JSON round-trip keeps objects and styles', () {
      final s = CanvasState();
      s.addPoint(const Offset(1, 2));
      s.setTool(ToolType.shape);
      s.beginDraft(const Offset(0, 0));
      s.updateDraft(const Offset(40, 30));
      s.commitDraft();
      final json = s.toJsonString();

      final loaded = CanvasState()..loadJsonString(json);
      expect(loaded.objects.length, 2);
      expect(loaded.objects[0], isA<PointObject>());
      expect((loaded.objects[1] as ShapeObject).rect, const Rect.fromLTRB(0, 0, 40, 30));
      expect(() => loaded.loadJsonString('{"format":"other"}'), throwsFormatException);
    });

    test('SVG export contains one element per object', () {
      final svg = toSvg([
        const LineObject(id: 1, color: Color(0xFF0094FF), strokeWidth: 2, points: [Offset(0, 0), Offset(10, 10), Offset(0, 20)], closed: true, filled: true),
        const ShapeObject(
          id: 2,
          color: Color(0xFFFFD800),
          strokeWidth: 1,
          rect: Rect.fromLTWH(0, 0, 10, 10),
          kind: ShapeKind.ellipse,
        ),
      ]);
      expect(svg, contains('<ellipse'));
      expect(svg, contains('mm"'));
      // The closed, filled polyline keeps all three vertices and closes its outline.
      final line = RegExp(r'<path d="([^"]*)"[^>]*fill-opacity').firstMatch(svg);
      expect(line, isNotNull);
      expect(line!.group(1), endsWith('Z'));
      expect(svg, contains('#0094ff'));
    });

    test('line and spline close into filled shapes on the first point', () {
      final s = CanvasState()..setViewport(const Size(800, 600));
      s.setTool(ToolType.line);
      s.addLinePoint(const Offset(0, 0));
      s.addLinePoint(const Offset(20, 0));
      s.addLinePoint(const Offset(20, 20));
      expect(s.wouldClose(const Offset(0, 0)), isTrue);
      s.addLinePoint(const Offset(0, 0));
      expect(s.isDrawingLine, isFalse);
      final line = s.objects.single as LineObject;
      expect(line.closed, isTrue);
      expect(line.points.length, 3);

      s.setTool(ToolType.spline);
      s.addSplinePoint(const Offset(0, 0));
      s.addSplinePoint(const Offset(20, 0));
      s.addSplinePoint(const Offset(20, 20));
      s.addSplinePoint(const Offset(0, 0));
      expect(s.isDrawingSpline, isFalse);
      expect((s.objects.last as SplineObject).closed, isTrue);
    });

    test('documents are saved in mm and reload unchanged', () {
      final s = CanvasState();
      s.addPoint(const Offset(12.5, 7));
      final text = s.toJsonString();
      expect(text, contains('"units": "mm"'));
      final loaded = CanvasState()..loadJsonString(text);
      expect((loaded.objects.single as PointObject).position, const Offset(12.5, 7));
    });

    test('reorderSelected moves objects to front and back and is undoable', () {
      final s = CanvasState();
      s.addPoint(const Offset(0, 0));
      s.addPoint(const Offset(10, 0));
      s.addPoint(const Offset(20, 0));
      final first = s.objects.first.id;
      s.selectAt(const Offset(0, 0));
      s.reorderSelected(toFront: true);
      expect(s.objects.last.id, first);
      s.reorderSelected(toFront: true);
      expect(s.objects.last.id, first);
      s.reorderSelected(toFront: false);
      expect(s.objects.first.id, first);
      s.undo();
      expect(s.objects.last.id, first);
    });

    test('hit testing for line and ellipse', () {
      const line = LineObject(
        id: 1,
        color: Color(0xFF0094FF),
        strokeWidth: 2,
        points: [Offset(0, 0), Offset(100, 0)],
      );
      expect(line.hitTest(const Offset(50, 2), 3), isTrue);
      expect(line.hitTest(const Offset(50, 10), 3), isFalse);

      const ellipse = ShapeObject(
        id: 2,
        color: Color(0xFF0094FF),
        strokeWidth: 2,
        rect: Rect.fromLTWH(0, 0, 100, 100),
        kind: ShapeKind.ellipse,
      );
      expect(ellipse.hitTest(const Offset(50, 50), 1), isTrue);
      expect(ellipse.hitTest(const Offset(2, 2), 1), isFalse);
    });
  });
}
