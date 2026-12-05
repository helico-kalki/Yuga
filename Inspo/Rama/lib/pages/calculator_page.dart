import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:math_expressions/math_expressions.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';

/// Scientific calculator page with classic operators, scientific functions,
/// parentheses, fractions, and Obsidian-inspired design.
class CalculatorPage extends StatefulWidget {
  const CalculatorPage({super.key});

  @override
  State<CalculatorPage> createState() => CalculatorPageState();
}

class CalculatorPageState extends State<CalculatorPage> {
  String _display = '0';
  String _expression = '';
  bool _shouldResetDisplay = false;
  bool _isDegree = true;
  bool _showScientific = false;
  final bool _showMore = false;

  void clearAll() {
    _onClear();
  }

  void _onDigit(String digit) {
    setState(() {
      if (_shouldResetDisplay) {
        _display = digit;
        _shouldResetDisplay = false;
      } else {
        _display = _display == '0' ? digit : _display + digit;
      }
    });
  }

  void _onDecimal() {
    setState(() {
      if (_shouldResetDisplay) {
        _display = '0.';
        _shouldResetDisplay = false;
      } else if (!_display.contains('.')) {
        _display += '.';
      }
    });
  }

  void _onOperator(String op) {
    setState(() {
      _expression += '$_display $op ';
      _shouldResetDisplay = true;
    });
  }

  void _onEquals() {
    setState(() {
      _expression += _display;
      try {
        final result = _evaluateExpression(_expression);
        final state = context.read<AppState>();
        String formatted;
        if (state.outputFormat == 'math') {
          formatted = _toMathFormat(result);
        } else if (state.roundDecimalPlaces != null) {
          formatted = result.toStringAsFixed(state.roundDecimalPlaces!);
        } else {
          formatted = result.toString();
        }
        if (state.decimalSeparator == 'comma') {
          formatted = formatted.replaceAll('.', ',');
        }
        state.addToHistory(_expression, formatted);
        _display = formatted;
        _expression = '';
        _shouldResetDisplay = true;
      } catch (e) {
        _display = 'Error';
        _expression = '';
        _shouldResetDisplay = true;
      }
    });
  }

  void _onOpenParen() {
    setState(() {
      if (_shouldResetDisplay) {
        _expression += '(';
        _display = '0';
        _shouldResetDisplay = false;
      } else {
        _expression += '(';
      }
    });
  }

  void _onCloseParen() {
    setState(() {
      _expression += '$_display)';
      _shouldResetDisplay = true;
    });
  }

  void _onClear() {
    setState(() {
      _display = '0';
      _expression = '';
      _shouldResetDisplay = false;
    });
  }

  void _onClearEntry() {
    setState(() {
      _display = '0';
      _shouldResetDisplay = false;
    });
  }

  void _onBackspace() {
    setState(() {
      if (_expression.isNotEmpty) {
        _expression = _expression.substring(0, _expression.length - 1);
      } else if (_display.length > 1) {
        _display = _display.substring(0, _display.length - 1);
      } else {
        _display = '0';
      }
    });
  }

  void _onFunction(String func) {
    setState(() {
      try {
        double value = double.parse(_display);
        double result;
        switch (func) {
          case 'sin':  result = math.sin(_toRadians(value)); break;
          case 'cos':  result = math.cos(_toRadians(value)); break;
          case 'tan':  result = math.tan(_toRadians(value)); break;
          case 'asin': result = _isDegree ? math.asin(value) * 180 / math.pi : math.asin(value); break;
          case 'acos': result = _isDegree ? math.acos(value) * 180 / math.pi : math.acos(value); break;
          case 'atan': result = _isDegree ? math.atan(value) * 180 / math.pi : math.atan(value); break;
          case 'ln':   result = math.log(value); break;
          case 'log':  result = math.log(value) / math.ln10; break;
          case 'sqrt': result = math.sqrt(value); break;
          case 'square': result = value * value; break;
          case 'fact': result = _factorial(value.toInt()).toDouble(); break;
          case 'recip': result = 1 / value; break;
          case 'abs':  result = value.abs(); break;
          case 'neg':  result = -value; break;
          case 'exp':  result = math.exp(value); break;
          case 'sinh': result = (math.exp(value) - math.exp(-value)) / 2; break;
          case 'cosh': result = (math.exp(value) + math.exp(-value)) / 2; break;
          case 'tanh': result = (math.exp(value) - math.exp(-value)) / (math.exp(value) + math.exp(-value)); break;
          case 'floor': result = value.floorToDouble(); break;
          case 'ceil':  result = value.ceilToDouble(); break;
          case 'cbrt': result = value >= 0 ? math.pow(value, 1.0 / 3.0).toDouble() : -math.pow(-value, 1.0 / 3.0).toDouble(); break;
          case 'log2': result = math.log(value) / math.ln2; break;
          case 'sec': result = 1 / math.cos(_toRadians(value)); break;
          case 'csc': result = 1 / math.sin(_toRadians(value)); break;
          case 'cot': result = 1 / math.tan(_toRadians(value)); break;
          case 'exp10': result = math.pow(10, value).toDouble(); break;
          case 'asinh': result = math.log(value + math.sqrt(value * value + 1)); break;
          case 'acosh': result = math.log(value + math.sqrt(value * value - 1)); break;
          case 'atanh': result = 0.5 * math.log((1 + value) / (1 - value)); break;
          default: return;
        }
        _display = context.read<AppState>().formatNumber(result);
        _shouldResetDisplay = true;
      } catch (e) {
        _display = 'Error';
        _shouldResetDisplay = true;
      }
    });
  }

  void _onConstant(String constant) {
    setState(() {
      switch (constant) {
        case 'pi': _display = math.pi.toString(); break;
        case 'e':  _display = math.e.toString(); break;
        case 'ans': _handleAns(); return;
      }
      _shouldResetDisplay = true;
    });
  }

  void _handleAns() {
    final state = context.read<AppState>();
    if (state.history.isNotEmpty) {
      final last = state.history.last;
      final parts = last.split(' = ');
      if (parts.length == 2) {
        setState(() {
          _display = parts[1].replaceAll(',', '.');
          _shouldResetDisplay = true;
        });
      }
    }
  }

  void _onPower() {
    setState(() {
      _expression += '$_display^';
      _shouldResetDisplay = true;
    });
  }

  void _onPercent() {
    setState(() {
      try {
        _display = (double.parse(_display) / 100).toString();
      } catch (_) {}
    });
  }

  void _onFraction() {
    setState(() {
      _expression += '$_display/';
      _shouldResetDisplay = true;
    });
  }

  double _toRadians(double value) => _isDegree ? value * math.pi / 180 : value;

  /// Evaluate using math_expressions package with degree mode support.
  double _evaluateExpression(String expr) {
    // Replace display operators
    expr = expr.replaceAll('×', '*').replaceAll('÷', '/').replaceAll('^', '^');

    // Handle implicit multiplication: 2π → 2*π, 2( → 2*(, )2 → )*2, π2 → π*2
    expr = _fixImplicitMultiplication(expr);

    // Pre-process trig functions for degree mode
    if (_isDegree) {
      expr = _convertTrigForDegrees(expr);
    }

    final parser = Parser();
    final exp = parser.parse(expr);
    final cm = ContextModel();
    cm.bindVariableName('pi', Number(math.pi));
    cm.bindVariableName('e', Number(math.e));
    return exp.evaluate(EvaluationType.REAL, cm);
  }

  /// Fix implicit multiplication like 2π, 2(, )2, π2
  String _fixImplicitMultiplication(String expr) {
    // Number or ) followed by letter or (
    String result = '';
    for (int i = 0; i < expr.length; i++) {
      result += expr[i];
      if (i < expr.length - 1) {
        final curr = expr[i];
        final next = expr[i + 1];
        // digit/letter followed by ( → insert *
        if ((_isDigitOrLetter(curr) || curr == ')' || curr == '.') && next == '(') {
          result += '*';
        }
        // digit followed by letter (pi, e) → insert *
        else if (_isDigit(curr) && _isLetter(next) && next != '.') {
          result += '*';
        }
        // ) followed by digit → insert *
        else if (curr == ')' && _isDigit(next)) {
          result += '*';
        }
        // letter followed by digit → insert *
        else if (_isLetter(curr) && _isDigit(next)) {
          result += '*';
        }
      }
    }
    return result;
  }

  bool _isDigitOrLetter(String c) => c.length == 1 && (c.codeUnitAt(0) >= 48 && c.codeUnitAt(0) <= 57 || (c.codeUnitAt(0) >= 65 && c.codeUnitAt(0) <= 90) || (c.codeUnitAt(0) >= 97 && c.codeUnitAt(0) <= 122));
  bool _isDigit(String c) => c.length == 1 && c.codeUnitAt(0) >= 48 && c.codeUnitAt(0) <= 57;
  bool _isLetter(String c) => c.length == 1 && ((c.codeUnitAt(0) >= 65 && c.codeUnitAt(0) <= 90) || (c.codeUnitAt(0) >= 97 && c.codeUnitAt(0) <= 122));

  /// Convert trig functions for degree mode: sin(x) → sin(x*pi/180)
  String _convertTrigForDegrees(String expr) {
    final trigFuncs = ['sin', 'cos', 'tan'];
    String result = expr;
    for (final func in trigFuncs) {
      result = _convertFuncArgs(result, func);
    }
    return result;
  }

  /// Find all occurrences of func(...) and convert the argument
  String _convertFuncArgs(String expr, String funcName) {
    String result = '';
    int i = 0;
    while (i < expr.length) {
      // Check if this is the function name
      if (expr.substring(i).startsWith(funcName) &&
          (i + funcName.length >= expr.length || expr[i + funcName.length] == '(')) {
        result += funcName;
        i += funcName.length;
        // Parse the parenthesized argument
        if (i < expr.length && expr[i] == '(') {
          result += '(';
          i++;
          int depth = 1;
          int start = i;
          while (i < expr.length && depth > 0) {
            if (expr[i] == '(') depth++;
            if (expr[i] == ')') depth--;
            if (depth > 0) i++;
          }
          final arg = expr.substring(start, i);
          result += '$arg*pi/180)';
          i++; // skip the closing )
        }
      } else {
        result += expr[i];
        i++;
      }
    }
    return result;
  }

  /// Convert a double to a math-notation string (fraction or radical)
  String _toMathFormat(double value) {
    if (value == value.roundToDouble()) {
      return value.toInt().toString();
    }

    // Try to represent as fraction
    final frac = _toFraction(value);
    if (frac != null) return frac;

    // Check for common multiples of pi, sqrt, e
    final piDiv = value / math.pi;
    if ((piDiv - piDiv.round()).abs() < 1e-10 && piDiv.round() != 0) {
      return piDiv.round() == 1 ? 'π' : '${piDiv.round()}π';
    }

    return context.read<AppState>().formatNumber(value);
  }

  /// Try to convert to fraction string like "1/2"
  String? _toFraction(double value, {int maxDenom = 1000}) {
    if (value == 0) return '0';
    final isNeg = value < 0;
    value = value.abs();

    int bestNum = 0, bestDen = 1;
    double bestErr = value;
    for (int den = 1; den <= maxDenom; den++) {
      int num = (value * den).round();
      double err = (value - num / den).abs();
      if (err < bestErr) {
        bestErr = err;
        bestNum = num;
        bestDen = den;
        if (err < 1e-10) break;
      }
    }

    final frac = '${isNeg ? '-' : ''}$bestNum/$bestDen';
    // Only show as fraction if it's reasonably accurate
    if (bestErr < 1e-8) return frac;
    if (bestDen <= 16 && bestErr < 0.01) return frac;
    return null;
  }

  double _factorial(int n) {
    if (n < 0) return double.nan;
    if (n <= 1) return 1;
    double result = 1;
    for (int i = 2; i <= n; i++) {
      result *= i;
    }
    return result;
  }

  void _copyToClipboard() {
    Clipboard.setData(ClipboardData(text: _display));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Copied'), duration: Duration(seconds: 1)),
    );
  }

  void _pasteFromClipboard() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    if (data?.text != null) {
      final text = data!.text!.trim();
      if (double.tryParse(text.replaceAll(',', '.')) != null) {
        setState(() {
          _display = text.replaceAll(',', '.');
          _shouldResetDisplay = true;
        });
      }
    }
  }

  void _showMoreOperators() {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        final moreFuncs = [
          ['sinh', 'Hyperbolic sine'],
          ['cosh', 'Hyperbolic cosine'],
          ['tanh', 'Hyperbolic tangent'],
          ['floor', 'Floor (⌊x⌋)'],
          ['ceil', 'Ceil (⌈x⌉)'],
          ['cbrt', 'Cube root (∛)'],
          ['log2', 'Log base 2'],
          ['sec', 'Secant'],
          ['csc', 'Cosecant'],
          ['cot', 'Cotangent'],
          ['exp10', '10 to the x'],
          ['asinh', 'Inverse hyperbolic sine'],
          ['acosh', 'Inverse hyperbolic cosine'],
          ['atanh', 'Inverse hyperbolic tangent'],
        ];
        return Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('More Operators',
                  style: GoogleFonts.spaceGrotesk(
                      fontSize: 16, fontWeight: FontWeight.w600)),
              const SizedBox(height: 12),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: moreFuncs.map((f) {
                  return GestureDetector(
                    onTap: () {
                      Navigator.pop(ctx);
                      _onFunction(f[0]);
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: AppTheme.surface(context),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                            color: AppTheme.border(context), width: 0.5),
                      ),
                      child: Column(
                        children: [
                          Text(f[0],
                              style: GoogleFonts.spaceGrotesk(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: AppTheme.calculatorColor)),
                          Text(f[1],
                              style: const TextStyle(
                                  fontSize: 10,
                                  color: AppTheme.textHint)),
                        ],
                      ),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 16),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.calculatorColor;
    final textColor = AppTheme.textPri(context);

    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        children: [
          // Display
          Expanded(
            flex: 2,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.surface(context),
                borderRadius: BorderRadius.circular(12),
                border:
                    Border.all(color: AppTheme.border(context), width: 0.5),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  if (_expression.isNotEmpty)
                    Text(
                      _expression,
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 14,
                        color: AppTheme.textHin(context),
                      ),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                  const Spacer(),
                  Text(
                    _display,
                    style: GoogleFonts.spaceGrotesk(
                      fontSize: _display.length > 12 ? 24 : 36,
                      fontWeight: FontWeight.w700,
                      color: textColor,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          // Mode toggles and action buttons
          Row(
            children: [
              _modeChip(
                _isDegree ? 'DEG' : 'RAD',
                () => setState(() => _isDegree = !_isDegree),
                color,
              ),
              const SizedBox(width: 6),
              _modeChip(
                'SCI',
                () => setState(() => _showScientific = !_showScientific),
                _showScientific ? color : AppTheme.textHin(context),
              ),
              const SizedBox(width: 6),
              _modeChip(
                'MORE',
                _showMoreOperators,
                _showMore ? color : AppTheme.textHin(context),
              ),
              const Spacer(),
              _actionButton(
                  Icons.copy_rounded, 'Copy', _copyToClipboard, color),
              const SizedBox(width: 4),
              _actionButton(
                  Icons.paste_rounded, 'Paste', _pasteFromClipboard, color),
            ],
          ),
          const SizedBox(height: 8),
          // Keypad
          Expanded(
            flex: 5,
            child: Row(
              children: [
                // Main keypad
                Expanded(
                  flex: 3,
                  child: _fitGrid(
                    columns: 4,
                    rows: 5,
                    children: [
                      _key('CE', _onClearEntry, isAction: true),
                      _key('C', _onClear, isAction: true),
                      _key('⌫', _onBackspace, isAction: true),
                      _key('÷', () => _onOperator('÷'),
                          isOperator: true, color: color),
                      _key('7', () => _onDigit('7')),
                      _key('8', () => _onDigit('8')),
                      _key('9', () => _onDigit('9')),
                      _key('×', () => _onOperator('×'),
                          isOperator: true, color: color),
                      _key('4', () => _onDigit('4')),
                      _key('5', () => _onDigit('5')),
                      _key('6', () => _onDigit('6')),
                      _key('-', () => _onOperator('-'),
                          isOperator: true, color: color),
                      _key('1', () => _onDigit('1')),
                      _key('2', () => _onDigit('2')),
                      _key('3', () => _onDigit('3')),
                      _key('+', () => _onOperator('+'),
                          isOperator: true, color: color),
                      _key('±', () => _onFunction('neg'), isAction: true),
                      _key('0', () => _onDigit('0')),
                      _key('.', _onDecimal),
                      _key('=', _onEquals, isEquals: true, color: color),
                    ],
                  ),
                ),
                // Scientific panel
                if (_showScientific) ...[
                  const SizedBox(width: 4),
                  Expanded(
                    flex: 2,
                    child: _fitGrid(
                      columns: 3,
                      rows: 7,
                      children: [
                        _sciKey('x²', () => _onFunction('square')),
                        _sciKey('xⁿ', _onPower),
                        _sciKey('√', () => _onFunction('sqrt')),
                        _sciKey('sin', () => _onFunction('sin')),
                        _sciKey('cos', () => _onFunction('cos')),
                        _sciKey('tan', () => _onFunction('tan')),
                        _sciKey('sin⁻¹', () => _onFunction('asin')),
                        _sciKey('cos⁻¹', () => _onFunction('acos')),
                        _sciKey('tan⁻¹', () => _onFunction('atan')),
                        _sciKey('ln', () => _onFunction('ln')),
                        _sciKey('log', () => _onFunction('log')),
                        _sciKey('eˣ', () => _onFunction('exp')),
                        _sciKey('(', _onOpenParen),
                        _sciKey(')', _onCloseParen),
                        _sciKey('x!', () => _onFunction('fact')),
                        _sciKey('1/x', () => _onFunction('recip')),
                        _sciKey('|x|', () => _onFunction('abs')),
                        _sciKey('%', _onPercent),
                        _sciKey('π', () => _onConstant('pi')),
                        _sciKey('e', () => _onConstant('e')),
                        _sciKey('a/b', _onFraction),
                        _sciKey('Ans', _handleAns),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Lays out buttons in a fixed number of columns and rows that always fit
  /// the available space, so keys shrink instead of being cut off.
  Widget _fitGrid({
    required int columns,
    required int rows,
    required List<Widget> children,
  }) {
    return LayoutBuilder(
      builder: (context, constraints) {
        const gap = 4.0;
        final cellW = (constraints.maxWidth - gap * (columns - 1)) / columns;
        final cellH = (constraints.maxHeight - gap * (rows - 1)) / rows;
        return Column(
          children: List.generate(rows, (r) {
            return Padding(
              padding: EdgeInsets.only(bottom: r < rows - 1 ? gap : 0),
              child: Row(
                children: List.generate(columns, (c) {
                  final index = r * columns + c;
                  return Padding(
                    padding: EdgeInsets.only(right: c < columns - 1 ? gap : 0),
                    child: SizedBox(
                      width: cellW,
                      height: cellH,
                      child: index < children.length
                          ? children[index]
                          : const SizedBox.shrink(),
                    ),
                  );
                }),
              ),
            );
          }),
        );
      },
    );
  }

  Widget _key(String label, VoidCallback onTap,
      {bool isAction = false,
      bool isOperator = false,
      bool isEquals = false,
      Color? color}) {
    Color bgColor;
    Color fgColor;

    if (isEquals) {
      bgColor = (color ?? AppTheme.calculatorColor);
      fgColor = Colors.white;
    } else if (isOperator) {
      bgColor = (color ?? AppTheme.calculatorColor).withAlpha(30);
      fgColor = (color ?? AppTheme.calculatorColor);
    } else if (isAction) {
      bgColor = AppTheme.surface(context);
      fgColor = AppTheme.textPrimary;
    } else {
      bgColor = AppTheme.surface(context);
      fgColor = AppTheme.textPri(context);
    }

    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
        ),
        child: Center(
          child: Text(
            label,
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: label.length > 2 ? 11 : 16,
              fontWeight: FontWeight.w600,
              color: fgColor,
            ),
          ),
        ),
      ),
    );
  }

  Widget _sciKey(String label, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: AppTheme.surface(context),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
        ),
        child: Center(
          child: Text(
            label,
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: label.length > 2 ? 10 : 13,
              fontWeight: FontWeight.w500,
              color: AppTheme.textSec(context),
            ),
          ),
        ),
      ),
    );
  }

  Widget _modeChip(String label, VoidCallback onTap, Color color) {
    final isActive =
        (label == 'DEG' && _isDegree) || (label == 'RAD' && !_isDegree) ||
            (label == 'SCI' && _showScientific);
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: isActive ? color.withAlpha(25) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(
            color:
                isActive ? color.withAlpha(120) : AppTheme.border(context),
            width: 0.5,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontFamily: 'SpaceGrotesk',
            fontSize: 11,
            fontWeight: FontWeight.w600,
            color: isActive ? color : AppTheme.textHin(context),
          ),
        ),
      ),
    );
  }

  Widget _actionButton(
      IconData icon, String tooltip, VoidCallback onTap, Color color) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: AppTheme.surface(context),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
        ),
        child: Icon(icon, size: 16, color: AppTheme.textSec(context)),
      ),
    );
  }
}
