import 'package:flutter/material.dart';

import '../state/editor.dart';
import 'controls.dart';
import 'style.dart';

/// Starting attributes for the insert tools: title, text, icon and shape.
/// Edits land on the deck itself, so a deck keeps its own house style.
Future<void> showElementDefaults(
  BuildContext context,
  EditorController controller,
) {
  return showDialog<void>(
    context: context,
    barrierColor: Colors.black.withValues(alpha: 0.6),
    builder: (context) => Dialog(
      backgroundColor: Colors.transparent,
      insetPadding: const EdgeInsets.all(24),
      child: Container(
        width: 400,
        constraints: const BoxConstraints(maxHeight: 620),
        decoration: BoxDecoration(
          color: T.panel,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: T.line),
          boxShadow: const [
            BoxShadow(
              color: Color(0x99000000),
              blurRadius: 40,
              offset: Offset(0, 18),
            ),
          ],
        ),
        child: AnimatedBuilder(
          animation: controller,
          builder: (context, _) => _DefaultsBody(controller: controller),
        ),
      ),
    ),
  );
}

class _DefaultsBody extends StatelessWidget {
  const _DefaultsBody({required this.controller});

  final EditorController controller;

  @override
  Widget build(BuildContext context) {
    final d = controller.deck.defaults;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 16, 8, 0),
          child: Row(
            children: [
              Text(
                'Element defaults',
                style: T.ui(13, weight: 600, letterSpacing: -0.01),
              ),
              const Spacer(),
              IconAction(
                icon: Icons.close_rounded,
                tooltip: 'Close',
                onTap: () => Navigator.of(context).maybePop(),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 2, 18, 0),
          child: Text(
            'New elements start with these values.',
            style: T.ui(10.5, color: T.muted),
          ),
        ),
        Flexible(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _group('Title', [
                  _row(
                    'Size',
                    NumField(
                      value: d.titleSize,
                      min: 12,
                      max: 400,
                      onChanged: (v) =>
                          controller.updateDefaults((d) => d.titleSize = v),
                    ),
                  ),
                  _row(
                    'Weight',
                    _weights(
                      d.titleWeight,
                      (w) => controller.updateDefaults(
                        (d) => d.titleWeight = w,
                      ),
                    ),
                  ),
                ]),
                _group('Text', [
                  _row(
                    'Size',
                    NumField(
                      value: d.textSize,
                      min: 12,
                      max: 400,
                      onChanged: (v) =>
                          controller.updateDefaults((d) => d.textSize = v),
                    ),
                  ),
                  _row(
                    'Weight',
                    _weights(
                      d.textWeight,
                      (w) =>
                          controller.updateDefaults((d) => d.textWeight = w),
                    ),
                  ),
                ]),
                _group('Icon', [
                  _row(
                    'Size',
                    NumField(
                      value: d.iconSize,
                      min: 8,
                      max: 1400,
                      onChanged: (v) =>
                          controller.updateDefaults((d) => d.iconSize = v),
                    ),
                  ),
                ]),
                _group('Shape', [
                  _row(
                    'Width',
                    NumField(
                      value: d.shapeWidth,
                      min: 16,
                      max: 1600,
                      onChanged: (v) =>
                          controller.updateDefaults((d) => d.shapeWidth = v),
                    ),
                  ),
                  _row(
                    'Height',
                    NumField(
                      value: d.shapeHeight,
                      min: 16,
                      max: 900,
                      onChanged: (v) =>
                          controller.updateDefaults((d) => d.shapeHeight = v),
                    ),
                  ),
                ]),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _group(String label, List<Widget> rows) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: T.label),
          const SizedBox(height: 8),
          for (final row in rows) ...[
            row,
            const SizedBox(height: 8),
          ],
        ],
      ),
    );
  }

  Widget _row(String label, Widget child) {
    return Row(
      children: [
        SizedBox(
          width: 66,
          child: Text(label, style: T.ui(11.5, color: T.dim)),
        ),
        Expanded(child: child),
      ],
    );
  }

  Widget _weights(int value, ValueChanged<int> onChanged) {
    return Segmented<int>(
      value: value,
      options: const [
        (300, '300'),
        (400, '400'),
        (500, '500'),
        (600, '600'),
        (700, '700'),
      ],
      onChanged: onChanged,
    );
  }
}
