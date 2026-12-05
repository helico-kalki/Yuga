import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';

/// Unit converter page with length, area, volume, weight, temperature, and currency.
class ConverterPage extends StatefulWidget {
  const ConverterPage({super.key});

  @override
  State<ConverterPage> createState() => _ConverterPageState();
}

class _ConverterPageState extends State<ConverterPage> {
  String _category = 'length';
  String _fromUnit = 'meter';
  String _toUnit = 'foot';
  final _inputCtrl = TextEditingController(text: '1');
  String _output = '';
  bool _roundEnabled = false;
  final _roundCtrl = TextEditingController(text: '2');

  static const Map<String, List<String>> _units = {
    'length': ['meter', 'kilometer', 'centimeter', 'millimeter', 'mile', 'yard', 'foot', 'inch'],
    'area': ['square meter', 'square kilometer', 'square mile', 'acre', 'hectare', 'square foot', 'square inch'],
    'volume': ['liter', 'milliliter', 'cubic meter', 'gallon', 'quart', 'pint', 'cup', 'fluid ounce'],
    'weight': ['kilogram', 'gram', 'milligram', 'ton', 'pound', 'ounce'],
    'temperature': ['celsius', 'fahrenheit', 'kelvin'],
    'currency': ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'CNY', 'INR'],
  };

  static const Map<String, String> _categoryLabels = {
    'length': 'Length',
    'area': 'Area',
    'volume': 'Volume',
    'weight': 'Weight',
    'temperature': 'Temperature',
    'currency': 'Currency',
  };

  // Conversion factors relative to base unit
  static const Map<String, Map<String, double>> _factors = {
    'length': {
      'meter': 1, 'kilometer': 1000, 'centimeter': 0.01, 'millimeter': 0.001,
      'mile': 1609.344, 'yard': 0.9144, 'foot': 0.3048, 'inch': 0.0254,
    },
    'area': {
      'square meter': 1, 'square kilometer': 1000000, 'square mile': 2589988.11,
      'acre': 4046.856, 'hectare': 10000, 'square foot': 0.092903, 'square inch': 0.00064516,
    },
    'volume': {
      'liter': 1, 'milliliter': 0.001, 'cubic meter': 1000,
      'gallon': 3.78541, 'quart': 0.946353, 'pint': 0.473176,
      'cup': 0.236588, 'fluid ounce': 0.0295735,
    },
    'weight': {
      'kilogram': 1, 'gram': 0.001, 'milligram': 0.000001,
      'ton': 1000, 'pound': 0.453592, 'ounce': 0.0283495,
    },
  };

  final Map<String, double> _currencyRates = {
    'USD': 1, 'EUR': 0.92, 'GBP': 0.79, 'JPY': 149.5,
    'CHF': 0.88, 'CAD': 1.36, 'AUD': 1.53, 'CNY': 7.24, 'INR': 83.1,
  };
  bool _isLoadingRates = false;

  @override
  void initState() {
    super.initState();
    _fetchLiveRates();
  }

  Future<void> _fetchLiveRates() async {
    setState(() => _isLoadingRates = true);
    try {
      final response = await http.get(
        Uri.parse('https://open.er-api.com/v6/latest/USD'),
      );
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final rates = data['rates'] as Map<String, dynamic>;
        setState(() {
          for (final currency in _units['currency']!) {
            if (rates.containsKey(currency)) {
              _currencyRates[currency] = (rates[currency] as num).toDouble();
            }
          }
          _currencyRates['USD'] = 1.0;
          _isLoadingRates = false;
        });
        _convert();
      } else {
        setState(() => _isLoadingRates = false);
      }
    } catch (_) {
      setState(() => _isLoadingRates = false);
    }
  }

  void _convert() {
    final input = double.tryParse(_inputCtrl.text);
    if (input == null) {
      setState(() => _output = 'Invalid input');
      return;
    }

    double result;

    if (_category == 'temperature') {
      result = _convertTemperature(input, _fromUnit, _toUnit);
    } else if (_category == 'currency') {
      final rates = _currencyRates;
      result = input * (rates[_fromUnit] ?? 1) / (rates[_toUnit] ?? 1);
    } else {
      final factors = _factors[_category]!;
      final base = input * factors[_fromUnit]!;
      result = base / factors[_toUnit]!;
    }

    String formatted;
    if (_roundEnabled) {
      final places = int.tryParse(_roundCtrl.text) ?? 2;
      formatted = result.toStringAsFixed(places);
    } else {
      formatted = result.toString();
    }

    // Handle decimal separator setting
    final state = context.read<AppState>();
    if (state.decimalSeparator == 'comma') {
      formatted = formatted.replaceAll('.', ',');
    }

    setState(() => _output = formatted);
  }

  double _convertTemperature(double value, String from, String to) {
    // Convert to Celsius first
    double celsius;
    switch (from) {
      case 'celsius':
        celsius = value;
        break;
      case 'fahrenheit':
        celsius = (value - 32) * 5 / 9;
        break;
      case 'kelvin':
        celsius = value - 273.15;
        break;
      default:
        celsius = value;
    }

    // Convert from Celsius to target
    switch (to) {
      case 'celsius':
        return celsius;
      case 'fahrenheit':
        return celsius * 9 / 5 + 32;
      case 'kelvin':
        return celsius + 273.15;
      default:
        return celsius;
    }
  }

  void _swapUnits() {
    setState(() {
      final temp = _fromUnit;
      _fromUnit = _toUnit;
      _toUnit = temp;
      _convert();
    });
  }

  void _clearInput() {
    _inputCtrl.clear();
    setState(() => _output = '');
  }

  void _pasteInput() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    if (data?.text != null) {
      final text = data!.text!.trim();
      if (double.tryParse(text) != null) {
        _inputCtrl.text = text;
        _convert();
      }
    }
  }

  void _copyOutput() {
    Clipboard.setData(ClipboardData(text: _output));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Copied'), duration: Duration(seconds: 1)),
    );
  }

  @override
  void dispose() {
    _inputCtrl.dispose();
    _roundCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.converterColor;

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Title
          Text(
            'Unit Converter',
            style: GoogleFonts.spaceGrotesk(
              fontSize: 22, fontWeight: FontWeight.w700, color: color,
            ),
          ),
          const SizedBox(height: 12),
          // Loading indicator for currency rates
          if (_isLoadingRates && _category == 'currency')
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: [
                  const SizedBox(
                    width: 12, height: 12,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'Loading live rates...',
                    style: TextStyle(fontFamily: 'Inter', fontSize: 11, color: AppTheme.textHin(context)),
                  ),
                ],
              ),
            ),
          // Category selector
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: _categoryLabels.entries.map((entry) {
                final isActive = _category == entry.key;
                return Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: GestureDetector(
                    onTap: () {
                      setState(() {
                        _category = entry.key;
                        _fromUnit = _units[_category]![0];
                        _toUnit = _units[_category]![1];
                        _convert();
                      });
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: isActive ? color.withAlpha(30) : AppTheme.surface(context),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: isActive ? color.withAlpha(150) : AppTheme.border(context),
                          width: 0.5,
                        ),
                      ),
                      child: Text(
                        entry.value,
                        style: TextStyle(
                          fontFamily: 'SpaceGrotesk',
                          fontSize: 12, fontWeight: FontWeight.w600,
                          color: isActive ? color : AppTheme.textSec(context),
                        ),
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 16),
          // Input field with clear/paste actions
          TextField(
            controller: _inputCtrl,
            decoration: InputDecoration(
              labelText: 'Input',
              hintText: 'Enter value',
              suffixIcon: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    icon: Icon(Icons.clear_rounded, size: 16, color: AppTheme.textHin(context)),
                    onPressed: _clearInput,
                    tooltip: 'Clear',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                  ),
                  IconButton(
                    icon: Icon(Icons.paste_rounded, size: 16, color: AppTheme.textHin(context)),
                    onPressed: _pasteInput,
                    tooltip: 'Paste',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                  ),
                ],
              ),
            ),
            keyboardType: TextInputType.number,
            style: TextStyle(fontFamily: 'Inter', fontSize: 20, color: AppTheme.textPri(context)),
            onChanged: (_) => _convert(),
          ),
          const SizedBox(height: 12),
          // Unit selectors with swap
          Row(
            children: [
              Expanded(child: _unitDropdown(_fromUnit, (v) { setState(() { _fromUnit = v; _convert(); }); })),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: GestureDetector(
                  onTap: _swapUnits,
                  child: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(color: color.withAlpha(20), borderRadius: BorderRadius.circular(8)),
                    child: Icon(Icons.swap_horiz_rounded, color: color, size: 20),
                  ),
                ),
              ),
              Expanded(child: _unitDropdown(_toUnit, (v) { setState(() { _toUnit = v; _convert(); }); })),
            ],
          ),
          const SizedBox(height: 16),
          // Output box
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: AppTheme.surface(context),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: color.withAlpha(60), width: 0.5),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _output.isEmpty ? 'Result' : _output,
                        style: GoogleFonts.spaceGrotesk(
                          fontSize: _output.length > 15 ? 20 : 28,
                          fontWeight: FontWeight.w700,
                          color: _output.isEmpty ? AppTheme.textHin(context) : AppTheme.textPri(context),
                        ),
                      ),
                      if (_output.isNotEmpty)
                        Text(_toUnit, style: TextStyle(fontFamily: 'Inter', fontSize: 13, color: AppTheme.textSec(context))),
                    ],
                  ),
                ),
                if (_output.isNotEmpty)
                  IconButton(
                    icon: Icon(Icons.copy_rounded, size: 20, color: color),
                    onPressed: _copyOutput,
                    tooltip: 'Copy',
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          // Rounding option
          Row(
            children: [
              Text('Round to decimal places', style: TextStyle(fontFamily: 'Inter', fontSize: 13, color: AppTheme.textSec(context))),
              const Spacer(),
    Switch(
      value: _roundEnabled,
      activeTrackColor: color.withAlpha(120),
      activeThumbColor: color,
                onChanged: (v) { setState(() { _roundEnabled = v; _convert(); }); },
              ),
            ],
          ),
          if (_roundEnabled)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Align(
                alignment: Alignment.centerRight,
                child: SizedBox(
                  width: 80,
                  child: TextField(
                    controller: _roundCtrl,
                    decoration: const InputDecoration(isDense: true, contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 6)),
                    keyboardType: TextInputType.number,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 13),
                    onChanged: (_) => _convert(),
                  ),
                ),
              ),
            ),
          const Spacer(),
        ],
      ),
    );
  }

  Widget _unitDropdown(String value, ValueChanged<String> onChanged) {
    final units = _units[_category]!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: AppTheme.surface(context),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppTheme.border(context), width: 0.5),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: units.contains(value) ? value : units[0],
          isExpanded: true,
          dropdownColor: AppTheme.menuBg(context),
          style: TextStyle(fontFamily: 'Inter', fontSize: 14, color: AppTheme.textPri(context)),
          items: units.map((u) => DropdownMenuItem(value: u, child: Text(u))).toList(),
          onChanged: (v) { if (v != null) onChanged(v); },
        ),
      ),
    );
  }
}
