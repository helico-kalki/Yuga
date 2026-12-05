import 'dart:math' as math;
import 'dart:ui';

enum ToolType { select, pan, zoom, point, line, shape, spline }

enum ShapeKind { rectangle, roundedRectangle, ellipse, triangle, diamond, star, hexagon, arrow, nut, washer }

/// How a shape is placed: by its corner, its centre, or its centre and radius (circles).
enum ShapeMethod { corner, centre, centreRadius }

/// Screen pixels per millimetre at 100% zoom. World coordinates are millimetres.
const double pxPerMm = 4;

/// Unit of all world coordinates and stroke widths in documents.
const String documentUnits = 'mm';

/// Outline of a shape inside [rect], in the same coordinates as [rect].
Path shapePath(ShapeKind kind, Rect rect) {
  final path = Path();
  switch (kind) {
    case ShapeKind.rectangle:
      path.addRect(rect);
    case ShapeKind.roundedRectangle:
      path.addRRect(RRect.fromRectAndRadius(
        rect,
        Radius.circular(math.min(rect.width, rect.height).abs() * 0.2),
      ));
    case ShapeKind.ellipse:
      path.addOval(rect);
    case ShapeKind.triangle:
      path
        ..moveTo(rect.center.dx, rect.top)
        ..lineTo(rect.right, rect.bottom)
        ..lineTo(rect.left, rect.bottom)
        ..close();
    case ShapeKind.diamond:
      path
        ..moveTo(rect.center.dx, rect.top)
        ..lineTo(rect.right, rect.center.dy)
        ..lineTo(rect.center.dx, rect.bottom)
        ..lineTo(rect.left, rect.center.dy)
        ..close();
    case ShapeKind.star:
      // Five points, outer tips on the rect edge, inner corners at 45% radius.
      final pts = <Offset>[];
      for (var i = 0; i < 10; i++) {
        final a = -math.pi / 2 + i * math.pi / 5;
        final k = i.isEven ? 1.0 : 0.45;
        pts.add(rect.center + Offset(math.cos(a) * rect.width / 2 * k, math.sin(a) * rect.height / 2 * k));
      }
      _addPolygon(path, pts);
    case ShapeKind.hexagon:
      final pts = [
        for (var i = 0; i < 6; i++)
          rect.center +
              Offset(math.cos(-math.pi / 2 + i * math.pi / 3) * rect.width / 2,
                  math.sin(-math.pi / 2 + i * math.pi / 3) * rect.height / 2),
      ];
      _addPolygon(path, pts);
    case ShapeKind.nut:
      // Hexagon with a round bore. The bore is a second subpath; see the even-odd fill below.
      path.addPath(_regularPolygonPath(rect, 6), Offset.zero);
      path.addOval(_boreRect(rect));
    case ShapeKind.washer:
      // Flat ring: outer circle with a centred hole half its diameter.
      path.addOval(rect);
      path.addOval(_boreRect(rect));
    case ShapeKind.arrow:
      // Block arrow pointing right: shaft is half the height, head starts at 60% of the width.
      final shaftTop = rect.top + rect.height * 0.25;
      final shaftBottom = rect.bottom - rect.height * 0.25;
      final headX = rect.left + rect.width * 0.6;
      _addPolygon(path, [
        Offset(rect.left, shaftTop),
        Offset(headX, shaftTop),
        Offset(headX, rect.top),
        Offset(rect.right, rect.center.dy),
        Offset(headX, rect.bottom),
        Offset(headX, shaftBottom),
        Offset(rect.left, shaftBottom),
      ]);
  }
  // Holes need even-odd filling: the bore is a second subpath, not a reversed winding.
  if (kind == ShapeKind.nut || kind == ShapeKind.washer) {
    path.fillType = PathFillType.evenOdd;
  }
  return path;
}

Path _regularPolygonPath(Rect rect, int sides) {
  final path = Path();
  _addPolygon(path, [
    for (var i = 0; i < sides; i++)
      rect.center +
          Offset(math.cos(-math.pi / 2 + i * 2 * math.pi / sides) * rect.width / 2,
              math.sin(-math.pi / 2 + i * 2 * math.pi / sides) * rect.height / 2),
  ]);
  return path;
}

/// Round bore for nuts and washers, centred in [rect] with a diameter of half the smaller side.
Rect _boreRect(Rect rect) => Rect.fromCircle(
      center: rect.center,
      radius: math.min(rect.width, rect.height).abs() / 4,
    );

void _addPolygon(Path path, List<Offset> pts) {
  path.moveTo(pts.first.dx, pts.first.dy);
  for (final p in pts.skip(1)) {
    path.lineTo(p.dx, p.dy);
  }
  path.close();
}

/// Straight polyline through [pts]; closes the loop when [closed].
Path polylinePath(List<Offset> pts, {bool closed = false}) {
  final path = Path();
  if (pts.isEmpty) return path;
  path.moveTo(pts.first.dx, pts.first.dy);
  for (final p in pts.skip(1)) {
    path.lineTo(p.dx, p.dy);
  }
  if (closed) path.close();
  return path;
}

/// Smooth Catmull-Rom curve through [points], expressed as cubic Béziers.
/// When [closed], the curve loops back through the first point.
Path splinePath(List<Offset> points, {bool closed = false}) {
  final path = Path();
  if (points.isEmpty) return path;
  path.moveTo(points.first.dx, points.first.dy);
  if (points.length == 1) return path;
  final n = points.length;
  Offset at(int i) => closed
      ? points[((i % n) + n) % n]
      : points[math.min(math.max(i, 0), n - 1)];
  final segments = closed ? n : n - 1;
  for (var i = 0; i < segments; i++) {
    final p0 = at(i - 1);
    final p1 = at(i);
    final p2 = at(i + 1);
    final p3 = at(i + 2);
    final c1 = p1 + (p2 - p0) / 6;
    final c2 = p2 - (p3 - p1) / 6;
    path.cubicTo(c1.dx, c1.dy, c2.dx, c2.dy, p2.dx, p2.dy);
  }
  if (closed) path.close();
  return path;
}

Rect _boundsOf(List<Offset> pts) {
  var left = pts.first.dx, right = pts.first.dx;
  var top = pts.first.dy, bottom = pts.first.dy;
  for (final p in pts) {
    left = math.min(left, p.dx);
    right = math.max(right, p.dx);
    top = math.min(top, p.dy);
    bottom = math.max(bottom, p.dy);
  }
  return Rect.fromLTRB(left, top, right, bottom);
}

/// True when [world] is inside [path] (if [fillable]) or within [tolerance] of its outline.
bool _hitPath(Path path, Offset world, double tolerance, double strokeWidth, {bool fillable = true}) {
  if (fillable && path.contains(world)) return true;
  final reach = tolerance + strokeWidth / 2;
  for (final metric in path.computeMetrics()) {
    final step = math.max(reach / 2, metric.length / 2000);
    for (var d = 0.0; d <= metric.length; d += step) {
      final tangent = metric.getTangentForOffset(d);
      if (tangent != null && (tangent.position - world).distance <= reach) return true;
    }
    final end = metric.getTangentForOffset(metric.length);
    if (end != null && (end.position - world).distance <= reach) return true;
  }
  return false;
}

Offset _pt(List v, double scale) => Offset((v[0] as num).toDouble() * scale, (v[1] as num).toDouble() * scale);

/// A vector element living in world coordinates (millimetres).
sealed class VectorObject {
  const VectorObject({required this.id, required this.color, required this.strokeWidth});

  final int id;
  final Color color;

  /// Stroke width in millimetres.
  final double strokeWidth;

  Rect get bounds;

  /// Returns true when [world] is within [tolerance] world units of this object.
  bool hitTest(Offset world, double tolerance);

  /// Returns a copy with optional new id, translation and style.
  VectorObject copy({int? id, Offset delta = Offset.zero, Color? color, double? strokeWidth});

  VectorObject moved(Offset delta) => copy(delta: delta);

  Map<String, dynamic> toJson();

  /// Reads an object. [scale] converts stored coordinates and strokes into millimetres
  /// (use 1 for documents in mm, `1 / pxPerMm` for legacy pixel documents).
  static VectorObject fromJson(Map<String, dynamic> json, {double scale = 1}) {
    final id = json['id'] as int;
    final color = Color(json['color'] as int);
    final strokeWidth = (json['strokeWidth'] as num).toDouble() * scale;
    Offset offset(String key) => _pt(json[key] as List, scale);
    List<Offset> points(String key) => [for (final p in json[key] as List) _pt(p as List, scale)];
    final closed = json['closed'] as bool? ?? false;
    final filled = json['filled'] as bool? ?? false;

    switch (json['type']) {
      case 'point':
        return PointObject(id: id, color: color, strokeWidth: strokeWidth, position: offset('position'));
      case 'line':
        return LineObject(
          id: id,
          color: color,
          strokeWidth: strokeWidth,
          points: json['points'] != null ? points('points') : [offset('start'), offset('end')],
          closed: closed,
          filled: filled,
        );
      case 'shape':
        return ShapeObject(
          id: id,
          color: color,
          strokeWidth: strokeWidth,
          rect: Rect.fromPoints(offset('topLeft'), offset('bottomRight')),
          kind: ShapeKind.values.byName(json['kind'] as String),
          filled: filled,
        );
      case 'spline':
        return SplineObject(
          id: id,
          color: color,
          strokeWidth: strokeWidth,
          points: points('points'),
          closed: closed,
          filled: filled,
        );
    }
    throw FormatException('Unknown object type: ${json['type']}');
  }

  static List<double> _xy(Offset o) => [o.dx, o.dy];

  Map<String, dynamic> _base(String type) => {
        'type': type,
        'id': id,
        'color': color.toARGB32(),
        'strokeWidth': strokeWidth,
      };
}

class PointObject extends VectorObject {
  const PointObject({
    required super.id,
    required super.color,
    required super.strokeWidth,
    required this.position,
  });

  final Offset position;

  @override
  Rect get bounds => Rect.fromCenter(center: position, width: 0, height: 0);

  @override
  bool hitTest(Offset world, double tolerance) => (world - position).distance <= tolerance;

  @override
  PointObject copy({int? id, Offset delta = Offset.zero, Color? color, double? strokeWidth}) => PointObject(
        id: id ?? this.id,
        color: color ?? this.color,
        strokeWidth: strokeWidth ?? this.strokeWidth,
        position: position + delta,
      );

  PointObject withPosition(Offset value) => PointObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        position: value,
      );

  @override
  Map<String, dynamic> toJson() => _base('point')..['position'] = VectorObject._xy(position);
}

/// A polyline. Closed polylines are outlines (and can be filled); open ones are paths.
class LineObject extends VectorObject {
  const LineObject({
    required super.id,
    required super.color,
    required super.strokeWidth,
    required this.points,
    this.closed = false,
    this.filled = false,
  });

  /// Two-point straight segment.
  LineObject.segment({
    required super.id,
    required super.color,
    required super.strokeWidth,
    required Offset start,
    required Offset end,
  })  : points = [start, end],
        closed = false,
        filled = false;

  final List<Offset> points;
  final bool closed;
  final bool filled;

  Offset get start => points.first;
  Offset get end => points.last;

  Path get path => polylinePath(points, closed: closed);

  LineObject withFilled(bool value) => LineObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        points: points,
        closed: closed,
        filled: value,
      );

  LineObject withPoints(List<Offset> value) => LineObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        points: value,
        closed: closed,
        filled: filled,
      );

  @override
  Rect get bounds => _boundsOf(points);

  @override
  bool hitTest(Offset world, double tolerance) {
    if (closed && path.contains(world)) return true;
    return _hitPath(path, world, tolerance, strokeWidth, fillable: false);
  }

  @override
  LineObject copy({int? id, Offset delta = Offset.zero, Color? color, double? strokeWidth}) => LineObject(
        id: id ?? this.id,
        color: color ?? this.color,
        strokeWidth: strokeWidth ?? this.strokeWidth,
        points: [for (final p in points) p + delta],
        closed: closed,
        filled: filled,
      );

  @override
  Map<String, dynamic> toJson() => _base('line')
    ..['points'] = [for (final p in points) VectorObject._xy(p)]
    ..['closed'] = closed
    ..['filled'] = filled;
}

class ShapeObject extends VectorObject {
  const ShapeObject({
    required super.id,
    required super.color,
    required super.strokeWidth,
    required this.rect,
    required this.kind,
    this.filled = false,
  });

  final Rect rect;
  final ShapeKind kind;
  final bool filled;

  @override
  Rect get bounds => rect;

  @override
  bool hitTest(Offset world, double tolerance) =>
      _hitPath(shapePath(kind, rect), world, tolerance, strokeWidth);

  @override
  ShapeObject copy({int? id, Offset delta = Offset.zero, Color? color, double? strokeWidth}) => ShapeObject(
        id: id ?? this.id,
        color: color ?? this.color,
        strokeWidth: strokeWidth ?? this.strokeWidth,
        rect: rect.shift(delta),
        kind: kind,
        filled: filled,
      );

  ShapeObject withFilled(bool value) => ShapeObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        rect: rect,
        kind: kind,
        filled: value,
      );

  ShapeObject withRect(Rect value) => ShapeObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        rect: value,
        kind: kind,
        filled: filled,
      );

  ShapeObject withKind(ShapeKind value) => ShapeObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        rect: rect,
        kind: value,
        filled: filled,
      );

  @override
  Map<String, dynamic> toJson() => _base('shape')
    ..['topLeft'] = VectorObject._xy(rect.topLeft)
    ..['bottomRight'] = VectorObject._xy(rect.bottomRight)
    ..['kind'] = kind.name
    ..['filled'] = filled;
}

/// A smooth curve passing through its control [points]. Closed splines loop back to the start.
class SplineObject extends VectorObject {
  const SplineObject({
    required super.id,
    required super.color,
    required super.strokeWidth,
    required this.points,
    this.closed = false,
    this.filled = false,
  });

  final List<Offset> points;
  final bool closed;
  final bool filled;

  @override
  Rect get bounds => _boundsOf(points);

  Path get path => splinePath(points, closed: closed);

  SplineObject withFilled(bool value) => SplineObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        points: points,
        closed: closed,
        filled: value,
      );

  SplineObject withPoints(List<Offset> value) => SplineObject(
        id: id,
        color: color,
        strokeWidth: strokeWidth,
        points: value,
        closed: closed,
        filled: filled,
      );

  @override
  bool hitTest(Offset world, double tolerance) =>
      _hitPath(path, world, tolerance, strokeWidth, fillable: closed);

  @override
  SplineObject copy({int? id, Offset delta = Offset.zero, Color? color, double? strokeWidth}) => SplineObject(
        id: id ?? this.id,
        color: color ?? this.color,
        strokeWidth: strokeWidth ?? this.strokeWidth,
        points: [for (final p in points) p + delta],
        closed: closed,
        filled: filled,
      );

  @override
  Map<String, dynamic> toJson() => _base('spline')
    ..['points'] = [for (final p in points) VectorObject._xy(p)]
    ..['closed'] = closed
    ..['filled'] = filled;
}

/// Swatches shown in the style panel (Yuga palette plus neutrals).
const List<Color> stylePalette = [
  Color(0xFF0094FF),
  Color(0xFFFFD800),
  Color(0xFF00B512),
  Color(0xFFFF3030),
  Color(0xFF9B59B6),
  Color(0xFFE0E0E0),
  Color(0xFF909090),
];

/// Stroke widths in millimetres (1, 2 and 4 screen px at 100% zoom).
const List<double> strokeWidths = [0.25, 0.5, 1];
