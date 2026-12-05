import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'dart:convert';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../services/sound_service.dart';
import '../services/app_fonts.dart';
import '../services/i18n.dart';
import '../widgets/font_picker.dart';

/// Settings page with font size, theme mode, and standard values.
class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();

    return Scaffold(
      backgroundColor: AppTheme.contentBg(context),
      appBar: AppBar(
        title: Text(tr('Settings'),
            style: AppFonts.headingStyle(fontSize: 20,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_rounded,
              color: AppTheme.textPri(context)),
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Appearance section
          _sectionHeader('Appearance'),
          const SizedBox(height: 8),
          // Font Size
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Font Size'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Adjust the overall text size of the app.'),
                      style: TextStyle(
                          fontSize: 12, color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Text(tr('A'),
                          style: AppFonts.bodyStyle(fontSize: 13,
                              color: AppTheme.textSec(context))),
                      Expanded(
                        child: Slider(
                          value: state.appFontScale,
                          min: 0.8,
                          max: 1.6,
                          divisions: 8,
                          activeColor: AppTheme.calendarColor,
                          onChanged: (v) => state.setFontScale(v),
                        ),
                      ),
                      Text(tr('A'),
                          style: AppFonts.bodyStyle(fontSize: 20,
                              color: AppTheme.textSec(context))),
                    ],
                  ),
                  Center(
                    child: Text(
                        '${(state.appFontScale * 100).round()}%',
                        style: AppFonts.bodyStyle(fontSize: 13,
                            color: AppTheme.textSec(context))),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Theme Mode
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Theme Mode'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Choose between dark and light appearance.'),
                      style: TextStyle(
                          fontSize: 12, color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  RadioGroup<AppThemeMode>(
                    groupValue: state.themeMode,
                    onChanged: (v) {
                      if (v != null) state.setThemeMode(v);
                    },
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _themeOption(state, AppThemeMode.dark, 'Dark'),
                        _themeOption(state, AppThemeMode.light, 'Light'),
                        _themeOption(state, AppThemeMode.system, 'Automatic'),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Fonts
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Fonts'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Choose any Google or installed system font.'),
                      style: AppFonts.bodyStyle(fontSize: 12, color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  FontPicker(
                    key: ValueKey('heading-${state.headingFont}'),
                    label: tr('Heading font'),
                    value: state.headingFont,
                    onChanged: (v) => state.setHeadingFont(v),
                  ),
                  const SizedBox(height: 12),
                  FontPicker(
                    key: ValueKey('body-${state.bodyFont}'),
                    label: tr('Body font'),
                    value: state.bodyFont,
                    onChanged: (v) => state.setBodyFont(v),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Language
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Language'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 12),
                  DropdownButton<String>( style: AppFonts.menuStyle(),
                    value: state.language,
                    items: [
                      DropdownMenuItem(value: 'en', child: Text(tr('English'))),
                      DropdownMenuItem(value: 'de', child: Text(tr('Deutsch'))),
                    ],
                    onChanged: (v) {
                      if (v != null) state.setLanguage(v);
                    },
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
          // Defaults section
          _sectionHeader('Standard Values'),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Default Calendar'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(
                      'New appointments will be added to this calendar.',
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  _calendarDropdown(state),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Default Dictionary'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(
                      'New entries will be added to this dictionary.',
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  _dictionaryDropdown(state),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Default Time Zone'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Used for new appointments and calendar display.'),
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  _timeZoneField(state),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Default Appointment Duration'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(
                      'Default length for new appointments (minutes).',
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Slider(
                          value: state.defaultApptDuration.toDouble(),
                          min: 15,
                          max: 240,
                          divisions: 15,
                          activeColor: AppTheme.calendarColor,
                          label: '${state.defaultApptDuration} min',
                          onChanged: (v) =>
                              state.setDefaultApptDuration(v.round()),
                        ),
                      ),
                      SizedBox(
                        width: 80,
                        child: Text(tr('${state.defaultApptDuration} min'),
                            style: AppFonts.bodyStyle(fontSize: 13,
                                color: AppTheme.textSec(context))),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Date Format
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Date Format'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('How dates are displayed throughout the app.'),
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  _dateFormatDropdown(state),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Tooltips Toggle
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Show Tooltips'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Show or hide tooltip labels on buttons and icons.'),
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  SwitchListTile(
                    value: state.showTooltips,
                    activeThumbColor: AppTheme.dictionaryColor,
                    title: Text(state.showTooltips ? 'Tooltips on' : 'Tooltips off',
                        style: TextStyle(fontSize: 14, color: AppTheme.textPri(context))),
                    onChanged: (v) => state.setShowTooltips(v),
                    contentPadding: EdgeInsets.zero,
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Time element names
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Time element names'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 12),
                  for (final key in AppState.defaultTimeElementNames.keys)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: TextFormField(
                        key: ValueKey('timeName-$key-${state.timeElementName(key)}'),
                        initialValue: state.timeElementName(key),
                        decoration: InputDecoration(
                          labelText: tr(AppState.defaultTimeElementNames[key]!),
                          isDense: true,
                        ),
                        onFieldSubmitted: (v) => state.setTimeElementName(key, v),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Time Element Standards
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Time Element Standards'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Default settings for new time elements.'),
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  // Default timer finish sound
                  Row(children: [
                    Text(tr('Timer Finish Sound'), style: TextStyle(fontSize: 13, color: AppTheme.textPri(context))),
                    const Spacer(),
                    DropdownButton<String>( style: AppFonts.menuStyle(color: AppTheme.textPri(context)),
                      value: (state.shortcutJson.contains('defaultTimerSound') ?
                          (() { try { final m = jsonDecode(state.shortcutJson) as Map; return m['defaultTimerSound'] as String?; } catch (_) { return null; } })() : null) ?? 'none',
                      underline: const SizedBox(),
                      dropdownColor: AppTheme.menuBg(context),
                      items: [
                        DropdownMenuItem(value: 'none', child: Text(tr('none'))),
                        DropdownMenuItem(value: 'bell', child: Text(tr('bell'))),
                        DropdownMenuItem(value: 'chime', child: Text(tr('chime'))),
                        DropdownMenuItem(value: 'alarm', child: Text(tr('alarm'))),
                        DropdownMenuItem(value: 'beep', child: Text(tr('beep'))),
                        DropdownMenuItem(value: 'digital', child: Text(tr('digital'))),
                      ],
                      onChanged: (v) {
                        if (v != null) {
                          try {
                            final m = jsonDecode(state.shortcutJson) as Map<String, dynamic>;
                            m['defaultTimerSound'] = v;
                            state.setShortcutJson(jsonEncode(m));
                          } catch (_) {}
                        }
                      },
                    ),
                  ]),
                  const SizedBox(height: 8),
                  // Default alarm sound
                  Row(children: [
                    Text(tr('Alarm Sound'), style: TextStyle(fontSize: 13, color: AppTheme.textPri(context))),
                    const Spacer(),
                    DropdownButton<String>( style: AppFonts.menuStyle(color: AppTheme.textPri(context)),
                      value: (state.shortcutJson.contains('defaultAlarmSound') ?
                          (() { try { final m = jsonDecode(state.shortcutJson) as Map; return m['defaultAlarmSound'] as String?; } catch (_) { return null; } })() : null) ?? 'alarm',
                      underline: const SizedBox(),
                      dropdownColor: AppTheme.menuBg(context),
                      items: [
                        DropdownMenuItem(value: 'alarm', child: Text(tr('alarm'))),
                        DropdownMenuItem(value: 'bell', child: Text(tr('bell'))),
                        DropdownMenuItem(value: 'chime', child: Text(tr('chime'))),
                        DropdownMenuItem(value: 'beep', child: Text(tr('beep'))),
                        DropdownMenuItem(value: 'digital', child: Text(tr('digital'))),
                        DropdownMenuItem(value: 'none', child: Text(tr('none'))),
                      ],
                      onChanged: (v) {
                        if (v != null) {
                          try {
                            final m = jsonDecode(state.shortcutJson) as Map<String, dynamic>;
                            m['defaultAlarmSound'] = v;
                            state.setShortcutJson(jsonEncode(m));
                          } catch (_) {}
                        }
                      },
                    ),
                  ]),
                  const SizedBox(height: 12),
                  // Default sound volume
                  Row(children: [
                    Text(tr('Sound Volume'), style: TextStyle(fontSize: 13, color: AppTheme.textPri(context))),
                    const Spacer(),
                    SizedBox(
                      width: 160,
                      child: Slider(
                        value: _getSoundVolume(state),
                        min: 0.0, max: 1.0, divisions: 10,
                        activeColor: AppTheme.timeColor,
                        onChanged: (v) => _setSoundVolume(state, v),
                      ),
                    ),
                    SizedBox(
                      width: 40,
                      child: Text(tr('${(_getSoundVolume(state) * 100).round()}%'),
                          style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
                    ),
                  ]),
                  const SizedBox(height: 8),
                  // Preview button
                  Center(
                    child: TextButton.icon(
                      icon: const Icon(Icons.volume_up_rounded, size: 16),
                      label: Text(tr('Test Volume')),
                      style: TextButton.styleFrom(foregroundColor: AppTheme.timeColor),
                      onPressed: () => SoundService().preview('bell', volume: _getSoundVolume(state)),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          // Keyboard Shortcuts
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Keyboard Shortcuts'),
                      style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(tr('Customize keyboard shortcuts for common actions.'),
                      style: TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSec(context))),
                  const SizedBox(height: 12),
                  _shortcutsEditor(state),
                ],
              ),
            ),
          ),
          const SizedBox(height: 32),
        ],
      ),
    );
  }

  Widget _sectionHeader(String text) {
    return Text(text,
        style: AppFonts.headingStyle(fontSize: 14,
            fontWeight: FontWeight.w600,
            color: AppTheme.textHin(context)));
  }

  Widget _themeOption(AppState state, AppThemeMode mode, String label) {
    final isSelected = state.themeMode == mode;
    return RadioListTile<AppThemeMode>(
      value: mode,
      title: Text(label,
          style: AppFonts.bodyStyle(fontSize: 14,
            color: isSelected
                ? AppTheme.textPri(context)
                : AppTheme.textSec(context),
          )),
      activeColor: AppTheme.calendarColor,
      dense: true,
      contentPadding: EdgeInsets.zero,
    );
  }

  Widget _calendarDropdown(AppState state) {
    final cals = state.calendars.where((c) => c.deletedAt == null).toList();
    if (cals.isEmpty) return Text(tr('No calendars available'), style: TextStyle(color: AppTheme.textSec(context)));
    return DropdownButtonFormField<String>( style: AppFonts.menuStyle(),
      initialValue: state.defaultCalendarId ?? cals.first.id,
      decoration: const InputDecoration(isDense: true),
      dropdownColor: AppTheme.menuBg(context),
      items: cals
          .map((c) => DropdownMenuItem<String>(
                value: c.id,
                child: Text(c.name),
              ))
          .toList(),
      onChanged: (v) {
        if (v != null) state.setDefaultCalendar(v);
      },
    );
  }

  Widget _dictionaryDropdown(AppState state) {
    final dicts =
        state.dictionaries.where((d) => d.deletedAt == null).toList();
    if (dicts.isEmpty) return Text(tr('No dictionaries available'), style: TextStyle(color: AppTheme.textSec(context)));
    return DropdownButtonFormField<String>( style: AppFonts.menuStyle(),
      initialValue: state.defaultDictionaryId ?? dicts.first.id,
      decoration: const InputDecoration(isDense: true),
      dropdownColor: AppTheme.menuBg(context),
      items: dicts
          .map((d) => DropdownMenuItem<String>(
                value: d.id,
                child: Text(d.name),
              ))
          .toList(),
      onChanged: (v) {
        if (v != null) state.setDefaultDictionary(v);
      },
    );
  }

  Widget _timeZoneField(AppState state) {
    const tzs = [
      'UTC', 'America/New_York', 'America/Chicago', 'America/Denver',
      'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Europe/Paris',
      'Europe/Moscow', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Singapore',
      'Asia/Kolkata', 'Asia/Dubai', 'Australia/Sydney',
      'Pacific/Auckland', 'Pacific/Honolulu', 'Africa/Cairo', 'Africa/Johannesburg',
    ];
    return Row(children: [
      Expanded(
        child: DropdownButtonFormField<String>( style: AppFonts.menuStyle(),
          initialValue: tzs.contains(state.defaultTimeZone) ? state.defaultTimeZone : 'UTC',
          decoration: const InputDecoration(
            isDense: true,
            labelText: 'Time Zone',
          ),
          dropdownColor: AppTheme.menuBg(context),
          items: tzs.map((tz) => DropdownMenuItem<String>(
            value: tz,
            child: Text(tz, style: const TextStyle(fontSize: 13)),
          )).toList(),
          onChanged: (v) {
            if (v != null) state.setDefaultTimeZone(v);
          },
        ),
      ),
    ]);
  }

  Widget _dateFormatDropdown(AppState state) {
    const formats = {
      'EEE, MMM d': 'Mon, Jan 1',
      'EEEE, MMM d': 'Monday, Jan 1',
      'EEE, MMM d, yyyy': 'Mon, Jan 1, 2024',
      'EEEE, MMM d, yyyy': 'Monday, Jan 1, 2024',
      'MMM d, yyyy': 'Jan 1, 2024',
      'MMMM d, yyyy': 'January 1, 2024',
      'dd.MM.yyyy': '01.01.2024',
      'yyyy-MM-dd': '2024-01-01',
      'dd/MM/yyyy': '01/01/2024',
      'MM/dd/yyyy': '01/01/2024',
      'd MMM yyyy': '1 Jan 2024',
      'yyyy/MM/dd': '2024/01/01',
      'MM-dd-yyyy': '01-01-2024',
      'd/M/yyyy': '1/1/2024',
      'd.M.yyyy': '1.1.2024',
      'd MMMM yyyy': '1 January 2024',
      'EEE d MMM': 'Mon 1 Jan',
      'EEEE d MMMM': 'Monday 1 January',
      'HH:mm - EEE, MMM d': '14:30 - Mon, Jan 1',
      'H:mm - MMM d, yyyy': '14:30 - Jan 1, 2024',
    };
    return DropdownButtonFormField<String>( style: AppFonts.menuStyle(),
      initialValue: formats.containsKey(state.dateFormat) ? state.dateFormat : 'EEE, MMM d',
      decoration: const InputDecoration(isDense: true),
      dropdownColor: AppTheme.menuBg(context),
      items: formats.entries.map((e) => DropdownMenuItem<String>(
        value: e.key,
        child: Text(tr('${e.value}  (${e.key})'), style: const TextStyle(fontSize: 13)),
      )).toList(),
      onChanged: (v) {
        if (v != null) state.setDateFormat(v);
      },
    );
  }

  Widget _shortcutsEditor(AppState state) {
    final shortcuts = state.shortcutsMap;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ...shortcuts.entries.map((e) {
          final action = e.key;
          final shortcut = e.value;
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              children: [
                Expanded(
                  flex: 3,
                  child: Text(action,
                      style: TextStyle(fontSize: 13, color: AppTheme.textPri(context))),
                ),
                Expanded(
                  flex: 2,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      border: Border.all(color: AppTheme.border(context), width: 0.5),
                      borderRadius: BorderRadius.circular(4),
                      color: AppTheme.surface(context),
                    ),
                    child: Text(
                      '${shortcut['control'] == 'true' ? 'Ctrl+' : ''}${shortcut['shift'] == 'true' ? 'Shift+' : ''}${shortcut['key'] ?? '?'}',
                      style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                    ),
                  ),
                ),
                GestureDetector(
                  onTap: () => _editShortcut(action, state),
                  child: Icon(Icons.edit_rounded, size: 16, color: AppTheme.textSec(context)),
                ),
              ],
            ),
          );
        }),
        if (shortcuts.isEmpty)
          Text(tr('No shortcuts configured'), style: TextStyle(fontSize: 12, color: AppTheme.textHin(context))),
      ],
    );
  }

  double _getSoundVolume(AppState state) {
    try {
      if (state.shortcutJson.contains('defaultSoundVolume')) {
        final m = jsonDecode(state.shortcutJson) as Map;
        return (m['defaultSoundVolume'] as num?)?.toDouble() ?? 0.7;
      }
    } catch (_) {}
    return 0.7;
  }

  void _setSoundVolume(AppState state, double v) {
    try {
      final m = jsonDecode(state.shortcutJson) as Map<String, dynamic>;
      m['defaultSoundVolume'] = v;
      state.setShortcutJson(jsonEncode(m));
    } catch (_) {
      // If JSON is malformed, preserve existing state and try to create fresh
      try {
        state.setShortcutJson(jsonEncode({'defaultSoundVolume': v}));
      } catch (_) {}
    }
  }

  void _editShortcut(String action, AppState state) {
    final existing = state.shortcutsMap[action] ?? {'control': 'true', 'shift': 'false', 'key': ''};
    final keyCtrl = TextEditingController(text: existing['key'] ?? '');
    bool ctrl = existing['control'] == 'true';
    bool shift = existing['shift'] == 'true';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text(tr('Edit Shortcut: $action')),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(
              controller: keyCtrl,
              decoration: const InputDecoration(labelText: 'Key', hintText: 'e.g. N, S, T'),
              autofocus: true,
            ),
            const SizedBox(height: 8),
            CheckboxListTile(
              value: ctrl, dense: true,
              title: Text(tr('Ctrl')),
              onChanged: (v) => setDlg(() => ctrl = v ?? false),
              contentPadding: EdgeInsets.zero,
            ),
            CheckboxListTile(
              value: shift, dense: true,
              title: Text(tr('Shift')),
              onChanged: (v) => setDlg(() => shift = v ?? false),
              contentPadding: EdgeInsets.zero,
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(tr('Cancel'))),
            TextButton(onPressed: () {
              final newMap = Map<String, Map<String, String>>.from(state.shortcutsMap);
              newMap[action] = {'control': ctrl.toString(), 'shift': shift.toString(), 'key': keyCtrl.text.trim()};
              state.setShortcutJson(jsonEncode(newMap));
              Navigator.pop(ctx);
            }, child: Text(tr('Save'))),
          ],
        ),
      ),
    );
  }
}
