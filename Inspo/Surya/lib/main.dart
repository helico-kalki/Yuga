import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'models/vector_object.dart';
import 'services/document_io.dart';
import 'state/canvas_state.dart';
import 'theme/app_theme.dart';
import 'widgets/canvas_view.dart';
import 'widgets/layers_panel.dart';
import 'widgets/menus.dart';

void main() {
  runApp(const VectorApp());
}

class VectorApp extends StatelessWidget {
  const VectorApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Surya',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.darkTheme,
      home: const EditorPage(),
    );
  }
}

class EditorPage extends StatefulWidget {
  const EditorPage({super.key});

  @override
  State<EditorPage> createState() => _EditorPageState();
}

class _EditorPageState extends State<EditorPage> {
  final CanvasState _state = CanvasState();

  @override
  void dispose() {
    _state.dispose();
    super.dispose();
  }

  void _showMessage(String text) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text, style: AppTheme.body())));
  }

  Future<void> _save() async {
    try {
      final path = await saveTextFile(
        dialogTitle: 'Save document',
        fileName: 'drawing.vector.json',
        extension: 'json',
        content: _state.toJsonString(),
      );
      if (path != null) _showMessage('Saved $path');
    } catch (e) {
      _showMessage('Save failed: $e');
    }
  }

  Future<void> _open() async {
    try {
      final text = await pickJsonText();
      if (text == null) return;
      _state.loadJsonString(text);
      _showMessage('Document opened');
    } on FormatException catch (e) {
      _showMessage('Could not open file: ${e.message}');
    } catch (e) {
      _showMessage('Open failed: $e');
    }
  }

  Future<void> _exportSvg() async {
    try {
      final path = await saveTextFile(
        dialogTitle: 'Export SVG',
        fileName: 'drawing.svg',
        extension: 'svg',
        content: toSvg(_state.objects),
      );
      if (path != null) _showMessage('Exported $path');
    } catch (e) {
      _showMessage('Export failed: $e');
    }
  }

  bool _isTextEditing() {
    final context = FocusManager.instance.primaryFocus?.context;
    return context != null && context.findAncestorWidgetOfExactType<EditableText>() != null;
  }

  KeyEventResult _onKey(FocusNode node, KeyEvent event) {
    final key = event.logicalKey;
    final keys = HardwareKeyboard.instance;
    final ctrl = keys.isControlPressed || keys.isMetaPressed;
    final shift = keys.isShiftPressed;

    if (event is KeyUpEvent) {
      if (key == LogicalKeyboardKey.space) _state.setSpaceHeld(false);
      return KeyEventResult.ignored;
    }

    // Typing in a coordinate box must not trigger tool shortcuts or delete geometry.
    if (_isTextEditing()) return KeyEventResult.ignored;

    if (key == LogicalKeyboardKey.space) {
      _state.setSpaceHeld(true);
      return KeyEventResult.handled;
    }

    if (ctrl) {
      if (key == LogicalKeyboardKey.keyZ) {
        shift ? _state.redo() : _state.undo();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyY) {
        _state.redo();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyA) {
        _state.selectAll();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyC) {
        _state.copySelection();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyV) {
        _state.paste();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyD) {
        _state.duplicateSelection();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyS) {
        _save();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.keyO) {
        _open();
        return KeyEventResult.handled;
      }
      if (key == LogicalKeyboardKey.digit0) {
        _state.resetZoom();
        return KeyEventResult.handled;
      }
      return KeyEventResult.ignored;
    }

    if (key == LogicalKeyboardKey.equal || key == LogicalKeyboardKey.numpadAdd) {
      _state.zoomByStep(1.25);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.minus || key == LogicalKeyboardKey.numpadSubtract) {
      _state.zoomByStep(1 / 1.25);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.bracketRight) {
      _state.reorderSelected(toFront: true);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.bracketLeft) {
      _state.reorderSelected(toFront: false);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.delete || key == LogicalKeyboardKey.backspace) {
      _state.deleteSelected();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.escape) {
      if (_state.draft != null || _state.isDrawingSpline || _state.isDrawingLine) {
        _state.cancelDraft();
      } else {
        _state.clearSelection();
      }
      return KeyEventResult.handled;
    }

    final arrows = <LogicalKeyboardKey, Offset>{
      LogicalKeyboardKey.arrowLeft: Offset(-1, 0),
      LogicalKeyboardKey.arrowRight: Offset(1, 0),
      LogicalKeyboardKey.arrowUp: Offset(0, -1),
      LogicalKeyboardKey.arrowDown: Offset(0, 1),
    };
    final arrow = arrows[key];
    if (arrow != null) {
      _state.nudgeSelected(arrow * (shift ? 10 : 1));
      return KeyEventResult.handled;
    }

    if (key == LogicalKeyboardKey.keyG) {
      _state.toggleSnap();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyF) {
      _state.setFilled(!_state.currentFilled);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.enter || key == LogicalKeyboardKey.numpadEnter) {
      if (_state.isDrawingSpline || _state.isDrawingLine) {
        _state.finishPath();
        return KeyEventResult.handled;
      }
    }

    final tools = <LogicalKeyboardKey, ToolType>{
      LogicalKeyboardKey.keyV: ToolType.select,
      LogicalKeyboardKey.keyH: ToolType.pan,
      LogicalKeyboardKey.keyZ: ToolType.zoom,
      LogicalKeyboardKey.keyP: ToolType.point,
      LogicalKeyboardKey.keyL: ToolType.line,
      LogicalKeyboardKey.keyB: ToolType.spline,
    };
    final tool = tools[key];
    if (tool != null) {
      _state.setTool(tool);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyS) {
      _state.activateShapeTool();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    return Focus(
      autofocus: true,
      onKeyEvent: _onKey,
      child: Scaffold(
        body: Column(
          children: [
            _TopBar(
              state: _state,
              onOpen: _open,
              onSave: _save,
              onExport: _exportSvg,
            ),
            StyleBar(state: _state),
            GeometryBar(state: _state),
            Expanded(
              child: Row(
                children: [
                  ToolMenu(state: _state),
                  Expanded(child: CanvasView(state: _state)),
                  LayersPanel(state: _state),
                ],
              ),
            ),
            StatusBar(state: _state),
          ],
        ),
      ),
    );
  }
}

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.state,
    required this.onOpen,
    required this.onSave,
    required this.onExport,
  });

  final CanvasState state;
  final VoidCallback onOpen;
  final VoidCallback onSave;
  final VoidCallback onExport;

  static String _toolName(ToolType tool) => switch (tool) {
        ToolType.select => 'Select',
        ToolType.pan => 'Pan',
        ToolType.zoom => 'Zoom',
        ToolType.point => 'Point',
        ToolType.line => 'Line',
        ToolType.shape => 'Shape',
        ToolType.spline => 'Spline',
      };

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => Container(
        height: 40,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: const BoxDecoration(
          color: AppTheme.menuBackground,
          border: Border(bottom: BorderSide(color: AppTheme.borderColor, width: 0.5)),
        ),
        child: Row(
          children: [
            Text('Surya', style: AppTheme.title(size: 16)),
            const SizedBox(width: 16),
            Text(_toolName(state.tool), style: AppTheme.body(size: 12, color: AppTheme.textSecondary)),
            const SizedBox(width: 12),
            _ActionButton(
              icon: Icons.undo_rounded,
              tooltip: 'Undo (Ctrl+Z)',
              onTap: state.canUndo ? state.undo : null,
            ),
            _ActionButton(
              icon: Icons.redo_rounded,
              tooltip: 'Redo (Ctrl+Shift+Z)',
              onTap: state.canRedo ? state.redo : null,
            ),
            const Spacer(),
            Text(
              '${state.objects.length} objects',
              style: AppTheme.body(size: 12, color: AppTheme.textHint),
            ),
            const SizedBox(width: 12),
            _ActionButton(icon: Icons.folder_open_rounded, tooltip: 'Open (Ctrl+O)', onTap: onOpen),
            _ActionButton(icon: Icons.save_outlined, tooltip: 'Save (Ctrl+S)', onTap: onSave),
            _ActionButton(icon: Icons.ios_share_rounded, tooltip: 'Export SVG', onTap: onExport),
          ],
        ),
      ),
    );
  }
}

class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.icon, required this.tooltip, required this.onTap});

  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(6),
        child: Padding(
          padding: const EdgeInsets.all(6),
          child: Icon(
            icon,
            size: 20,
            color: enabled ? AppTheme.textSecondary : AppTheme.textHint,
          ),
        ),
      ),
    );
  }
}
