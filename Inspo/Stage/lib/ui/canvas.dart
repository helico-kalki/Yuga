import 'dart:math' as math;

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../model/deck.dart';
import '../state/editor.dart';
import 'controls.dart';
import 'fonts.dart';
import 'slide_view.dart';
import 'style.dart';

/// The editing surface: slide on a black table, with select, drag, resize,
/// snapping, in-place text editing — plus pan and zoom.
///
/// * Dragging empty canvas pans (clicks still deselect).
/// * Wheel scroll pans, `Ctrl`/`⌘` + wheel zooms at the cursor.
/// * Trackpad pinch zooms, two-finger scroll pans.
/// * Middle-drag, or `Space` + drag, pans anywhere.
/// * `+`/`-` step the zoom, `0` fits, `1` shows actual size.
class EditorCanvas extends StatefulWidget {
  const EditorCanvas({
    super.key,
    required this.controller,
    this.insets = EdgeInsets.zero,
  });

  final EditorController controller;

  /// Screen space covered by floating panels. The slide is centered and fit
  /// inside what is left, so the sidebars never hide it.
  final EdgeInsets insets;

  @override
  State<EditorCanvas> createState() => _EditorCanvasState();
}

class _EditorCanvasState extends State<EditorCanvas> {
  double _scale = 1;

  /// The part of the canvas the panels leave unobstructed, in canvas units.
  Rect _content = Rect.zero;
  Offset _dragFrom = Offset.zero;
  bool _dragging = false;

  // Manual pan (middle-drag, or space + left-drag).
  int? _panPointer;
  Offset _panLast = Offset.zero;

  // Trackpad pan/zoom gestures report cumulative scale per gesture.
  double _panZoomScale = 1.0;

  EditorController get c => widget.controller;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: c,
      builder: (context, _) {
        return LayoutBuilder(
          builder: (context, box) {
            // Panels float over the canvas; the slide lives in what they
            // leave free.
            final insets = widget.insets;
            final content = Rect.fromLTRB(
              insets.left,
              insets.top,
              math.max(insets.left, box.maxWidth - insets.right),
              math.max(insets.top, box.maxHeight - insets.bottom),
            );
            _content = content;
            c.viewSize = content.size;
            final fit = math
                .min(
                  (content.width - 120) / kSlideWidth,
                  (content.height - 120) / kSlideHeight,
                )
                .clamp(0.05, 3.0);
            c.viewFit = fit;
            _scale = (fit * c.viewZoom).clamp(0.02, 9.0);
            return Listener(
              onPointerSignal: (signal) =>
                  _onPointerSignal(signal, fit, content.size),
              onPointerPanZoomStart: _onPanZoomStart,
              onPointerPanZoomUpdate: (event) =>
                  _onPanZoomUpdate(event, fit, content.size),
              onPointerDown: _onPointerDown,
              onPointerMove: _onPointerMove,
              onPointerUp: _onPointerUp,
              onPointerCancel: _onPointerUp,
              child: MouseRegion(
                cursor: _panPointer != null
                    ? SystemMouseCursors.grabbing
                    : c.spaceHeld
                    ? SystemMouseCursors.grab
                    : MouseCursor.defer,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    if (c.editingId != null) c.stopEditing();
                    c.clearSelection();
                  },
                  child: Stack(
                    children: [
                      const Positioned.fill(
                        child: RepaintBoundary(child: _DotGrid()),
                      ),
                      // Centered in the viewport even when zoomed past its
                      // edges: the box below is allowed to outgrow the canvas
                      // (the Stack clips it), so zoom stays anchored to the
                      // middle of the table instead of the top-left corner.
                      Positioned.fill(
                        child: Padding(
                          padding: insets,
                          child: OverflowBox(
                            alignment: Alignment.center,
                            minWidth: kSlideWidth * _scale,
                            maxWidth: kSlideWidth * _scale,
                            minHeight: kSlideHeight * _scale,
                            maxHeight: kSlideHeight * _scale,
                            child: Transform.translate(
                              offset: c.viewPan,
                              // The slide is laid out at full slide units and
                              // scaled once at paint time. Tight constraining
                              // it to the scaled size instead would scale it
                              // twice: half size, off center, contents clipped.
                              child: OverflowBox(
                                alignment: Alignment.topLeft,
                                minWidth: kSlideWidth,
                                maxWidth: kSlideWidth,
                                minHeight: kSlideHeight,
                                maxHeight: kSlideHeight,
                                child: Transform.scale(
                                  scale: _scale,
                                  alignment: Alignment.topLeft,
                                  child: SizedBox(
                                    width: kSlideWidth,
                                    height: kSlideHeight,
                                    child: _slideSurface(),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                      Positioned(
                        left: insets.left + 18,
                        bottom: insets.bottom + 14,
                        child: _ViewLabel(
                          text:
                              '16:9  ·  ${(_scale * 100).round()}%  ·  fit: 0',
                          onTap: c.resetView,
                        ),
                      ),
                      Positioned(
                        right: insets.right + 18,
                        bottom: insets.bottom + 14,
                        child: _ZoomPill(scale: _scale, controller: c),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  /// A canvas-local point, expressed inside the unobstructed content area
  /// that [EditorController.zoomAt] works in.
  Offset _toContent(Offset local) => local - widget.insets.topLeft;

  void _onPointerSignal(PointerSignalEvent signal, double fit, Size viewport) {
    final box = context.findRenderObject() as RenderBox?;
    if (box == null || !box.hasSize) return;
    if (signal is PointerScaleEvent) {
      // Trackpad pinch (and Ctrl+wheel on the web): per-event factor.
      if (signal.scale != 1.0) {
        c.zoomAt(
          _toContent(box.globalToLocal(signal.position)),
          signal.scale,
          fit,
          viewport,
        );
      }
    } else if (signal is PointerScrollEvent) {
      final kb = HardwareKeyboard.instance;
      final d = signal.scrollDelta;
      final local = _toContent(box.globalToLocal(signal.position));
      if (kb.isControlPressed || kb.isMetaPressed) {
        // One wheel notch is a huge pixel delta; tame it so a single tick
        // steps the zoom instead of flinging the slide off screen.
        if (d.dy != 0) {
          c.zoomAt(
            local,
            math.exp(-d.dy / 200).clamp(0.9, 1.1).toDouble(),
            fit,
            viewport,
          );
        }
      } else {
        // Shift+wheel scrolls horizontally, like everywhere else.
        final pan = (kb.isShiftPressed && d.dx == 0) ? Offset(d.dy, 0) : d;
        _panBy(-pan);
      }
    }
  }

  // Native trackpad pan/zoom gestures arrive here rather than as signals.
  void _onPanZoomStart(PointerPanZoomStartEvent event) {
    _panZoomScale = 1.0;
  }

  void _onPanZoomUpdate(
    PointerPanZoomUpdateEvent event,
    double fit,
    Size viewport,
  ) {
    final box = context.findRenderObject() as RenderBox?;
    if (box == null || !box.hasSize) return;
    if (event.panDelta != Offset.zero) _panBy(event.panDelta);
    if (event.scale != 1.0 && event.scale != _panZoomScale) {
      c.zoomAt(
        _toContent(box.globalToLocal(event.position)),
        event.scale / _panZoomScale,
        fit,
        viewport,
      );
      _panZoomScale = event.scale;
    }
  }

  void _onPointerDown(PointerDownEvent event) {
    if (_panPointer != null) return;
    final middle = event.buttons & kMiddleMouseButton != 0;
    final left = event.buttons & kPrimaryMouseButton != 0;
    final space = HardwareKeyboard.instance.logicalKeysPressed.contains(
      LogicalKeyboardKey.space,
    );
    if (middle || (left && space)) {
      _startPan(event.pointer, event.position);
      return;
    }
    // Left-dragging (or touching) empty canvas pans. Drags that begin on
    // an element belong to the element, so the two never fight.
    if (left && !_hitsElement(event.position)) {
      _startPan(event.pointer, event.position);
    }
  }

  void _startPan(int pointer, Offset position) {
    _panPointer = pointer;
    _panLast = position;
    setState(() {});
  }

  /// Viewport point mapped into slide space: is an element under the cursor?
  bool _hitsElement(Offset position) {
    final box = context.findRenderObject() as RenderBox?;
    if (box == null || !box.hasSize || _content.isEmpty) return true;
    final local = box.globalToLocal(position);
    final slideSize = Offset(kSlideWidth, kSlideHeight) * _scale;
    final origin = _content.center + c.viewPan - slideSize / 2;
    final s = (local - origin) / _scale;
    for (final e in c.slide.elements) {
      if (s.dx >= e.x &&
          s.dx <= e.x + e.w &&
          s.dy >= e.y &&
          s.dy <= e.y + e.h) {
        return true;
      }
    }
    return false;
  }

  void _onPointerMove(PointerMoveEvent event) {
    if (event.pointer != _panPointer) return;
    _panBy(event.position - _panLast);
    _panLast = event.position;
  }

  void _panBy(Offset delta) {
    if (delta == Offset.zero) return;
    c.setPan(c.viewPan + delta);
  }

  void _onPointerUp(PointerEvent event) {
    if (event.pointer != _panPointer) return;
    _panPointer = null;
    setState(() {});
  }

  Widget _slideSurface() {
    final slide = c.slide;
    final selected = c.selectedElement;
    final editing = c.editingElement;

    return DecoratedBox(
      decoration: BoxDecoration(
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.65),
            blurRadius: 48,
            spreadRadius: -6,
            offset: const Offset(0, 24),
          ),
        ],
      ),
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            child: SlideView(
              slide: slide,
              deck: c.deck,
              hiddenTextId: c.editingId,
              wrapElement: _wrapElement,
            ),
          ),
          if (slide.elements.isEmpty) const _EmptyHint(),
          if (c.guideV != null)
            Positioned(
              left: c.guideV!,
              top: -20,
              width: 1 / _scale,
              height: kSlideHeight + 40,
              child: const ColoredBox(color: T.blue),
            ),
          if (c.guideH != null)
            Positioned(
              left: -20,
              top: c.guideH!,
              height: 1 / _scale,
              width: kSlideWidth + 40,
              child: const ColoredBox(color: T.blue),
            ),
          if (selected != null && c.editingId == null)
            _selectionFrame(selected),
          if (editing != null)
            Positioned(
              left: editing.x,
              top: editing.y,
              width: editing.w,
              height: editing.h,
              child: _InlineTextEditor(
                key: ValueKey('inline-${editing.id}'),
                controller: c,
                element: editing,
                deck: c.deck,
              ),
            ),
        ],
      ),
    );
  }

  Widget _wrapElement(BuildContext context, SlideElement e, Widget child) {
    // Space held means "pan the canvas": element drags stand down.
    final panning = c.spaceHeld;
    return MouseRegion(
      cursor: panning ? SystemMouseCursors.grab : SystemMouseCursors.move,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => c.select(e.id),
        onDoubleTap: e.kind == ElementKind.text
            ? () => c.startEditing(e.id)
            : null,
        onPanStart: panning
            ? null
            : (_) {
                c.checkpoint('drag:${e.id}');
                c.select(e.id);
                _dragFrom = Offset(e.x, e.y);
                _dragging = true;
              },
        onPanUpdate: panning
            ? null
            : (details) {
                if (!_dragging) return;
                _dragFrom +=
                    Offset(details.delta.dx, details.delta.dy) / _scale;
                final snapped = _snap(e, _dragFrom);
                c.mutateElement(e, (el) {
                  el
                    ..x = snapped.$1.clamp(
                      0.0,
                      math.max(0.0, kSlideWidth - el.w),
                    )
                    ..y = snapped.$2.clamp(
                      0.0,
                      math.max(0.0, kSlideHeight - el.h),
                    );
                }, history: false);
                c.setGuides(snapped.$3, snapped.$4);
              },
        onPanEnd: (_) {
          _dragging = false;
          c.setGuides(null, null);
        },
        onPanCancel: () {
          _dragging = false;
          c.setGuides(null, null);
        },
        child: child,
      ),
    );
  }

  /// Returns snapped (x, y, vertical guide, horizontal guide).
  (double, double, double?, double?) _snap(SlideElement e, Offset pos) {
    final tolerance = 6 / _scale;
    final xs = <double>[0, kSlideWidth / 2, kSlideWidth];
    final ys = <double>[0, kSlideHeight / 2, kSlideHeight];
    for (final o in c.slide.elements) {
      if (o.id == e.id) continue;
      xs.addAll([o.x, o.x + o.w / 2, o.x + o.w]);
      ys.addAll([o.y, o.y + o.h / 2, o.y + o.h]);
    }

    var x = pos.dx.clamp(0.0, kSlideWidth - e.w);
    var y = pos.dy.clamp(0.0, kSlideHeight - e.h);
    double? guideV;
    double? guideH;

    double? bestX;
    for (final target in [x, x + e.w / 2, x + e.w]) {
      for (final candidate in xs) {
        final d = candidate - target;
        if (d.abs() <= tolerance && (bestX == null || d.abs() < bestX.abs())) {
          bestX = d;
          guideV = candidate;
        }
      }
    }
    double? bestY;
    for (final target in [y, y + e.h / 2, y + e.h]) {
      for (final candidate in ys) {
        final d = candidate - target;
        if (d.abs() <= tolerance && (bestY == null || d.abs() < bestY.abs())) {
          bestY = d;
          guideH = candidate;
        }
      }
    }

    if (bestX != null) x = (x + bestX).clamp(0.0, kSlideWidth - e.w);
    if (bestY != null) y = (y + bestY).clamp(0.0, kSlideHeight - e.h);
    return (x, y, guideV, guideH);
  }

  Widget _selectionFrame(SlideElement e) {
    final border = 1.5 / _scale;
    final handle = 8 / _scale;
    final hit = 24 / _scale;

    Widget corner(int index) {
      // Relative to the frame, which already sits at (e.x, e.y).
      final left = index == 0 || index == 2 ? 0.0 : e.w;
      final top = index < 2 ? 0.0 : e.h;
      return Positioned(
        left: left - hit / 2,
        top: top - hit / 2,
        width: hit,
        height: hit,
        child: MouseRegion(
          cursor: index == 0 || index == 3
              ? SystemMouseCursors.resizeUpLeftDownRight
              : SystemMouseCursors.resizeUpRightDownLeft,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onPanStart: (_) => c.checkpoint('resize:${e.id}'),
            onPanUpdate: (d) => _resize(e, index, d.delta),
            child: Center(
              child: Container(
                width: handle,
                height: handle,
                decoration: BoxDecoration(
                  color: Colors.white,
                  border: Border.all(color: T.blue, width: 1 / _scale),
                  borderRadius: BorderRadius.circular(1.5 / _scale),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Positioned(
      left: e.x,
      top: e.y,
      width: e.w,
      height: e.h,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  border: Border.all(color: T.blue, width: border),
                ),
              ),
            ),
          ),
          for (var i = 0; i < 4; i++) corner(i),
          _stepBadge(e),
        ],
      ),
    );
  }

  /// The element's place in the build sequence, pinned just outside its left
  /// edge. Blue like the rest of the selection; sized in screen pixels so it
  /// stays legible at any zoom. Elements without a step carry no badge.
  Widget _stepBadge(SlideElement e) {
    if (e.appear <= 0) return const SizedBox.shrink();
    final gap = 6 / _scale;
    final height = 18 / _scale;
    return Positioned(
      right: e.w + gap,
      top: e.h / 2 - height / 2,
      height: height,
      child: IgnorePointer(
        child: Container(
          constraints: BoxConstraints(minWidth: height),
          padding: EdgeInsets.symmetric(horizontal: 5 / _scale),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: T.blue,
            borderRadius: BorderRadius.circular(4 / _scale),
          ),
          child: Text(
            '${e.appear}',
            style: T.ui(
              8.5 / _scale,
              weight: 600,
              color: Colors.white,
              mono: true,
            ),
          ),
        ),
      ),
    );
  }

  void _resize(SlideElement e, int corner, Offset delta) {
    final dx = delta.dx / _scale;
    final dy = delta.dy / _scale;
    var left = e.x;
    var top = e.y;
    var right = e.x + e.w;
    var bottom = e.y + e.h;

    final movesLeft = corner == 0 || corner == 2;
    final movesTop = corner < 2;

    if (movesLeft) {
      left = (left + dx).clamp(0.0, right - 16);
    } else {
      right = (right + dx).clamp(left + 16, kSlideWidth);
    }
    if (movesTop) {
      top = (top + dy).clamp(0.0, bottom - 16);
    } else {
      bottom = (bottom + dy).clamp(top + 16, kSlideHeight);
    }

    c.mutateElement(e, (el) {
      el
        ..x = left
        ..y = top
        ..w = right - left
        ..h = bottom - top;
    }, history: false);
  }
}

/// Ghost caption on a slide with nothing on it. Not part of the deck —
/// it never shows up in the rail, in present mode, or in saved JSON.
class _EmptyHint extends StatelessWidget {
  const _EmptyHint();

  @override
  Widget build(BuildContext context) {
    return const Positioned.fill(
      child: IgnorePointer(
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'This slide is empty',
                style: TextStyle(
                  fontFamily: 'Geist UI',
                  fontSize: 30,
                  fontVariations: [FontVariation('wght', 550)],
                  letterSpacing: -0.02,
                  color: Color(0x610A0A0A),
                ),
              ),
              SizedBox(height: 10),
              Text(
                'T for text · I for icon · S for shape',
                style: TextStyle(
                  fontFamily: 'Geist Mono UI',
                  fontSize: 17,
                  letterSpacing: 0.06,
                  color: Color(0x4D0A0A0A),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Bottom-left view readout. Clicking resets the view.
class _ViewLabel extends StatelessWidget {
  const _ViewLabel({required this.text, required this.onTap});

  final String text;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: 'Reset view (0)',
      child: Hover(
        cursor: SystemMouseCursors.click,
        builder: (context, hover) => GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Text(
            text,
            style: T.ui(10.5, color: hover ? T.fg : T.muted, mono: true),
          ),
        ),
      ),
    );
  }
}

/// Bottom-right zoom cluster: out, level, in, fit.
class _ZoomPill extends StatelessWidget {
  const _ZoomPill({required this.scale, required this.controller});

  final double scale;
  final EditorController controller;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 30,
      padding: const EdgeInsets.symmetric(horizontal: 2),
      decoration: BoxDecoration(
        color: const Color(0xF50C0C0C),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: T.lineStrong),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _ZoomBtn(
            icon: Icons.remove,
            tooltip: 'Zoom out (-)',
            onTap: () => controller.zoomStep(1 / 1.25),
          ),
          Tooltip(
            message: 'Actual size (1)',
            child: Hover(
              cursor: SystemMouseCursors.click,
              builder: (context, hover) => GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: controller.zoomActual,
                child: Container(
                  width: 52,
                  alignment: Alignment.center,
                  child: Text(
                    '${(scale * 100).round()}%',
                    style: T.ui(
                      10.5,
                      color: hover ? T.fg : T.dim,
                      mono: true,
                      weight: 500,
                    ),
                  ),
                ),
              ),
            ),
          ),
          _ZoomBtn(
            icon: Icons.add,
            tooltip: 'Zoom in (+)',
            onTap: () => controller.zoomStep(1.25),
          ),
          _ZoomBtn(
            icon: Icons.fit_screen,
            tooltip: 'Fit slide (0)',
            onTap: controller.resetView,
          ),
        ],
      ),
    );
  }
}

class _ZoomBtn extends StatelessWidget {
  const _ZoomBtn({
    required this.icon,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Hover(
        cursor: SystemMouseCursors.click,
        builder: (context, hover) => GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            width: 26,
            height: 26,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: hover ? T.hover : Colors.transparent,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Icon(icon, size: 13, color: hover ? T.fg : T.dim),
          ),
        ),
      ),
    );
  }
}

class _DotGrid extends StatelessWidget {
  const _DotGrid();

  @override
  Widget build(BuildContext context) {
    return CustomPaint(painter: _DotGridPainter());
  }
}

class _DotGridPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = const Color(0x0FFFFFFF);
    const gap = 26.0;
    for (var y = gap; y < size.height; y += gap) {
      for (var x = gap; x < size.width; x += gap) {
        canvas.drawCircle(Offset(x, y), 0.9, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _InlineTextEditor extends StatefulWidget {
  const _InlineTextEditor({
    super.key,
    required this.controller,
    required this.element,
    required this.deck,
  });

  final EditorController controller;
  final SlideElement element;
  final StageDeck deck;

  @override
  State<_InlineTextEditor> createState() => _InlineTextEditorState();
}

class _InlineTextEditorState extends State<_InlineTextEditor> {
  late final TextEditingController _text;
  late final FocusNode _focus;

  @override
  void initState() {
    super.initState();
    final e = widget.element;
    _text = TextEditingController(text: e.text);
    if (e.text == 'Text') {
      _text.selection = TextSelection(
        baseOffset: 0,
        extentOffset: _text.text.length,
      );
    }
    _focus = FocusNode(debugLabel: 'inline-text');
    _focus.addListener(() {
      if (!_focus.hasFocus) widget.controller.stopEditing();
    });
    widget.controller.checkpoint('text:${e.id}');
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _focus.requestFocus();
    });
  }

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.element;
    final color = Color(widget.deck.colorFor(e));
    final style = Fonts.style(
      e.fontFamily,
      size: e.fontSize,
      weight: e.fontWeight,
      italic: e.italic,
      letterSpacing: e.letterSpacing,
      lineHeight: e.lineHeight,
      color: color,
      decoration: e.underline ? TextDecoration.underline : null,
    ).copyWith(shadows: e.shadow ? kElementShadows : null);

    return TextField(
      controller: _text,
      focusNode: _focus,
      style: style,
      strutStyle: StrutStyle(
        fontSize: e.fontSize,
        height: e.lineHeight,
        forceStrutHeight: true,
      ),
      cursorColor: color,
      cursorWidth: 2,
      maxLines: null,
      textAlign: switch (e.align) {
        1 => TextAlign.center,
        2 => TextAlign.right,
        3 => TextAlign.justify,
        _ => TextAlign.left,
      },
      decoration: const InputDecoration(
        isDense: true,
        contentPadding: EdgeInsets.zero,
        border: InputBorder.none,
        enabledBorder: InputBorder.none,
        focusedBorder: InputBorder.none,
      ),
      onChanged: (value) {
        final el = widget.controller.editingElement;
        if (el == null) return;
        widget.controller.mutateElement(
          el,
          (target) => target.text = value,
          history: false,
        );
      },
    );
  }
}
