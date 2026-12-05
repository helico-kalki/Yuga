import 'dart:io';
import 'dart:math' as math;
import 'dart:ui';

import 'package:file_picker/file_picker.dart';

import '../models/vector_object.dart';

/// Padding in world units added around the drawing when exporting SVG.
const double _svgPadding = 20;

/// Renders [objects] as a standalone SVG document.
String toSvg(List<VectorObject> objects) {
  Rect? bounds;
  for (final o in objects) {
    bounds = bounds == null ? o.bounds : bounds.expandToInclude(o.bounds);
  }
  final box = bounds == null
      ? const Rect.fromLTWH(0, 0, 100, 100)
      : bounds.inflate(_svgPadding);

  final buf = StringBuffer()
    ..writeln('<svg xmlns="http://www.w3.org/2000/svg" '
        'viewBox="${_n(box.left)} ${_n(box.top)} ${_n(box.width)} ${_n(box.height)}" '
        'width="${_n(box.width)}mm" height="${_n(box.height)}mm">');

  for (final o in objects) {
    final stroke = 'stroke="${_hex(o.color)}" stroke-opacity="${_n(o.color.a)}" '
        'stroke-width="${_n(o.strokeWidth)}"';
    switch (o) {
      case PointObject():
        buf.writeln('  <circle cx="${_n(o.position.dx)}" cy="${_n(o.position.dy)}" r="3.5" '
            'fill="${_hex(o.color)}" fill-opacity="${_n(o.color.a)}"/>');
      case LineObject():
        final fill = o.filled
            ? 'fill="${_hex(o.color)}" fill-opacity="${_n(0.3 * o.color.a)}"'
            : 'fill="none"';
        buf.writeln('  <path d="${pathToSvgData(polylinePath(o.points, closed: o.closed))}" '
            '$fill stroke-linecap="round" stroke-linejoin="round" $stroke/>');
      case ShapeObject():
        final r = o.rect;
        final fill = o.filled
            ? 'fill="${_hex(o.color)}" fill-opacity="${_n(0.3 * o.color.a)}"'
            : 'fill="none"';
        if (o.kind == ShapeKind.rectangle) {
          buf.writeln('  <rect x="${_n(r.left)}" y="${_n(r.top)}" width="${_n(r.width)}" '
              'height="${_n(r.height)}" $fill $stroke/>');
        } else if (o.kind == ShapeKind.ellipse) {
          buf.writeln('  <ellipse cx="${_n(r.center.dx)}" cy="${_n(r.center.dy)}" '
              'rx="${_n(r.width / 2)}" ry="${_n(r.height / 2)}" $fill $stroke/>');
        } else {
          buf.writeln('  <path d="${pathToSvgData(shapePath(o.kind, r))}" fill-rule="evenodd" $fill $stroke/>');
        }
      case SplineObject():
        final fill = o.filled
            ? 'fill="${_hex(o.color)}" fill-opacity="${_n(0.3 * o.color.a)}"'
            : 'fill="none"';
        buf.writeln('  <path d="${pathToSvgData(splinePath(o.points, closed: o.closed))}" '
            '$fill stroke-linecap="round" stroke-linejoin="round" $stroke/>');
    }
  }
  buf.writeln('</svg>');
  return buf.toString();
}

/// Converts [path] to SVG path data. Curves are sampled into short line segments,
/// so every outline (including splines) exports without relying on SVG curve commands.
String pathToSvgData(Path path) {
  final buf = StringBuffer();
  for (final metric in path.computeMetrics()) {
    final steps = math.max(2, (metric.length / 2).ceil());
    for (var i = 0; i <= steps; i++) {
      final tangent = metric.getTangentForOffset(metric.length * i / steps);
      if (tangent == null) continue;
      final p = tangent.position;
      buf.write(i == 0 ? 'M' : 'L');
      buf.write('${_n(p.dx)} ${_n(p.dy)} ');
    }
    if (metric.isClosed) buf.write('Z ');
  }
  return buf.toString().trim();
}

String _n(double v) => double.parse(v.toStringAsFixed(2)).toString();

String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

/// Shows a save dialog and writes [content]. Returns the saved path, or null if cancelled.
Future<String?> saveTextFile({
  required String dialogTitle,
  required String fileName,
  required String extension,
  required String content,
}) async {
  final path = await FilePicker.platform.saveFile(
    dialogTitle: dialogTitle,
    fileName: fileName,
    type: FileType.custom,
    allowedExtensions: [extension],
  );
  if (path == null) return null;
  final target = path.toLowerCase().endsWith('.$extension') ? path : '$path.$extension';
  await File(target).writeAsString(content);
  return target;
}

/// Shows an open dialog and returns the chosen JSON file's text, or null if cancelled.
Future<String?> pickJsonText() async {
  final result = await FilePicker.platform.pickFiles(
    dialogTitle: 'Open document',
    type: FileType.custom,
    allowedExtensions: const ['json'],
  );
  final path = result?.files.single.path;
  if (path == null) return null;
  return File(path).readAsString();
}
