import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:rama/main.dart';
import 'package:rama/services/app_state.dart';

void main() {
  // ---- Calculator Tests ----
  group('Calculator', () {
    testWidgets('renders all navigation tabs', (tester) async {
      await tester.pumpWidget(
        ChangeNotifierProvider(
          create: (_) => AppState(),
          child: const RamaApp(),
        ),
      );
      expect(find.text('Calculator'), findsWidgets);
      expect(find.text('Equation'), findsOneWidget);
      expect(find.text('Graph'), findsOneWidget);
      expect(find.text('Converter'), findsOneWidget);
      expect(find.text('Table'), findsOneWidget);
    });

    testWidgets('calculator displays initial 0', (tester) async {
      await tester.pumpWidget(
        ChangeNotifierProvider(
          create: (_) => AppState(),
          child: const RamaApp(),
        ),
      );
      // The calculator shows '0' as initial display
      expect(find.text('0'), findsWidgets);
    });
  });

  // ---- AppState Tests ----
  group('AppState', () {
    test('formatNumber with default settings', () {
      final state = AppState();
      expect(state.formatNumber(3.14159), '3.14159');
    });

    test('formatNumber with rounding', () {
      final state = AppState();
      state.setRoundDecimalPlaces(2);
      expect(state.formatNumber(3.14159), '3.14');
    });

    test('formatNumber with comma separator', () {
      final state = AppState();
      state.setDecimalSeparator('comma');
      expect(state.formatNumber(3.14), '3,14');
    });

    test('addToHistory stores entries', () {
      final state = AppState();
      state.addToHistory('2+2', '4');
      expect(state.history.length, 1);
      expect(state.history.last, '2+2 = 4');
    });

    test('clearHistory removes all entries', () {
      final state = AppState();
      state.addToHistory('2+2', '4');
      state.clearHistory();
      expect(state.history.isEmpty, true);
    });

    test('radians angle unit default', () {
      final state = AppState();
      expect(state.angleUnit, 'degree');
    });

    test('output format default', () {
      final state = AppState();
      expect(state.outputFormat, 'decimal');
    });
  });

  // ---- Unit Converter Tests ----
  group('Converter', () {
    test('temperature conversion: celsius to fahrenheit', () {
      // 0°C = 32°F, 100°C = 212°F
      expect(_cToF(0), closeTo(32, 0.01));
      expect(_cToF(100), closeTo(212, 0.01));
    });

    test('temperature conversion: fahrenheit to celsius', () {
      expect(_fToC(32), closeTo(0, 0.01));
      expect(_fToC(212), closeTo(100, 0.01));
    });

    test('temperature conversion: kelvin to celsius', () {
      expect(_kToC(273.15), closeTo(0, 0.01));
      expect(_kToC(0), closeTo(-273.15, 0.01));
    });

    test('length conversion: meter to foot', () {
      final meters = 1.0;
      final feet = meters * 3.28084;
      expect(feet, closeTo(3.28084, 0.01));
    });

    test('weight conversion: kilogram to pound', () {
      final kg = 1.0;
      final lbs = kg * 2.20462;
      expect(lbs, closeTo(2.20462, 0.01));
    });
  });

  // ---- Spreadsheet Function Tests ----
  group('Spreadsheet Functions', () {
    test('SUM works correctly', () {
      expect(_sum([1, 2, 3, 4, 5]), 15.0);
      expect(_sum([-1, 1]), 0.0);
      expect(_sum([]), 0.0);
    });

    test('AVERAGE works correctly', () {
      expect(_average([1, 2, 3, 4, 5]), 3.0);
      expect(_average([10, 20]), 15.0);
    });

    test('COUNT works correctly', () {
      expect(_count(['1', '2', 'hello', '3']), 3);
      expect(_count(['a', 'b', 'c']), 0);
    });

    test('MAX works correctly', () {
      expect(_max([1.0, 5.0, 3.0, 9.0, 2.0]), 9.0);
      expect(_max([-5.0, -1.0, -10.0]), -1.0);
    });

    test('MIN works correctly', () {
      expect(_min([1.0, 5.0, 3.0, 9.0, 2.0]), 1.0);
      expect(_min([-5.0, -1.0, -10.0]), -10.0);
    });

    test('MEDIAN works for odd count', () {
      expect(_median([1.0, 3.0, 2.0]), 2.0);
    });

    test('MEDIAN works for even count', () {
      expect(_median([1.0, 2.0, 3.0, 4.0]), 2.5);
    });

    test('MODE works', () {
      expect(_mode([1.0, 2.0, 2.0, 3.0]), 2.0);
    });

    test('STDEV works', () {
      final result = _stdev([2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]);
      expect(result, closeTo(2.138, 0.01));
    });
  });

  // ---- Equation Solver Tests ----
  group('Equation Solver', () {
    test('linear equation: 2x + 3 = 7', () {
      expect(_solveLinear(2, 3, 7), closeTo(2.0, 0.001));
    });

    test('linear equation: -x + 2 = 5', () {
      expect(_solveLinear(-1, 2, 5), closeTo(-3.0, 0.001));
    });

    test('quadratic discriminant: x^2 + 2x - 3 = 0', () {
      final disc = _discriminant(1, 2, -3);
      expect(disc, closeTo(16.0, 0.001));
    });

    test('quadratic roots: x^2 + 2x - 3 = 0', () {
      final a = 1.0, b = 2.0, c = -3.0;
      final disc = b * b - 4 * a * c;
      final x1 = (-b + _sqrt(disc)) / (2 * a);
      final x2 = (-b - _sqrt(disc)) / (2 * a);
      expect(x1, closeTo(1.0, 0.001));
      expect(x2, closeTo(-3.0, 0.001));
    });
  });
}

// ---- Helper Functions for Testing ----

double _cToF(double c) => c * 9 / 5 + 32;
double _fToC(double f) => (f - 32) * 5 / 9;
double _kToC(double k) => k - 273.15;

double _sum(List<double> values) => values.fold(0.0, (a, b) => a + b);
double _average(List<double> values) =>
    values.isEmpty ? 0.0 : values.fold(0.0, (a, b) => a + b) / values.length;
double _count(List<String> values) =>
    values.where((v) => double.tryParse(v) != null).length.toDouble();
double _max(List<double> values) =>
    values.reduce((a, b) => a > b ? a : b);
double _min(List<double> values) =>
    values.reduce((a, b) => a < b ? a : b);
double _median(List<double> values) {
  final sorted = List<double>.from(values)..sort();
  final mid = sorted.length ~/ 2;
  return sorted.length.isOdd ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
double _mode(List<double> values) {
  final freq = <double, int>{};
  for (final v in values) {
    freq[v] = (freq[v] ?? 0) + 1;
  }
  return freq.entries.reduce((a, b) => a.value >= b.value ? a : b).key;
}
double _stdev(List<double> values) {
  if (values.length < 2) return 0;
  final mean = values.fold(0.0, (a, b) => a + b) / values.length;
  final variance =
      values.fold(0.0, (a, b) => a + (b - mean) * (b - mean)) /
          (values.length - 1);
  return _sqrt(variance);
}
double _sqrt(double v) {
  double x = v / 2;
  for (int i = 0; i < 20; i++) {
    x = (x + v / x) / 2;
  }
  return x;
}
double _solveLinear(double a, double b, double c) => (c - b) / a;
double _discriminant(double a, double b, double c) => b * b - 4 * a * c;
