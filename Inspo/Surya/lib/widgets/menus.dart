import 'package:flutter/material.dart';

import '../models/vector_object.dart';
import '../state/canvas_state.dart';
import '../theme/app_theme.dart';

/// Left vertical tool menu (dark, Yuga style).
class ToolMenu extends StatelessWidget {
  const ToolMenu({super.key, required this.state});

  final CanvasState state;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => Container(
        width: 56,
        decoration: const BoxDecoration(
          color: AppTheme.menuBackground,
          border: Border(right: BorderSide(color: AppTheme.borderColor, width: 0.5)),
        ),
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Column(
          children: [
            _ToolButton(
              label: 'Select (V)',
              icon: Icons.near_me_outlined,
              active: state.tool == ToolType.select,
              onTap: () => state.setTool(ToolType.select),
            ),
            _ToolButton(
              label: 'Pan (H / Space / middle mouse)',
              icon: Icons.pan_tool_outlined,
              active: state.tool == ToolType.pan,
              onTap: () => state.setTool(ToolType.pan),
            ),
            _ToolButton(
              label: 'Zoom (Z) – click to zoom in, Alt-click to zoom out, drag to zoom to area',
              icon: Icons.zoom_in_rounded,
              active: state.tool == ToolType.zoom,
              onTap: () => state.setTool(ToolType.zoom),
            ),
            const _MenuDivider(),
            _ToolButton(
              label: 'Point (P)',
              icon: Icons.fiber_manual_record_outlined,
              active: state.tool == ToolType.point,
              onTap: () => state.setTool(ToolType.point),
            ),
            _ToolButton(
              label: 'Line (L)',
              icon: Icons.show_chart_rounded,
              active: state.tool == ToolType.line,
              onTap: () => state.setTool(ToolType.line),
            ),
            _ToolButton(
              label: 'Shape (S) – click to place, drag to size, Shift for even, Alt from centre. Click again to cycle kinds',
              shape: state.shapeKind,
              active: state.tool == ToolType.shape,
              onTap: state.activateShapeTool,
            ),
            _ToolButton(
              label: 'Spline (B) – click to add points, right-click or Enter to finish',
              icon: Icons.gesture_rounded,
              active: state.tool == ToolType.spline,
              onTap: () => state.setTool(ToolType.spline),
            ),
          ],
        ),
      ),
    );
  }
}

/// Icon used for each shape kind in the tool menu and style bar.
IconData shapeIconFor(ShapeKind kind) => switch (kind) {
      ShapeKind.rectangle => Icons.crop_square_rounded,
      ShapeKind.roundedRectangle => Icons.rounded_corner_rounded,
      ShapeKind.ellipse => Icons.circle_outlined,
      ShapeKind.triangle => Icons.change_history_rounded,
      ShapeKind.diamond => Icons.diamond_outlined,
      ShapeKind.star => Icons.star_outline_rounded,
      ShapeKind.hexagon => Icons.hexagon_outlined,
      ShapeKind.arrow => Icons.arrow_forward_rounded,
      ShapeKind.nut => Icons.settings_outlined,
      ShapeKind.washer => Icons.radio_button_unchecked_rounded,
    };

/// Human-readable name for a shape kind.
String shapeMethodLabel(ShapeMethod method) => switch (method) {
      ShapeMethod.corner => 'Corner',
      ShapeMethod.centre => 'Centre',
      ShapeMethod.centreRadius => 'Radius',
    };

String shapeMethodTooltip(ShapeMethod method) => switch (method) {
      ShapeMethod.corner => 'Drag from one corner to the opposite corner',
      ShapeMethod.centre => 'Drag outward from the centre',
      ShapeMethod.centreRadius => 'Circle from centre and radius: drag from the centre to set the radius',
    };

String shapeLabel(ShapeKind kind) => switch (kind) {
      ShapeKind.rectangle => 'Rectangle',
      ShapeKind.roundedRectangle => 'Rounded rectangle',
      ShapeKind.ellipse => 'Ellipse',
      ShapeKind.triangle => 'Triangle',
      ShapeKind.diamond => 'Diamond',
      ShapeKind.star => 'Star',
      ShapeKind.nut => 'Nut',
      ShapeKind.washer => 'Washer',
      ShapeKind.hexagon => 'Hexagon',
      ShapeKind.arrow => 'Arrow',
    };

class _MenuDivider extends StatelessWidget {
  const _MenuDivider({this.horizontal = false});

  final bool horizontal;

  @override
  Widget build(BuildContext context) => horizontal
      ? Container(
          width: 0.5,
          height: 18,
          margin: const EdgeInsets.symmetric(horizontal: 10),
          color: AppTheme.borderColor,
        )
      : Container(
          width: 28,
          height: 0.5,
          margin: const EdgeInsets.symmetric(vertical: 8),
          color: AppTheme.borderColor,
        );
}

class _ToolButton extends StatefulWidget {
  const _ToolButton({
    required this.label,
    this.icon,
    this.shape,
    required this.active,
    required this.onTap,
  }) : assert(icon != null || shape != null);

  final String label;
  final IconData? icon;
  /// Draws the real outline of this shape instead of [icon].
  final ShapeKind? shape;
  final bool active;
  final VoidCallback onTap;

  @override
  State<_ToolButton> createState() => _ToolButtonState();
}

class _ToolButtonState extends State<_ToolButton> {
  bool _hover = false;

  @override
  Widget build(BuildContext context) {
    final color = widget.active ? AppTheme.calendarColor : AppTheme.textSecondary;
    return Tooltip(
      message: widget.label,
      waitDuration: const Duration(milliseconds: 400),
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        onEnter: (_) => setState(() => _hover = true),
        onExit: (_) => setState(() => _hover = false),
        child: GestureDetector(
          onTap: widget.onTap,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 120),
            width: 40,
            height: 40,
            margin: const EdgeInsets.symmetric(vertical: 3),
            decoration: BoxDecoration(
              color: widget.active
                  ? AppTheme.calendarColor.withAlpha(50)
                  : (_hover ? AppTheme.surfaceColor : Colors.transparent),
              borderRadius: BorderRadius.circular(8),
            ),
            child: widget.shape != null
                ? ShapeGlyph(kind: widget.shape!, color: color, size: 22)
                : Icon(widget.icon, size: 22, color: color),
          ),
        ),
      ),
    );
  }
}

/// Style strip under the top bar: colour, stroke width and grid snapping.
/// Changes apply to the current selection and to new objects.
class StyleBar extends StatelessWidget {
  const StyleBar({super.key, required this.state});

  final CanvasState state;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: const BoxDecoration(
          color: AppTheme.menuBackground,
          border: Border(bottom: BorderSide(color: AppTheme.borderColor, width: 0.5)),
        ),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
          children: [
            Text('Colour', style: AppTheme.body(size: 11, color: AppTheme.textSecondary)),
            const SizedBox(width: 8),
            for (final c in stylePalette)
              _Swatch(
                color: c,
                active: state.currentColor == c,
                onTap: () => state.setColor(c),
              ),
            const _MenuDivider(horizontal: true),
            Text('Stroke', style: AppTheme.body(size: 11, color: AppTheme.textSecondary)),
            const SizedBox(width: 8),
            for (final w in strokeWidths)
              _StrokeOption(
                width: w,
                active: state.currentStrokeWidth == w,
                onTap: () => state.setStrokeWidth(w),
              ),
            const _MenuDivider(horizontal: true),
            Text('Shape', style: AppTheme.body(size: 11, color: AppTheme.textSecondary)),
            const SizedBox(width: 6),
            for (final k in ShapeKind.values)
              _IconOption(
                tooltip: shapeLabel(k),
                active: state.shapeKind == k && state.tool == ToolType.shape,
                onTap: () => state.setShapeKind(k),
                child: ShapeGlyph(
                  kind: k,
                  size: 16,
                  color: state.shapeKind == k && state.tool == ToolType.shape
                      ? AppTheme.calendarColor
                      : AppTheme.textSecondary,
                ),
              ),
            _ToggleChip(
              label: 'Fill',
              tooltip: 'Fill shapes (F)',
              active: state.currentFilled,
              onTap: () => state.setFilled(!state.currentFilled),
            ),
            const SizedBox(width: 12),
            Text('Method', style: AppTheme.body(size: 11, color: AppTheme.textSecondary)),
            const SizedBox(width: 6),
            for (final m in ShapeMethod.values)
              _ToggleChip(
                label: shapeMethodLabel(m),
                tooltip: shapeMethodTooltip(m),
                active: state.shapeMethod == m,
                onTap: () => state.setShapeMethod(m),
              ),
            const SizedBox(width: 16),
            _ToggleChip(
              label: 'Snap to grid',
              tooltip: 'Snap to grid (G)',
              active: state.snapToGrid,
              onTap: state.toggleSnap,
            ),
          ],
          ),
        ),
      ),
    );
  }
}

class _IconOption extends StatelessWidget {
  const _IconOption({required this.child, required this.tooltip, required this.active, required this.onTap});

  final Widget child;
  final String tooltip;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(4),
        child: Container(
          width: 28,
          height: 26,
          margin: const EdgeInsets.symmetric(horizontal: 2),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? AppTheme.calendarColor.withAlpha(50) : Colors.transparent,
            borderRadius: BorderRadius.circular(4),
          ),
          child: child,
        ),
      ),
    );
  }
}

class _Swatch extends StatelessWidget {
  const _Swatch({required this.color, required this.active, required this.onTap});

  final Color color;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 18,
        height: 18,
        margin: const EdgeInsets.symmetric(horizontal: 3),
        decoration: BoxDecoration(
          color: color,
          shape: BoxShape.circle,
          border: Border.all(
            color: active ? AppTheme.textPrimary : AppTheme.borderColor,
            width: active ? 2 : 1,
          ),
        ),
      ),
    );
  }
}

class _StrokeOption extends StatelessWidget {
  const _StrokeOption({required this.width, required this.active, required this.onTap});

  final double width;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: 'Stroke $width mm',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(4),
        child: Container(
          width: 28,
          height: 26,
          margin: const EdgeInsets.symmetric(horizontal: 2),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? AppTheme.calendarColor.withAlpha(50) : Colors.transparent,
            borderRadius: BorderRadius.circular(4),
          ),
          child: Container(
            width: 16,
            height: width * 2,
            decoration: BoxDecoration(
              color: AppTheme.textPrimary,
              borderRadius: BorderRadius.circular(width),
            ),
          ),
        ),
      ),
    );
  }
}

class _ToggleChip extends StatelessWidget {
  const _ToggleChip({
    required this.label,
    required this.tooltip,
    required this.active,
    required this.onTap,
  });

  final String label;
  final String tooltip;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(4),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: active ? AppTheme.calendarColor.withAlpha(50) : Colors.transparent,
            borderRadius: BorderRadius.circular(4),
            border: Border.all(
              color: active ? AppTheme.calendarColor : AppTheme.borderColor,
              width: 0.5,
            ),
          ),
          child: Text(
            label,
            style: AppTheme.body(
              size: 11,
              color: active ? AppTheme.textPrimary : AppTheme.textSecondary,
            ),
          ),
        ),
      ),
    );
  }
}

/// Bottom status bar: cursor position and zoom controls.
class StatusBar extends StatelessWidget {
  const StatusBar({super.key, required this.state});

  final CanvasState state;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) {
        final cursor = state.cursorWorld;
        final coords = cursor == null
            ? '—'
            : 'X ${cursor.dx.toStringAsFixed(1)} mm   Y ${cursor.dy.toStringAsFixed(1)} mm';
        return Container(
          height: 32,
          padding: const EdgeInsets.symmetric(horizontal: 8),
          decoration: const BoxDecoration(
            color: AppTheme.menuBackground,
            border: Border(top: BorderSide(color: AppTheme.borderColor, width: 0.5)),
          ),
          child: Row(
            children: [
              Text(coords, style: AppTheme.body(size: 11, color: AppTheme.textSecondary)),
              const Spacer(),
              _ZoomButton(
                icon: Icons.remove_rounded,
                tooltip: 'Zoom out (-)',
                onTap: () => state.zoomByStep(1 / 1.25),
              ),
              InkWell(
                onTap: state.resetZoom,
                borderRadius: BorderRadius.circular(4),
                child: Tooltip(
                  message: 'Reset zoom to 100% (Ctrl+0)',
                  child: SizedBox(
                    width: 64,
                    child: Text(
                      '${(state.zoom * 100).round()}%',
                      textAlign: TextAlign.center,
                      style: AppTheme.title(size: 12, weight: FontWeight.w600),
                    ),
                  ),
                ),
              ),
              _ZoomButton(
                icon: Icons.add_rounded,
                tooltip: 'Zoom in (+)',
                onTap: () => state.zoomByStep(1.25),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// Strip of editable numeric text boxes for the selected geometry (Fusion-style).
/// Points and shapes show X/Y (and W/H for shapes); lines and splines show each vertex.
class GeometryBar extends StatelessWidget {
  const GeometryBar({super.key, required this.state});

  final CanvasState state;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) {
        final obj = state.singleSelected;
        final count = state.selectedIds.length;
        final fields = <Widget>[];
        if (obj == null) {
          fields.add(Text(
            count == 0 ? 'Select geometry to edit its coordinates' : '$count objects selected',
            style: AppTheme.body(size: 11, color: AppTheme.textHint),
          ));
        } else {
          final name = switch (obj) {
            PointObject() => 'Point',
            LineObject() => obj.closed ? 'Closed line' : 'Line',
            SplineObject() => obj.closed ? 'Closed spline' : 'Spline',
            ShapeObject() => shapeLabel(obj.kind),
          };
          fields.add(Text(name, style: AppTheme.body(size: 11, color: AppTheme.textPrimary)));
          fields.add(const SizedBox(width: 14));
          switch (obj) {
            case ShapeObject():
              final r = obj.rect;
              fields
                ..add(_GeoField(
                  key: ValueKey('${obj.id}-x'),
                  label: 'X',
                  value: r.left,
                  onCommit: (v) => state.setBoxValue(x: v),
                ))
                ..add(_GeoField(
                  key: ValueKey('${obj.id}-y'),
                  label: 'Y',
                  value: r.top,
                  onCommit: (v) => state.setBoxValue(y: v),
                ))
                ..add(_GeoField(
                  key: ValueKey('${obj.id}-w'),
                  label: 'W',
                  value: r.width,
                  onCommit: (v) => state.setBoxValue(w: v),
                ))
                ..add(_GeoField(
                  key: ValueKey('${obj.id}-h'),
                  label: 'H',
                  value: r.height,
                  onCommit: (v) => state.setBoxValue(h: v),
                ));
            case PointObject():
              fields
                ..add(_GeoField(
                  key: ValueKey('${obj.id}-x'),
                  label: 'X',
                  value: obj.position.dx,
                  onCommit: (v) => state.setVertexValue(0, x: v),
                ))
                ..add(_GeoField(
                  key: ValueKey('${obj.id}-y'),
                  label: 'Y',
                  value: obj.position.dy,
                  onCommit: (v) => state.setVertexValue(0, y: v),
                ));
            case LineObject() || SplineObject():
              final points = CanvasState.handlesOf(obj);
              for (var i = 0; i < points.length; i++) {
                fields
                  ..add(_GeoField(
                    key: ValueKey('${obj.id}-$i-x'),
                    label: 'P${i + 1} X',
                    value: points[i].dx,
                    onCommit: (v) => state.setVertexValue(i, x: v),
                  ))
                  ..add(_GeoField(
                    key: ValueKey('${obj.id}-$i-y'),
                    label: 'Y',
                    value: points[i].dy,
                    onCommit: (v) => state.setVertexValue(i, y: v),
                  ));
              }
          }
          fields.add(Text('mm', style: AppTheme.body(size: 11, color: AppTheme.textHint)));
        }
        return Container(
          height: 36,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          decoration: const BoxDecoration(
            color: AppTheme.menuBackground,
            border: Border(bottom: BorderSide(color: AppTheme.borderColor, width: 0.5)),
          ),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: fields),
          ),
        );
      },
    );
  }
}

/// A labelled numeric text box. Commits on Enter or when focus leaves.
class _GeoField extends StatefulWidget {
  const _GeoField({super.key, required this.label, required this.value, required this.onCommit});

  final String label;
  final double value;
  final ValueChanged<double> onCommit;

  @override
  State<_GeoField> createState() => _GeoFieldState();
}

class _GeoFieldState extends State<_GeoField> {
  late final TextEditingController _controller = TextEditingController(text: _format(widget.value));
  final FocusNode _focus = FocusNode();

  static String _format(double v) =>
      v.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (!_focus.hasFocus) _commit();
    });
  }

  @override
  void didUpdateWidget(covariant _GeoField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_focus.hasFocus && oldWidget.value != widget.value) {
      _controller.text = _format(widget.value);
    }
  }

  void _commit() {
    final v = double.tryParse(_controller.text.trim());
    if (v != null && v != widget.value) widget.onCommit(v);
    _controller.text = _format(widget.value);
  }

  @override
  void dispose() {
    _focus.dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(4),
      borderSide: const BorderSide(color: AppTheme.borderColor, width: 0.5),
    );
    return Padding(
      padding: const EdgeInsets.only(right: 10),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(widget.label, style: AppTheme.body(size: 11, color: AppTheme.textSecondary)),
          const SizedBox(width: 4),
          SizedBox(
            width: 68,
            height: 26,
            child: TextField(
              controller: _controller,
              focusNode: _focus,
              textAlign: TextAlign.right,
              keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
              style: AppTheme.body(size: 12),
              onSubmitted: (_) {
                _commit();
                _focus.unfocus();
              },
              decoration: InputDecoration(
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
                border: border,
                enabledBorder: border,
                focusedBorder: border.copyWith(
                  borderSide: const BorderSide(color: AppTheme.calendarColor, width: 1),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Draws the actual outline of [kind], so shape buttons look like the shape they place.
class ShapeGlyph extends StatelessWidget {
  const ShapeGlyph({super.key, required this.kind, required this.color, this.size = 22});

  final ShapeKind kind;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _ShapeGlyphPainter(kind, color)),
    );
  }
}

class _ShapeGlyphPainter extends CustomPainter {
  _ShapeGlyphPainter(this.kind, this.color);

  final ShapeKind kind;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final inset = size.shortestSide * 0.12;
    final rect = Rect.fromLTWH(inset, inset, size.width - 2 * inset, size.height - 2 * inset);
    canvas.drawPath(
      shapePath(kind, rect),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = size.shortestSide * 0.08
        ..strokeJoin = StrokeJoin.round
        ..isAntiAlias = true,
    );
  }

  @override
  bool shouldRepaint(covariant _ShapeGlyphPainter old) => old.kind != kind || old.color != color;
}

class _ZoomButton extends StatelessWidget {
  const _ZoomButton({required this.icon, required this.tooltip, required this.onTap});

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(4),
        child: Padding(
          padding: const EdgeInsets.all(4),
          child: Icon(icon, size: 16, color: AppTheme.textSecondary),
        ),
      ),
    );
  }
}
