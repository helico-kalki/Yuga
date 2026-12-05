import 'dart:math' as math;
import 'dart:ui' show PointMode;

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/vector_object.dart';
import '../state/canvas_state.dart';
import '../theme/app_theme.dart';

enum _Drag { none, pan, move, draw, line, zoomRect, marquee, handle }

/// Infinite canvas: handles pointer input and paints the document.
class CanvasView extends StatefulWidget {
  const CanvasView({super.key, required this.state});

  final CanvasState state;

  @override
  State<CanvasView> createState() => _CanvasViewState();
}

class _CanvasViewState extends State<CanvasView> {
  _Drag _drag = _Drag.none;
  Offset _lastScreen = Offset.zero;
  Offset _downScreen = Offset.zero;
  bool _marqueeAdditive = false;

  CanvasState get s => widget.state;

  bool get _panMode => s.spaceHeld || s.tool == ToolType.pan;

  MouseCursor get _cursor {
    if (_drag == _Drag.pan) return SystemMouseCursors.grabbing;
    if (s.spaceHeld) return SystemMouseCursors.grab;
    switch (s.tool) {
      case ToolType.select:
        return _drag == _Drag.move ? SystemMouseCursors.move : SystemMouseCursors.basic;
      case ToolType.pan:
        return SystemMouseCursors.grab;
      case ToolType.zoom:
        return SystemMouseCursors.zoomIn;
      case ToolType.point:
      case ToolType.line:
      case ToolType.shape:
      case ToolType.spline:
        return SystemMouseCursors.precise;
    }
  }

  void _onDown(PointerDownEvent e) {
    final pos = e.localPosition;
    final world = s.toWorld(pos);
    _lastScreen = pos;
    _downScreen = pos;

    final middle = e.buttons & kMiddleMouseButton != 0;
    final primary = e.buttons & kPrimaryMouseButton != 0;
    if (middle || (primary && _panMode)) {
      _drag = _Drag.pan;
      return;
    }
    // Right-click finishes the line or spline being placed.
    if (e.buttons & kSecondaryMouseButton != 0) {
      s.finishPath();
      return;
    }
    if (!primary) return;

    final keys = HardwareKeyboard.instance;
    switch (s.tool) {
      case ToolType.select:
        final handle = s.handleAt(pos);
        if (handle != null) {
          _drag = _Drag.handle;
          s.beginHandleDrag(handle);
          return;
        }
        final hit = s.hitAt(world);
        if (hit == null) {
          // Empty space: start a marquee. Shift keeps the existing selection.
          _marqueeAdditive = keys.isShiftPressed;
          if (!_marqueeAdditive) s.clearSelection();
          _drag = _Drag.marquee;
          s.setSelectionMarquee(Rect.fromPoints(pos, pos));
        } else {
          s.selectAt(world, toggle: keys.isShiftPressed);
          if (s.selectedIds.contains(hit.id)) {
            _drag = _Drag.move;
            s.beginMove(world);
          }
        }
      case ToolType.pan:
        break;
      case ToolType.zoom:
        if (keys.isAltPressed || keys.isShiftPressed) {
          s.zoomAt(pos, 1 / 1.5);
        } else {
          _drag = _Drag.zoomRect;
          s.setZoomRect(Rect.fromPoints(pos, pos));
        }
      case ToolType.point:
        s.addPoint(world);
      case ToolType.spline:
        s.addSplinePoint(world);
      case ToolType.line:
        // Each click adds a vertex; a drag also adds the release point as a vertex.
        s.addLinePoint(world, constrain: keys.isShiftPressed);
        _drag = _Drag.line;
      case ToolType.shape:
        _drag = _Drag.draw;
        s.beginDraft(world);
    }
  }

  void _onMove(PointerMoveEvent e) {
    final pos = e.localPosition;
    final world = s.toWorld(pos);
    switch (_drag) {
      case _Drag.pan:
        s.panBy(pos - _lastScreen);
      case _Drag.move:
        s.dragMove(world);
      case _Drag.handle:
        s.dragHandle(world);
      case _Drag.draw:
        final keys = HardwareKeyboard.instance;
        s.updateDraft(
          world,
          constrain: keys.isShiftPressed,
          fromCentre: keys.isAltPressed,
        );
      case _Drag.zoomRect:
        s.setZoomRect(Rect.fromPoints(_downScreen, pos));
      case _Drag.marquee:
        s.setSelectionMarquee(Rect.fromPoints(_downScreen, pos));
      case _Drag.line:
      case _Drag.none:
        break;
    }
    s.setCursor(pos);
    _lastScreen = pos;
  }

  void _finishDrag() {
    switch (_drag) {
      case _Drag.draw:
        s.commitDraft();
      case _Drag.line:
        final moved = (_lastScreen - _downScreen).distance > 4;
        if (moved && s.isDrawingLine) {
          s.addLinePoint(
            s.toWorld(_lastScreen),
            constrain: HardwareKeyboard.instance.isShiftPressed,
          );
        }
      case _Drag.move:
        s.endMove();
      case _Drag.handle:
        s.endHandleDrag();
      case _Drag.zoomRect:
        final rect = s.zoomRect;
        s.setZoomRect(null);
        if (rect == null || (rect.width < 4 && rect.height < 4)) {
          s.zoomAt(_lastScreen, 1.5);
        } else {
          s.zoomToScreenRect(rect);
        }
      case _Drag.marquee:
        final rect = s.selectionMarquee;
        s.setSelectionMarquee(null);
        if (rect != null) {
          s.selectInRect(
            Rect.fromPoints(s.toWorld(rect.topLeft), s.toWorld(rect.bottomRight)),
            additive: _marqueeAdditive,
          );
        }
      case _Drag.pan:
      case _Drag.none:
        break;
    }
    _drag = _Drag.none;
  }

  void _onUp(PointerUpEvent e) {
    _lastScreen = e.localPosition;
    _finishDrag();
  }

  void _onCancel(PointerCancelEvent e) {
    if (_drag == _Drag.draw) s.cancelDraft();
    _finishDrag();
  }

  void _onScroll(PointerSignalEvent event) {
    if (event is! PointerScrollEvent) return;
    final keys = HardwareKeyboard.instance;
    if (keys.isControlPressed || keys.isMetaPressed) {
      s.zoomAt(event.localPosition, math.exp(-event.scrollDelta.dy * 0.0015));
    } else {
      s.panBy(-event.scrollDelta);
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        s.setViewport(constraints.biggest);
        return ListenableBuilder(
          listenable: s,
          builder: (context, _) => MouseRegion(
            cursor: _cursor,
            onExit: (_) => s.setCursor(null),
            child: Listener(
              behavior: HitTestBehavior.opaque,
              onPointerDown: _onDown,
              onPointerMove: _onMove,
              onPointerHover: (e) => s.setCursor(e.localPosition),
              onPointerUp: _onUp,
              onPointerCancel: _onCancel,
              onPointerSignal: _onScroll,
              // Clip so strokes outside the viewport don't paint over the menus and panels.
              child: ClipRect(
                child: CustomPaint(
                  size: Size.infinite,
                  painter: CanvasPainter(s),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Paints the grid, all objects, the draft, the selection and the marquees.
class CanvasPainter extends CustomPainter {
  CanvasPainter(this.state) : super(repaint: state);

  final CanvasState state;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = AppTheme.contentBackground);
    _paintGrid(canvas, size);

    for (final obj in state.objects) {
      _paintObject(canvas, obj, 1);
    }
    final draft = state.draft;
    if (draft != null) _paintObject(canvas, draft, 0.6);
    _paintPathDraft(canvas);

    final selected = state.selectedObjects;
    for (final obj in selected) {
      _paintOutline(canvas, obj.bounds, AppTheme.textSecondary);
    }
    final single = state.singleSelected;
    if (single != null) {
      _paintHandles(canvas, CanvasState.handlesOf(single));
    }
    if (selected.length > 1) {
      final group = selected.map((o) => o.bounds).reduce((a, b) => a.expandToInclude(b));
      _paintOutline(canvas, group, AppTheme.calendarColor);
    }

    _paintMarquee(canvas, state.zoomRect, AppTheme.calendarColor);
    _paintMarquee(canvas, state.selectionMarquee, AppTheme.calendarColor);
  }

  void _paintGrid(Canvas canvas, Size size) {
    final step = state.gridStep;
    final topLeft = state.toWorld(Offset.zero);
    final bottomRight = state.toWorld(Offset(size.width, size.height));
    final startX = (topLeft.dx / step).floorToDouble() * step;
    final startY = (topLeft.dy / step).floorToDouble() * step;

    final dots = <Offset>[];
    for (var x = startX; x <= bottomRight.dx; x += step) {
      for (var y = startY; y <= bottomRight.dy; y += step) {
        dots.add(state.toScreen(Offset(x, y)));
      }
    }
    canvas.drawPoints(
      PointMode.points,
      dots,
      Paint()
        ..color = Colors.white.withAlpha(38)
        ..strokeWidth = 1.5
        ..strokeCap = StrokeCap.round,
    );
  }

  void _paintObject(Canvas canvas, VectorObject obj, double opacity) {
    final base = obj.color.withValues(alpha: obj.color.a * opacity);
    final stroke = Paint()
      ..color = base
      ..style = PaintingStyle.stroke
      ..strokeWidth = state.strokePx(obj.strokeWidth)
      ..strokeCap = StrokeCap.round
      ..isAntiAlias = true;
    final fill = Paint()
      ..color = base.withValues(alpha: base.a * 0.12)
      ..style = PaintingStyle.fill;

    switch (obj) {
      case PointObject():
        canvas.drawCircle(
          state.toScreen(obj.position),
          3.5 + obj.strokeWidth,
          Paint()..color = base,
        );
      case LineObject():
        final path = polylinePath(obj.points.map(state.toScreen).toList(), closed: obj.closed);
        if (obj.filled) canvas.drawPath(path, fill);
        canvas.drawPath(path, stroke);
      case ShapeObject():
        final r = Rect.fromPoints(
          state.toScreen(obj.rect.topLeft),
          state.toScreen(obj.rect.bottomRight),
        );
        final path = shapePath(obj.kind, r);
        if (obj.filled) canvas.drawPath(path, fill);
        canvas.drawPath(path, stroke);
      case SplineObject():
        final path = splinePath(obj.points.map(state.toScreen).toList(), closed: obj.closed);
        if (obj.filled) canvas.drawPath(path, fill);
        canvas.drawPath(path, stroke);
    }
  }

  /// Control points and a preview curve (to the cursor) for a spline being placed.
  void _paintPathDraft(Canvas canvas) {
    final tool = state.tool;
    if (tool != ToolType.line && tool != ToolType.spline) return;
    final placed = tool == ToolType.line ? state.linePoints : state.splinePoints;
    if (placed.isEmpty) return;
    final cursor = state.cursorWorld;
    final points = [
      for (final p in placed) state.toScreen(p),
      if (cursor != null) state.toScreen(cursor),
    ];
    final color = state.currentColor;
    if (points.length >= 2) {
      final preview = tool == ToolType.spline ? splinePath(points) : polylinePath(points);
      canvas.drawPath(
        preview,
        Paint()
          ..color = color.withAlpha(150)
          ..style = PaintingStyle.stroke
          ..strokeWidth = state.strokePx(state.currentStrokeWidth)
          ..strokeCap = StrokeCap.round
          ..isAntiAlias = true,
      );
    }
    // Ring the first point when the next click would close the path.
    if (cursor != null && state.wouldClose(cursor)) {
      canvas.drawCircle(
        state.toScreen(placed.first),
        8,
        Paint()
          ..color = AppTheme.calendarColor
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
    }
    canvas.drawPoints(
      PointMode.points,
      [for (final p in placed) state.toScreen(p)],
      Paint()
        ..color = color
        ..strokeWidth = 6
        ..strokeCap = StrokeCap.round,
    );
  }

  void _paintOutline(Canvas canvas, Rect world, Color color) {
    final r = Rect.fromPoints(state.toScreen(world.topLeft), state.toScreen(world.bottomRight))
        .inflate(4);
    canvas.drawRect(
      r,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
  }

  /// Square handles at the given world points (vertices or box handles).
  void _paintHandles(Canvas canvas, List<Offset> world) {
    final fill = Paint()..color = AppTheme.contentBackground;
    final outline = Paint()
      ..color = AppTheme.textPrimary
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    for (final p in world) {
      final handle = Rect.fromCenter(center: state.toScreen(p), width: 7, height: 7);
      canvas.drawRect(handle, fill);
      canvas.drawRect(handle, outline);
    }
  }

  void _paintMarquee(Canvas canvas, Rect? rect, Color color) {
    if (rect == null) return;
    canvas.drawRect(rect, Paint()..color = color.withAlpha(40));
    canvas.drawRect(
      rect,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
  }

  @override
  bool shouldRepaint(covariant CanvasPainter oldDelegate) => oldDelegate.state != state;
}
