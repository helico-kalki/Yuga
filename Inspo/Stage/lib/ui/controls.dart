import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'style.dart';

/// Small hover wrapper used by every custom control.
class Hover extends StatefulWidget {
  const Hover({super.key, required this.builder, this.cursor});

  final Widget Function(BuildContext context, bool hover) builder;
  final MouseCursor? cursor;

  @override
  State<Hover> createState() => _HoverState();
}

class _HoverState extends State<Hover> {
  bool _hover = false;

  @override
  Widget build(BuildContext context) {
    final child = widget.builder(context, _hover);
    return MouseRegion(
      cursor: widget.cursor ?? SystemMouseCursors.basic,
      onEnter: (_) => setState(() => _hover = true),
      onExit: (_) => setState(() => _hover = false),
      child: child,
    );
  }
}

class IconAction extends StatelessWidget {
  const IconAction({
    super.key,
    required this.icon,
    required this.onTap,
    this.tooltip,
    this.size = 17,
    this.active = false,
    this.enabled = true,
    this.padding = 7,
  });

  final IconData icon;
  final VoidCallback? onTap;
  final String? tooltip;
  final double size;
  final bool active;
  final bool enabled;
  final double padding;

  @override
  Widget build(BuildContext context) {
    final button = Hover(
      cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: enabled ? onTap : null,
        child: Container(
          padding: EdgeInsets.all(padding),
          decoration: BoxDecoration(
            color: active
                ? T.active
                : hover && enabled
                ? T.hover
                : Colors.transparent,
            borderRadius: BorderRadius.circular(6),
          ),
          child: Icon(
            icon,
            size: size,
            color: !enabled
                ? const Color(0xFF444444)
                : active
                ? T.fg
                : hover
                ? T.fg
                : const Color(0xFFA8A8A8),
          ),
        ),
      ),
    );
    if (tooltip == null) return button;
    return Tooltip(message: tooltip!, child: button);
  }
}

class TextAction extends StatelessWidget {
  const TextAction({
    super.key,
    required this.label,
    required this.onTap,
    this.icon,
    this.primary = false,
    this.danger = false,
    this.height = 32,
    this.expand = false,
  });

  final String label;
  final VoidCallback? onTap;
  final IconData? icon;
  final bool primary;
  final bool danger;
  final double height;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    final content = Hover(
      cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
      builder: (context, hover) {
        final bg = primary
            ? (hover ? const Color(0xFFFFFFFF) : const Color(0xFFF2F2F2))
            : danger
            ? (hover ? const Color(0xFF261414) : Colors.transparent)
            : (hover ? T.hover : Colors.transparent);
        final fg = primary
            ? const Color(0xFF0A0A0A)
            : danger
            ? T.danger
            : T.fg;
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            height: height,
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: !enabled ? Colors.transparent : bg,
              borderRadius: BorderRadius.circular(7),
              border: primary
                  ? null
                  : Border.all(
                      color: danger ? const Color(0xFF3A2020) : T.lineStrong,
                    ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (icon != null) ...[
                  Icon(
                    icon,
                    size: 14,
                    color: enabled ? fg : const Color(0xFF555555),
                  ),
                  const SizedBox(width: 7),
                ],
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: T.ui(
                      12,
                      weight: primary ? 600 : 500,
                      color: enabled ? fg : const Color(0xFF555555),
                      letterSpacing: 0.01,
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
    return expand ? Expanded(child: content) : content;
  }
}

class SidebarSection extends StatelessWidget {
  const SidebarSection({
    super.key,
    required this.label,
    required this.child,
    this.trailing,
    this.padTop = 16,
    this.padBottom = 16,
  });

  final String label;
  final Widget child;
  final Widget? trailing;
  final double padTop;
  final double padBottom;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(top: padTop, bottom: padBottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(label.toUpperCase(), style: T.label),
              const Spacer(),
              ?trailing,
            ],
          ),
          const SizedBox(height: 10),
          child,
        ],
      ),
    );
  }
}

class SectionRule extends StatelessWidget {
  const SectionRule({super.key});
  @override
  Widget build(BuildContext context) =>
      const ColoredBox(color: T.line, child: SizedBox(height: 1, width: 999));
}

class PanelBox extends StatelessWidget {
  const PanelBox({
    super.key,
    required this.child,
    this.height = 32,
    this.padding = const EdgeInsets.symmetric(horizontal: 9),
  });

  final Widget child;
  final double height;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      padding: padding,
      decoration: BoxDecoration(
        color: T.field,
        borderRadius: BorderRadius.circular(7),
        border: Border.all(color: T.line),
      ),
      child: child,
    );
  }
}

/// Text or icon toggle group, used for alignment, case, shape kind, weights.
class Segmented<V> extends StatelessWidget {
  const Segmented({
    super.key,
    required this.options,
    required this.value,
    required this.onChanged,
    this.height = 30,
  });

  final List<(V, String)> options;
  final V value;
  final ValueChanged<V> onChanged;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: T.field,
        borderRadius: BorderRadius.circular(7),
        border: Border.all(color: T.line),
      ),
      child: Row(
        children: [
          for (final option in options)
            Expanded(
              child: Hover(
                cursor: SystemMouseCursors.click,
                builder: (context, hover) {
                  final selected = value == option.$1;
                  return GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => onChanged(option.$1),
                    child: Container(
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: selected
                            ? const Color(0xFF262626)
                            : hover
                            ? T.hover
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(5),
                      ),
                      child: Text(
                        option.$2,
                        style: T.ui(
                          11.5,
                          weight: selected ? 600 : 400,
                          color: selected ? T.fg : T.dim,
                          mono: option.$2.length <= 4,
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

/// Icon-only variant of [Segmented] that keeps the same visual language.
class IconSegmented<V> extends StatelessWidget {
  const IconSegmented({
    super.key,
    required this.options,
    required this.value,
    required this.onChanged,
    this.height = 30,
  });

  final List<(V, IconData, String)> options;
  final V value;
  final ValueChanged<V> onChanged;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: T.field,
        borderRadius: BorderRadius.circular(7),
        border: Border.all(color: T.line),
      ),
      child: Row(
        children: [
          for (final option in options)
            Expanded(
              child: Hover(
                cursor: SystemMouseCursors.click,
                builder: (context, hover) {
                  final selected = option.$1 == value;
                  return Tooltip(
                    message: option.$3,
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => onChanged(option.$1),
                      child: Container(
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: selected
                              ? const Color(0xFF262626)
                              : hover
                              ? T.hover
                              : Colors.transparent,
                          borderRadius: BorderRadius.circular(5),
                        ),
                        child: Icon(
                          option.$2,
                          size: 14,
                          color: selected ? T.fg : T.dim,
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

class StageSlider extends StatelessWidget {
  const StageSlider({
    super.key,
    required this.label,
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
    required this.display,
    this.divisions,
  });

  final String label;
  final double value;
  final double min;
  final double max;
  final ValueChanged<double> onChanged;
  final String display;
  final int? divisions;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(label, style: T.ui(11.5, color: T.dim)),
            const Spacer(),
            Text(
              display,
              style: T.ui(10.5, color: T.fg, mono: true, weight: 500),
            ),
          ],
        ),
        const SizedBox(height: 2),
        SliderTheme(
          data: SliderThemeData(
            trackHeight: 2,
            activeTrackColor: T.fg,
            inactiveTrackColor: const Color(0xFF252525),
            thumbColor: T.fg,
            overlayColor: Colors.white.withValues(alpha: 0.08),
            thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 5),
            overlayShape: const RoundSliderOverlayShape(overlayRadius: 11),
            trackShape: const RoundedRectSliderTrackShape(),
            showValueIndicator: ShowValueIndicator.never,
          ),
          child: Slider(
            value: value.clamp(min, max),
            min: min,
            max: max,
            divisions: divisions,
            onChanged: onChanged,
          ),
        ),
      ],
    );
  }
}

/// Compact numeric field that commits while you type but only reformats
/// when it loses focus.
class NumField extends StatefulWidget {
  const NumField({
    super.key,
    required this.value,
    required this.onChanged,
    this.suffix,
    this.min = -9999,
    this.max = 99999,
    this.decimals = 0,
    this.hint,
  });

  final double value;
  final ValueChanged<double> onChanged;
  final String? suffix;
  final double min;
  final double max;
  final int decimals;
  final String? hint;

  @override
  State<NumField> createState() => _NumFieldState();
}

class _NumFieldState extends State<NumField> {
  late final TextEditingController _controller;
  late final FocusNode _focus;

  /// True while the field mirrors an outside value. State is reused when the
  /// selection changes, and pushing text must not echo back as an edit —
  /// that would mutate the deck from inside its own build.
  bool _syncing = false;

  String _format(double v) => widget.decimals == 0
      ? v.round().toString()
      : v.toStringAsFixed(widget.decimals);

  void _sync(String text) {
    if (text == _controller.text) return;
    _syncing = true;
    _controller.text = text;
    _syncing = false;
  }

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: _format(widget.value));
    _focus = FocusNode();
    _focus.addListener(() {
      if (_focus.hasFocus) {
        _controller.selection = TextSelection(
          baseOffset: 0,
          extentOffset: _controller.text.length,
        );
      } else {
        _sync(_format(widget.value));
      }
    });
    _controller.addListener(_onText);
  }

  void _onText() {
    if (_syncing) return;
    final parsed = double.tryParse(_controller.text);
    if (parsed == null) return;
    if (parsed < widget.min || parsed > widget.max) return;
    widget.onChanged(parsed);
  }

  @override
  void didUpdateWidget(covariant NumField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_focus.hasFocus && widget.value != oldWidget.value) {
      _sync(_format(widget.value));
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Container(
            height: 30,
            padding: const EdgeInsets.symmetric(horizontal: 6),
            decoration: BoxDecoration(
              color: T.field,
              borderRadius: BorderRadius.circular(6),
              border: Border.all(
                color: _focus.hasFocus ? T.lineStrong : T.line,
              ),
            ),
            child: TextField(
              controller: _controller,
              focusNode: _focus,
              style: T.ui(11.5, color: T.fg, mono: true, weight: 500),
              textAlign: TextAlign.center,
              cursorColor: T.fg,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: [
                FilteringTextInputFormatter.allow(RegExp(r'^-?\d*\.?\d*')),
              ],
              decoration: InputDecoration(
                isDense: true,
                contentPadding: EdgeInsets.zero,
                border: InputBorder.none,
                hintText: widget.hint,
                hintStyle: T.ui(11, color: T.muted),
              ),
            ),
          ),
        ),
        if (widget.suffix != null) ...[
          const SizedBox(width: 4),
          Text(widget.suffix!, style: T.ui(9, color: T.muted, mono: true)),
        ],
      ],
    );
  }
}

class FieldLabel extends StatelessWidget {
  const FieldLabel(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Text(text, style: T.ui(11.5, color: T.dim)),
        const Spacer(),
        ?trailing,
      ],
    );
  }
}

/// Row that shows a color swatch and its hex value.
class ColorField extends StatelessWidget {
  const ColorField({
    super.key,
    required this.label,
    required this.color,
    required this.onTap,
    this.isTheme = false,
    this.variable,
  });

  final String label;
  final int color;
  final VoidCallback onTap;
  final bool isTheme;

  /// Shown instead of the hex value when the color follows a palette slot.
  final String? variable;

  @override
  Widget build(BuildContext context) {
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          height: 32,
          padding: const EdgeInsets.symmetric(horizontal: 8),
          decoration: BoxDecoration(
            color: hover ? T.hover : T.field,
            borderRadius: BorderRadius.circular(7),
            border: Border.all(color: T.line),
          ),
          child: Row(
            children: [
              Text(label, style: T.ui(11.5, color: T.dim)),
              const Spacer(),
              if (variable != null || isTheme)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Text(
                    variable ?? 'Theme',
                    style: T.ui(9.5, color: T.muted, mono: true),
                  ),
                )
              else
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Text(
                    '#${(color & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase()}',
                    style: T.ui(9.5, color: T.muted, mono: true),
                  ),
                ),
              Container(
                width: 16,
                height: 16,
                decoration: BoxDecoration(
                  color: Color(color),
                  borderRadius: BorderRadius.circular(4),
                  border: Border.all(color: const Color(0x33000000)),
                ),
              ),
              const SizedBox(width: 4),
              const Icon(Icons.unfold_more_rounded, size: 12, color: T.muted),
            ],
          ),
        ),
      ),
    );
  }
}

/// Opens a font/icon sheet: big value line with a chevron.
class PickerField extends StatelessWidget {
  const PickerField({
    super.key,
    required this.value,
    required this.onTap,
    this.leading,
    this.style,
    this.subtitle,
  });

  final String value;
  final VoidCallback onTap;
  final Widget? leading;
  final TextStyle? style;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          height: 42,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          decoration: BoxDecoration(
            color: hover ? T.hover : T.field,
            borderRadius: BorderRadius.circular(7),
            border: Border.all(color: T.line),
          ),
          child: Row(
            children: [
              if (leading != null) ...[leading!, const SizedBox(width: 8)],
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: style ?? T.ui(12.5, color: T.fg, weight: 500),
                    ),
                    if (subtitle != null)
                      Text(
                        subtitle!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: T.ui(9.5, color: T.muted, mono: true),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(Icons.unfold_more_rounded, size: 13, color: T.muted),
            ],
          ),
        ),
      ),
    );
  }
}

/// Full-screen-ish modal shell with the Stage look.
Future<R?> showStageDialog<R>(
  BuildContext context, {
  required WidgetBuilder builder,
  double width = 380,
  double height = 460,
}) {
  return showDialog<R>(
    context: context,
    barrierColor: const Color(0xCC000000),
    builder: (context) => Dialog(
      insetPadding: const EdgeInsets.all(24),
      child: SizedBox(
        width: width,
        height: height,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: builder(context),
        ),
      ),
    ),
  );
}
