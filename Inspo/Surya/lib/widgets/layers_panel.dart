import 'package:flutter/material.dart';

import '../models/vector_object.dart';
import '../state/canvas_state.dart';
import '../theme/app_theme.dart';
import 'menus.dart';

/// Lists every object from top to bottom of the z-order. Tap a row to select it;
/// the buttons move the selection to the front or back of the stack.
class LayersPanel extends StatelessWidget {
  const LayersPanel({super.key, required this.state});

  final CanvasState state;

  static const double width = 180;

  String _name(VectorObject o) => switch (o) {
        PointObject() => 'Point',
        LineObject() => o.closed ? 'Polygon' : 'Line',
        ShapeObject() => shapeLabel(o.kind),
        SplineObject() => o.closed ? 'Closed curve' : 'Curve',
      };

  IconData _icon(VectorObject o) => switch (o) {
        PointObject() => Icons.adjust_rounded,
        LineObject() => Icons.show_chart_rounded,
        ShapeObject() => shapeIconFor(o.kind),
        SplineObject() => Icons.gesture_rounded,
      };

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) {
        final layers = state.objects.reversed.toList();
        final selected = state.selectedIds;
        final hasSelection = selected.isNotEmpty;
        return Container(
          width: width,
          decoration: const BoxDecoration(
            color: AppTheme.menuBackground,
            border: Border(left: BorderSide(color: AppTheme.borderColor, width: 0.5)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 6, 4),
                child: Row(
                  children: [
                    Expanded(child: Text('Layers (${layers.length})', style: AppTheme.body(size: 12, color: AppTheme.textSecondary))),
                    IconButton(
                      tooltip: 'Bring to front',
                      iconSize: 16,
                      visualDensity: VisualDensity.compact,
                      icon: const Icon(Icons.vertical_align_top_rounded),
                      onPressed: hasSelection ? () => state.reorderSelected(toFront: true) : null,
                    ),
                    IconButton(
                      tooltip: 'Send to back',
                      iconSize: 16,
                      visualDensity: VisualDensity.compact,
                      icon: const Icon(Icons.vertical_align_bottom_rounded),
                      onPressed: hasSelection ? () => state.reorderSelected(toFront: false) : null,
                    ),
                  ],
                ),
              ),
              const Divider(height: 1, color: AppTheme.borderColor),
              Expanded(
                child: layers.isEmpty
                    ? Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text('No objects yet', style: AppTheme.body(size: 11, color: AppTheme.textHint)),
                      )
                    : ListView(
                        children: [
                          for (final o in layers)
                            InkWell(
                              onTap: () => state.selectById(o.id),
                              child: Container(
                                color: selected.contains(o.id) ? AppTheme.calendarColor.withAlpha(50) : null,
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                                child: Row(
                                  children: [
                                    Icon(_icon(o), size: 14, color: o.color),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        '${_name(o)} ${o.id}',
                                        overflow: TextOverflow.ellipsis,
                                        style: AppTheme.body(size: 12),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                        ],
                      ),
              ),
            ],
          ),
        );
      },
    );
  }
}
