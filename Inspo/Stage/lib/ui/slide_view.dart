import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../data/material_icons.dart';
import '../model/deck.dart';
import 'fonts.dart';

typedef ElementWrapper =
    Widget Function(BuildContext context, SlideElement element, Widget child);

/// The drop shadow every element carries unless it is switched off. Values
/// are in logical slide units, so the effect scales with the slide.
const List<Shadow> kElementShadows = [
  Shadow(color: Color(0x33000000), offset: Offset(0, 6), blurRadius: 16),
];

/// Shadow paint for shapes and icon glyphs.
const Color kElementShadowColor = Color(0x4D000000);

/// Draws a slide in logical slide units (1600 x 900). Thumbnails, the canvas
/// and the presenter all share this renderer, so what you design is exactly
/// what you present.
class SlideView extends StatelessWidget {
  const SlideView({
    super.key,
    required this.slide,
    required this.deck,
    this.wrapElement,
    this.hiddenTextId,
    this.reveal,
    this.sizing = true,
  });

  final StageSlide slide;
  final StageDeck deck;
  final ElementWrapper? wrapElement;
  final String? hiddenTextId;

  /// Multiplier (0–1) applied on top of element opacity. Presentation uses
  /// it to build elements in sequence; everything else leaves it null.
  final double Function(SlideElement element)? reveal;

  /// When false the view sizes itself to its children instead of 1600x900.
  final bool sizing;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: Fonts.version,
      builder: (context, epoch, _) {
        final content = ClipRect(
          child: Container(
            color: Color(deck.slideBackground(slide)),
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                if (slide.pattern != SlidePattern.none)
                  Positioned.fill(
                    child: CustomPaint(
                      painter: _PatternPainter(
                        pattern: slide.pattern,
                        color: Color(deck.patternColorFor(slide)),
                        scale: slide.patternScale,
                      ),
                    ),
                  ),
                for (final e in slide.elements)
                  Positioned(
                    left: e.x,
                    top: e.y,
                    width: e.w,
                    height: e.h,
                    child: Opacity(
                      opacity: (e.opacity * (reveal?.call(e) ?? 1)).clamp(
                        0.0,
                        1.0,
                      ),
                      child: e.id == hiddenTextId
                          ? const SizedBox.shrink()
                          : KeyedSubtree(
                              key: ValueKey('${e.id}-$epoch'),
                              child:
                                  wrapElement?.call(
                                    context,
                                    e,
                                    _element(context, e),
                                  ) ??
                                  _element(context, e),
                            ),
                    ),
                  ),
              ],
            ),
          ),
        );
        if (!sizing) return content;
        return SizedBox(
          width: kSlideWidth,
          height: kSlideHeight,
          child: content,
        );
      },
    );
  }

  Widget _element(BuildContext context, SlideElement e) {
    switch (e.kind) {
      case ElementKind.text:
        return _text(e);
      case ElementKind.icon:
        return _icon(e);
      case ElementKind.shape:
        return _shape(e);
      case ElementKind.table:
        return _table(e);
    }
  }

  Widget _text(SlideElement e) {
    final color = Color(deck.colorFor(e));
    final style = Fonts.style(
      e.fontFamily,
      size: e.fontSize,
      weight: e.fontWeight,
      italic: e.italic,
      letterSpacing: e.letterSpacing,
      lineHeight: e.lineHeight,
      color: color,
      decoration: e.underline ? TextDecoration.underline : null,
    );
    final text = switch (e.textCase) {
      1 => e.text.toUpperCase(),
      2 => e.text.toLowerCase(),
      _ => e.text,
    };
    return SizedBox(
      width: e.w,
      height: e.h,
      child: Text(
        text,
        style: e.shadow ? style.copyWith(shadows: kElementShadows) : style,
        textAlign: switch (e.align) {
          1 => TextAlign.center,
          2 => TextAlign.right,
          3 => TextAlign.justify,
          _ => TextAlign.left,
        },
        softWrap: true,
        overflow: TextOverflow.clip,
      ),
    );
  }

  Widget _icon(SlideElement e) {
    final data = kMaterialIcons[e.iconName] ?? Icons.star_rounded;
    final size = math.min(e.w, e.h);
    final icon = Icon(data, size: size, color: Color(deck.colorFor(e)));
    if (!e.shadow) return Center(child: icon);
    // The shadow is the same glyph with a transparent body, so it follows the
    // icon's outline instead of boxing it.
    return Center(
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: Center(
                child: Text(
                  String.fromCharCode(data.codePoint),
                  style: TextStyle(
                    fontFamily: data.fontFamily,
                    package: data.fontPackage,
                    fontSize: size,
                    height: 1,
                    color: const Color(0x00000000),
                    shadows: kElementShadows,
                  ),
                ),
              ),
            ),
          ),
          icon,
        ],
      ),
    );
  }

  /// A plain grid: equal columns and rows, optional header band, cell text in
  /// the element's own type.
  Widget _table(SlideElement e) {
    final ink = Color(deck.colorFor(e));
    final rows = e.tableRows.clamp(1, 30);
    final cols = e.tableCols.clamp(1, 12);
    final rowH = e.h / rows;
    final colW = e.w / cols;
    final style = Fonts.style(
      e.fontFamily,
      size: e.fontSize,
      weight: e.fontWeight,
      italic: e.italic,
      letterSpacing: e.letterSpacing,
      lineHeight: e.lineHeight,
      color: ink,
    );
    return SizedBox(
      width: e.w,
      height: e.h,
      child: Stack(
        children: [
          if (e.tableHeader)
            Positioned(
              left: 0,
              top: 0,
              right: 0,
              height: rowH,
              child: ColoredBox(color: ink.withValues(alpha: 0.07)),
            ),
          for (var r = 0; r < rows; r++)
            for (var c = 0; c < cols; c++)
              Positioned(
                left: c * colW,
                top: r * rowH,
                width: colW,
                height: rowH,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 18,
                    vertical: 8,
                  ),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      e.cellAt(r * cols + c),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: style,
                    ),
                  ),
                ),
              ),
          Positioned.fill(
            child: IgnorePointer(
              child: CustomPaint(
                painter: _TablePainter(
                  color: ink.withValues(alpha: 0.4),
                  rows: rows,
                  cols: cols,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _shape(SlideElement e) {
    return CustomPaint(
      painter: _ShapePainter(
        kind: e.shapeKind,
        fill: Color(deck.colorFor(e)),
        stroke: e.strokeWidth > 0
            ? Color(
                e.strokeColor ??
                    (e.strokeColorRole != null
                        ? deck.roleColor(e.strokeColorRole!)
                        : deck.ink),
              )
            : null,
        strokeWidth: e.strokeWidth,
        radius: e.radius,
        shadow: e.shadow,
      ),
    );
  }
}

/// A tiny live preview of a shape kind, used by the shape picker and the
/// layers list. Same painter as the canvas, so glyphs never drift.
class ShapeGlyph extends StatelessWidget {
  const ShapeGlyph({
    super.key,
    required this.kind,
    required this.color,
    this.size = 20,
  });

  final ShapeKind kind;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _ShapePainter(
          kind: kind,
          fill: color,
          stroke: null,
          strokeWidth: 0,
          radius: kind == ShapeKind.rounded ? size * 0.28 : 0,
          shadow: false,
        ),
      ),
    );
  }
}

/// Fills or outlines every shape kind from one path builder.
class _ShapePainter extends CustomPainter {
  _ShapePainter({
    required this.kind,
    required this.fill,
    required this.stroke,
    required this.strokeWidth,
    required this.radius,
    required this.shadow,
  });

  final ShapeKind kind;
  final Color fill;
  final Color? stroke;
  final double strokeWidth;
  final double radius;
  final bool shadow;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    if (w <= 0 || h <= 0) return;
    final path = Path();
    switch (kind) {
      case ShapeKind.rect:
        path.addRect(Offset.zero & size);
      case ShapeKind.rounded:
        path.addRRect(
          RRect.fromRectAndRadius(
            Offset.zero & size,
            Radius.circular(radius.clamp(0.0, math.min(w, h) / 2)),
          ),
        );
      case ShapeKind.ellipse:
        path.addOval(Offset.zero & size);
      case ShapeKind.pill:
        path.addRRect(
          RRect.fromRectAndRadius(
            Offset.zero & size,
            Radius.circular(math.min(w, h) / 2),
          ),
        );
      case ShapeKind.triangle:
        path
          ..moveTo(w / 2, 0)
          ..lineTo(w, h)
          ..lineTo(0, h)
          ..close();
      case ShapeKind.diamond:
        path
          ..moveTo(w / 2, 0)
          ..lineTo(w, h / 2)
          ..lineTo(w / 2, h)
          ..lineTo(0, h / 2)
          ..close();
      case ShapeKind.arrow:
        final headLeft = w * 0.58;
        path
          ..moveTo(0, h * 0.33)
          ..lineTo(headLeft, h * 0.33)
          ..lineTo(headLeft, h * 0.12)
          ..lineTo(w, h / 2)
          ..lineTo(headLeft, h * 0.88)
          ..lineTo(headLeft, h * 0.67)
          ..lineTo(0, h * 0.67)
          ..close();
      case ShapeKind.doubleArrow:
        final head = w * 0.26;
        path
          ..moveTo(0, h / 2)
          ..lineTo(head, h * 0.12)
          ..lineTo(head, h * 0.33)
          ..lineTo(w - head, h * 0.33)
          ..lineTo(w - head, h * 0.12)
          ..lineTo(w, h / 2)
          ..lineTo(w - head, h * 0.88)
          ..lineTo(w - head, h * 0.67)
          ..lineTo(head, h * 0.67)
          ..lineTo(head, h * 0.88)
          ..close();
    }
    if (shadow) {
      canvas.drawShadow(
        path,
        kElementShadowColor,
        (math.min(w, h) * 0.08).clamp(6.0, 26.0),
        false,
      );
    }
    // Outlines dress the fill; they never knock it out.
    canvas.drawPath(path, Paint()..color = fill);
    if (stroke != null && strokeWidth > 0) {
      canvas.drawPath(
        path,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = strokeWidth
          ..color = stroke!,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _ShapePainter old) =>
      old.kind != kind ||
      old.fill != fill ||
      old.stroke != stroke ||
      old.strokeWidth != strokeWidth ||
      old.radius != radius ||
      old.shadow != shadow;
}

/// Cell borders, drawn over the text so a line never hides under a glyph.
class _TablePainter extends CustomPainter {
  _TablePainter({required this.color, required this.rows, required this.cols});

  final Color color;
  final int rows;
  final int cols;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    final rowH = size.height / rows;
    final colW = size.width / cols;
    for (var r = 1; r < rows; r++) {
      canvas.drawLine(Offset(0, r * rowH), Offset(size.width, r * rowH), paint);
    }
    for (var c = 1; c < cols; c++) {
      canvas.drawLine(Offset(c * colW, 0), Offset(c * colW, size.height), paint);
    }
    canvas.drawRect(
      Rect.fromLTWH(1, 1, size.width - 2, size.height - 2),
      paint,
    );
  }

  @override
  bool shouldRepaint(covariant _TablePainter old) =>
      old.color != color || old.rows != rows || old.cols != cols;
}

/// Repeating background dressing, painted in logical slide units so it
/// scales with the slide everywhere it is shown.
class _PatternPainter extends CustomPainter {
  _PatternPainter({
    required this.pattern,
    required this.color,
    required this.scale,
  });

  final SlidePattern pattern;
  final Color color;
  final double scale;

  @override
  void paint(Canvas canvas, Size size) {
    final spacing = (72 * scale).clamp(24.0, 400.0);
    switch (pattern) {
      case SlidePattern.none:
        return;
      case SlidePattern.dots:
        final paint = Paint()..color = color;
        for (var y = spacing / 2; y < size.height; y += spacing) {
          for (var x = spacing / 2; x < size.width; x += spacing) {
            canvas.drawCircle(Offset(x, y), 3.2, paint);
          }
        }
      case SlidePattern.grid:
        final paint = Paint()
          ..color = color
          ..strokeWidth = 2;
        for (var x = spacing; x < size.width; x += spacing) {
          canvas.drawLine(Offset(x, 0), Offset(x, size.height), paint);
        }
        for (var y = spacing; y < size.height; y += spacing) {
          canvas.drawLine(Offset(0, y), Offset(size.width, y), paint);
        }
      case SlidePattern.lines:
        final paint = Paint()
          ..color = color
          ..strokeWidth = 2;
        for (var y = spacing; y < size.height; y += spacing) {
          canvas.drawLine(Offset(0, y), Offset(size.width, y), paint);
        }
      case SlidePattern.diagonal:
        final paint = Paint()
          ..color = color
          ..strokeWidth = 2.5;
        for (var d = -size.height; d < size.width + size.height; d += spacing) {
          canvas.drawLine(
            Offset(d, 0),
            Offset(d + size.height, size.height),
            paint,
          );
        }
      case SlidePattern.checker:
        final paint = Paint()..color = color;
        final cell = spacing / 2;
        var row = 0;
        for (var y = 0.0; y < size.height; y += cell, row++) {
          for (
            var x = (row.isEven ? 0.0 : cell);
            x < size.width;
            x += cell * 2
          ) {
            canvas.drawRect(Rect.fromLTWH(x, y, cell, cell), paint);
          }
        }
    }
  }

  @override
  bool shouldRepaint(covariant _PatternPainter old) =>
      old.pattern != pattern || old.color != color || old.scale != scale;
}
