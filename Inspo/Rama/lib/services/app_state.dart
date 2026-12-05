import 'package:flutter/foundation.dart';

enum AppThemeMode { dark, light, system }

/// Central state management for the Rama application.
class AppState extends ChangeNotifier {
  // Theme
  AppThemeMode _themeMode = AppThemeMode.dark;
  AppThemeMode get themeMode => _themeMode;
  void setThemeMode(AppThemeMode m) {
    _themeMode = m;
    notifyListeners();
  }

  // Font scale
  double _appFontScale = 1.0;
  double get appFontScale => _appFontScale;
  void setFontScale(double v) {
    _appFontScale = v;
    notifyListeners();
  }

  // Calculator settings
  String _outputFormat = 'decimal'; // 'decimal' or 'math'
  String get outputFormat => _outputFormat;
  void setOutputFormat(String v) {
    _outputFormat = v;
    notifyListeners();
  }

  String _angleUnit = 'degree'; // 'degree' or 'radians'
  String get angleUnit => _angleUnit;
  void setAngleUnit(String v) {
    _angleUnit = v;
    notifyListeners();
  }

  // Decimal settings
  String _decimalSeparator = 'point'; // 'point' or 'comma'
  String get decimalSeparator => _decimalSeparator;
  void setDecimalSeparator(String v) {
    _decimalSeparator = v;
    notifyListeners();
  }

  int? _roundDecimalPlaces;
  int? get roundDecimalPlaces => _roundDecimalPlaces;
  void setRoundDecimalPlaces(int? v) {
    _roundDecimalPlaces = v;
    notifyListeners();
  }

  // Converter defaults
  String _defaultConverterUnit = 'length';
  String get defaultConverterUnit => _defaultConverterUnit;
  void setDefaultConverterUnit(String v) {
    _defaultConverterUnit = v;
    notifyListeners();
  }

  // Calculator history
  final List<String> _history = [];
  List<String> get history => List.unmodifiable(_history);
  void addToHistory(String expression, String result) {
    _history.add('$expression = $result');
    if (_history.length > 100) _history.removeAt(0);
    notifyListeners();
  }
  void clearHistory() {
    _history.clear();
    notifyListeners();
  }

  // Formatter helper
  String formatNumber(num value) {
    if (_roundDecimalPlaces != null) {
      return value.toStringAsFixed(_roundDecimalPlaces!);
    }
    String str = value.toString();
    if (_decimalSeparator == 'comma') {
      str = str.replaceAll('.', ',');
    }
    return str;
  }
}
