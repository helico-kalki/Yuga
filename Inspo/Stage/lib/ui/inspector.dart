import 'package:flutter/material.dart';

import '../data/material_icons.dart';
import '../model/deck.dart';
import '../model/palettes.dart';
import '../state/editor.dart';
import 'controls.dart';
import 'fonts.dart';
import 'pickers.dart';
import 'slide_view.dart';
import 'style.dart';

/// The right sidebar. Everything about the current selection (or the slide
/// itself, when nothing is selected) lives here — no floating toolbars.
class Inspector extends StatelessWidget {
  const Inspector({
    super.key,
    required this.controller,
    this.fixedWidth = 320,
    this.docked = true,
  });

  final EditorController controller;

  /// Null lets the panel fill its parent (slide-over, bottom sheet).
  final double? fixedWidth;

  /// Docked panels carry a left divider; floating ones a top divider.
  final bool docked;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: fixedWidth,
      decoration: BoxDecoration(
        color: T.panel,
        border: docked ? const Border(left: BorderSide(color: T.line)) : null,
      ),
      child: AnimatedBuilder(
        animation: controller,
        builder: (context, _) {
          final element = controller.selectedElement;
          final layers = controller.panelView == 1;
          return Column(
            children: [
              _header(context, element, layers),
              Expanded(
                child: Scrollbar(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 28),
                    child: layers
                        ? _LayersPanel(controller: controller)
                        : element == null
                        ? _SlidePanel(controller: controller)
                        : _ElementPanel(
                            controller: controller,
                            element: element,
                          ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _header(BuildContext context, SlideElement? element, bool layers) {
    final kind = switch (element?.kind) {
      ElementKind.text => 'Text',
      ElementKind.icon => 'Icon',
      ElementKind.shape => 'Shape',
      ElementKind.table => 'Table',
      null => null,
    };
    return Container(
      height: 50,
      padding: const EdgeInsets.fromLTRB(16, 0, 8, 0),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: T.line)),
      ),
      child: Row(
        children: [
          if (layers) ...[
            Text('Layers', style: T.ui(12.5, weight: 500)),
            const SizedBox(width: 8),
            Text(
              controller.slide.elements.length.toString().padLeft(2, '0'),
              style: T.ui(10, color: T.muted, mono: true),
            ),
          ] else if (kind == null) ...[
            Text('Slide', style: T.ui(12.5, weight: 500)),
            const SizedBox(width: 8),
            Text(
              '${(controller.slideIndex + 1).toString().padLeft(2, '0')}'
              ' / ${controller.deck.slides.length.toString().padLeft(2, '0')}',
              style: T.ui(10, color: T.muted, mono: true),
            ),
          ] else ...[
            Hover(
              cursor: SystemMouseCursors.click,
              builder: (context, hover) => GestureDetector(
                onTap: controller.clearSelection,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 2,
                    vertical: 4,
                  ),
                  child: Text(
                    'Slide',
                    style: T.ui(12, color: hover ? T.fg : T.dim, weight: 400),
                  ),
                ),
              ),
            ),
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 6),
              child: Icon(
                Icons.chevron_right_rounded,
                size: 14,
                color: Color(0xFF4A4A4A),
              ),
            ),
            Text(kind, style: T.ui(12.5, weight: 500)),
          ],
          const Spacer(),
          Tooltip(
            message: layers ? 'Back to design' : 'Layers',
            child: Hover(
              cursor: SystemMouseCursors.click,
              builder: (context, hover) => GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => controller.setPanelView(layers ? 0 : 1),
                child: Container(
                  width: 30,
                  height: 30,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: layers
                        ? T.fg
                        : hover
                        ? T.hover
                        : Colors.transparent,
                    borderRadius: BorderRadius.circular(7),
                  ),
                  child: Icon(
                    layers ? Icons.layers_rounded : Icons.layers_outlined,
                    size: 15,
                    color: layers
                        ? T.panel
                        : hover
                        ? T.fg
                        : T.dim,
                  ),
                ),
              ),
            ),
          ),
          if (element != null && !layers)
            IconAction(
              icon: Icons.delete_outline_rounded,
              tooltip: 'Delete (⌫)',
              onTap: controller.deleteSelected,
            ),
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ element

class _ElementPanel extends StatelessWidget {
  const _ElementPanel({required this.controller, required this.element});

  final EditorController controller;
  final SlideElement element;

  EditorController get c => controller;
  SlideElement get e => element;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SidebarSection(
          label: 'Layout',
          trailing: Text(
            '${e.w.round()} × ${e.h.round()}',
            style: T.ui(9.5, color: T.muted, mono: true),
          ),
          child: Column(
            children: [
              Row(
                children: [
                  _num('X', e.x, (v) => _setX(v)),
                  const SizedBox(width: 6),
                  _num('Y', e.y, (v) => _setY(v)),
                  const SizedBox(width: 6),
                  _num('W', e.w, (v) => _setW(v)),
                  const SizedBox(width: 6),
                  _num('H', e.h, (v) => _setH(v)),
                ],
              ),
              const SizedBox(height: 8),
              _iconRow([
                IconAction(
                  icon: Icons.align_horizontal_left,
                  tooltip: 'Align left',
                  padding: 4,
                  size: 15,
                  onTap: () => c.alignSelected(0),
                ),
                IconAction(
                  icon: Icons.align_horizontal_center,
                  tooltip: 'Align horizontal center',
                  padding: 4,
                  size: 15,
                  onTap: () => c.alignSelected(1),
                ),
                IconAction(
                  icon: Icons.align_horizontal_right,
                  tooltip: 'Align right',
                  padding: 4,
                  size: 15,
                  onTap: () => c.alignSelected(2),
                ),
                IconAction(
                  icon: Icons.align_vertical_top,
                  tooltip: 'Align top',
                  padding: 4,
                  size: 15,
                  onTap: () => c.alignSelected(3),
                ),
                IconAction(
                  icon: Icons.align_vertical_center,
                  tooltip: 'Align middle',
                  padding: 4,
                  size: 15,
                  onTap: () => c.alignSelected(4),
                ),
                IconAction(
                  icon: Icons.align_vertical_bottom,
                  tooltip: 'Align bottom',
                  padding: 4,
                  size: 15,
                  onTap: () => c.alignSelected(5),
                ),
              ]),
              const SizedBox(height: 10),
              _inlineRow(
                'Appears',
                NumField(
                  value: e.appear.toDouble(),
                  min: 0,
                  max: 99,
                  suffix: e.appear == 0 ? 'from start' : 'in sequence',
                  onChanged: (v) => c.setAppearSelected(v.round()),
                ),
              ),
              const SizedBox(height: 8),
              _iconRow([
                IconAction(
                  icon: Icons.flip_to_front,
                  tooltip: 'Bring to front',
                  padding: 4,
                  size: 15,
                  onTap: c.bringToFront,
                ),
                IconAction(
                  icon: Icons.arrow_upward,
                  tooltip: 'Bring forward',
                  padding: 4,
                  size: 15,
                  onTap: c.bringForward,
                ),
                IconAction(
                  icon: Icons.arrow_downward,
                  tooltip: 'Send backward',
                  padding: 4,
                  size: 15,
                  onTap: c.sendBackward,
                ),
                IconAction(
                  icon: Icons.flip_to_back,
                  tooltip: 'Send to back',
                  padding: 4,
                  size: 15,
                  onTap: c.sendToBack,
                ),
              ]),
            ],
          ),
        ),
        const SectionRule(),
        if (e.kind == ElementKind.text) ...[
          _typeSection(context),
          const SectionRule(),
        ],
        if (e.kind == ElementKind.icon) ...[
          _iconSection(context),
          const SectionRule(),
        ],
        if (e.kind == ElementKind.shape) ...[
          _shapeSection(context),
          const SectionRule(),
        ],
        if (e.kind == ElementKind.table) ...[
          _tableSection(context),
          const SectionRule(),
        ],
        SidebarSection(
          label: 'Opacity',
          child: StageSlider(
            label: 'Fill strength',
            value: e.opacity,
            min: 0,
            max: 1,
            divisions: 40,
            display: '${(e.opacity * 100).round()}%',
            onChanged: (v) => c.mutateSelected(
              (el) => el.opacity = v,
              key: 'opacity:${e.id}',
            ),
          ),
        ),
        const SectionRule(),
        SidebarSection(
          label: 'Effects',
          child: _inlineRow(
            'Shadow',
            Segmented<bool>(
              value: e.shadow,
              options: const [(false, 'Off'), (true, 'On')],
              onChanged: (v) => c.mutateSelected(
                (el) => el.shadow = v,
                key: 'shadow:${e.id}',
              ),
            ),
          ),
        ),
        const SectionRule(),
        SidebarSection(
          label: 'Actions',
          child: Row(
            children: [
              TextAction(
                label: 'Duplicate',
                icon: Icons.content_copy_rounded,
                expand: true,
                onTap: c.duplicateSelected,
              ),
              const SizedBox(width: 8),
              TextAction(
                label: 'Delete',
                icon: Icons.delete_outline_rounded,
                danger: true,
                expand: true,
                onTap: c.deleteSelected,
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Text(
            e.kind == ElementKind.text
                ? 'Double-click the text on the canvas to edit it.'
                : 'Drag to move. Corner handles resize.',
            style: T.ui(10.5, color: T.muted, height: 1.5),
          ),
        ),
      ],
    );
  }

  // --------------------------------------------------------------- sections

  Widget _typeSection(BuildContext context) {
    return SidebarSection(
      label: 'Typography',
      child: Column(
        children: [
          _FontField(family: e.fontFamily, onTap: () => _pickFont(context)),
          const SizedBox(height: 10),
          _inlineRow(
            'Size',
            NumField(
              value: e.fontSize,
              min: 4,
              max: 800,
              onChanged: (v) => c.mutateSelected(
                (el) => el.fontSize = v,
                key: 'fontSize:${e.id}',
              ),
            ),
          ),
          const SizedBox(height: 8),
          _inlineRow(
            'Weight',
            Segmented<int>(
              value: e.fontWeight,
              options: const [
                (300, '300'),
                (400, '400'),
                (500, '500'),
                (600, '600'),
                (700, '700'),
              ],
              onChanged: (v) => c.mutateSelected(
                (el) => el.fontWeight = v,
                key: 'weight:${e.id}',
              ),
            ),
          ),
          const SizedBox(height: 12),
          StageSlider(
            label: 'Line height',
            value: e.lineHeight,
            min: 0.7,
            max: 2.0,
            divisions: 26,
            display: e.lineHeight.toStringAsFixed(2),
            onChanged: (v) => c.mutateSelected(
              (el) => el.lineHeight = v,
              key: 'leading:${e.id}',
            ),
          ),
          StageSlider(
            label: 'Tracking',
            value: e.letterSpacing,
            min: -0.08,
            max: 0.24,
            divisions: 32,
            display: '${(e.letterSpacing * 100).toStringAsFixed(1)}%',
            onChanged: (v) => c.mutateSelected(
              (el) => el.letterSpacing = v,
              key: 'tracking:${e.id}',
            ),
          ),
          const SizedBox(height: 8),
          _inlineRow(
            'Align',
            IconSegmented<int>(
              value: e.align,
              options: const [
                (0, Icons.format_align_left, 'Left'),
                (1, Icons.format_align_center, 'Center'),
                (2, Icons.format_align_right, 'Right'),
                (3, Icons.format_align_justify, 'Justify'),
              ],
              onChanged: (v) =>
                  c.mutateSelected((el) => el.align = v, key: 'align:${e.id}'),
            ),
          ),
          const SizedBox(height: 8),
          _inlineRow(
            'Case',
            Segmented<int>(
              value: e.textCase,
              options: const [(0, 'Aa'), (1, 'AA'), (2, 'aa')],
              onChanged: (v) => c.mutateSelected(
                (el) => el.textCase = v,
                key: 'case:${e.id}',
              ),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Text('Style', style: T.ui(11.5, color: T.dim)),
              const Spacer(),
              IconAction(
                icon: Icons.format_italic,
                tooltip: 'Italic',
                active: e.italic,
                onTap: () => c.mutateSelected(
                  (el) => el.italic = !el.italic,
                  key: 'italic:${e.id}',
                ),
              ),
              const SizedBox(width: 2),
              IconAction(
                icon: Icons.format_underlined,
                tooltip: 'Underline',
                active: e.underline,
                onTap: () => c.mutateSelected(
                  (el) => el.underline = !el.underline,
                  key: 'underline:${e.id}',
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ColorField(
            label: 'Color',
            color: c.deck.colorFor(e),
            isTheme: e.color == null && e.colorRole == null,
            variable: e.colorRole != null
                ? roleDisplayName(e.colorRole!)
                : null,
            onTap: () => _pickColor(
              context,
              current: e.color,
              selectedRole: e.colorRole,
              apply: (choice) => c.mutateSelected((el) {
                el.color = choice.color;
                el.colorRole = choice.role;
              }, key: 'color:${e.id}'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _iconSection(BuildContext context) {
    final data = kMaterialIcons[e.iconName] ?? Icons.star_rounded;
    return SidebarSection(
      label: 'Icon',
      child: Column(
        children: [
          PickerField(
            value: e.iconName.replaceAll('_', ' '),
            subtitle: 'Material icon',
            leading: Icon(data, size: 17, color: T.fg),
            onTap: () async {
              final name = await showIconPicker(context, selected: e.iconName);
              if (name != null) {
                c.mutateSelected(
                  (el) => el.iconName = name,
                  key: 'icon:${e.id}',
                );
              }
            },
          ),
          const SizedBox(height: 10),
          _inlineRow(
            'Size',
            NumField(value: e.w, min: 8, max: 1400, onChanged: c.setIconSize),
          ),
          const SizedBox(height: 10),
          ColorField(
            label: 'Color',
            color: c.deck.colorFor(e),
            isTheme: e.color == null && e.colorRole == null,
            variable: e.colorRole != null
                ? roleDisplayName(e.colorRole!)
                : null,
            onTap: () => _pickColor(
              context,
              current: e.color,
              selectedRole: e.colorRole,
              apply: (choice) => c.mutateSelected((el) {
                el.color = choice.color;
                el.colorRole = choice.role;
              }, key: 'color:${e.id}'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _tableSection(BuildContext context) {
    return SidebarSection(
      label: 'Table',
      child: Column(
        children: [
          Row(
            children: [
              _num(
                'Rows',
                e.tableRows.toDouble(),
                (v) => _resizeTable(v.round(), e.tableCols),
              ),
              const SizedBox(width: 6),
              _num(
                'Cols',
                e.tableCols.toDouble(),
                (v) => _resizeTable(e.tableRows, v.round()),
              ),
            ],
          ),
          const SizedBox(height: 10),
          _inlineRow(
            'Header row',
            Segmented<bool>(
              value: e.tableHeader,
              options: const [(true, 'On'), (false, 'Off')],
              onChanged: (v) => c.mutateSelected(
                (el) => el.tableHeader = v,
                key: 'tableHeader:${e.id}',
              ),
            ),
          ),
          const SizedBox(height: 10),
          _inlineRow(
            'Text size',
            NumField(
              value: e.fontSize,
              min: 8,
              max: 160,
              onChanged: (v) => c.mutateSelected(
                (el) => el.fontSize = v,
                key: 'table-font:${e.id}',
              ),
            ),
          ),
          const SizedBox(height: 10),
          ColorField(
            label: 'Text color',
            color: c.deck.colorFor(e),
            isTheme: e.color == null && e.colorRole == null,
            variable: e.colorRole != null
                ? roleDisplayName(e.colorRole!)
                : null,
            onTap: () => _pickColor(
              context,
              current: e.color,
              selectedRole: e.colorRole,
              apply: (choice) => c.mutateSelected((el) {
                el.color = choice.color;
                el.colorRole = choice.role;
              }, key: 'color:${e.id}'),
            ),
          ),
          const SizedBox(height: 12),
          _TableCellField(controller: c, element: e),
        ],
      ),
    );
  }

  void _resizeTable(int rows, int cols) {
    c.mutateSelected(
      (el) => el.resizeTable(rows, cols),
      key: 'table-size:${e.id}',
    );
  }

  Widget _shapeSection(BuildContext context) {
    const kinds = [
      (ShapeKind.rect, 'Rectangle'),
      (ShapeKind.rounded, 'Rounded'),
      (ShapeKind.ellipse, 'Ellipse'),
      (ShapeKind.pill, 'Pill'),
      (ShapeKind.triangle, 'Triangle'),
      (ShapeKind.diamond, 'Diamond'),
      (ShapeKind.arrow, 'Arrow'),
      (ShapeKind.doubleArrow, 'Double arrow'),
    ];
    return SidebarSection(
      label: 'Shape',
      child: Column(
        children: [
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final (kind, name) in kinds)
                SizedBox(
                  width: 34,
                  child: _KindButton(
                    kind: kind,
                    tooltip: name,
                    selected: e.shapeKind == kind,
                    onTap: () {
                      c.lastShapeKind = kind;
                      c.mutateSelected(
                        (el) => el.shapeKind = kind,
                        key: 'shapeKind:${e.id}',
                      );
                    },
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          ColorField(
            label: 'Fill',
            color: c.deck.colorFor(e),
            isTheme: e.color == null && e.colorRole == null,
            variable: e.colorRole != null
                ? roleDisplayName(e.colorRole!)
                : null,
            onTap: () => _pickColor(
              context,
              current: e.color,
              selectedRole: e.colorRole,
              apply: (choice) => c.mutateSelected((el) {
                el.color = choice.color;
                el.colorRole = choice.role;
              }, key: 'color:${e.id}'),
            ),
          ),
          if (e.shapeKind == ShapeKind.rect ||
              e.shapeKind == ShapeKind.rounded) ...[
            const SizedBox(height: 10),
            StageSlider(
              label: 'Corner radius',
              value: e.radius,
              min: 0,
              max: 200,
              divisions: 40,
              display: '${e.radius.round()}',
              onChanged: (v) => c.mutateSelected(
                (el) => el.radius = v,
                key: 'radius:${e.id}',
              ),
            ),
          ],
          const SizedBox(height: 6),
          StageSlider(
            label: 'Outline',
            value: e.strokeWidth,
            min: 0,
            max: 24,
            divisions: 24,
            display: e.strokeWidth == 0
                ? 'None'
                : e.strokeWidth.round().toString(),
            onChanged: (v) => c.mutateSelected(
              (el) => el.strokeWidth = v,
              key: 'stroke:${e.id}',
            ),
          ),
          if (e.strokeWidth > 0) ...[
            const SizedBox(height: 4),
            ColorField(
              label: 'Outline color',
              color:
                  e.strokeColor ??
                  (e.strokeColorRole != null
                      ? c.deck.roleColor(e.strokeColorRole!)
                      : c.deck.ink),
              isTheme: e.strokeColor == null && e.strokeColorRole == null,
              variable: e.strokeColorRole != null
                  ? roleDisplayName(e.strokeColorRole!)
                  : null,
              onTap: () => _pickColor(
                context,
                current: e.strokeColor,
                selectedRole: e.strokeColorRole,
                apply: (choice) => c.mutateSelected((el) {
                  el.strokeColor = choice.color;
                  el.strokeColorRole = choice.role;
                }, key: 'strokeColor:${e.id}'),
              ),
            ),
          ],
        ],
      ),
    );
  }

  // ---------------------------------------------------------------- helpers

  Widget _num(String label, double value, ValueChanged<double> onChanged) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 3, bottom: 3),
            child: Text(label, style: T.ui(9, color: T.muted, mono: true)),
          ),
          NumField(value: value, onChanged: onChanged, min: 0, max: 4000),
        ],
      ),
    );
  }

  Widget _inlineRow(String label, Widget child) {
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

  Widget _iconRow(List<Widget> children) {
    return Container(
      height: 30,
      decoration: BoxDecoration(
        color: T.field,
        borderRadius: BorderRadius.circular(7),
        border: Border.all(color: T.line),
      ),
      child: Row(
        children: [
          for (final child in children) Expanded(child: Center(child: child)),
        ],
      ),
    );
  }

  void _setX(double v) => c.mutateSelected(
    (el) => el.x = v.clamp(0.0, (kSlideWidth - el.w).clamp(0.0, kSlideWidth)),
    key: 'x:${e.id}',
  );

  void _setY(double v) => c.mutateSelected(
    (el) => el.y = v.clamp(0.0, (kSlideHeight - el.h).clamp(0.0, kSlideHeight)),
    key: 'y:${e.id}',
  );

  void _setW(double v) => c.mutateSelected(
    (el) => el.w = v.clamp(16.0, (kSlideWidth - el.x).clamp(16.0, kSlideWidth)),
    key: 'w:${e.id}',
  );

  void _setH(double v) => c.mutateSelected(
    (el) =>
        el.h = v.clamp(16.0, (kSlideHeight - el.y).clamp(16.0, kSlideHeight)),
    key: 'h:${e.id}',
  );

  Future<void> _pickFont(BuildContext context) async {
    final family = await showFontPicker(context, selected: e.fontFamily);
    if (family == null) return;
    c.mutateSelected((el) => el.fontFamily = family, key: 'font:${e.id}');
  }

  Future<void> _pickColor(
    BuildContext context, {
    required int? current,
    String? selectedRole,
    bool allowRoles = true,
    required void Function(ColorChoice choice) apply,
  }) async {
    final choice = await showColorPicker(
      context,
      current: current,
      palette: _paletteFor(c),
      selectedRole: selectedRole,
      allowRoles: allowRoles,
      roleColors: [
        c.deck.background,
        c.deck.surface,
        c.deck.ink,
        c.deck.muted,
        c.deck.accent,
      ],
    );
    if (choice == null) return;
    apply(choice);
  }
}

class _FontField extends StatelessWidget {
  const _FontField({required this.family, required this.onTap});

  final String family;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: Fonts.version,
      builder: (context, _, _) => PickerField(
        value: family,
        subtitle: 'Google Fonts',
        style: Fonts.style(
          family,
          size: 15,
          weight: 500,
          color: T.fg,
          lineHeight: 1.2,
        ),
        onTap: onTap,
      ),
    );
  }
}

// -------------------------------------------------------------------- slide

class _SlidePanel extends StatelessWidget {
  const _SlidePanel({required this.controller});

  final EditorController controller;

  EditorController get c => controller;

  @override
  Widget build(BuildContext context) {
    final slide = c.slide;
    final palettes = c.allPalettes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SidebarSection(
          label: 'Background',
          child: Column(
            children: [
              ColorField(
                label: 'Ground',
                color: c.deck.slideBackground(slide),
                isTheme:
                    slide.background == null && slide.backgroundRole == null,
                variable: slide.backgroundRole != null
                    ? roleDisplayName(slide.backgroundRole!)
                    : null,
                onTap: () async {
                  final choice = await showColorPicker(
                    context,
                    current: slide.background,
                    palette: _paletteFor(c),
                    selectedRole: slide.backgroundRole,
                    roleColors: [
                      c.deck.background,
                      c.deck.surface,
                      c.deck.ink,
                      c.deck.muted,
                      c.deck.accent,
                    ],
                  );
                  if (choice == null) return;
                  c.setSlideBackground(choice.color, choice.role);
                },
              ),
              if (slide.background != null || slide.backgroundRole != null) ...[
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: TextAction(
                    label: 'Adapt text to background',
                    icon: Icons.contrast_rounded,
                    onTap: c.adaptSlideContrast,
                  ),
                ),
              ],
              const SizedBox(height: 10),
              IconSegmented<SlidePattern>(
                value: slide.pattern,
                options: const [
                  (SlidePattern.none, Icons.block, 'None'),
                  (SlidePattern.dots, Icons.grain, 'Dots'),
                  (SlidePattern.grid, Icons.grid_on, 'Grid'),
                  (SlidePattern.lines, Icons.reorder, 'Lines'),
                  (SlidePattern.diagonal, Icons.line_style, 'Diagonal'),
                  (SlidePattern.checker, Icons.grid_4x4, 'Checker'),
                ],
                onChanged: c.setSlidePattern,
              ),
              if (slide.pattern != SlidePattern.none) ...[
                const SizedBox(height: 10),
                ColorField(
                  label: 'Pattern',
                  color: c.deck.patternColorFor(slide),
                  isTheme:
                      slide.patternColor == null &&
                      slide.patternColorRole == null,
                  variable: slide.patternColorRole != null
                      ? roleDisplayName(slide.patternColorRole!)
                      : null,
                  onTap: () async {
                    final choice = await showColorPicker(
                      context,
                      current: slide.patternColor,
                      palette: _paletteFor(c),
                      selectedRole: slide.patternColorRole,
                      roleColors: [
                        c.deck.background,
                        c.deck.surface,
                        c.deck.ink,
                        c.deck.muted,
                        c.deck.accent,
                      ],
                    );
                    if (choice == null) return;
                    c.setPatternColor(choice.color, choice.role);
                  },
                ),
                const SizedBox(height: 6),
                StageSlider(
                  label: 'Spacing',
                  value: slide.patternScale,
                  min: 0.5,
                  max: 2.5,
                  divisions: 20,
                  display: '×${slide.patternScale.toStringAsFixed(1)}',
                  onChanged: c.setPatternScale,
                ),
              ],
            ],
          ),
        ),
        const SectionRule(),
        SidebarSection(
          label: 'Palette',
          trailing: Text(
            c.palette.name,
            style: T.ui(9.5, color: T.muted, mono: true),
          ),
          child: Column(
            children: [
              for (var i = 0; i < palettes.length; i += 2) ...[
                if (i > 0) const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: _PaletteTile(
                        palette: palettes[i],
                        selected: c.deck.paletteId == palettes[i].id,
                        onTap: () => c.applyPalette(palettes[i]),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: i + 1 < palettes.length
                          ? _PaletteTile(
                              palette: palettes[i + 1],
                              selected: c.deck.paletteId == palettes[i + 1].id,
                              onTap: () => c.applyPalette(palettes[i + 1]),
                            )
                          : _NewPaletteTile(
                              onTap: () => _editPalette(context, null),
                            ),
                    ),
                  ],
                ),
              ],
              if (palettes.length.isEven) ...[
                const SizedBox(height: 6),
                _NewPaletteTile(onTap: () => _editPalette(context, null)),
              ],
              if (c.palette.custom) ...[
                const SizedBox(height: 8),
                Row(
                  children: [
                    TextAction(
                      label: 'Edit palette',
                      icon: Icons.edit_outlined,
                      expand: true,
                      onTap: () => _editPalette(context, c.palette),
                    ),
                    const SizedBox(width: 8),
                    TextAction(
                      label: 'Delete',
                      icon: Icons.delete_outline_rounded,
                      danger: true,
                      expand: true,
                      onTap: () => c.deleteCustomPalette(c.palette.id),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 12),
              ColorField(
                label: 'Ink',
                color: c.deck.ink,
                onTap: () async {
                  final choice = await showColorPicker(
                    context,
                    current: c.deck.ink,
                    palette: _paletteFor(c),
                    allowTheme: false,
                    allowRoles: false,
                  );
                  if (choice?.color != null) {
                    c.setDeckColor(ink: choice!.color);
                  }
                },
              ),
              const SizedBox(height: 8),
              ColorField(
                label: 'Accent',
                color: c.deck.accent,
                onTap: () async {
                  final choice = await showColorPicker(
                    context,
                    current: c.deck.accent,
                    palette: _paletteFor(c),
                    allowTheme: false,
                    allowRoles: false,
                  );
                  if (choice?.color != null) {
                    c.setDeckColor(accent: choice!.color);
                  }
                },
              ),
            ],
          ),
        ),
        const SectionRule(),
        SidebarSection(
          label: 'Slide',
          child: Row(
            children: [
              TextAction(
                label: 'Duplicate',
                icon: Icons.content_copy_rounded,
                expand: true,
                onTap: c.duplicateSlide,
              ),
              const SizedBox(width: 8),
              TextAction(
                label: 'Delete',
                icon: Icons.delete_outline_rounded,
                danger: true,
                expand: true,
                onTap: c.deck.slides.length > 1 ? c.deleteSlide : null,
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Text(
            'Nothing selected. Pick an element on the canvas to style it.',
            style: T.ui(10.5, color: T.muted, height: 1.5),
          ),
        ),
      ],
    );
  }

  Future<void> _editPalette(
    BuildContext context,
    StagePalette? existing,
  ) async {
    final result = await showStageDialog<StagePalette>(
      context,
      width: 360,
      height: 486,
      builder: (_) => _PaletteEditor(initial: existing, deck: c.deck),
    );
    if (result == null) return;
    if (existing == null) {
      c.addCustomPalette(result);
    } else {
      c.updateCustomPalette(result);
    }
  }
}

class _PaletteTile extends StatelessWidget {
  const _PaletteTile({
    required this.palette,
    required this.selected,
    required this.onTap,
  });

  final StagePalette palette;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(8, 7, 8, 8),
          decoration: BoxDecoration(
            color: hover ? T.hover : T.field,
            borderRadius: BorderRadius.circular(7),
            border: Border.all(
              color: selected ? T.fg : T.line,
              width: selected ? 1.5 : 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                palette.name,
                style: T.ui(
                  10.5,
                  weight: selected ? 600 : 500,
                  color: selected ? T.fg : T.dim,
                  letterSpacing: 0.01,
                ),
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  for (final color in palette.colors)
                    Expanded(
                      child: Container(
                        height: 10,
                        margin: const EdgeInsets.only(right: 2),
                        decoration: BoxDecoration(
                          color: Color(color),
                          borderRadius: BorderRadius.circular(2),
                          border: Border.all(color: const Color(0x1AFFFFFF)),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------- layers

/// The element stack, topmost first. Selecting here is the same as clicking
/// the element on the canvas — for crowded slides, or pixel-sized icons.
class _LayersPanel extends StatelessWidget {
  const _LayersPanel({required this.controller});

  final EditorController controller;

  EditorController get c => controller;

  @override
  Widget build(BuildContext context) {
    final topFirst = [...c.slide.elements.reversed];
    if (topFirst.isEmpty) {
      return Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text(
          'No elements yet — press T for text, I for icon, S for shape.',
          style: T.ui(10.5, color: T.muted, height: 1.5),
        ),
      );
    }
    final ids = [for (final e in topFirst) e.id];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SidebarSection(
          label: 'Stack',
          trailing: Text(
            '${topFirst.length} element${topFirst.length == 1 ? '' : 's'}',
            style: T.ui(9.5, color: T.muted, mono: true),
          ),
          child: ReorderableListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            buildDefaultDragHandles: false,
            itemCount: topFirst.length,
            onReorderItem: (oldIndex, newIndex) {
              final order = [...ids];
              final item = order.removeAt(oldIndex);
              order.insert(newIndex.clamp(0, order.length), item);
              c.setElementOrder(order);
            },
            proxyDecorator: (child, index, animation) =>
                Material(color: Colors.transparent, child: child),
            itemBuilder: (context, i) => ReorderableDragStartListener(
              key: ValueKey(topFirst[i].id),
              index: i,
              child: _LayerRow(
                element: topFirst[i],
                color: c.deck.colorFor(topFirst[i]),
                selected: topFirst[i].id == c.selectedId,
                step: topFirst[i].appear,
                onTap: () {
                  // Picking a layer means you want to edit it.
                  c.select(topFirst[i].id);
                  c.setPanelView(0);
                },
                onDelete: () {
                  c.select(topFirst[i].id);
                  c.deleteSelected();
                },
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _LayerRow extends StatelessWidget {
  const _LayerRow({
    required this.element,
    required this.color,
    required this.selected,
    required this.step,
    required this.onTap,
    required this.onDelete,
  });

  final SlideElement element;
  final int color;
  final bool selected;

  /// Build step shown as the animation number; 0 hides the badge.
  final int step;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final e = element;
    final Widget glyph = switch (e.kind) {
      ElementKind.text => Icon(
        Icons.text_fields_rounded,
        size: 15,
        color: selected ? T.fg : T.dim,
      ),
      ElementKind.icon => Icon(
        kMaterialIcons[e.iconName] ?? Icons.star_rounded,
        size: 15,
        color: selected ? T.fg : T.dim,
      ),
      ElementKind.shape => ShapeGlyph(
        kind: e.shapeKind,
        color: selected ? T.fg : T.dim,
        size: 15,
      ),
      ElementKind.table => Icon(
        Icons.table_chart_outlined,
        size: 15,
        color: selected ? T.fg : T.dim,
      ),
    };
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          margin: const EdgeInsets.only(bottom: 6),
          padding: const EdgeInsets.symmetric(horizontal: 10),
          height: 38,
          decoration: BoxDecoration(
            color: selected
                ? T.hover
                : hover
                ? T.hover
                : T.field,
            borderRadius: BorderRadius.circular(7),
            border: Border.all(
              color: selected ? T.fg : T.line,
              width: selected ? 1.5 : 1,
            ),
          ),
          child: Row(
            children: [
              if (step > 0)
                Container(
                  width: 20,
                  height: 18,
                  margin: const EdgeInsets.only(right: 8),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: selected ? T.fg : T.active,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    '$step',
                    style: T.ui(
                      9,
                      mono: true,
                      weight: 600,
                      color: selected ? T.panel : T.dim,
                    ),
                  ),
                ),
              glyph,
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  _elementLabel(e),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: T.ui(
                    11.5,
                    weight: selected ? 500 : 400,
                    color: selected ? T.fg : T.dim,
                  ),
                ),
              ),
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: Color(color),
                  shape: BoxShape.circle,
                  border: Border.all(color: T.lineStrong),
                ),
              ),
              if (hover) ...[
                const SizedBox(width: 4),
                IconAction(
                  icon: Icons.delete_outline_rounded,
                  tooltip: 'Delete element',
                  size: 12,
                  padding: 3,
                  onTap: onDelete,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

String _elementLabel(SlideElement e) {
  switch (e.kind) {
    case ElementKind.text:
      final first = e.text.split('\n').first.trim();
      if (first.isEmpty) return 'Text';
      return first.length > 26 ? '${first.substring(0, 26)}…' : first;
    case ElementKind.icon:
      return 'Icon · ${e.iconName.replaceAll('_', ' ')}';
    case ElementKind.shape:
      return 'Shape · ${_shapeKindLabel(e.shapeKind)}';
    case ElementKind.table:
      return 'Table · ${e.tableRows}×${e.tableCols}';
  }
}

String _shapeKindLabel(ShapeKind kind) => switch (kind) {
  ShapeKind.rect => 'Rectangle',
  ShapeKind.rounded => 'Rounded',
  ShapeKind.ellipse => 'Ellipse',
  ShapeKind.pill => 'Pill',
  ShapeKind.triangle => 'Triangle',
  ShapeKind.diamond => 'Diamond',
  ShapeKind.arrow => 'Arrow',
  ShapeKind.doubleArrow => 'Double arrow',
};

// ---------------------------------------------------------- custom palette

/// Dashed tile that opens the palette editor, prefilled with the deck's
/// current colors.
class _NewPaletteTile extends StatelessWidget {
  const _NewPaletteTile({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: hover ? T.hover : Colors.transparent,
            borderRadius: BorderRadius.circular(7),
            border: Border.all(color: hover ? T.dim : T.lineStrong, width: 1),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.add_rounded, size: 13, color: hover ? T.fg : T.muted),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  'New palette',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: T.ui(11, weight: 500, color: hover ? T.fg : T.muted),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PaletteEditor extends StatefulWidget {
  const _PaletteEditor({required this.initial, required this.deck});

  final StagePalette? initial;
  final StageDeck deck;

  @override
  State<_PaletteEditor> createState() => _PaletteEditorState();
}

class _PaletteEditorState extends State<_PaletteEditor> {
  static const _labels = ['Ground', 'Surface', 'Ink', 'Muted', 'Accent'];

  late final TextEditingController _name;
  late List<int> _colors;

  @override
  void initState() {
    super.initState();
    final p = widget.initial;
    _name = TextEditingController(
      text: p?.name ?? 'Custom ${widget.deck.customPalettes.length + 1}',
    );
    _colors =
        p?.colors.toList() ??
        [
          widget.deck.background,
          widget.deck.surface,
          widget.deck.ink,
          widget.deck.muted,
          widget.deck.accent,
        ];
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final editing = widget.initial != null;
    return Container(
      color: T.panel,
      child: Column(
        children: [
          DialogHeader(
            title: editing ? 'Edit palette' : 'New palette',
            subtitle: editing
                ? 'Changes apply everywhere the palette is used.'
                : 'Captures the deck\u2019s current colors.',
          ),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
              child: Column(
                children: [
                  Container(
                    height: 34,
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    alignment: Alignment.centerLeft,
                    decoration: BoxDecoration(
                      color: T.field,
                      borderRadius: BorderRadius.circular(7),
                      border: Border.all(color: T.line),
                    ),
                    child: TextField(
                      controller: _name,
                      style: T.ui(12.5, color: T.fg),
                      cursorColor: T.fg,
                      maxLines: 1,
                      maxLength: 24,
                      buildCounter:
                          (
                            context, {
                            required currentLength,
                            required isFocused,
                            maxLength,
                          }) => null,
                      decoration: InputDecoration(
                        isDense: true,
                        contentPadding: EdgeInsets.zero,
                        border: InputBorder.none,
                        hintText: 'Palette name',
                        hintStyle: T.ui(12.5, color: T.muted),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  for (var i = 0; i < _labels.length; i++) ...[
                    if (i > 0) const SizedBox(height: 6),
                    _HexRow(
                      label: _labels[i],
                      value: _colors[i],
                      onChanged: (v) => setState(() => _colors[i] = v),
                    ),
                  ],
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: TextAction(
                      label: editing ? 'Save palette' : 'Create palette',
                      icon: Icons.check_rounded,
                      primary: true,
                      onTap: () {
                        final name = _name.text.trim();
                        Navigator.of(context).pop(
                          StagePalette(
                            id: widget.initial?.id ?? newId('pal'),
                            name: name.isEmpty ? 'Custom' : name,
                            background: _colors[0],
                            surface: _colors[1],
                            ink: _colors[2],
                            muted: _colors[3],
                            accent: _colors[4],
                            custom: true,
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One palette slot in the editor: label, live swatch and a hex field you
/// can type or paste into. No nested picker dialog.
class _HexRow extends StatefulWidget {
  const _HexRow({
    required this.label,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final int value;
  final ValueChanged<int> onChanged;

  @override
  State<_HexRow> createState() => _HexRowState();
}

class _HexRowState extends State<_HexRow> {
  late final TextEditingController _hex = TextEditingController(
    text: _format(widget.value),
  );
  final FocusNode _focus = FocusNode(debugLabel: 'palette-hex');
  bool _syncing = false;

  static String _format(int argb) =>
      (argb & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase();

  /// Accepts #RGB, #RRGGBB, #AARRGGBB and bare digits, pasted or typed.
  static int? parseHex(String raw) {
    var s = raw.replaceAll('#', '').replaceAll(' ', '').trim();
    if (s.length == 3) {
      s = s.split('').map((c) => '$c$c').join();
    }
    if (s.length == 8) s = s.substring(2);
    if (s.length != 6) return null;
    final v = int.tryParse(s, radix: 16);
    return v == null ? null : 0xFF000000 | v;
  }

  @override
  void initState() {
    super.initState();
    _hex.addListener(_commit);
  }

  void _commit() {
    if (_syncing) return;
    final parsed = parseHex(_hex.text);
    if (parsed == null || parsed == widget.value) return;
    widget.onChanged(parsed);
  }

  @override
  void didUpdateWidget(covariant _HexRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_focus.hasFocus && widget.value != oldWidget.value) {
      _syncing = true;
      _hex.text = _format(widget.value);
      _syncing = false;
    }
  }

  @override
  void dispose() {
    _hex.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 22,
          height: 22,
          decoration: BoxDecoration(
            color: Color(widget.value),
            borderRadius: BorderRadius.circular(5),
            border: Border.all(color: const Color(0x33FFFFFF)),
          ),
        ),
        const SizedBox(width: 10),
        SizedBox(
          width: 64,
          child: Text(widget.label, style: T.ui(11.5, color: T.dim)),
        ),
        Expanded(
          child: Container(
            height: 30,
            padding: const EdgeInsets.symmetric(horizontal: 8),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: T.field,
              borderRadius: BorderRadius.circular(6),
              border: Border.all(
                color: _focus.hasFocus ? T.lineStrong : T.line,
              ),
            ),
            child: Row(
              children: [
                Text('#', style: T.ui(11, color: T.muted, mono: true)),
                const SizedBox(width: 4),
                Expanded(
                  child: TextField(
                    controller: _hex,
                    focusNode: _focus,
                    style: T.ui(11.5, color: T.fg, mono: true, weight: 500),
                    cursorColor: T.fg,
                    maxLines: 1,
                    textCapitalization: TextCapitalization.characters,
                    decoration: InputDecoration(
                      isDense: true,
                      contentPadding: EdgeInsets.zero,
                      border: InputBorder.none,
                      hintText: 'RRGGBB',
                      hintStyle: T.ui(11, color: T.muted),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _KindButton extends StatelessWidget {
  const _KindButton({
    required this.kind,
    required this.tooltip,
    required this.selected,
    required this.onTap,
  });

  final ShapeKind kind;
  final String tooltip;
  final bool selected;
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
            height: 36,
            decoration: BoxDecoration(
              color: selected
                  ? const Color(0xFF262626)
                  : hover
                  ? T.hover
                  : T.field,
              borderRadius: BorderRadius.circular(7),
              border: Border.all(
                color: selected ? T.fg : T.line,
                width: selected ? 1.5 : 1,
              ),
            ),
            child: Center(
              child: ShapeGlyph(
                kind: kind,
                color: selected ? T.fg : T.dim,
                size: 18,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Cell editor for tables: one line per row, cells separated by `|`.
class _TableCellField extends StatefulWidget {
  const _TableCellField({required this.controller, required this.element});

  final EditorController controller;
  final SlideElement element;

  @override
  State<_TableCellField> createState() => _TableCellFieldState();
}

class _TableCellFieldState extends State<_TableCellField> {
  late final TextEditingController _text = TextEditingController(
    text: _serialize(),
  );
  final FocusNode _focus = FocusNode(debugLabel: 'table-cells');
  bool _syncing = false;

  String _serialize() {
    final e = widget.element;
    return [
      for (var r = 0; r < e.tableRows; r++)
        [
          for (var c = 0; c < e.tableCols; c++) e.cellAt(r * e.tableCols + c),
        ].join(' | '),
    ].join('\n');
  }

  /// Mirrors the grid back into the field unless someone is typing in it.
  void _sync() {
    if (_focus.hasFocus) return;
    final text = _serialize();
    if (text == _text.text) return;
    _syncing = true;
    _text.text = text;
    _syncing = false;
  }

  @override
  void didUpdateWidget(covariant _TableCellField oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 3, bottom: 4),
          child: Text(
            'Cells · a line per row, separated by |',
            style: T.ui(9, color: T.muted, mono: true),
          ),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(
            color: T.field,
            borderRadius: BorderRadius.circular(7),
            border: Border.all(color: T.line),
          ),
          child: TextField(
            key: const ValueKey('table-cells'),
            controller: _text,
            focusNode: _focus,
            minLines: 3,
            maxLines: 12,
            style: T.ui(11.5, color: T.fg, mono: true),
            cursorColor: T.fg,
            decoration: const InputDecoration(
              isDense: true,
              contentPadding: EdgeInsets.zero,
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
            ),
            onChanged: (value) {
              if (_syncing) return;
              widget.controller.mutateElement(widget.element, (el) {
                final lines = value.split('\n');
                for (var r = 0; r < el.tableRows; r++) {
                  final parts = (r < lines.length ? lines[r] : '').split('|');
                  for (var c = 0; c < el.tableCols; c++) {
                    el.setCell(
                      r * el.tableCols + c,
                      c < parts.length ? parts[c].trim() : '',
                    );
                  }
                }
              }, history: false);
            },
          ),
        ),
      ],
    );
  }
}

List<int> _paletteFor(EditorController c) {
  final colors = <int>[
    c.deck.background,
    c.deck.surface,
    c.deck.ink,
    c.deck.muted,
    c.deck.accent,
    ...c.palette.colors,
  ];
  return colors.toSet().toList();
}
