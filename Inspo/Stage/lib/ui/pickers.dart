import 'package:flutter/material.dart';

import '../data/material_icons.dart';
import '../model/palettes.dart';
import 'controls.dart';
import 'fonts.dart';
import 'style.dart';

class DialogHeader extends StatelessWidget {
  const DialogHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.onClose,
  });

  final String title;
  final String? subtitle;
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 14, 12, 12),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: T.line)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: T.ui(13.5, weight: 600, letterSpacing: -0.01),
                ),
                if (subtitle != null) ...[
                  const SizedBox(height: 2),
                  Text(subtitle!, style: T.ui(10.5, color: T.muted)),
                ],
              ],
            ),
          ),
          IconAction(
            icon: Icons.close_rounded,
            tooltip: 'Close',
            onTap: onClose ?? () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }
}

String thousands(int value) {
  final s = value.toString();
  final buffer = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) buffer.write(',');
    buffer.write(s[i]);
  }
  return buffer.toString();
}

// ------------------------------------------------------------------- fonts

Future<String?> showFontPicker(
  BuildContext context, {
  required String selected,
}) {
  return showStageDialog<String>(
    context,
    width: 430,
    height: 560,
    builder: (_) => _FontDialog(selected: selected),
  );
}

class _FontDialog extends StatefulWidget {
  const _FontDialog({required this.selected});
  final String selected;

  @override
  State<_FontDialog> createState() => _FontDialogState();
}

class _FontDialogState extends State<_FontDialog> {
  final _search = TextEditingController();
  late List<String> _filtered = Fonts.families;

  @override
  void initState() {
    super.initState();
    _search.addListener(_filter);
  }

  void _filter() {
    final q = _search.text.trim().toLowerCase();
    setState(() {
      _filtered = q.isEmpty
          ? Fonts.families
          : Fonts.families.where((f) => f.toLowerCase().contains(q)).toList();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: T.panel,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DialogHeader(
            title: 'Typeface',
            subtitle: 'All ${thousands(Fonts.families.length)} Google Fonts',
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
            child: Container(
              height: 34,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(
                color: T.field,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: T.line),
              ),
              child: Row(
                children: [
                  const Icon(Icons.search_rounded, size: 16, color: T.muted),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _search,
                      autofocus: true,
                      cursorColor: T.fg,
                      style: T.ui(12.5),
                      decoration: const InputDecoration(
                        hintText: 'Search families',
                        border: InputBorder.none,
                        isDense: true,
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                  ),
                  if (_search.text.isNotEmpty)
                    IconAction(
                      icon: Icons.cancel_rounded,
                      size: 14,
                      padding: 0,
                      onTap: () => _search.clear(),
                    ),
                ],
              ),
            ),
          ),
          Expanded(
            child: _filtered.isEmpty
                ? Center(
                    child: Text(
                      'No family by that name',
                      style: T.ui(12, color: T.muted),
                    ),
                  )
                : ValueListenableBuilder<int>(
                    valueListenable: Fonts.version,
                    builder: (context, _, _) => ListView.builder(
                      padding: const EdgeInsets.only(bottom: 8),
                      itemCount: _filtered.length,
                      itemBuilder: (context, i) => _FontRow(
                        family: _filtered[i],
                        selected: _filtered[i] == widget.selected,
                      ),
                    ),
                  ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
            decoration: const BoxDecoration(
              border: Border(top: BorderSide(color: T.line)),
            ),
            child: Text(
              'Names preview in their own typeface.',
              style: T.ui(10.5, color: T.muted),
            ),
          ),
        ],
      ),
    );
  }
}

class _FontRow extends StatelessWidget {
  const _FontRow({required this.family, required this.selected});

  final String family;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final style = Fonts.preview(family, size: 16).copyWith(color: T.fg);
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => Navigator.of(context).pop(family),
        child: Container(
          height: 44,
          padding: const EdgeInsets.symmetric(horizontal: 18),
          color: hover ? T.hover : Colors.transparent,
          child: Row(
            children: [
              Expanded(
                child: Text(
                  family,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: style,
                ),
              ),
              if (selected)
                const Icon(Icons.check_rounded, size: 15, color: T.fg),
            ],
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------- icons

Future<String?> showIconPicker(
  BuildContext context, {
  required String selected,
}) {
  return showStageDialog<String>(
    context,
    width: 540,
    height: 560,
    builder: (_) => _IconDialog(selected: selected),
  );
}

class _IconDialog extends StatefulWidget {
  const _IconDialog({required this.selected});
  final String selected;

  @override
  State<_IconDialog> createState() => _IconDialogState();
}

class _IconDialogState extends State<_IconDialog> {
  final _search = TextEditingController();
  late List<MapEntry<String, IconData>> _filtered = kMaterialIcons.entries
      .toList();

  @override
  void initState() {
    super.initState();
    _search.addListener(_filter);
  }

  void _filter() {
    final q = _search.text.trim().toLowerCase().replaceAll(' ', '_');
    setState(() {
      _filtered = q.isEmpty
          ? kMaterialIcons.entries.toList()
          : kMaterialIcons.entries.where((e) => e.key.contains(q)).toList();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: T.panel,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DialogHeader(
            title: 'Icon',
            subtitle: '${thousands(kMaterialIcons.length)} Material icons',
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
            child: Container(
              height: 34,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(
                color: T.field,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: T.line),
              ),
              child: Row(
                children: [
                  const Icon(Icons.search_rounded, size: 16, color: T.muted),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _search,
                      autofocus: true,
                      cursorColor: T.fg,
                      style: T.ui(12.5),
                      decoration: const InputDecoration(
                        hintText: 'Search icons',
                        border: InputBorder.none,
                        isDense: true,
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                  ),
                  if (_search.text.isNotEmpty)
                    IconAction(
                      icon: Icons.cancel_rounded,
                      size: 14,
                      padding: 0,
                      onTap: () => _search.clear(),
                    ),
                ],
              ),
            ),
          ),
          Expanded(
            child: _filtered.isEmpty
                ? Center(
                    child: Text(
                      'Nothing matches',
                      style: T.ui(12, color: T.muted),
                    ),
                  )
                : GridView.builder(
                    padding: const EdgeInsets.fromLTRB(14, 4, 14, 16),
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 12,
                          mainAxisSpacing: 4,
                          crossAxisSpacing: 4,
                        ),
                    itemCount: _filtered.length,
                    itemBuilder: (context, i) {
                      final entry = _filtered[i];
                      final selected = entry.key == widget.selected;
                      return Tooltip(
                        message: entry.key,
                        waitDuration: const Duration(milliseconds: 600),
                        child: Hover(
                          cursor: SystemMouseCursors.click,
                          builder: (context, hover) => GestureDetector(
                            onTap: () => Navigator.of(context).pop(entry.key),
                            child: Container(
                              decoration: BoxDecoration(
                                color: selected
                                    ? T.active
                                    : hover
                                    ? T.hover
                                    : Colors.transparent,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(
                                  color: selected ? T.lineStrong : T.line,
                                ),
                              ),
                              child: Icon(
                                entry.value,
                                size: 18,
                                color: selected ? T.fg : T.dim,
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ colors

class ColorChoice {
  const ColorChoice(this.color, {this.role});
  final int? color;

  /// Palette slot to follow instead of a fixed value.
  final String? role;
}

Future<ColorChoice?> showColorPicker(
  BuildContext context, {
  required int? current,
  required List<int> palette,
  bool allowTheme = true,
  bool allowRoles = true,
  String? selectedRole,
  List<int>? roleColors,
}) {
  return showStageDialog<ColorChoice>(
    context,
    width: 316,
    height: allowRoles ? 512 : 430,
    builder: (_) => _ColorDialog(
      current: current,
      palette: palette,
      allowTheme: allowTheme,
      allowRoles: allowRoles,
      selectedRole: selectedRole,
      roleColors: roleColors ?? palette.take(5).toList(),
    ),
  );
}

class _ColorDialog extends StatefulWidget {
  const _ColorDialog({
    required this.current,
    required this.palette,
    required this.allowTheme,
    required this.allowRoles,
    required this.selectedRole,
    required this.roleColors,
  });

  final int? current;
  final List<int> palette;
  final bool allowTheme;
  final bool allowRoles;
  final String? selectedRole;

  /// Live value of each slot, in [kColorRoles] order, for the chip swatches.
  final List<int> roleColors;

  @override
  State<_ColorDialog> createState() => _ColorDialogState();
}

class _ColorDialogState extends State<_ColorDialog> {
  late final int? _value = widget.current;
  late final String? _role = widget.selectedRole;
  late final TextEditingController _hex = TextEditingController(
    text: widget.current == null ? '' : _hexOf(widget.current!),
  );

  static String _hexOf(int argb) =>
      (argb & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase();

  void _applyHex(String raw) {
    final cleaned = raw.replaceAll('#', '').trim();
    if (cleaned.length != 6) return;
    final parsed = int.tryParse(cleaned, radix: 16);
    if (parsed == null) return;
    Navigator.of(context).pop(ColorChoice(0xFF000000 | parsed));
  }

  @override
  void dispose() {
    _hex.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final current = _value;
    final role = _role;
    final shown = current ?? 0x333333;
    return ColoredBox(
      color: T.panel,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const DialogHeader(title: 'Color'),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
            child: Container(
              height: 54,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                color: Color(shown),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: const Color(0x22FFFFFF)),
              ),
              child: Row(
                children: [
                  Text(
                    role != null
                        ? roleDisplayName(role)
                        : current == null
                        ? 'Theme'
                        : '#${_hexOf(current)}',
                    style: T.ui(
                      11,
                      mono: true,
                      weight: 500,
                      color: Color(shown).computeLuminance() > 0.5
                          ? const Color(0xFF0A0A0A)
                          : Colors.white,
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (widget.allowTheme)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: SizedBox(
                width: double.infinity,
                child: TextAction(
                  label: 'Use theme color',
                  icon: Icons.palette_outlined,
                  onTap: () =>
                      Navigator.of(context).pop(const ColorChoice(null)),
                ),
              ),
            ),
          if (widget.allowRoles) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
              child: Text('VARIABLES', style: T.label),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final role in kColorRoles)
                    Hover(
                      cursor: SystemMouseCursors.click,
                      builder: (context, hover) {
                        final selected = _role == role.id;
                        return GestureDetector(
                          onTap: () => Navigator.of(
                            context,
                          ).pop(ColorChoice(null, role: role.id)),
                          child: Container(
                            padding: const EdgeInsets.fromLTRB(6, 5, 9, 5),
                            decoration: BoxDecoration(
                              color: selected
                                  ? const Color(0xFF262626)
                                  : hover
                                  ? T.hover
                                  : T.field,
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(
                                color: selected ? T.fg : T.line,
                                width: selected ? 1.5 : 1,
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 14,
                                  height: 14,
                                  decoration: BoxDecoration(
                                    color: Color(
                                      widget.roleColors.length >
                                              kColorRoles.indexOf(role)
                                          ? widget.roleColors[kColorRoles
                                                .indexOf(role)]
                                          : 0xFF888888,
                                    ),
                                    borderRadius: BorderRadius.circular(4),
                                    border: Border.all(
                                      color: const Color(0x33FFFFFF),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  role.name,
                                  style: T.ui(
                                    10.5,
                                    weight: selected ? 600 : 500,
                                    color: selected ? T.fg : T.dim,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
          ],
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 6),
            child: Text('PALETTE', style: T.label),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final c in [...widget.palette, ..._extraNeutrals])
                  Hover(
                    cursor: SystemMouseCursors.click,
                    builder: (context, hover) => GestureDetector(
                      onTap: () => Navigator.of(context).pop(ColorChoice(c)),
                      child: Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: Color(c),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(
                            color: hover
                                ? Colors.white
                                : const Color(0x33FFFFFF),
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const Spacer(),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: const BoxDecoration(
              border: Border(top: BorderSide(color: T.line)),
            ),
            child: Row(
              children: [
                Text('#', style: T.ui(12, color: T.muted, mono: true)),
                const SizedBox(width: 6),
                Expanded(
                  child: PanelBox(
                    height: 32,
                    child: TextField(
                      controller: _hex,
                      cursorColor: T.fg,
                      style: T.ui(12, mono: true),
                      textCapitalization: TextCapitalization.characters,
                      onSubmitted: _applyHex,
                      decoration: const InputDecoration(
                        hintText: 'HEX',
                        border: InputBorder.none,
                        isDense: true,
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                TextAction(
                  label: 'Set',
                  primary: true,
                  height: 32,
                  onTap: () => _applyHex(_hex.text),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

const List<int> _extraNeutrals = [
  0xFF5B8CFF,
  0xFF5FE0A0,
  0xFFFFC24B,
  0xFFFF5C38,
  0xFFC4244E,
];
