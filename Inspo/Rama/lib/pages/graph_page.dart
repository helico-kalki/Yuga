import 'dart:math' as math;
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:math_expressions/math_expressions.dart';
import '../theme/app_theme.dart';
import '../widgets/math_keyboard.dart';
import '../widgets/formula_view.dart';

/// Graph page with multi-function plotting, zoom/pan, and Obsidian-inspired design.
class GraphPage extends StatefulWidget {
  const GraphPage({super.key});

  @override
  State<GraphPage> createState() => GraphPageState();
}

class GraphFunction {
  String expression;
  Color color;
  bool visible;

  GraphFunction({
    required this.expression,
    required this.color,
  }) : visible = true;
}

class GraphPageState extends State<GraphPage> {
  final List<GraphFunction> _functions = [];
  double _scale = 40; // pixels per unit
  double _xOffset = 0;
  double _yOffset = 0;
  Offset? _lastFocalPoint;
  double? _initialScale;
  bool _ctrlHeld = false;
  bool _middleDragging = false;

  static const double _minScale = 10.0;
  static const double _maxScale = 200.0;

  /// Zooms to [newScale] while keeping the world point under [focal] fixed.
  void _zoomAt(Offset focal, double newScale) {
    final clamped = newScale.clamp(_minScale, _maxScale);
    final ratio = clamped / _scale;
    final center = context.size == null
        ? Offset.zero
        : Offset(context.size!.width / 2, context.size!.height / 2);
    // Screen point of origin is center + offset; keep focal fixed under zoom.
    final origin = center + Offset(_xOffset, _yOffset);
    final newOrigin = focal + (origin - focal) * ratio;
    _xOffset = newOrigin.dx - center.dx;
    _yOffset = newOrigin.dy - center.dy;
    _scale = clamped;
  }

  /// Mouse wheel zooms at the cursor (also with Ctrl); plain wheel pans
  /// vertically, shift+wheel horizontally.
  void _onPointerSignal(PointerSignalEvent event) {
    if (event is! PointerScrollEvent) return;
    setState(() {
      final dy = event.scrollDelta.dy;
      if (_ctrlHeld || HardwareKeyboard.instance.isControlPressed) {
        final factor = dy > 0 ? 1 / 1.1 : 1.1;
        _zoomAt(event.localPosition, _scale * factor);
      } else if (HardwareKeyboard.instance.isShiftPressed) {
        _xOffset -= dy;
      } else {
        _yOffset -= dy;
      }
    });
  }

  final List<Color> _palette = const [
    Color(0xFF0094FF),
    Color(0xFF00B512),
    Color(0xFFFFD800),
    Color(0xFFFF3030),
    Color(0xFF9B59B6),
    Color(0xFFFF9800),
    Color(0xFF00BCD4),
    Color(0xFFE91E63),
  ];

  @override
  void initState() {
    super.initState();
    _functions.add(GraphFunction(
      expression: 'sin(x)',
      color: _palette[0],
    ));
    HardwareKeyboard.instance.addHandler(_handleKeyEvent);
  }

  @override
  void dispose() {
    HardwareKeyboard.instance.removeHandler(_handleKeyEvent);
    super.dispose();
  }

  bool _handleKeyEvent(KeyEvent event) {
    if (event is KeyDownEvent || event is KeyUpEvent) {
      final isDown = event is KeyDownEvent;
      if (event.logicalKey == LogicalKeyboardKey.controlLeft ||
          event.logicalKey == LogicalKeyboardKey.controlRight) {
        _ctrlHeld = isDown;
      }
    }
    return false;
  }

  void openAddFunctionDialog() {
    _addFunction();
  }

  void _addFunction() {
    final ctrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Add Function',
            style:
                GoogleFonts.spaceGrotesk(fontWeight: FontWeight.w600)),
        content: SizedBox(
          width: 420,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: ctrl,
                readOnly: true,
                showCursor: true,
                decoration: const InputDecoration(
                  hintText: 'e.g. sin(x), x^2, 2x+1',
                  labelText: 'f(x) = ',
                ),
                autofocus: true,
              ),
              const SizedBox(height: 12),
              ValueListenableBuilder<TextEditingValue>(
                valueListenable: ctrl,
                builder: (_, value, __) => value.text.isEmpty
                    ? const SizedBox.shrink()
                    : Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: FormulaView(formula: value.text),
                      ),
              ),
              MathKeyboard(
                controller: ctrl,
                onSubmit: () {
                  final v = ctrl.text.trim();
                  if (v.isNotEmpty) {
                    setState(() {
                      _functions.add(GraphFunction(
                        expression: v,
                        color: _palette[_functions.length % _palette.length],
                      ));
                    });
                    Navigator.pop(ctx);
                  }
                },
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel')),
          TextButton(
            onPressed: () {
              if (ctrl.text.trim().isNotEmpty) {
                setState(() {
                  _functions.add(GraphFunction(
                    expression: ctrl.text.trim(),
                    color: _palette[_functions.length % _palette.length],
                  ));
                });
                Navigator.pop(ctx);
              }
            },
            child: const Text('Add'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).brightness == Brightness.dark
        ? AppTheme.graphColor
        : AppTheme.graphColorLight;

    return Column(
      children: [
        // Function legend
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context),
            border: Border(
              bottom: BorderSide(color: AppTheme.border(context), width: 0.5),
            ),
          ),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                ..._functions.asMap().entries.map((entry) {
                  final f = entry.value;
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: GestureDetector(
                      onTap: () => setState(() => f.visible = !f.visible),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: f.visible
                              ? f.color.withAlpha(30)
                              : AppTheme.surface(context),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(
                            color: f.visible
                                ? f.color.withAlpha(150)
                                : AppTheme.border(context),
                            width: 0.5,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 8,
                              height: 8,
                              decoration: BoxDecoration(
                                color: f.visible
                                    ? f.color
                                    : f.color.withAlpha(80),
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              'f${entry.key + 1}(x) = ${f.expression}',
                              style: TextStyle(
                                fontFamily: 'Inter',
                                fontSize: 12,
                                color: f.visible
                                    ? AppTheme.textPri(context)
                                    : AppTheme.textHin(context),
                              ),
                            ),
                            if (!f.visible) ...[
                              const SizedBox(width: 4),
                              Icon(Icons.visibility_off_rounded,
                                  size: 14,
                                  color: AppTheme.textHin(context)),
                            ],
                          ],
                        ),
                      ),
                    ),
                  );
                }),
                const SizedBox(width: 4),
                GestureDetector(
                  onTap: _addFunction,
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(
                      color: color.withAlpha(30),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(
                          color: color.withAlpha(100), width: 0.5),
                    ),
                    child: Icon(Icons.add_rounded,
                        size: 18, color: color),
                  ),
                ),
              ],
            ),
          ),
        ),
        // Graph canvas
        Expanded(
          child: Listener(
            onPointerSignal: _onPointerSignal,
            onPointerDown: (e) {
              if (e.buttons & kMiddleMouseButton != 0) {
                _middleDragging = true;
              }
            },
            onPointerMove: (e) {
              // Middle-mouse drag pans, independent of the gesture recognizer.
              if (_middleDragging) {
                setState(() {
                  _xOffset += e.delta.dx;
                  _yOffset += e.delta.dy;
                });
              }
            },
            onPointerUp: (_) => _middleDragging = false,
            onPointerCancel: (_) => _middleDragging = false,
            child: GestureDetector(
            onScaleStart: (details) {
              _lastFocalPoint = details.localFocalPoint;
              _initialScale = _scale;
            },
            onScaleUpdate: (details) {
              setState(() {
                if (_initialScale != null && details.scale != 1.0) {
                  // Pinch zoom around the focal point.
                  _zoomAt(details.localFocalPoint,
                      (_initialScale! * details.scale).clamp(10.0, 200.0));
                }
                if (_lastFocalPoint != null) {
                  _xOffset +=
                      details.localFocalPoint.dx - _lastFocalPoint!.dx;
                  _yOffset +=
                      details.localFocalPoint.dy - _lastFocalPoint!.dy;
                  _lastFocalPoint = details.localFocalPoint;
                }
              });
            },
            onScaleEnd: (_) {
              _lastFocalPoint = null;
              _initialScale = null;
            },
            child: ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: CustomPaint(
                painter: GraphPainter(
                  functions: _functions,
                  scale: _scale,
                  xOffset: _xOffset,
                  yOffset: _yOffset,
                  gridColor: AppTheme.border(context),
                  axisColor: AppTheme.textHin(context),
                  textColor: AppTheme.textSec(context),
                ),
                size: Size.infinite,
              ),
            ),
          ),
          ),
        ),
        // Controls
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context),
            border: Border(
              top: BorderSide(color: AppTheme.border(context), width: 0.5),
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              _controlButton('Reset', () {
                setState(() {
                  _scale = 40;
                  _xOffset = 0;
                  _yOffset = 0;
                });
              }, color),
              _controlButton('Zoom In', () {
                setState(() => _scale = (_scale * 1.3).clamp(10.0, 200.0));
              }, color),
              _controlButton('Zoom Out', () {
                setState(() => _scale = (_scale / 1.3).clamp(10.0, 200.0));
              }, color),
              _controlButton('Clear', () {
                setState(() => _functions.clear());
              }, color),
            ],
          ),
        ),
      ],
    );
  }

  Widget _controlButton(String label, VoidCallback onTap, Color color) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: AppTheme.surface(context),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontFamily: 'Inter',
            fontSize: 12,
            fontWeight: FontWeight.w500,
            color: AppTheme.textPri(context),
          ),
        ),
      ),
    );
  }
}

class GraphPainter extends CustomPainter {
  final List<GraphFunction> functions;
  final double scale;
  final double xOffset;
  final double yOffset;
  final Color gridColor;
  final Color axisColor;
  final Color textColor;

  GraphPainter({
    required this.functions,
    required this.scale,
    required this.xOffset,
    required this.yOffset,
    required this.gridColor,
    required this.axisColor,
    required this.textColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final centerX = size.width / 2 + xOffset;
    final centerY = size.height / 2 + yOffset;

    // Draw grid
    final gridPaint = Paint()
      ..color = gridColor
      ..strokeWidth = 0.5;

    // Vertical grid lines
    double gridStep = scale >= 50 ? 1 : scale >= 25 ? 2 : 5;
    for (double x = centerX % (scale * gridStep);
        x < size.width;
        x += scale * gridStep) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), gridPaint);
    }
    // Horizontal grid lines
    for (double y = centerY % (scale * gridStep);
        y < size.height;
        y += scale * gridStep) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    // Draw axes
    final axisPaint = Paint()
      ..color = axisColor
      ..strokeWidth = 1.5;
    canvas.drawLine(
        Offset(0, centerY), Offset(size.width, centerY), axisPaint);
    canvas.drawLine(
        Offset(centerX, 0), Offset(centerX, size.height), axisPaint);

    // Draw axis labels
    final tp = TextStyle(color: textColor, fontSize: 10);
    for (double x = centerX % (scale * gridStep);
        x < size.width;
        x += scale * gridStep) {
      if (x != centerX) {
        final val = (x - centerX) / scale;
        final rounded = (val * 100).round() / 100;
        final tp2 = TextPainter(
          text: TextSpan(text: rounded.toString(), style: tp),
          textDirection: TextDirection.ltr,
        );
        tp2.layout();
        tp2.paint(canvas, Offset(x - tp2.width / 2, centerY + 4));
      }
    }

    // Draw functions
    for (final func in functions) {
      if (!func.visible) continue;

      final paint = Paint()
        ..color = func.color
        ..strokeWidth = 2.0
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round;

      final path = Path();
      bool first = true;

      for (double px = 0; px < size.width; px += 1) {
        final x = (px - centerX) / scale;
        final y = _evaluateFunc(func.expression, x);

        if (y.isNaN || y.isInfinite) {
          first = true;
          continue;
        }

        final py = centerY - y * scale;

        if (first) {
          path.moveTo(px, py);
          first = false;
        } else {
          path.lineTo(px, py);
        }
      }

      canvas.drawPath(path, paint);
    }

    // Draw origin label
    final originText = TextPainter(
      text: const TextSpan(text: '0', style: TextStyle(color: Color(0xFFA0A0A0), fontSize: 10)),
      textDirection: TextDirection.ltr,
    );
    originText.layout();
    originText.paint(canvas, Offset(centerX + 4, centerY + 4));
  }

  /// Evaluates f(x) with math_expressions, the same parser the calculator uses.
  /// Returns NaN when the expression cannot be parsed or evaluated.
  double _evaluateFunc(String expr, double x) {
    try {
      final exp = Parser().parse(_prepareExpr(expr));
      final cm = ContextModel();
      cm.bindVariableName('x', Number(x));
      cm.bindVariableName('pi', Number(math.pi));
      cm.bindVariableName('e', Number(math.e));
      final result = exp.evaluate(EvaluationType.REAL, cm);
      return result is num ? result.toDouble() : double.nan;
    } catch (_) {
      return double.nan;
    }
  }

  /// Normalises typed input: ×/÷ symbols, and implicit multiplication like 2x or 2(x+1).
  String _prepareExpr(String expr) {
    var e = expr.replaceAll('×', '*').replaceAll('÷', '/').replaceAll(' ', '');
    e = e.replaceAllMapped(RegExp(r'(\d|\))(?=[x(a-zA-Z])'), (m) => '${m[1]}*');
    e = e.replaceAllMapped(RegExp(r'(x)(?=[(\d])'), (m) => '${m[1]}*');
    return e;
  }

  @override
  bool shouldRepaint(covariant GraphPainter oldDelegate) => true;
}
