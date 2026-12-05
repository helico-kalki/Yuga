import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';

/// GeoGebra-style on-screen keyboard for typing math into a controller.
/// Keys insert text at the caret of [controller]; the "⌫" key deletes it.
class MathKeyboard extends StatelessWidget {
  final TextEditingController controller;
  final VoidCallback? onSubmit;

  const MathKeyboard({super.key, required this.controller, this.onSubmit});

  void _insert(String text) {
    final sel = controller.selection;
    final value = controller.text;
    final start = sel.isValid ? sel.start : value.length;
    final end = sel.isValid ? sel.end : value.length;
    final newText = value.replaceRange(start, end, text);
    controller.value = TextEditingValue(
      text: newText,
      selection: TextSelection.collapsed(offset: start + text.length),
    );
  }

  void _backspace() {
    final sel = controller.selection;
    final value = controller.text;
    if (value.isEmpty) return;
    if (sel.isValid && !sel.isCollapsed) {
      _insert('');
      return;
    }
    final pos = sel.isValid ? sel.start : value.length;
    if (pos == 0) return;
    controller.value = TextEditingValue(
      text: value.replaceRange(pos - 1, pos, ''),
      selection: TextSelection.collapsed(offset: pos - 1),
    );
  }

  void _moveCaret(int delta) {
    final value = controller.text;
    final pos = controller.selection.isValid
        ? controller.selection.start
        : value.length;
    final next = (pos + delta).clamp(0, value.length);
    controller.selection = TextSelection.collapsed(offset: next);
  }

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.equationColor;
    return Container(
      padding: const EdgeInsets.fromLTRB(8, 6, 8, 8),
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(
            top: BorderSide(color: AppTheme.border(context), width: 0.5)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              _tab(context, '123', true, color),
              _tab(context, 'f(x)', false, color),
              _tab(context, 'ABC', false, color),
              _tab(context, '#&¬', false, color),
              const Spacer(),
              Icon(Icons.more_horiz_rounded,
                  size: 18, color: AppTheme.textHin(context)),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                flex: 4,
                child: Column(
                  children: [
                    _row(context, ['x', 'y', 'π', 'e']),
                    _row(context, ['x²', 'xⁿ', '√', '|x|']),
                    _row(context, ['<', '>', '□/□', '□□']),
                    _row(context, ['ans', ',', '(', ')']),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                flex: 5,
                child: Column(
                  children: [
                    _row(context, ['7', '8', '9', '×', '÷']),
                    _row(context, ['4', '5', '6', '+', '−']),
                    _row(context, ['1', '2', '3', '=', '⌫']),
                    _row(context, ['0', '.', '←', '→', '↵']),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _tab(BuildContext context, String label, bool active, Color color) {
    return Container(
      margin: const EdgeInsets.only(right: 6),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: active ? color.withAlpha(40) : Colors.transparent,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        label,
        style: GoogleFonts.spaceGrotesk(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: active ? color : AppTheme.textHin(context),
        ),
      ),
    );
  }

  Widget _row(BuildContext context, List<String> keys) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: SizedBox(
        height: 34,
        child: Row(
          children: keys
              .map((k) => Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 2),
                      child: _key(context, k),
                    ),
                  ))
              .toList(),
        ),
      ),
    );
  }

  Widget _key(BuildContext context, String label) {
    final isAction = label == '⌫' || label == '←' || label == '→' || label == '↵';
    final isSubmit = label == '↵';
    final bg = isSubmit
        ? AppTheme.equationColor.withAlpha(200)
        : isAction
            ? AppTheme.surface(context)
            : AppTheme.surface(context);
    final fg = isSubmit ? Colors.white : AppTheme.textPri(context);

    return GestureDetector(
      onTap: () {
        switch (label) {
          case '⌫':
            _backspace();
          case '←':
            _moveCaret(-1);
          case '→':
            _moveCaret(1);
          case '↵':
            onSubmit?.call();
          case 'ans':
            _insert('ans');
          case 'x²':
            _insert('^2');
          case 'xⁿ':
            _insert('^');
          case '√':
            _insert('sqrt(');
          case '|x|':
            _insert('abs(');
          case '□/□':
            _insert('/');
          case '□□':
            _insert('^');
          case '−':
            _insert('-');
          default:
            _insert(label);
        }
      },
      child: Container(
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontFamily: 'Inter',
            fontSize: label.length > 2 ? 11 : 15,
            fontWeight: FontWeight.w500,
            color: fg,
          ),
        ),
      ),
    );
  }
}
