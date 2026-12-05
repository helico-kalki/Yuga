import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../model/deck.dart';
import '../state/editor.dart';
import 'canvas.dart';
import 'controls.dart';
import 'defaults_dialog.dart';
import 'export_pdf.dart';
import 'inspector.dart';
import 'present.dart';
import 'slide_rail.dart';
import 'style.dart';
import 'top_bar.dart';

/// Layout breakpoints. Wide docks everything; medium floats the inspector
/// over the canvas; narrow stacks a filmstrip under the canvas and opens
/// the inspector as a bottom sheet.
const double kWideLayout = 1100;
const double kMediumLayout = 720;

/// Floating sidebar sizing in the wide layout. [_edgeGap] matches the top
/// bar's side padding so the cards line up with the controls above them.
const double _railWidth = 184;
const double _panelWidth = 320;
const double _edgeGap = 16;
const double _floatGap = 12;

class EditorPage extends StatefulWidget {
  const EditorPage({super.key, required this.controller});

  final EditorController controller;

  @override
  State<EditorPage> createState() => _EditorPageState();
}

class _EditorPageState extends State<EditorPage> {
  final FocusNode _shortcuts = FocusNode(debugLabel: 'shortcuts');
  bool _panelOpen = false;

  EditorController get c => widget.controller;

  @override
  void dispose() {
    _shortcuts.dispose();
    super.dispose();
  }

  bool get _typing {
    final focus = FocusManager.instance.primaryFocus;
    final context = focus?.context;
    if (context == null) return false;
    if (context.widget is EditableText) return true;
    return context.findAncestorWidgetOfExactType<EditableText>() != null;
  }

  KeyEventResult _onKey(FocusNode node, KeyEvent event) {
    final key = event.logicalKey;

    // Space doubles as the pan modifier; never swallow it so text fields
    // keep working.
    if (key == LogicalKeyboardKey.space) {
      if (event is KeyDownEvent) c.setSpaceHeld(true);
      if (event is KeyUpEvent) c.setSpaceHeld(false);
      return KeyEventResult.ignored;
    }

    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final meta =
        HardwareKeyboard.instance.isMetaPressed ||
        HardwareKeyboard.instance.isControlPressed;
    final shift = HardwareKeyboard.instance.isShiftPressed;

    if (key == LogicalKeyboardKey.escape) {
      if (c.editingId != null) {
        c.stopEditing();
        return KeyEventResult.handled;
      }
      if (c.selectedId != null) {
        c.clearSelection();
        return KeyEventResult.handled;
      }
      if (_panelOpen) {
        setState(() => _panelOpen = false);
        return KeyEventResult.handled;
      }
      return KeyEventResult.handled;
    }

    if (_typing) return KeyEventResult.ignored;

    if (meta && key == LogicalKeyboardKey.keyZ) {
      if (shift) {
        c.redo();
      } else {
        c.undo();
      }
      return KeyEventResult.handled;
    }
    if (meta && key == LogicalKeyboardKey.keyD) {
      c.duplicateSelected();
      return KeyEventResult.handled;
    }
    if (meta && key == LogicalKeyboardKey.enter) {
      _present();
      return KeyEventResult.handled;
    }
    if (meta && key == LogicalKeyboardKey.backspace) {
      c.deleteSelected();
      return KeyEventResult.handled;
    }
    if (event is KeyDownEvent &&
        (key == LogicalKeyboardKey.delete ||
            key == LogicalKeyboardKey.backspace)) {
      c.deleteSelected();
      return KeyEventResult.handled;
    }

    // Canvas zoom.
    if (key == LogicalKeyboardKey.equal ||
        key == LogicalKeyboardKey.numpadAdd) {
      c.zoomStep(1.25);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.minus ||
        key == LogicalKeyboardKey.numpadSubtract) {
      c.zoomStep(1 / 1.25);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.digit0 || key == LogicalKeyboardKey.numpad0) {
      c.resetView();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.digit1 || key == LogicalKeyboardKey.numpad1) {
      c.zoomActual();
      return KeyEventResult.handled;
    }

    // Fastest way to put something on a slide.
    if (key == LogicalKeyboardKey.keyT) {
      shift ? c.addTitle() : c.addText();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyI) {
      c.addIcon();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyS) {
      c.addShape();
      return KeyEventResult.handled;
    }

    final step = shift ? 10.0 : 1.0;
    if (key == LogicalKeyboardKey.arrowLeft) {
      c.nudgeSelected(-step, 0);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowRight) {
      c.nudgeSelected(step, 0);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowUp) {
      c.nudgeSelected(0, -step);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowDown) {
      c.nudgeSelected(0, step);
      return KeyEventResult.handled;
    }

    return KeyEventResult.ignored;
  }

  void _present() {
    Navigator.of(context).push(
      PageRouteBuilder<void>(
        opaque: true,
        transitionDuration: const Duration(milliseconds: 180),
        pageBuilder: (context, animation, secondary) =>
            PresentPage(deck: c.deck, startIndex: c.slideIndex),
        transitionsBuilder: (context, animation, secondary, child) =>
            FadeTransition(opacity: animation, child: child),
      ),
    );
  }

  void _exportPdf() => exportDeckPdf(context, c);

  void _openDefaults() => showElementDefaults(context, c);

  void _openPanelSheet() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: T.panel,
      barrierColor: Colors.black.withValues(alpha: 0.5),
      showDragHandle: true,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(14)),
      ),
      builder: (context) => SizedBox(
        height: math.min(520, MediaQuery.sizeOf(context).height * 0.72),
        child: Inspector(controller: c, fixedWidth: null, docked: false),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: T.bg,
      body: Focus(
        focusNode: _shortcuts,
        autofocus: true,
        onKeyEvent: _onKey,
        child: Listener(
          onPointerDown: (_) {
            if (!_shortcuts.hasFocus && !_typing) _shortcuts.requestFocus();
          },
          child: LayoutBuilder(
            builder: (context, constraints) {
              final w = constraints.maxWidth;
              if (w >= kWideLayout) return _wideLayout();
              if (w >= kMediumLayout) return _mediumLayout();
              return _narrowLayout();
            },
          ),
        ),
      ),
    );
  }

  Widget _canvasStack({EdgeInsets insets = EdgeInsets.zero}) {
    return Stack(
      children: [
        EditorCanvas(controller: c, insets: insets),
        Positioned(
          top: insets.top + 16,
          left: insets.left + 16,
          right: insets.right + 16,
          child: LayoutBuilder(
            // The bar scrolls sideways only when the canvas is too narrow to
            // hold every insert tool.
            builder: (context, box) => SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: ConstrainedBox(
                constraints: BoxConstraints(minWidth: box.maxWidth),
                child: Center(child: _InsertToolbar(controller: c)),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _wideLayout() {
    return Column(
      children: [
        TopBar(
          controller: c,
          onPresent: _present,
          onExportPdf: _exportPdf,
          onDefaults: _openDefaults,
        ),
        Expanded(
          // The canvas runs edge to edge; the rail and inspector float over
          // it, and the canvas keeps the slide clear of both.
          child: Stack(
            children: [
              Positioned.fill(
                child: DecoratedBox(
                  decoration: const BoxDecoration(color: T.bg),
                  child: _canvasStack(
                    insets: const EdgeInsets.fromLTRB(
                      _railWidth + _edgeGap * 2,
                      _floatGap,
                      _panelWidth + _edgeGap * 2,
                      _floatGap,
                    ),
                  ),
                ),
              ),
              Positioned(
                left: _edgeGap,
                top: _floatGap,
                bottom: _floatGap,
                child: _FloatingPanel(
                  width: _railWidth,
                  child: SlideRail(controller: c, docked: false),
                ),
              ),
              Positioned(
                right: _edgeGap,
                top: _floatGap,
                bottom: _floatGap,
                child: _FloatingPanel(
                  width: _panelWidth,
                  child: Inspector(
                    controller: c,
                    fixedWidth: null,
                    docked: false,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _mediumLayout() {
    return Column(
      children: [
        TopBar(
          controller: c,
          onPresent: _present,
          onExportPdf: _exportPdf,
          onDefaults: _openDefaults,
          showPanelToggle: true,
          panelOpen: _panelOpen,
          onTogglePanel: () => setState(() => _panelOpen = !_panelOpen),
        ),
        Expanded(
          child: Row(
            children: [
              SlideRail(controller: c),
              Expanded(
                child: DecoratedBox(
                  decoration: const BoxDecoration(color: T.bg),
                  child: Stack(
                    children: [
                      _canvasStack(),
                      if (_panelOpen) ...[
                        Positioned.fill(
                          child: GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onTap: () => setState(() => _panelOpen = false),
                            child: Container(
                              color: Colors.black.withValues(alpha: 0.45),
                            ),
                          ),
                        ),
                        Positioned(
                          top: 0,
                          bottom: 0,
                          right: 0,
                          width: 320,
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              border: const Border(
                                left: BorderSide(color: T.line),
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.5),
                                  blurRadius: 32,
                                  offset: const Offset(-12, 0),
                                ),
                              ],
                            ),
                            child: Inspector(controller: c, docked: false),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _narrowLayout() {
    return Column(
      children: [
        TopBar(
          controller: c,
          onPresent: _present,
          onExportPdf: _exportPdf,
          onDefaults: _openDefaults,
          showPanelToggle: true,
          panelOpen: false,
          onTogglePanel: _openPanelSheet,
        ),
        Expanded(
          child: DecoratedBox(
            decoration: const BoxDecoration(color: T.bg),
            child: _canvasStack(),
          ),
        ),
        SlideFilmstrip(controller: c),
      ],
    );
  }
}

/// A sidebar as a card hovering above the canvas.
class _FloatingPanel extends StatelessWidget {
  const _FloatingPanel({required this.width, required this.child});

  final double width;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    const radius = BorderRadius.all(Radius.circular(12));
    return SizedBox(
      width: width,
      child: Container(
        decoration: const BoxDecoration(
          color: T.panel,
          borderRadius: radius,
          border: Border.fromBorderSide(BorderSide(color: T.line)),
          boxShadow: [
            BoxShadow(
              color: Color(0x66000000),
              blurRadius: 28,
              offset: Offset(0, 10),
            ),
          ],
        ),
        child: ClipRRect(borderRadius: radius, child: child),
      ),
    );
  }
}

/// Floating insert bar over the canvas — the fastest way to put something on
/// the slide without touching the sidebar.
class _InsertToolbar extends StatelessWidget {
  const _InsertToolbar({required this.controller});

  final EditorController controller;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 34,
      padding: const EdgeInsets.symmetric(horizontal: 3),
      decoration: BoxDecoration(
        color: const Color(0xF50C0C0C),
        borderRadius: BorderRadius.circular(9),
        border: Border.all(color: T.lineStrong),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.5),
            blurRadius: 18,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _Tool(
            icon: Icons.title_rounded,
            label: 'Title',
            onTap: controller.addTitle,
          ),
          _rail(),
          _Tool(
            icon: Icons.text_fields_rounded,
            label: 'Text',
            onTap: controller.addText,
          ),
          _rail(),
          _Tool(
            icon: Icons.star_rounded,
            label: 'Icon',
            onTap: controller.addIcon,
          ),
          _rail(),
          _Tool(
            icon: Icons.square_outlined,
            label: 'Shape',
            onTap: controller.addShape,
          ),
          _rail(),
          _Tool(
            icon: Icons.table_chart_outlined,
            label: 'Table',
            onTap: controller.addTable,
          ),
          _rail(),
          _Tool(
            icon: Icons.arrow_forward_rounded,
            label: 'Arrow',
            onTap: () => controller.addShape(ShapeKind.arrow),
          ),
        ],
      ),
    );
  }

  Widget _rail() => Container(
    width: 1,
    height: 14,
    margin: const EdgeInsets.symmetric(horizontal: 2),
    color: T.lineStrong,
  );
}

class _Tool extends StatelessWidget {
  const _Tool({required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: 'Add $label',
      child: Hover(
        cursor: SystemMouseCursors.click,
        builder: (context, hover) => GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            height: 28,
            padding: const EdgeInsets.symmetric(horizontal: 9),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: hover ? T.hover : Colors.transparent,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 13, color: hover ? T.fg : T.dim),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: T.ui(11.5, weight: 500, color: hover ? T.fg : T.dim),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
