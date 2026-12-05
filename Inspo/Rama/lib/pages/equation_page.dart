import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../widgets/math_keyboard.dart';
import '../widgets/formula_view.dart';
import 'package:math_expressions/math_expressions.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';

/// Equation solver page with function input, variable listing, and value table.
class EquationPage extends StatefulWidget {
  const EquationPage({super.key});

  @override
  State<EquationPage> createState() => EquationPageState();
}

class EquationPageState extends State<EquationPage> {
  final _equationCtrl = TextEditingController();
  String _result = '';
  bool _showTable = false;
  double _tableStart = -5;
  double _tableEnd = 5;
  double _tableStep = 1;
  List<Map<String, String>> _tableRows = [];

  // Track stored variables for reuse in UI
  Map<String, double> _variables = {};

  void clear() {
    setState(() {
      _equationCtrl.clear();
      _result = '';
      _tableRows = [];
      _variables = {};
    });
  }

  void _solve() {
    final eq = _equationCtrl.text.trim();
    if (eq.isEmpty) return;

    setState(() {
      try {
        _result = _solveEquation(eq);
        _variables = _extractVariables(eq);
        if (_showTable) _generateTable(eq);
      } catch (e) {
        _result = 'Error: ${e.toString()}';
        _variables = {};
      }
    });
  }

  String _solveEquation(String eq) {
    final parts = eq.split('=');
    if (parts.length != 2) return 'Use format: expression = expression';

    final left = parts[0].trim();
    final right = parts[1].trim();

    // Detect cubic
    if (left.contains('x^3') || left.contains('x³')) {
      return _solveCubic(left, right);
    }
    // Detect quadratic
    if (left.contains('x^2') || left.contains('x²')) {
      return _solveQuadratic(left, right);
    }
    // Detect system of equations (multiple lines)
    if (eq.contains('\n') || eq.contains(';')) {
      return _solveSystem(eq);
    }

    return _solveLinear(left, right);
  }

  String _solveLinear(String left, String right) {
    double a = 1, b = 0;
    double c = double.tryParse(right) ?? 0;
    final l = left.replaceAll(' ', '');
    if (l.contains('x')) {
      final xParts = l.split('x');
      if (xParts[0].isNotEmpty && xParts[0] != '+' && xParts[0] != '-') {
        a = double.tryParse(xParts[0]) ?? 1;
      } else if (xParts[0] == '-') {
        a = -1;
      }
      if (xParts.length > 1 && xParts[1].isNotEmpty) {
        b = double.tryParse(xParts[1]) ?? 0;
      }
    } else {
      b = double.tryParse(l) ?? 0;
    }
    if (a == 0) return 'Not a linear equation (a=0)';
    return 'x = ${context.read<AppState>().formatNumber((c - b) / a)}';
  }

  String _solveQuadratic(String left, String right) {
    final r = double.tryParse(right.replaceAll(' ', '')) ?? 0;
    final l = left.replaceAll(' ', '').replaceAll('²', '^2');
    double a = 1, b = 0;
    double cVal = -r;
    if (l.contains('x^2')) {
      final aPart = l.split('x^2')[0];
      if (aPart.isNotEmpty && aPart != '+') a = double.tryParse(aPart) ?? (aPart == '-' ? -1 : 1);
    }
    final afterX2 = l.split('x^2').length > 1 ? l.split('x^2')[1] : '';
    if (afterX2.contains('x')) {
      final bPart = afterX2.split('x')[0];
      if (bPart.isNotEmpty && bPart != '+') b = double.tryParse(bPart) ?? (bPart == '-' ? -1 : 1);
    }
    final afterX = afterX2.contains('x') ? (afterX2.split('x').length > 1 ? afterX2.split('x')[1] : '') : afterX2;
    if (afterX.isNotEmpty) cVal += double.tryParse(afterX) ?? 0;
    final d = b * b - 4 * a * cVal;
    if (d < 0) return 'No real solutions';
    if (d == 0) return 'x = ${context.read<AppState>().formatNumber(-b / (2 * a))} (double root)';
    final s = math.sqrt(d);
    return 'x₁ = ${context.read<AppState>().formatNumber((-b + s) / (2 * a))}\nx₂ = ${context.read<AppState>().formatNumber((-b - s) / (2 * a))}';
  }

  /// Solve cubic equation ax³ + bx² + cx + d = e
  String _solveCubic(String left, String right) {
    final r = double.tryParse(right.replaceAll(' ', '')) ?? 0;
    final l = left.replaceAll(' ', '').replaceAll('³', '^3').replaceAll('²', '^2');
    double a = 1, b = 0, c = 0;
    double d = -r;
    if (l.contains('x^3')) {
      final aPart = l.split('x^3')[0];
      if (aPart.isNotEmpty && aPart != '+') a = double.tryParse(aPart) ?? (aPart == '-' ? -1 : 1);
    }
    final afterX3 = l.split('x^3').length > 1 ? l.split('x^3')[1] : '';
    if (afterX3.contains('x^2')) {
      final bPart = afterX3.split('x^2')[0];
      if (bPart.isNotEmpty && bPart != '+') b = double.tryParse(bPart) ?? (bPart == '-' ? -1 : 1);
    }
    final afterX2 = afterX3.contains('x^2') ? (afterX3.split('x^2').length > 1 ? afterX3.split('x^2')[1] : '') : afterX3;
    if (afterX2.contains('x')) {
      final cParts = afterX2.split('x');
      if (cParts[0].isNotEmpty && cParts[0] != '+') c = double.tryParse(cParts[0]) ?? (cParts[0] == '-' ? -1 : 1);
      if (cParts.length > 1 && cParts[1].isNotEmpty) d += double.tryParse(cParts[1]) ?? 0;
    } else {
      d += double.tryParse(afterX2) ?? 0;
    }
    // Use Newton's method to find one real root, then deflate to quadratic
    double x1 = _newtonRaphson(a, b, c, d);
    // Deflate: divide by (x - x1)
    double a2 = a;
    double b2 = b + a2 * x1;
    double c2 = c + b2 * x1;
    final disc = b2 * b2 - 4 * a2 * c2;
    String result = 'x₁ = ${context.read<AppState>().formatNumber(x1)}';
    if (disc >= 0) {
      final s = math.sqrt(disc);
      result += '\nx₂ = ${context.read<AppState>().formatNumber((-b2 + s) / (2 * a2))}';
      if (disc > 1e-10) result += '\nx₃ = ${context.read<AppState>().formatNumber((-b2 - s) / (2 * a2))}';
    }
    return result;
  }

  double _newtonRaphson(double a, double b, double c, double d) {
    double x = 0;
    for (int i = 0; i < 50; i++) {
      final fx = a * x * x * x + b * x * x + c * x + d;
      final fpx = 3 * a * x * x + 2 * b * x + c;
      if (fpx.abs() < 1e-12) { x += 1; continue; }
      final dx = fx / fpx;
      x -= dx;
      if (dx.abs() < 1e-12) break;
    }
    return x;
  }

  /// Solve system of 2 linear equations: ax+by=c; dx+ey=f
  String _solveSystem(String eq) {
    final lines = eq.split(RegExp(r'[\n;]')).where((s) => s.trim().isNotEmpty).toList();
    if (lines.length < 2) return 'Need at least 2 equations (separate with ; or newline)';
    // Try 2x2 linear system
    try {
      final e1 = lines[0].trim();
      final e2 = lines[1].trim();
      final vars1 = _parseLinear2Var(e1);
      final vars2 = _parseLinear2Var(e2);
      final a1 = vars1['x'] ?? 0, b1 = vars1['y'] ?? 0, c1 = vars1['c'] ?? 0;
      final a2 = vars2['x'] ?? 0, b2 = vars2['y'] ?? 0, c2 = vars2['c'] ?? 0;
      final det = a1 * b2 - a2 * b1;
      if (det.abs() < 1e-10) return 'No unique solution (determinant = 0)';
      final x = (c1 * b2 - c2 * b1) / det;
      final y = (a1 * c2 - a2 * c1) / det;
      return 'x = ${context.read<AppState>().formatNumber(x)}\ny = ${context.read<AppState>().formatNumber(y)}';
    } catch (e) {
      return 'Could not parse system: ${e.toString()}';
    }
  }

  Map<String, double> _parseLinear2Var(String eq) {
    final parts = eq.split('=');
    if (parts.length != 2) return {};
    final left = parts[0].replaceAll(' ', '');
    final right = double.tryParse(parts[1]) ?? 0;
    final vars = <String, double>{'c': right};
    // Parse coefficients of x and y
    final regex = RegExp(r'([+-]?\d*\.?\d*)([xy])');
    for (final match in regex.allMatches(left)) {
      String coeff = match.group(1)!;
      final varName = match.group(2)!;
      if (coeff.isEmpty || coeff == '+') coeff = '1';
      if (coeff == '-') coeff = '-1';
      vars[varName] = double.tryParse(coeff) ?? 1;
    }
    // Constant term
    final withoutVars = left.replaceAll(regex, '');
    if (withoutVars.isNotEmpty) {
      final constVal = double.tryParse(withoutVars) ?? 0;
      vars['c'] = (vars['c'] ?? right) - constVal;
    }
    // If no y term, default to 0
    vars.putIfAbsent('x', () => 0);
    vars.putIfAbsent('y', () => 0);
    return vars;
  }

  void _generateTable(String eq) {
    final parts = eq.split('=');
    if (parts.length != 2) return;

    final leftExpr = parts[0].trim();
    _tableRows = [];
    for (double x = _tableStart; x <= _tableEnd; x += _tableStep) {
      final y = _evaluateAt(leftExpr, x);
      _tableRows.add({
        'x': context.read<AppState>().formatNumber(x),
        'y': context.read<AppState>().formatNumber(y),
      });
    }
  }

  double _evaluateAt(String expr, double x) {
    try {
      String evalExpr = expr.replaceAll(' ', '');
      evalExpr = evalExpr.replaceAll('x', '($x)');
      evalExpr = evalExpr.replaceAll('²', '^2').replaceAll('³', '^3');
      final parser = Parser();
      final exp = parser.parse(evalExpr);
      final cm = ContextModel();
      cm.bindVariableName('pi', Number(math.pi));
      cm.bindVariableName('e', Number(math.e));
      return exp.evaluate(EvaluationType.REAL, cm);
    } catch (_) {
      return 0;
    }
  }

  Map<String, double> _extractVariables(String eq) {
    final vars = <String, double>{};
    // Extract coefficients as variable info
    final parts = eq.split('=');
    if (parts.length != 2) return vars;

    final left = parts[0].trim();
    final right = parts[1].trim();

    if (left.contains('x^2') || left.contains('x²')) {
      // Quadratic
      final l = left.replaceAll(' ', '').replaceAll('²', '^2');
      double a = 1, b = 0;
      double cVal = -(double.tryParse(right.replaceAll(' ', '')) ?? 0);

      if (l.contains('x^2')) {
        final aPart = l.split('x^2')[0];
        if (aPart.isNotEmpty && aPart != '+') {
          a = double.tryParse(aPart) ?? (aPart == '-' ? -1 : 1);
        }
      }
      final afterX2 = l.split('x^2').length > 1 ? l.split('x^2')[1] : '';
      if (afterX2.contains('x')) {
        final bPart = afterX2.split('x')[0];
        if (bPart.isNotEmpty && bPart != '+') {
          b = double.tryParse(bPart) ?? (bPart == '-' ? -1 : 1);
        }
      }
      final afterX = afterX2.contains('x') ? afterX2.split('x').length > 1 ? afterX2.split('x')[1] : '' : afterX2;
      if (afterX.isNotEmpty) cVal += double.tryParse(afterX) ?? 0;

      vars['a'] = a;
      vars['b'] = b;
      vars['c'] = cVal;
      vars['discriminant'] = b * b - 4 * a * cVal;
    } else if (left.contains('x')) {
      // Linear
      final l = left.replaceAll(' ', '');
      double a = 1, b = 0;
      final c = double.tryParse(right.replaceAll(' ', '')) ?? 0;

      if (l.contains('x')) {
        final xParts = l.split('x');
        if (xParts[0].isNotEmpty && xParts[0] != '+' && xParts[0] != '-') {
          a = double.tryParse(xParts[0]) ?? 1;
        } else if (xParts[0] == '-') {
          a = -1;
        }
        if (xParts.length > 1 && xParts[1].isNotEmpty) {
          b = double.tryParse(xParts[1]) ?? 0;
        }
      } else {
        b = double.tryParse(l) ?? 0;
      }

      vars['a'] = a;
      vars['b'] = b;
      vars['c'] = c;
      if (a != 0) vars['x'] = (c - b) / a;
    }

    return vars;
  }

  @override
  void dispose() {
    _equationCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.equationColor;

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Title
          Text('Equation Solver',
              style: GoogleFonts.spaceGrotesk(fontSize: 22, fontWeight: FontWeight.w700, color: color)),
          const SizedBox(height: 16),
          // Input field
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _equationCtrl,
                  readOnly: true,
                  showCursor: true,
                  decoration: InputDecoration(
                    hintText: 'e.g. 2x+3=7 ; x^2+2x-3=0 ; 2x+3y=6; 2x-y=4',
                    hintStyle: TextStyle(color: AppTheme.textHin(context), fontSize: 14),
                    prefixIcon: Icon(Icons.functions_rounded, color: color, size: 20),
                  ),
                  style: TextStyle(fontFamily: 'Inter', fontSize: 16, color: AppTheme.textPri(context)),
                  onSubmitted: (_) => _solve(),
                ),
              ),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: _solve,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                  decoration: BoxDecoration(color: color.withAlpha(200), borderRadius: BorderRadius.circular(8)),
                  child: Text('Solve', style: GoogleFonts.spaceGrotesk(fontSize: 14, fontWeight: FontWeight.w600, color: Colors.white)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          ValueListenableBuilder<TextEditingValue>(
            valueListenable: _equationCtrl,
            builder: (_, value, __) => value.text.isEmpty
                ? const SizedBox.shrink()
                : Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: FormulaView(formula: value.text),
                  ),
          ),
          MathKeyboard(
            controller: _equationCtrl,
            onSubmit: _solve,
          ),
          const SizedBox(height: 16),
          // Result
          if (_result.isNotEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.surface(context),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: color.withAlpha(60), width: 0.5),
              ),
              child: Text(_result,
                  style: GoogleFonts.spaceGrotesk(fontSize: 18, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
            ),
          // Variable listing
          if (_variables.isNotEmpty) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppTheme.surface(context),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppTheme.border(context), width: 0.5),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Variables', style: GoogleFonts.spaceGrotesk(fontSize: 13, fontWeight: FontWeight.w600, color: color)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8, runSpacing: 4,
                    children: _variables.entries.where((e) => e.key != 'discriminant').map((e) {
                      return Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: color.withAlpha(15),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: color.withAlpha(60), width: 0.5),
                        ),
                        child: Text('${e.key} = ${context.read<AppState>().formatNumber(e.value)}',
                            style: TextStyle(fontFamily: 'SpaceGrotesk', fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
                      );
                    }).toList(),
                  ),
                  if (_variables.containsKey('discriminant')) ...[
                    const SizedBox(height: 6),
                    Text(
                      'Δ = ${context.read<AppState>().formatNumber(_variables['discriminant']!)}${_variables['discriminant']! < 0 ? ' (no real solutions)' : ''}',
                      style: TextStyle(fontFamily: 'Inter', fontSize: 12, color: AppTheme.textSec(context)),
                    ),
                  ],
                ],
              ),
            ),
          ],
          const SizedBox(height: 16),
          // Value table button (hidden behind button as per instructions)
          GestureDetector(
            onTap: () {
              setState(() {
                _showTable = !_showTable;
                if (_showTable && _equationCtrl.text.isNotEmpty) _solve();
              });
            },
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: _showTable ? color.withAlpha(20) : AppTheme.surface(context),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: _showTable ? color.withAlpha(100) : AppTheme.border(context), width: 0.5),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(_showTable ? Icons.table_rows_rounded : Icons.table_rows_outlined, size: 18, color: _showTable ? color : AppTheme.textSec(context)),
                  const SizedBox(width: 8),
                  Text('Value Table',
                      style: TextStyle(fontFamily: 'SpaceGrotesk', fontSize: 13, fontWeight: FontWeight.w600, color: _showTable ? color : AppTheme.textSec(context))),
                  const Spacer(),
                  Icon(_showTable ? Icons.visibility_off_rounded : Icons.visibility_rounded, size: 16, color: AppTheme.textHin(context)),
                ],
              ),
            ),
          ),
          // Table controls
          if (_showTable) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                _tableField('Start', _tableStart, (v) {
                  _tableStart = double.tryParse(v) ?? _tableStart;
                  if (_equationCtrl.text.isNotEmpty) _solve();
                }),
                const SizedBox(width: 8),
                _tableField('End', _tableEnd, (v) {
                  _tableEnd = double.tryParse(v) ?? _tableEnd;
                  if (_equationCtrl.text.isNotEmpty) _solve();
                }),
                const SizedBox(width: 8),
                _tableField('Step', _tableStep, (v) {
                  _tableStep = double.tryParse(v) ?? _tableStep;
                  if (_equationCtrl.text.isNotEmpty) _solve();
                }),
              ],
            ),
            const SizedBox(height: 8),
            if (_tableRows.isNotEmpty)
              Expanded(
                child: Container(
                  decoration: BoxDecoration(
                    color: AppTheme.surface(context),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: AppTheme.border(context), width: 0.5),
                  ),
                  child: ListView.builder(
                    itemCount: _tableRows.length,
                    itemBuilder: (_, i) {
                      final row = _tableRows[i];
                      return Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          border: i < _tableRows.length - 1
                              ? Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5))
                              : null,
                        ),
                        child: Row(
                          children: [
                            Expanded(child: Text('x = ${row['x']}', style: const TextStyle(fontFamily: 'Inter', fontSize: 13))),
                            Expanded(
                              child: Text('y = ${row['y']}',
                                  style: TextStyle(fontFamily: 'SpaceGrotesk', fontSize: 13, fontWeight: FontWeight.w600, color: color),
                                  textAlign: TextAlign.right),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ),
          ],
          if (!_showTable) const Spacer(),
        ],
      ),
    );
  }

  Widget _tableField(String label, double value, ValueChanged<String> onChanged) {
    return Expanded(
      child: TextField(
        decoration: InputDecoration(
          labelText: label,
          labelStyle: const TextStyle(fontSize: 11),
          isDense: true,
          contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        ),
        controller: TextEditingController(text: value.toString()),
        keyboardType: TextInputType.number,
        style: const TextStyle(fontSize: 13),
        onChanged: onChanged,
      ),
    );
  }
}
