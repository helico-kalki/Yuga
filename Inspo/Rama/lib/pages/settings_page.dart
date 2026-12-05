import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';

/// Settings page for Rama app preferences.
class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final color = AppTheme.settingsColor;

    return Scaffold(
      backgroundColor: AppTheme.contentBg(context),
      appBar: AppBar(
        backgroundColor: AppTheme.menuBg(context),
        title: Text('Settings',
            style: GoogleFonts.spaceGrotesk(
                fontSize: 20,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPri(context))),
        leading: IconButton(
          icon:
              Icon(Icons.arrow_back_rounded, color: AppTheme.textSec(context)),
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Theme
          _sectionHeader('Appearance'),
          _settingCard(
            icon: Icons.brightness_6_rounded,
            title: 'Theme',
            subtitle: 'Dark, Light, or System',
            child: SegmentedButton<AppThemeMode>(
              segments: const [
                ButtonSegment(value: AppThemeMode.dark, label: Text('Dark')),
                ButtonSegment(value: AppThemeMode.light, label: Text('Light')),
                ButtonSegment(value: AppThemeMode.system, label: Text('System')),
              ],
              selected: {state.themeMode},
              onSelectionChanged: (v) => state.setThemeMode(v.first),
              style: ButtonStyle(
                backgroundColor: WidgetStateProperty.resolveWith((states) {
                  if (states.contains(WidgetState.selected)) {
                    return color.withAlpha(40);
                  }
                  return AppTheme.surface(context);
                }),
                foregroundColor:
                    WidgetStatePropertyAll(AppTheme.textPri(context)),
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Calculator settings
          _sectionHeader('Calculator'),
          _settingCard(
            icon: Icons.format_list_numbered_rounded,
            title: 'Output Format',
            subtitle: 'Choose how results are displayed',
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'decimal', label: Text('Decimal')),
                ButtonSegment(value: 'math', label: Text('Math')),
              ],
              selected: {state.outputFormat},
              onSelectionChanged: (v) => state.setOutputFormat(v.first),
              style: ButtonStyle(
                backgroundColor: WidgetStateProperty.resolveWith((states) {
                  if (states.contains(WidgetState.selected)) {
                    return AppTheme.calculatorColor.withAlpha(40);
                  }
                  return AppTheme.surface(context);
                }),
                foregroundColor:
                    WidgetStatePropertyAll(AppTheme.textPri(context)),
              ),
            ),
          ),
          const SizedBox(height: 8),
          _settingCard(
            icon: Icons.rotate_right_rounded,
            title: 'Angle Unit',
            subtitle: 'Degree or Radians for trig functions',
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'degree', label: Text('Degree')),
                ButtonSegment(value: 'radians', label: Text('Radians')),
              ],
              selected: {state.angleUnit},
              onSelectionChanged: (v) => state.setAngleUnit(v.first),
              style: ButtonStyle(
                backgroundColor: WidgetStateProperty.resolveWith((states) {
                  if (states.contains(WidgetState.selected)) {
                    return AppTheme.calculatorColor.withAlpha(40);
                  }
                  return AppTheme.surface(context);
                }),
                foregroundColor:
                    WidgetStatePropertyAll(AppTheme.textPri(context)),
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Decimal settings
          _sectionHeader('Number Format'),
          _settingCard(
            icon: Icons.more_horiz_rounded,
            title: 'Decimal Separator',
            subtitle: 'Point or comma for decimal numbers',
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'point', label: Text('1.5')),
                ButtonSegment(value: 'comma', label: Text('1,5')),
              ],
              selected: {state.decimalSeparator},
              onSelectionChanged: (v) => state.setDecimalSeparator(v.first),
              style: ButtonStyle(
                backgroundColor: WidgetStateProperty.resolveWith((states) {
                  if (states.contains(WidgetState.selected)) {
                    return color.withAlpha(40);
                  }
                  return AppTheme.surface(context);
                }),
                foregroundColor:
                    WidgetStatePropertyAll(AppTheme.textPri(context)),
              ),
            ),
          ),
          const SizedBox(height: 8),
          _settingCard(
            icon: Icons.roundabout_left_rounded,
            title: 'Auto-round decimal places',
            subtitle: 'Set to null for no rounding',
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    decoration: const InputDecoration(
                      hintText: 'e.g. 2',
                      isDense: true,
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    ),
                    keyboardType: TextInputType.number,
                    controller: TextEditingController(
                        text: state.roundDecimalPlaces?.toString() ?? ''),
                    onChanged: (v) {
                      final val = int.tryParse(v);
                      state.setRoundDecimalPlaces(val);
                    },
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Converter defaults
          _sectionHeader('Converter'),
          _settingCard(
            icon: Icons.swap_horiz_rounded,
            title: 'Default Category',
            subtitle: 'Which converter to show first',
            child: DropdownButtonFormField<String>(
              initialValue: state.defaultConverterUnit,
              decoration: const InputDecoration(isDense: true),
              dropdownColor: AppTheme.menuBg(context),
              style: TextStyle(
                  fontSize: 13, color: AppTheme.textPri(context)),
              items: const [
                DropdownMenuItem(value: 'length', child: Text('Length')),
                DropdownMenuItem(value: 'area', child: Text('Area')),
                DropdownMenuItem(value: 'volume', child: Text('Volume')),
                DropdownMenuItem(value: 'weight', child: Text('Weight')),
                DropdownMenuItem(value: 'temperature', child: Text('Temperature')),
                DropdownMenuItem(value: 'currency', child: Text('Currency')),
              ],
              onChanged: (v) {
                if (v != null) state.setDefaultConverterUnit(v);
              },
            ),
          ),
          const SizedBox(height: 16),

          // Font scale
          _sectionHeader('Accessibility'),
          _settingCard(
            icon: Icons.text_fields_rounded,
            title: 'Font Scale',
            subtitle: '${state.appFontScale.toStringAsFixed(1)}x',
            child: Slider(
              value: state.appFontScale,
              min: 0.7,
              max: 1.5,
              divisions: 8,
              activeColor: color,
              onChanged: (v) => state.setFontScale(v),
            ),
          ),

          const SizedBox(height: 32),
          // App info
          Center(
            child: Column(
              children: [
                Text(
                  'Rama',
                  style: GoogleFonts.spaceGrotesk(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textHin(context),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Version 1.0.0',
                  style: TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 11,
                    color: AppTheme.textHin(context),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 32),
        ],
      ),
    );
  }

  Widget _sectionHeader(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        title,
        style: GoogleFonts.spaceGrotesk(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          color: AppTheme.settingsColor,
        ),
      ),
    );
  }

  Widget _settingCard({
    required IconData icon,
    required String title,
    required String subtitle,
    required Widget child,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surface(context),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppTheme.border(context), width: 0.5),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: AppTheme.textSec(context)),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                        color: AppTheme.textPri(context),
                      ),
                    ),
                    Text(
                      subtitle,
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 11,
                        color: AppTheme.textHin(context),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          child,
        ],
      ),
    );
  }
}
