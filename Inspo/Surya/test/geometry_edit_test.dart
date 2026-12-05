import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vector/models/vector_object.dart';
import 'package:vector/state/canvas_state.dart';

void main() {
  group('Geometry editing', () {
    test('dragging a line vertex moves only that vertex and is undoable', () {
      final s = CanvasState()
        ..setViewport(const Size(800, 600))
        ..snapToGrid = false;
      s.setTool(ToolType.line);
      s.addLinePoint(const Offset(0, 0));
      s.addLinePoint(const Offset(50, 0));
      s.finishPath();
      s.selectAll();

      expect(s.handleAt(s.toScreen(const Offset(50, 0))), 1);
      s.beginHandleDrag(1);
      s.dragHandle(const Offset(60, 30));
      s.endHandleDrag();

      final line = s.objects.single as LineObject;
      expect(line.points, [const Offset(0, 0), const Offset(60, 30)]);

      s.undo();
      expect((s.objects.single as LineObject).points[1], const Offset(50, 0));
    });

    test('dragging a shape corner resizes from the opposite corner', () {
      final s = CanvasState()
        ..setViewport(const Size(800, 600))
        ..snapToGrid = false;
      s.setTool(ToolType.shape);
      s.beginDraft(const Offset(0, 0));
      s.updateDraft(const Offset(80, 80));
      s.commitDraft();
      s.selectAll();

      // Handle 4 is the bottom-right corner.
      expect(s.handleAt(s.toScreen(const Offset(80, 80))), 4);
      s.beginHandleDrag(4);
      s.dragHandle(const Offset(100, 120));
      s.endHandleDrag();

      final shape = s.objects.single as ShapeObject;
      expect(shape.rect, const Rect.fromLTRB(0, 0, 100, 120));
    });

    test('a click on a handle without movement leaves no undo step', () {
      final s = CanvasState()..snapToGrid = false;
      s.setTool(ToolType.line);
      s.addLinePoint(const Offset(10, 10));
      s.addLinePoint(const Offset(20, 10));
      s.finishPath();
      s.selectAll();

      s.beginHandleDrag(0);
      s.endHandleDrag();
      s.undo();
      // The undo must revert the line creation, not an empty handle step.
      expect(s.objects, isEmpty);
    });

    test('setVertexValue edits one coordinate of a point', () {
      final s = CanvasState();
      s.addPoint(const Offset(10, 20));
      s.selectAll();
      s.setVertexValue(0, x: 35);
      expect((s.objects.single as PointObject).position, const Offset(35, 20));
      s.setVertexValue(0, y: -4.5);
      expect((s.objects.single as PointObject).position, const Offset(35, -4.5));
    });

    test('setVertexValue edits a spline vertex', () {
      final s = CanvasState();
      s.setTool(ToolType.spline);
      s.addSplinePoint(const Offset(0, 0));
      s.addSplinePoint(const Offset(50, 80));
      s.addSplinePoint(const Offset(120, 20));
      s.finishSpline();
      s.selectAll();
      s.setVertexValue(1, x: 60, y: 90);
      expect((s.objects.single as SplineObject).points[1], const Offset(60, 90));
    });

    test('setBoxValue edits the box of a shape and clamps negative sizes', () {
      final s = CanvasState();
      s.setTool(ToolType.shape);
      s.beginDraft(const Offset(0, 0));
      s.updateDraft(const Offset(80, 40));
      s.commitDraft();
      s.selectAll();

      s.setBoxValue(w: 30);
      expect((s.objects.single as ShapeObject).rect, const Rect.fromLTWH(0, 0, 30, 40));
      s.setBoxValue(x: 5, h: -10);
      expect((s.objects.single as ShapeObject).rect.left, 5);
      expect((s.objects.single as ShapeObject).rect.height, 0);
    });

    test('numeric setters do nothing without a single selection', () {
      final s = CanvasState();
      s.addPoint(const Offset(0, 0));
      s.addPoint(const Offset(10, 10));
      s.selectAll();
      s.setVertexValue(0, x: 99);
      expect(s.objects.every((o) => (o as PointObject).position.dx != 99), isTrue);
    });
  });
}
