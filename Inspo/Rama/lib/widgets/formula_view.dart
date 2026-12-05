import 'package:flutter/material.dart';
import 'package:flutter_math_fork/flutter_math.dart';

/// Shows a typed formula (e.g. `sqrt(2)/x*2*x^2`) as typeset math.
/// The stored text is not changed; only the display is converted to LaTeX.
class FormulaView extends StatelessWidget {
  final String formula;
  final TextStyle? style;

  const FormulaView({super.key, required this.formula, this.style});

  /// Converts plain-text math to LaTeX.
  static String toLatex(String input) {
    var s = input.trim();
    if (s.isEmpty) return '';

    // Function names become upright operators.
    s = s.replaceAllMapped(
      RegExp(r'\b(sin|cos|tan|asin|acos|atan|ln|log|exp)\('),
      (m) => '\\operatorname{${m[1]!}}(',
    );
    // sqrt(...) -> \sqrt{...}, abs(...) -> |...|, and so on.
    s = _replaceCall(s, 'sqrt', (arg) => '\\sqrt{$arg}');
    s = _replaceCall(s, 'abs', (arg) => '|$arg|');

    // a/b with simple operands -> \frac{a}{b}
    s = _replaceFractions(s);

    // x^n -> x^{n}
    s = s.replaceAllMapped(RegExp(r'\^(\w+|\{[^}]*\})'),
        (m) => '^{${m[1]!.replaceAll(RegExp(r'[{}]'), '')}}');

    // * -> \cdot, pi -> \pi
    s = s.replaceAll('*', r' \cdot ');
    s = s.replaceAll('×', r' \times ');
    s = s.replaceAll('÷', r' \div ');
    s = s.replaceAll('π', r'\pi ');
    return s;
  }

  /// Replaces name(arg) with the result of [build], handling nested parentheses.
  static String _replaceCall(
      String s, String name, String Function(String arg) build) {
    var out = s;
    int idx;
    while ((idx = out.indexOf('$name(')) != -1) {
      final start = idx + name.length;
      var depth = 0;
      var end = -1;
      for (var i = start; i < out.length; i++) {
        if (out[i] == '(') depth++;
        if (out[i] == ')') {
          depth--;
          if (depth == 0) {
            end = i;
            break;
          }
        }
      }
      if (end == -1) break;
      final arg = out.substring(start + 1, end);
      out = out.substring(0, idx) + build(arg) + out.substring(end + 1);
    }
    return out;
  }

  /// Turns "a/b" into \frac{a}{b} when a and b are simple (no spaces, no
  /// operators), which covers the common cases like "sqrt(2)/x".
  static String _replaceFractions(String s) {
    final operand = r'(\\sqrt\{[^{}]*\}|[A-Za-z0-9.]+(?:\^\{?[A-Za-z0-9]+\}?)?)';
    final re = RegExp(operand + r'/' + operand);
    return s.replaceAllMapped(
        re, (m) => '\\frac{${m[1]!}}{${m[2]!}}');
  }

  @override
  Widget build(BuildContext context) {
    final latex = toLatex(formula);
    if (latex.isEmpty) return const SizedBox.shrink();
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Math.tex(
        latex,
        textStyle: style ?? const TextStyle(fontSize: 22),
        onErrorFallback: (err) => Text(
          formula,
          style: style ?? const TextStyle(fontSize: 16),
        ),
      ),
    );
  }
}
