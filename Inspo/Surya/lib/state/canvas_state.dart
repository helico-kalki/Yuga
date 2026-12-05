import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../models/vector_object.dart';

/// Document and viewport state for the canvas.
///
/// Coordinates: world -> screen is `screen = world * zoom + pan`.
class CanvasState extends ChangeNotifier {
  static const double minZoom = 0.05;
  static const double maxZoom = 64;
  static const double hitTolerancePx = 6;
  static const double minDrawPx = 3;
  static const double pasteOffset = 10;
  static const int historyLimit = 100;
  static const Size defaultShapeSize = Size(30, 20); // mm
  static const List<double> _gridSteps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

  final List<VectorObject> _objects = [];
  final List<List<VectorObject>> _undoStack = [];
  final List<List<VectorObject>> _redoStack = [];
  final Set<int> _selected = {};
  final List<Offset> _splinePoints = [];
  final List<Offset> _linePoints = [];
  List<VectorObject> _clipboard = [];
  int _nextId = 1;

  List<VectorObject> get objects => List.unmodifiable(_objects);
  Set<int> get selectedIds => Set.unmodifiable(_selected);
  List<VectorObject> get selectedObjects => _objects.where((o) => _selected.contains(o.id)).toList();
  bool get canUndo => _undoStack.isNotEmpty;
  bool get canRedo => _redoStack.isNotEmpty;
  bool get hasClipboard => _clipboard.isNotEmpty;

  ToolType tool = ToolType.select;
  ShapeKind shapeKind = ShapeKind.rectangle;
  ShapeMethod shapeMethod = ShapeMethod.corner;
  Color currentColor = stylePalette.first;
  double currentStrokeWidth = 0.5; // mm
  bool snapToGrid = false;
  bool currentFilled = false;

  double zoom = 1;
  Offset pan = Offset.zero;
  Size viewport = Size.zero;

  VectorObject? draft;
  Offset? _draftAnchor;

  /// Zoom-tool marquee in screen coordinates.
  Rect? zoomRect;

  /// Select-tool marquee in screen coordinates.
  Rect? selectionMarquee;

  /// Last known pointer position in world coordinates (for the status bar).
  Offset? cursorWorld;

  bool spaceHeld = false;

  Map<int, VectorObject>? _moveOrigin;
  Offset? _moveStart;
  Rect? _moveBounds;
  bool _moveChanged = false;

  // ---------- Grid & coordinates ----------

  /// World-space distance between grid lines; adapts so the grid stays readable.
  double get gridStep {
    final px = pxPerWorld;
    for (final step in _gridSteps) {
      if (step * px >= 12) return step;
    }
    return _gridSteps.last;
  }

  Offset snapPoint(Offset world) {
    if (!snapToGrid) return world;
    final g = gridStep;
    return Offset((world.dx / g).round() * g, (world.dy / g).round() * g);
  }

  /// Screen pixels per world unit (millimetre) at the current zoom.
  double get pxPerWorld => zoom * pxPerMm;

  /// Stroke width in mm as screen pixels; never below half a pixel.
  double strokePx(double mm) => math.max(0.5, mm * pxPerWorld);

  Offset toWorld(Offset screen) => (screen - pan) / pxPerWorld;

  Offset toScreen(Offset world) => world * pxPerWorld + pan;

  Offset get viewportCenter => Offset(viewport.width / 2, viewport.height / 2);

  // ---------- Tools & style ----------

  void setTool(ToolType value) {
    if (tool == value) return;
    tool = value;
    draft = null;
    _draftAnchor = null;
    _splinePoints.clear();
    _linePoints.clear();
    notifyListeners();
  }

  /// The shape tool cycles through its kinds when re-selected.
  void activateShapeTool() {
    if (tool == ToolType.shape) {
      setShapeKind(ShapeKind.values[(shapeKind.index + 1) % ShapeKind.values.length]);
    } else {
      setTool(ToolType.shape);
    }
  }

  /// Picks a shape kind and switches to the shape tool.
  void setShapeKind(ShapeKind kind) {
    shapeKind = kind;
    // Changing the kind while shapes are selected restyles them too.
    final changes = selectedObjects.any((o) => o is ShapeObject && o.kind != kind);
    if (changes) {
      _checkpoint();
      _mapSelected((o) => o is ShapeObject ? o.withKind(kind) : o);
    }
    setTool(ToolType.shape);
    notifyListeners();
  }

  /// Chooses how new shapes are placed. Changing it does not restyle existing objects.
  void setShapeMethod(ShapeMethod method) {
    if (shapeMethod == method) return;
    shapeMethod = method;
    notifyListeners();
  }

  void setFilled(bool value) {
    currentFilled = value;
    if (_selected.isNotEmpty) {
      _checkpoint();
      _mapSelected((o) => switch (o) {
            ShapeObject() => o.withFilled(value),
            LineObject() => o.withFilled(value),
            SplineObject() => o.withFilled(value),
            _ => o,
          });
    }
    notifyListeners();
  }

  void setColor(Color color) {
    currentColor = color;
    if (_selected.isNotEmpty) {
      _checkpoint();
      _restyleSelected(color: color);
    }
    notifyListeners();
  }

  void setStrokeWidth(double width) {
    currentStrokeWidth = width;
    if (_selected.isNotEmpty) {
      _checkpoint();
      _restyleSelected(strokeWidth: width);
    }
    notifyListeners();
  }

  void toggleSnap() {
    snapToGrid = !snapToGrid;
    notifyListeners();
  }

  void setSpaceHeld(bool value) {
    if (spaceHeld == value) return;
    spaceHeld = value;
    notifyListeners();
  }

  // ---------- Undo / redo ----------

  void _checkpoint() {
    _undoStack.add(List.of(_objects));
    if (_undoStack.length > historyLimit) _undoStack.removeAt(0);
    _redoStack.clear();
  }

  void undo() {
    if (_undoStack.isEmpty) return;
    _redoStack.add(List.of(_objects));
    _restore(_undoStack.removeLast());
  }

  void redo() {
    if (_redoStack.isEmpty) return;
    _undoStack.add(List.of(_objects));
    _restore(_redoStack.removeLast());
  }

  void _restore(List<VectorObject> snapshot) {
    _objects
      ..clear()
      ..addAll(snapshot);
    _selected.removeWhere((id) => !_objects.any((o) => o.id == id));
    notifyListeners();
  }

  // ---------- Viewport ----------

  void setViewport(Size size) {
    viewport = size;
  }

  void panBy(Offset delta) {
    pan += delta;
    notifyListeners();
  }

  /// Zooms by [factor] while keeping the world point under [screenPoint] fixed.
  void zoomAt(Offset screenPoint, double factor) {
    final newZoom = (zoom * factor).clamp(minZoom, maxZoom).toDouble();
    final ratio = newZoom / zoom;
    pan = screenPoint - (screenPoint - pan) * ratio;
    zoom = newZoom;
    notifyListeners();
  }

  void zoomByStep(double factor) => zoomAt(viewportCenter, factor);

  void resetZoom() {
    final worldCenter = toWorld(viewportCenter);
    zoom = 1;
    pan = viewportCenter - worldCenter * pxPerWorld;
    notifyListeners();
  }

  /// Zooms and centres so that the screen-space [rect] fills the viewport.
  void zoomToScreenRect(Rect rect) {
    if (rect.width < 2 || rect.height < 2 || viewport.isEmpty) return;
    final fitX = viewport.width / rect.width;
    final fitY = viewport.height / rect.height;
    final newZoom = (zoom * math.min(fitX, fitY)).clamp(minZoom, maxZoom).toDouble();
    final worldCenter = toWorld(rect.center);
    zoom = newZoom;
    pan = viewportCenter - worldCenter * pxPerWorld;
    notifyListeners();
  }

  void setZoomRect(Rect? rect) {
    zoomRect = rect;
    notifyListeners();
  }

  void setSelectionMarquee(Rect? rect) {
    selectionMarquee = rect;
    notifyListeners();
  }

  void setCursor(Offset? screen) {
    cursorWorld = screen == null ? null : toWorld(screen);
    notifyListeners();
  }

  // ---------- Creation ----------

  int _newId() => _nextId++;

  void addPoint(Offset world) {
    _checkpoint();
    final id = _newId();
    _objects.add(PointObject(
      id: id,
      color: currentColor,
      strokeWidth: currentStrokeWidth,
      position: snapPoint(world),
    ));
    _setSelection({id});
    notifyListeners();
  }

  /// Starts a shape draft anchored at [world].
  void beginDraft(Offset world) {
    final start = snapPoint(world);
    _draftAnchor = start;
    draft = ShapeObject(
      id: _newId(),
      color: currentColor,
      strokeWidth: currentStrokeWidth,
      rect: Rect.fromPoints(start, start),
      kind: shapeKind,
      filled: currentFilled,
    );
    notifyListeners();
  }

  /// Updates the draft. With [constrain] (Shift), lines snap to 45° steps and
  /// shapes become squares / circles.
  void updateDraft(Offset world, {bool constrain = false, bool fromCentre = false}) {
    final current = draft;
    final anchor = _draftAnchor;
    if (current == null || anchor == null) return;
    final p = snapPoint(world);
    if (current is ShapeObject) {
      var d = p - anchor;
      if (constrain) {
        final side = math.max(d.dx.abs(), d.dy.abs());
        d = Offset(d.dx < 0 ? -side : side, d.dy < 0 ? -side : side);
      }
      // Alt draws outward from the anchor, which becomes the centre.
      // Centre-radius draws a circle (or regular shape) with the pointer distance as radius.
      final rect = shapeMethod == ShapeMethod.centreRadius
          ? Rect.fromCircle(center: anchor, radius: d.distance)
          : (fromCentre || shapeMethod == ShapeMethod.centre)
          ? Rect.fromCenter(center: anchor, width: d.dx.abs() * 2, height: d.dy.abs() * 2)
          : Rect.fromPoints(anchor, anchor + d);
      draft = ShapeObject(
        id: current.id,
        color: current.color,
        strokeWidth: current.strokeWidth,
        rect: rect,
        kind: current.kind,
        filled: current.filled,
      );
    }
    notifyListeners();
  }

  static Offset _constrainAngle(Offset anchor, Offset p) {
    final d = p - anchor;
    final length = d.distance;
    if (length == 0) return p;
    const step = math.pi / 4;
    final angle = (math.atan2(d.dy, d.dx) / step).round() * step;
    return anchor + Offset(math.cos(angle), math.sin(angle)) * length;
  }

  /// Finishes the draft. Lines smaller than a few screen pixels are discarded.
  /// A shape released without a drag becomes a default-sized shape centred on the click.
  /// Finished lines and shapes are not selected, so no selection box is shown.
  void commitDraft() {
    final current = draft;
    final anchor = _draftAnchor;
    draft = null;
    _draftAnchor = null;
    if (current == null) {
      notifyListeners();
      return;
    }
    final size = current.bounds.size;
    final minWorld = minDrawPx / pxPerWorld;
    final tiny = size.width < minWorld && size.height < minWorld;
    if (!tiny) {
      _checkpoint();
      _objects.add(current);
      _selected.clear();
    } else if (current is ShapeObject && anchor != null) {
      _checkpoint();
      _objects.add(ShapeObject(
        id: current.id,
        color: current.color,
        strokeWidth: current.strokeWidth,
        rect: Rect.fromCenter(
          center: anchor,
          width: defaultShapeSize.width,
          height: defaultShapeSize.height,
        ),
        kind: current.kind,
        filled: current.filled,
      ));
      _selected.clear();
    }
    notifyListeners();
  }

  /// Cancels the line/shape draft and any spline being placed.
  void cancelDraft() {
    draft = null;
    _draftAnchor = null;
    _splinePoints.clear();
    _linePoints.clear();
    notifyListeners();
  }

  // ---------- Spline ----------

  List<Offset> get splinePoints => List.unmodifiable(_splinePoints);

  bool get isDrawingSpline => _splinePoints.isNotEmpty;

  // ---------- Polylines (line tool) ----------

  List<Offset> get linePoints => List.unmodifiable(_linePoints);

  bool get isDrawingLine => _linePoints.isNotEmpty;

  /// Distance in world units that counts as "on" a point (used to close a path).
  double get pickTolerance => hitTolerancePx / pxPerWorld;

  /// True when [world] is on the first point and there are enough points to close.
  bool _nearStart(List<Offset> points, Offset world) =>
      points.length >= 3 && (world - points.first).distance <= pickTolerance;

  /// Whether a click at [world] would close the path being drawn.
  bool wouldClose(Offset world) => switch (tool) {
        ToolType.line => _nearStart(_linePoints, world),
        ToolType.spline => _nearStart(_splinePoints, world),
        _ => false,
      };

  /// Adds a vertex to the polyline. [constrain] (Shift) snaps the new segment to 45°.
  /// Clicking the first vertex again closes the loop and finishes the shape.
  void addLinePoint(Offset world, {bool constrain = false}) {
    if (tool != ToolType.line) return;
    if (_nearStart(_linePoints, world)) {
      finishLine(closed: true);
      return;
    }
    var p = snapPoint(world);
    if (_linePoints.isNotEmpty) {
      if (constrain) p = _constrainAngle(_linePoints.last, p);
      if ((p - _linePoints.last).distance < 1e-6) return;
    }
    _linePoints.add(p);
    notifyListeners();
  }

  /// Creates the polyline from the placed vertices. Needs two points, or three to close.
  void finishLine({bool closed = false}) {
    if (_linePoints.length < (closed ? 3 : 2)) {
      cancelDraft();
      return;
    }
    _checkpoint();
    _objects.add(LineObject(
      id: _newId(),
      color: currentColor,
      strokeWidth: currentStrokeWidth,
      points: List.of(_linePoints),
      closed: closed,
      filled: closed && currentFilled,
    ));
    _linePoints.clear();
    _selected.clear();
    notifyListeners();
  }

  /// Finishes whichever path is being placed (Enter or right-click).
  void finishPath() {
    if (tool == ToolType.line) finishLine();
    if (tool == ToolType.spline) finishSpline();
  }

  /// Adds a control point to the spline being drawn. Clicking the first point closes it.
  void addSplinePoint(Offset world) {
    if (tool != ToolType.spline) return;
    if (_nearStart(_splinePoints, world)) {
      finishSpline(closed: true);
      return;
    }
    final p = snapPoint(world);
    if (_splinePoints.isNotEmpty && (p - _splinePoints.last).distance < 1e-6) return;
    _splinePoints.add(p);
    notifyListeners();
  }

  void undoSplinePoint() {
    if (_splinePoints.isEmpty) return;
    _splinePoints.removeLast();
    notifyListeners();
  }

  /// Creates the smooth curve from the placed points. Needs two points, or three to close.
  void finishSpline({bool closed = false}) {
    if (_splinePoints.length < (closed ? 3 : 2)) {
      cancelDraft();
      return;
    }
    _checkpoint();
    _objects.add(SplineObject(
      id: _newId(),
      color: currentColor,
      strokeWidth: currentStrokeWidth,
      points: List.of(_splinePoints),
      closed: closed,
      filled: closed && currentFilled,
    ));
    _splinePoints.clear();
    _selected.clear();
    notifyListeners();
  }

  // ---------- Selection ----------

  void _setSelection(Iterable<int> ids) {
    _selected
      ..clear()
      ..addAll(ids);
  }

  VectorObject? hitAt(Offset world) {
    final tolerance = pickTolerance;
    for (final obj in _objects.reversed) {
      if (obj.hitTest(world, tolerance)) return obj;
    }
    return null;
  }

  /// Click selection. [toggle] (Shift) adds or removes the hit object.
  void selectAt(Offset world, {bool toggle = false}) {
    final hit = hitAt(world);
    if (toggle) {
      if (hit != null && !_selected.remove(hit.id)) _selected.add(hit.id);
    } else if (hit == null) {
      _selected.clear();
    } else if (!_selected.contains(hit.id)) {
      _setSelection({hit.id});
    }
    notifyListeners();
  }

  /// Marquee selection: selects every object touching [world] rect.
  void selectInRect(Rect world, {bool additive = false}) {
    if (!additive) _selected.clear();
    for (final o in _objects) {
      final b = o.bounds;
      // Edge-touch test so zero-height lines and points are still caught.
      final touches = b.left <= world.right &&
          b.right >= world.left &&
          b.top <= world.bottom &&
          b.bottom >= world.top;
      if (touches) _selected.add(o.id);
    }
    notifyListeners();
  }

  /// Selects one object by id (used by the layers panel).
  void selectById(int id) {
    _setSelection({id});
    notifyListeners();
  }

  void selectAll() {
    _setSelection(_objects.map((o) => o.id));
    notifyListeners();
  }

  void clearSelection() {
    if (_selected.isEmpty) return;
    _selected.clear();
    notifyListeners();
  }

  // ---------- Geometry editing ----------

  /// The only selected object, or null when zero or several are selected.
  VectorObject? get singleSelected {
    if (_selected.length != 1) return null;
    for (final o in _objects) {
      if (_selected.contains(o.id)) return o;
    }
    return null;
  }

  /// Editable handles in world coordinates: vertices for lines and splines,
  /// the eight box handles (corners then edge midpoints) for shapes.
  static List<Offset> handlesOf(VectorObject obj) => switch (obj) {
        PointObject() => const [],
        LineObject() => obj.points,
        SplineObject() => obj.points,
        ShapeObject() => _boxHandles(obj.rect),
      };

  static List<Offset> _boxHandles(Rect r) => [
        r.topLeft,
        Offset(r.center.dx, r.top),
        r.topRight,
        Offset(r.right, r.center.dy),
        r.bottomRight,
        Offset(r.center.dx, r.bottom),
        r.bottomLeft,
        Offset(r.left, r.center.dy),
      ];

  /// Index of the handle of the single selected object under the screen point, or null.
  int? handleAt(Offset screen) {
    final obj = singleSelected;
    if (obj == null) return null;
    final handles = handlesOf(obj);
    for (var i = 0; i < handles.length; i++) {
      if ((toScreen(handles[i]) - screen).distance <= hitTolerancePx) return i;
    }
    return null;
  }

  VectorObject? _handleOrigin;
  int? _handleIndex;
  bool _handleChanged = false;

  void beginHandleDrag(int index) {
    final obj = singleSelected;
    if (obj == null) return;
    _handleOrigin = obj;
    _handleIndex = index;
    _handleChanged = false;
    _checkpoint();
  }

  /// Moves the dragged handle to [world] (snapped). Shapes resize from the opposite side.
  void dragHandle(Offset world) {
    final origin = _handleOrigin;
    final index = _handleIndex;
    if (origin == null || index == null) return;
    final p = snapPoint(world);
    final VectorObject updated = switch (origin) {
      PointObject() => origin.withPosition(p),
      LineObject() => origin.withPoints([
          for (var i = 0; i < origin.points.length; i++) i == index ? p : origin.points[i],
        ]),
      SplineObject() => origin.withPoints([
          for (var i = 0; i < origin.points.length; i++) i == index ? p : origin.points[i],
        ]),
      ShapeObject() => origin.withRect(_resizeRect(origin.rect, index, p)),
    };
    final before = handlesOf(origin);
    final after = handlesOf(updated);
    if (index < after.length && after[index] != before[index]) _handleChanged = true;
    _replaceObject(updated);
    notifyListeners();
  }

  void endHandleDrag() {
    // A click on a handle without movement should not leave an empty undo step.
    if (!_handleChanged && _undoStack.isNotEmpty) _undoStack.removeLast();
    _handleOrigin = null;
    _handleIndex = null;
    _handleChanged = false;
  }

  /// Moves the edges selected by handle [index] to [p]; the opposite edges stay put.
  static Rect _resizeRect(Rect r, int index, Offset p) {
    final left = index == 0 || index == 6 || index == 7;
    final right = index == 2 || index == 3 || index == 4;
    final top = index == 0 || index == 1 || index == 2;
    final bottom = index == 4 || index == 5 || index == 6;
    return Rect.fromPoints(
      Offset(left ? p.dx : r.left, top ? p.dy : r.top),
      Offset(right ? p.dx : r.right, bottom ? p.dy : r.bottom),
    );
  }

  void _replaceObject(VectorObject value) {
    final index = _objects.indexWhere((o) => o.id == value.id);
    if (index != -1) _objects[index] = value;
  }

  /// Sets one vertex (or the position of a point) of the single selected object.
  /// Null coordinates keep their current value.
  void setVertexValue(int index, {double? x, double? y}) {
    final obj = singleSelected;
    if (obj == null || obj is ShapeObject) return;
    final handles = handlesOf(obj);
    // A point's only coordinate pair is its position, which has no handle list entry.
    if (obj is! PointObject && (index < 0 || index >= handles.length)) return;
    final old = obj is PointObject ? obj.position : handles[index];
    final p = Offset(x ?? old.dx, y ?? old.dy);
    if (p == old) return;
    _checkpoint();
    switch (obj) {
      case PointObject():
        _replaceObject(obj.withPosition(p));
      case LineObject():
        _replaceObject(obj.withPoints([for (var i = 0; i < obj.points.length; i++) i == index ? p : obj.points[i]]));
      case SplineObject():
        _replaceObject(obj.withPoints([for (var i = 0; i < obj.points.length; i++) i == index ? p : obj.points[i]]));
      case ShapeObject():
        return;
    }
    notifyListeners();
  }

  /// Sets the box of the single selected shape. Null values keep their current value.
  void setBoxValue({double? x, double? y, double? w, double? h}) {
    final obj = singleSelected;
    if (obj is! ShapeObject) return;
    final r = obj.rect;
    final next = Rect.fromLTWH(
      x ?? r.left,
      y ?? r.top,
      math.max(0, w ?? r.width),
      math.max(0, h ?? r.height),
    );
    if (next == r) return;
    _checkpoint();
    _replaceObject(obj.withRect(next));
    notifyListeners();
  }

  // ---------- Moving & editing ----------

  /// Starts dragging the selection; [world] is the pointer position.
  void beginMove(Offset world) {
    final selection = selectedObjects;
    if (selection.isEmpty) return;
    _moveOrigin = {for (final o in selection) o.id: o};
    _moveStart = world;
    _moveBounds = selection.map((o) => o.bounds).reduce((a, b) => a.expandToInclude(b));
    _moveChanged = false;
    _checkpoint();
  }

  void dragMove(Offset world) {
    final origin = _moveOrigin;
    final start = _moveStart;
    final bounds = _moveBounds;
    if (origin == null || start == null || bounds == null) return;
    var delta = world - start;
    if (snapToGrid) {
      final target = snapPoint(bounds.topLeft + delta);
      delta = target - bounds.topLeft;
    }
    _moveChanged = _moveChanged || delta != Offset.zero;
    for (final entry in origin.entries) {
      final index = _objects.indexWhere((o) => o.id == entry.key);
      if (index != -1) _objects[index] = entry.value.moved(delta);
    }
    notifyListeners();
  }

  void endMove() {
    if (_moveOrigin == null) return;
    // A click without movement should not leave an empty undo step behind.
    if (!_moveChanged && _undoStack.isNotEmpty) _undoStack.removeLast();
    _moveOrigin = null;
    _moveStart = null;
    _moveBounds = null;
  }

  void nudgeSelected(Offset delta) {
    if (_selected.isEmpty) return;
    _checkpoint();
    _mapSelected((o) => o.moved(delta));
    notifyListeners();
  }

  void deleteSelected() {
    if (_selected.isEmpty) return;
    _checkpoint();
    _objects.removeWhere((o) => _selected.contains(o.id));
    _selected.clear();
    notifyListeners();
  }

  /// Moves the selected objects to the top (`toFront`) or bottom of the z-order.
  /// Keeps their relative order and does nothing if the order would not change.
  void reorderSelected({required bool toFront}) {
    if (_selected.isEmpty) return;
    final picked = _objects.where((o) => _selected.contains(o.id)).toList();
    final others = _objects.where((o) => !_selected.contains(o.id)).toList();
    final reordered = toFront ? [...others, ...picked] : [...picked, ...others];
    final unchanged = List.generate(reordered.length, (i) => reordered[i].id == _objects[i].id)
        .every((same) => same);
    if (unchanged) return;
    _checkpoint();
    _objects
      ..clear()
      ..addAll(reordered);
    notifyListeners();
  }

  void copySelection() {
    if (_selected.isEmpty) return;
    _clipboard = selectedObjects;
    notifyListeners();
  }

  void paste() {
    if (_clipboard.isEmpty) return;
    _clipboard = _insertCopies(_clipboard);
    notifyListeners();
  }

  void duplicateSelection() {
    if (_selected.isEmpty) return;
    _insertCopies(selectedObjects);
    notifyListeners();
  }

  /// Adds offset copies of [source], selects them and returns the new objects.
  List<VectorObject> _insertCopies(List<VectorObject> source) {
    _checkpoint();
    final copies = [
      for (final o in source)
        o.copy(id: _newId(), delta: const Offset(pasteOffset, pasteOffset)),
    ];
    _objects.addAll(copies);
    _setSelection(copies.map((o) => o.id));
    return copies;
  }

  void _mapSelected(VectorObject Function(VectorObject) transform) {
    for (var i = 0; i < _objects.length; i++) {
      if (_selected.contains(_objects[i].id)) _objects[i] = transform(_objects[i]);
    }
  }

  void _restyleSelected({Color? color, double? strokeWidth}) {
    _mapSelected((o) => o.copy(color: color, strokeWidth: strokeWidth));
  }

  // ---------- Document I/O ----------

  String toJsonString() => const JsonEncoder.withIndent('  ').convert({
        'format': 'surya',
        'version': 2,
        'units': documentUnits,
        'objects': [for (final o in _objects) o.toJson()],
      });

  /// Replaces the document with the contents of [text]. Throws [FormatException] on bad input.
  void loadJsonString(String text) {
    final decoded = jsonDecode(text);
    final format = decoded is Map<String, dynamic> ? decoded['format'] : null;
    if (format != 'surya' && format != 'vector') {
      throw const FormatException('Not a Surya document');
    }
    // Version 1 files stored pixels at 1 px = 1 unit; version 2 stores millimetres.
    final legacy = decoded['units'] != documentUnits;
    final scale = legacy ? 1 / pxPerMm : 1.0;
    final loaded = [
      for (final o in decoded['objects'] as List)
        VectorObject.fromJson(o as Map<String, dynamic>, scale: scale),
    ];
    _objects
      ..clear()
      ..addAll(loaded);
    _undoStack.clear();
    _redoStack.clear();
    _selected.clear();
    draft = null;
    _draftAnchor = null;
    _nextId = loaded.fold(0, (m, o) => math.max(m, o.id)) + 1;
    notifyListeners();
  }
}
