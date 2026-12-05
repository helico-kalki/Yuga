import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';

import 'desktop_services.dart';

/// Default accent colour, the purple the app shipped with.
const kDefaultAccent = Color(0xFF9B59B6);

/// Stored sound value meaning "follow the timer sound". Only read when
/// loading saves written by older versions; nothing writes it any more.
const kInheritSoundId = '__default__';

/// Formats [color] as six hex digits without the leading '#'.
String hexOfColor(Color color) => (color.toARGB32() & 0xFFFFFF)
    .toRadixString(16)
    .padLeft(6, '0')
    .toUpperCase();

/// Parses six hex digits, with or without a leading '#'. Returns null when the
/// text is not a complete colour.
Color? parseHexColor(String text) {
  final digits = text.trim().replaceFirst('#', '');
  if (!RegExp(r'^[0-9a-fA-F]{6}$').hasMatch(digits)) return null;
  return Color(0xFF000000 | int.parse(digits, radix: 16));
}

/// Accent colours offered in the settings menu.
const kAccentPalette = <Color>[
  Color(0xFF9B59B6),
  Color(0xFF0094FF),
  Color(0xFF00B512),
  Color(0xFFFF9800),
  Color(0xFFE91E63),
  Color(0xFF00BCD4),
  Color(0xFF7C4DFF),
  Color(0xFFE53935),
];

/// Every font the settings menu offers: all Google fonts plus the fonts
/// installed on this machine (Windows only).
final List<String> kFontFamilies = () {
  final names = <String>{
    ...GoogleFonts.asMap().keys,
    ...installedFontFamilies(),
  };
  return names.toList()
    ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
}();

/// Whether [family] is one of the Google fonts bundled with `google_fonts`.
final Set<String> _googleFamilies = GoogleFonts.asMap().keys.toSet();

bool isGoogleFontFamily(String family) => _googleFamilies.contains(family);

/// Text style for [family]. Google fonts are loaded through `google_fonts`;
/// any other name is used as a system font family.
TextStyle fontStyleFor(String family, {TextStyle? textStyle}) =>
    isGoogleFontFamily(family)
    ? GoogleFonts.getFont(family, textStyle: textStyle)
    : (textStyle ?? const TextStyle()).copyWith(fontFamily: family);

/// Text theme for [family], built the same way as [fontStyleFor].
TextTheme textThemeFor(String family, TextTheme base) =>
    isGoogleFontFamily(family)
    ? GoogleFonts.getTextTheme(family, base)
    : base.apply(fontFamily: family);

/// Limits for the interface zoom setting.
const kMinZoom = 0.8;
const kMaxZoom = 1.5;

/// How much one zoom shortcut or Ctrl+scroll notch changes the zoom.
const kZoomStep = 0.05;

/// Carries the chosen accent colour through the theme so widgets can pick it
/// up with [mahaAccent].
class MahaTheme extends ThemeExtension<MahaTheme> {
  const MahaTheme({required this.accent});

  final Color accent;

  @override
  MahaTheme copyWith({Color? accent}) =>
      MahaTheme(accent: accent ?? this.accent);

  @override
  MahaTheme lerp(covariant ThemeExtension<MahaTheme>? other, double t) =>
      other is MahaTheme
      ? MahaTheme(accent: Color.lerp(accent, other.accent, t) ?? accent)
      : this;
}

/// Accent colour of the active theme. Falls back to the default when a widget
/// is rendered outside Maha's own [MaterialApp].
Color mahaAccent(BuildContext context) =>
    Theme.of(context).extension<MahaTheme>()?.accent ?? kDefaultAccent;

/// Counts seconds up to hours, e.g. `04:05` or `01:04:05`.
String formatClock(int seconds) {
  final value = seconds < 0 ? 0 : seconds;
  final hours = value ~/ 3600;
  final minutes = (value % 3600) ~/ 60;
  final remainder = value % 60;
  if (hours > 0) {
    return '${hours.toString().padLeft(2, '0')}:'
        '${minutes.toString().padLeft(2, '0')}:'
        '${remainder.toString().padLeft(2, '0')}';
  }
  return '${minutes.toString().padLeft(2, '0')}:'
      '${remainder.toString().padLeft(2, '0')}';
}

class TimerPresetSegment {
  const TimerPresetSegment({
    required this.name,
    required this.seconds,
    required this.color,
  });

  final String name;
  final int seconds;
  final Color color;

  Map<String, dynamic> toJson() => {
    'name': name,
    'seconds': seconds,
    'color': color.toARGB32(),
  };

  factory TimerPresetSegment.fromJson(Map<String, dynamic> json) =>
      TimerPresetSegment(
        name: json['name'] as String,
        seconds: json['seconds'] as int,
        color: Color(json['color'] as int),
      );
}

/// A quick-start preset shown in the side panel, the empty state and the timer
/// editor.
class TimerPreset {
  const TimerPreset({
    required this.name,
    required this.segments,
    required this.rounds,
    required this.restSeconds,
    this.custom = false,
  });

  final String name;
  final List<TimerPresetSegment> segments;
  final int rounds;
  final int restSeconds;
  final bool custom;

  Map<String, dynamic> toJson() => {
    'name': name,
    'segments': [for (final segment in segments) segment.toJson()],
    'rounds': rounds,
    'restSeconds': restSeconds,
    'custom': custom,
  };

  factory TimerPreset.fromJson(Map<String, dynamic> json) => TimerPreset(
    name: json['name'] as String,
    segments: [
      for (final segment in json['segments'] as List)
        TimerPresetSegment.fromJson(segment as Map<String, dynamic>),
    ],
    rounds: json['rounds'] as int,
    restSeconds: json['restSeconds'] as int,
    custom: json['custom'] as bool? ?? false,
  );

  /// One line for the side panel, e.g. `25:00 · 4 rounds`.
  String get shortDescription {
    final rounds = this.rounds == 1 ? '1 round' : '${this.rounds} rounds';
    if (segments.length > 1) return '${segments.length} intervals · $rounds';
    return '${formatClock(segments.isEmpty ? 0 : segments.first.seconds)} · '
        '$rounds';
  }

  String get summary {
    final parts = [
      for (final segment in segments)
        '${segment.name} ${formatClock(segment.seconds)}',
    ];
    final rounds = this.rounds == 1 ? '1 round' : '${this.rounds} rounds';
    final rest = restSeconds > 0 ? ' · break ${formatClock(restSeconds)}' : '';
    return '${parts.join(' · ')} · $rounds$rest';
  }
}

const kPomodoroPreset = TimerPreset(
  name: 'Pomodoro',
  segments: [
    TimerPresetSegment(
      name: 'Focus',
      seconds: 25 * 60,
      color: Color(0xFFFF9800),
    ),
  ],
  rounds: 4,
  restSeconds: 5 * 60,
);

const kHiitPreset = TimerPreset(
  name: 'HIIT',
  segments: [
    TimerPresetSegment(name: 'Work', seconds: 40, color: Color(0xFFE91E63)),
    TimerPresetSegment(name: 'Recovery', seconds: 20, color: Color(0xFF0094FF)),
  ],
  rounds: 20,
  restSeconds: 0,
);

const kDefaultPresets = <TimerPreset>[kPomodoroPreset, kHiitPreset];

/// Everything the settings menu can change. The app saves these between
/// launches.
class MahaSettings {
  const MahaSettings({
    this.themeMode = ThemeMode.dark,
    this.accent = kDefaultAccent,
    this.bodyFont = 'Inter',
    this.headingFont = 'Space Grotesk',
    this.timerName = 'My timer',
    this.intervalName = 'Focus',
    this.intervalSeconds = 300,
    this.intervalColor = const Color(0xFF9B59B6),
    this.rounds = 1,
    this.restSeconds = 0,
    this.beginningSoundId = 'none',
    this.intervalSoundId = 'system-alert',
    this.finishSoundId = 'system-alert',
    this.presets = kDefaultPresets,
    this.volume = 1.0,
    this.autoAdvance = false,
    this.notifications = true,
    this.pauseOnIdle = false,
    this.zoom = 1.0,
  });

  final ThemeMode themeMode;
  final Color accent;
  final String bodyFont;
  final String headingFont;

  /// Defaults used when the editor opens without a draft.
  final String timerName;
  final String intervalName;
  final int intervalSeconds;

  /// Colour of the first interval in new timers.
  final Color intervalColor;
  final int rounds;
  final int restSeconds;

  /// Sound played when a timer starts.
  final String beginningSoundId;

  /// Sound given to intervals that do not pick their own.
  final String intervalSoundId;

  /// Sound played when a timer completes all its rounds.
  final String finishSoundId;

  final List<TimerPreset> presets;

  /// Sound volume for interval alerts, 0 to 1.
  final double volume;

  /// Start the next idle timer when one finishes all its rounds.
  final bool autoAdvance;

  /// Show a desktop notification when an interval ends.
  final bool notifications;

  /// Pause running focus timers after a few minutes without input.
  final bool pauseOnIdle;

  /// Scale of the whole interface, from [kMinZoom] to [kMaxZoom].
  final double zoom;

  MahaSettings copyWith({
    ThemeMode? themeMode,
    Color? accent,
    String? bodyFont,
    String? headingFont,
    String? timerName,
    String? intervalName,
    int? intervalSeconds,
    Color? intervalColor,
    int? rounds,
    int? restSeconds,
    String? beginningSoundId,
    String? intervalSoundId,
    String? finishSoundId,
    List<TimerPreset>? presets,
    double? volume,
    bool? autoAdvance,
    bool? notifications,
    bool? pauseOnIdle,
    double? zoom,
  }) {
    return MahaSettings(
      themeMode: themeMode ?? this.themeMode,
      accent: accent ?? this.accent,
      bodyFont: bodyFont ?? this.bodyFont,
      headingFont: headingFont ?? this.headingFont,
      timerName: timerName ?? this.timerName,
      intervalName: intervalName ?? this.intervalName,
      intervalSeconds: intervalSeconds ?? this.intervalSeconds,
      intervalColor: intervalColor ?? this.intervalColor,
      rounds: rounds ?? this.rounds,
      restSeconds: restSeconds ?? this.restSeconds,
      beginningSoundId: beginningSoundId ?? this.beginningSoundId,
      intervalSoundId: intervalSoundId ?? this.intervalSoundId,
      finishSoundId: finishSoundId ?? this.finishSoundId,
      presets: presets ?? this.presets,
      volume: volume ?? this.volume,
      autoAdvance: autoAdvance ?? this.autoAdvance,
      notifications: notifications ?? this.notifications,
      pauseOnIdle: pauseOnIdle ?? this.pauseOnIdle,
      zoom: zoom ?? this.zoom,
    );
  }

  Map<String, dynamic> toJson() => {
    'themeMode': themeMode.name,
    'accent': accent.toARGB32(),
    'bodyFont': bodyFont,
    'headingFont': headingFont,
    'timerName': timerName,
    'intervalName': intervalName,
    'intervalSeconds': intervalSeconds,
    'intervalColor': intervalColor.toARGB32(),
    'rounds': rounds,
    'restSeconds': restSeconds,
    'beginningSoundId': beginningSoundId,
    'intervalSoundId': intervalSoundId,
    'finishSoundId': finishSoundId,
    'presets': [for (final preset in presets) preset.toJson()],
    'volume': volume,
    'autoAdvance': autoAdvance,
    'notifications': notifications,
    'pauseOnIdle': pauseOnIdle,
    'zoom': zoom,
  };

  /// Reads settings saved by [toJson]. Missing or invalid values fall back to
  /// the defaults, so older saves still load.
  factory MahaSettings.fromJson(Map<String, dynamic> json) {
    const defaults = MahaSettings();
    final storedPresets = json['presets'];
    return MahaSettings(
      themeMode:
          ThemeMode.values.asNameMap()[json['themeMode']] ?? defaults.themeMode,
      accent: json['accent'] is int
          ? Color(json['accent'] as int)
          : defaults.accent,
      bodyFont: json['bodyFont'] as String? ?? defaults.bodyFont,
      headingFont: json['headingFont'] as String? ?? defaults.headingFont,
      timerName: json['timerName'] as String? ?? defaults.timerName,
      intervalName: json['intervalName'] as String? ?? defaults.intervalName,
      intervalSeconds:
          json['intervalSeconds'] as int? ?? defaults.intervalSeconds,
      intervalColor: json['intervalColor'] is int
          ? Color(json['intervalColor'] as int)
          : defaults.intervalColor,
      rounds: json['rounds'] as int? ?? defaults.rounds,
      restSeconds: json['restSeconds'] as int? ?? defaults.restSeconds,
      beginningSoundId:
          json['beginningSoundId'] as String? ?? defaults.beginningSoundId,
      // Older saves stored the fallback "timer sound" under 'soundId'; it now
      // seeds the default interval sound.
      intervalSoundId:
          json['intervalSoundId'] as String? ??
          json['soundId'] as String? ??
          defaults.intervalSoundId,
      // A finish sound saved as "inherit" (or missing) used to fall back to
      // the timer sound, so that is what it sounded like before.
      finishSoundId:
          json['finishSoundId'] == null ||
              json['finishSoundId'] == kInheritSoundId
          ? (json['intervalSoundId'] as String? ??
                json['soundId'] as String? ??
                defaults.finishSoundId)
          : json['finishSoundId'] as String,
      presets: storedPresets is List
          ? [
              for (final preset in storedPresets)
                TimerPreset.fromJson(preset as Map<String, dynamic>),
            ]
          : defaults.presets,
      volume:
          ((json['volume'] as num?)?.toDouble().clamp(0.0, 1.0)) ??
          defaults.volume,
      autoAdvance: json['autoAdvance'] as bool? ?? defaults.autoAdvance,
      notifications: json['notifications'] as bool? ?? defaults.notifications,
      pauseOnIdle: json['pauseOnIdle'] as bool? ?? defaults.pauseOnIdle,
      zoom: ((json['zoom'] as num?)?.toDouble().clamp(kMinZoom, kMaxZoom)) ??
          defaults.zoom,
    );
  }
}

/// One finished focus interval, kept for the daily total.
class FocusRecord {
  const FocusRecord({required this.endedAt, required this.seconds});

  final DateTime endedAt;
  final int seconds;

  Map<String, dynamic> toJson() => {
    'endedAt': endedAt.millisecondsSinceEpoch,
    'seconds': seconds,
  };

  factory FocusRecord.fromJson(Map<String, dynamic> json) => FocusRecord(
    endedAt: DateTime.fromMillisecondsSinceEpoch(json['endedAt'] as int),
    seconds: json['seconds'] as int,
  );
}

/// Settings menu: appearance, new timer defaults and quick-start presets.
///
/// Changes apply immediately, so the app behind the dialog updates as the user
/// picks a theme, accent or font.
class SettingsDialog extends StatefulWidget {
  const SettingsDialog({
    super.key,
    required this.settings,
    required this.soundNames,
    required this.onChanged,
  });

  final MahaSettings settings;

  /// Sound library as id -> display name, used by the default sound picker.
  final Map<String, String> soundNames;

  final ValueChanged<MahaSettings> onChanged;

  @override
  State<SettingsDialog> createState() => _SettingsDialogState();
}

class _SettingsDialogState extends State<SettingsDialog> {
  late MahaSettings _draft;
  late final TextEditingController _timerName;
  late final TextEditingController _intervalName;
  late final TextEditingController _intervalSeconds;
  late final TextEditingController _rounds;
  late final TextEditingController _rest;

  @override
  void initState() {
    super.initState();
    _draft = widget.settings;
    _timerName = TextEditingController(text: _draft.timerName);
    _intervalName = TextEditingController(text: _draft.intervalName);
    _intervalSeconds = TextEditingController(text: '${_draft.intervalSeconds}');
    _rounds = TextEditingController(text: '${_draft.rounds}');
    _rest = TextEditingController(text: '${_draft.restSeconds}');
  }

  @override
  void dispose() {
    _timerName.dispose();
    _intervalName.dispose();
    _intervalSeconds.dispose();
    _rounds.dispose();
    _rest.dispose();
    super.dispose();
  }

  void _apply(MahaSettings next) {
    setState(() => _draft = next);
    widget.onChanged(next);
  }

  int? _number(TextEditingController controller, int min, int max) {
    final value = int.tryParse(controller.text.trim());
    if (value == null || value < min || value > max) return null;
    return value;
  }

  Future<void> _exportPresets() async {
    final messenger = ScaffoldMessenger.of(context);
    final json = const JsonEncoder.withIndent('  ').convert({
      'maha_presets': [for (final preset in _draft.presets) preset.toJson()],
    });
    final path = await FilePicker.platform.saveFile(
      dialogTitle: 'Export presets',
      fileName: 'maha-presets.json',
      type: FileType.custom,
      allowedExtensions: ['json'],
      bytes: utf8.encode(json),
    );
    if (path == null) return;
    messenger.showSnackBar(const SnackBar(content: Text('Presets exported')));
  }

  Future<void> _importPresets() async {
    final messenger = ScaffoldMessenger.of(context);
    final result = await FilePicker.platform.pickFiles(
      dialogTitle: 'Import presets',
      type: FileType.custom,
      allowedExtensions: ['json'],
      withData: true,
    );
    final bytes = result?.files.single.bytes;
    if (bytes == null || !mounted) return;
    try {
      final data = jsonDecode(utf8.decode(bytes)) as Map<String, dynamic>;
      final imported = [
        for (final item in data['maha_presets'] as List<dynamic>)
          TimerPreset.fromJson(item as Map<String, dynamic>),
      ];
      _apply(_draft.copyWith(presets: [..._draft.presets, ...imported]));
      messenger.showSnackBar(
        SnackBar(content: Text('Imported ${imported.length} presets')),
      );
    } catch (_) {
      messenger.showSnackBar(
        const SnackBar(content: Text("That file isn't a Maha preset export.")),
      );
    }
  }

  Future<void> _addPreset() async {
    final preset = await showDialog<TimerPreset>(
      context: context,
      builder: (_) => const PresetEditorDialog(),
    );
    if (preset == null || !mounted) return;
    _apply(_draft.copyWith(presets: [..._draft.presets, preset]));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withAlpha(150);
    final accent = mahaAccent(context);
    return AlertDialog(
      titlePadding: const EdgeInsets.fromLTRB(28, 24, 20, 12),
      contentPadding: const EdgeInsets.fromLTRB(28, 8, 28, 12),
      actionsPadding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
      title: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              color: accent.withAlpha(25),
              borderRadius: BorderRadius.circular(9),
            ),
            child: Icon(Icons.tune_rounded, size: 18, color: accent),
          ),
          const SizedBox(width: 11),
          Expanded(child: Text('Settings', style: theme.textTheme.titleLarge)),
          IconButton(
            tooltip: 'Close',
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.close_rounded, size: 19),
          ),
        ],
      ),
      content: SizedBox(
        key: const ValueKey('settingsContent'),
        width: (MediaQuery.sizeOf(context).width - 40).clamp(320.0, 660.0),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              _sectionLabel('APPEARANCE', muted),
              _panel(
                theme,
                children: [
                  SegmentedButton<ThemeMode>(
                    key: const ValueKey('themeModePicker'),
                    showSelectedIcon: false,
                    segments: const [
                      ButtonSegment(
                        value: ThemeMode.system,
                        icon: Icon(Icons.brightness_auto_rounded, size: 17),
                        label: Text('System'),
                      ),
                      ButtonSegment(
                        value: ThemeMode.dark,
                        icon: Icon(Icons.dark_mode_rounded, size: 17),
                        label: Text('Dark'),
                      ),
                      ButtonSegment(
                        value: ThemeMode.light,
                        icon: Icon(Icons.light_mode_rounded, size: 17),
                        label: Text('Light'),
                      ),
                    ],
                    selected: {_draft.themeMode},
                    onSelectionChanged: (value) =>
                        _apply(_draft.copyWith(themeMode: value.first)),
                  ),
                  const SizedBox(height: 18),
                  Text('Accent colour', style: theme.textTheme.titleSmall),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      for (var i = 0; i < kAccentPalette.length; i++)
                        _accentSwatch(theme, i, kAccentPalette[i]),
                      _customSwatch(theme),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Text('GUI scale', style: theme.textTheme.titleSmall),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Icon(Icons.zoom_in_rounded, size: 18, color: muted),
                      Expanded(
                        child: Slider(
                          key: const ValueKey('zoomSlider'),
                          min: kMinZoom,
                          max: kMaxZoom,
                          divisions: 14,
                          value: _draft.zoom,
                          onChanged: (value) =>
                              _apply(_draft.copyWith(zoom: value)),
                        ),
                      ),
                      SizedBox(
                        width: 44,
                        child: Text(
                          '${(_draft.zoom * 100).round()}%',
                          textAlign: TextAlign.right,
                          style: TextStyle(fontSize: 12, color: muted),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(
                        child: _fontPicker(
                          key: const ValueKey('bodyFontPicker'),
                          label: 'Body font',
                          value: _draft.bodyFont,
                          onChanged: (value) =>
                              _apply(_draft.copyWith(bodyFont: value)),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _fontPicker(
                          key: const ValueKey('headingFontPicker'),
                          label: 'Heading font',
                          value: _draft.headingFont,
                          onChanged: (value) =>
                              _apply(_draft.copyWith(headingFont: value)),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 22),
              _sectionLabel('NEW TIMER DEFAULTS', muted),
              _panel(
                theme,
                children: [
                  TextField(
                    key: const ValueKey('defaultTimerName'),
                    controller: _timerName,
                    decoration: const InputDecoration(
                      labelText: 'Timer name',
                      isDense: true,
                    ),
                    onChanged: (value) =>
                        _apply(_draft.copyWith(timerName: value)),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          key: const ValueKey('defaultIntervalName'),
                          controller: _intervalName,
                          decoration: const InputDecoration(
                            labelText: 'First interval name',
                            isDense: true,
                          ),
                          onChanged: (value) =>
                              _apply(_draft.copyWith(intervalName: value)),
                        ),
                      ),
                      const SizedBox(width: 12),
                      SizedBox(
                        width: 118,
                        child: TextField(
                          key: const ValueKey('defaultIntervalSeconds'),
                          controller: _intervalSeconds,
                          keyboardType: TextInputType.number,
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                          ],
                          decoration: const InputDecoration(
                            labelText: 'Seconds',
                            isDense: true,
                          ),
                          onChanged: (_) {
                            final value = _number(_intervalSeconds, 1, 599999);
                            if (value != null) {
                              _apply(_draft.copyWith(intervalSeconds: value));
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          key: const ValueKey('defaultRounds'),
                          controller: _rounds,
                          keyboardType: TextInputType.number,
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                          ],
                          decoration: const InputDecoration(
                            labelText: 'Rounds',
                            isDense: true,
                          ),
                          onChanged: (_) {
                            final value = _number(_rounds, 1, 99);
                            if (value != null) {
                              _apply(_draft.copyWith(rounds: value));
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          key: const ValueKey('defaultRest'),
                          controller: _rest,
                          keyboardType: TextInputType.number,
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                          ],
                          decoration: const InputDecoration(
                            labelText: 'Break between rounds (sec)',
                            isDense: true,
                          ),
                          onChanged: (_) {
                            final value = _number(_rest, 0, 5999);
                            if (value != null) {
                              _apply(_draft.copyWith(restSeconds: value));
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text('Interval colour', style: TextStyle(color: muted)),
                      for (var i = 0; i < kAccentPalette.length; i++)
                        InkWell(
                          key: ValueKey('intervalColorSwatch_$i'),
                          onTap: () => _apply(
                            _draft.copyWith(intervalColor: kAccentPalette[i]),
                          ),
                          borderRadius: BorderRadius.circular(20),
                          child: Container(
                            width: 26,
                            height: 26,
                            decoration: BoxDecoration(
                              color: kAccentPalette[i],
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: _draft.intervalColor == kAccentPalette[i]
                                    ? theme.colorScheme.onSurface
                                    : Colors.transparent,
                                width: 2,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  _defaultSoundDropdown(
                    key: const ValueKey('defaultBeginningSoundPicker'),
                    label: 'Beginning sound',
                    value: _draft.beginningSoundId,
                    onChanged: (value) =>
                        _apply(_draft.copyWith(beginningSoundId: value)),
                  ),
                  const SizedBox(height: 12),
                  _defaultSoundDropdown(
                    key: const ValueKey('defaultIntervalSoundPicker'),
                    label: 'Interval sound',
                    value: _draft.intervalSoundId,
                    onChanged: (value) =>
                        _apply(_draft.copyWith(intervalSoundId: value)),
                  ),
                  const SizedBox(height: 12),
                  _defaultSoundDropdown(
                    key: const ValueKey('defaultFinishSoundPicker'),
                    label: 'Finish sound',
                    value: _draft.finishSoundId,
                    onChanged: (value) =>
                        _apply(_draft.copyWith(finishSoundId: value)),
                  ),
                ],
              ),
              const SizedBox(height: 22),
              _sectionLabel('PLAYBACK', muted),
              _panel(
                theme,
                children: [
                  Row(
                    children: [
                      Icon(Icons.volume_up_rounded, size: 18, color: muted),
                      Expanded(
                        child: Slider(
                          key: const ValueKey('volumeSlider'),
                          value: _draft.volume,
                          onChanged: (value) =>
                              _apply(_draft.copyWith(volume: value)),
                        ),
                      ),
                      SizedBox(
                        width: 40,
                        child: Text(
                          '${(_draft.volume * 100).round()}%',
                          textAlign: TextAlign.right,
                          style: TextStyle(fontSize: 12, color: muted),
                        ),
                      ),
                    ],
                  ),
                  SwitchListTile(
                    key: const ValueKey('autoAdvanceSwitch'),
                    contentPadding: EdgeInsets.zero,
                    title: const Text(
                      'Start next timer automatically',
                      style: TextStyle(fontSize: 13),
                    ),
                    value: _draft.autoAdvance,
                    onChanged: (value) =>
                        _apply(_draft.copyWith(autoAdvance: value)),
                  ),
                  SwitchListTile(
                    key: const ValueKey('notificationsSwitch'),
                    contentPadding: EdgeInsets.zero,
                    title: const Text(
                      'Desktop notification when an interval ends',
                      style: TextStyle(fontSize: 13),
                    ),
                    value: _draft.notifications,
                    onChanged: (value) =>
                        _apply(_draft.copyWith(notifications: value)),
                  ),
                  SwitchListTile(
                    key: const ValueKey('pauseOnIdleSwitch'),
                    contentPadding: EdgeInsets.zero,
                    title: const Text(
                      'Pause focus timers after 5 min of no input',
                      style: TextStyle(fontSize: 13),
                    ),
                    value: _draft.pauseOnIdle,
                    onChanged: (value) =>
                        _apply(_draft.copyWith(pauseOnIdle: value)),
                  ),
                ],
              ),
              const SizedBox(height: 22),
              Row(
                children: [
                  Expanded(child: _sectionLabel('PRESETS', muted)),
                  IconButton(
                    key: const ValueKey('importPresetsButton'),
                    tooltip: 'Import presets',
                    onPressed: _importPresets,
                    icon: const Icon(Icons.file_download_outlined, size: 18),
                  ),
                  IconButton(
                    key: const ValueKey('exportPresetsButton'),
                    tooltip: 'Export presets',
                    onPressed: _exportPresets,
                    icon: const Icon(Icons.file_upload_outlined, size: 18),
                  ),
                  TextButton.icon(
                    key: const ValueKey('addPresetButton'),
                    onPressed: _addPreset,
                    icon: const Icon(Icons.add_rounded, size: 16),
                    label: const Text(
                      'Add preset',
                      style: TextStyle(fontSize: 12),
                    ),
                  ),
                ],
              ),
              _panel(
                theme,
                children: [
                  if (_draft.presets.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Text(
                        'No presets yet. Add one to fill the quick start list.',
                        style: TextStyle(fontSize: 12, color: muted),
                      ),
                    ),
                  for (final preset in _draft.presets)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        preset.custom
                            ? Icons.bookmark_added_rounded
                            : Icons.bookmark_rounded,
                        color: accent,
                      ),
                      title: Text(
                        preset.name,
                        style: theme.textTheme.titleSmall,
                      ),
                      subtitle: Text(
                        preset.summary,
                        style: const TextStyle(fontSize: 11),
                      ),
                      trailing: IconButton(
                        tooltip: 'Remove ${preset.name}',
                        onPressed: () => _apply(
                          _draft.copyWith(
                            presets: [
                              for (final other in _draft.presets)
                                if (other.name != preset.name) other,
                            ],
                          ),
                        ),
                        icon: const Icon(Icons.delete_outline_rounded),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Settings and presets are saved on this computer.',
                style: TextStyle(fontSize: 11, color: muted),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          key: const ValueKey('resetSettings'),
          onPressed: () => _apply(const MahaSettings()),
          child: const Text('Reset to defaults'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context),
          style: FilledButton.styleFrom(
            backgroundColor: accent,
            foregroundColor: Colors.white,
          ),
          child: const Text('Done'),
        ),
      ],
    );
  }

  /// Rainbow swatch that opens the custom colour picker. It shows a check
  /// when the chosen accent is not one of the palette colours.
  Widget _customSwatch(ThemeData theme) {
    final selected = !kAccentPalette.contains(_draft.accent);
    return InkWell(
      key: const ValueKey('customAccentSwatch'),
      onTap: _pickCustomAccent,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const SweepGradient(
            colors: [
              Colors.red,
              Colors.yellow,
              Colors.green,
              Colors.cyan,
              Colors.blue,
              Colors.purple,
              Colors.red,
            ],
          ),
          border: Border.all(
            color: selected ? theme.colorScheme.onSurface : Colors.transparent,
            width: 2,
          ),
        ),
        child: selected
            ? const Icon(Icons.check_rounded, size: 18, color: Colors.white)
            : null,
      ),
    );
  }

  /// Opens a hue, saturation and brightness picker. The chosen colour is
  /// applied only when the user presses Use colour.
  Future<void> _pickCustomAccent() async {
    var hsv = HSVColor.fromColor(_draft.accent);
    final hexController = TextEditingController(
      text: hexOfColor(hsv.toColor()),
    );
    final picked = await showDialog<Color>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) {
          final color = hsv.toColor();
          void update(HSVColor next) {
            setDialogState(() {
              hsv = next;
              hexController.text = hexOfColor(next.toColor());
            });
          }

          return AlertDialog(
            title: const Text('Custom colour'),
            content: SizedBox(
              width: 320,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    key: const ValueKey('customColorPreview'),
                    height: 48,
                    decoration: BoxDecoration(
                      color: color,
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const ValueKey('customColorHex'),
                    controller: hexController,
                    textCapitalization: TextCapitalization.characters,
                    inputFormatters: [
                      FilteringTextInputFormatter.allow(
                        RegExp('[0-9a-fA-F]'),
                      ),
                      LengthLimitingTextInputFormatter(6),
                    ],
                    decoration: const InputDecoration(
                      labelText: 'Hex code',
                      prefixText: '#',
                      isDense: true,
                    ),
                    onChanged: (text) {
                      final parsed = parseHexColor(text);
                      if (parsed != null) {
                        setDialogState(() {
                          hsv = HSVColor.fromColor(parsed);
                        });
                      }
                    },
                  ),
                  const SizedBox(height: 12),
                  _hsvSlider(
                    'Hue',
                    hsv.hue,
                    360,
                    (v) => update(hsv.withHue(v)),
                  ),
                  _hsvSlider(
                    'Saturation',
                    hsv.saturation * 100,
                    100,
                    (v) => update(hsv.withSaturation(v / 100)),
                  ),
                  _hsvSlider(
                    'Brightness',
                    hsv.value * 100,
                    100,
                    (v) => update(hsv.withValue(v / 100)),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogContext),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialogContext, color),
                child: const Text('Use colour'),
              ),
            ],
          );
        },
      ),
    );
    hexController.dispose();
    if (picked != null) _apply(_draft.copyWith(accent: picked));
  }

  Widget _hsvSlider(
    String label,
    double value,
    double max,
    ValueChanged<double> onChanged,
  ) {
    return Row(
      children: [
        SizedBox(width: 84, child: Text(label)),
        Expanded(
          child: Slider(
            min: 0,
            max: max,
            value: value.clamp(0, max).toDouble(),
            onChanged: onChanged,
          ),
        ),
      ],
    );
  }

  /// A sound dropdown for the defaults section.
  Widget _defaultSoundDropdown({
    required Key key,
    required String label,
    required String value,
    required ValueChanged<String> onChanged,
  }) {
    final known = widget.soundNames.containsKey(value);
    return DropdownButtonFormField<String>(
      key: key,
      initialValue: known ? value : 'system-alert',
      isExpanded: true,
      style: Theme.of(context).textTheme.bodyLarge,
      decoration: InputDecoration(labelText: label, isDense: true),
      items: [
        for (final entry in widget.soundNames.entries)
          DropdownMenuItem(
            value: entry.key,
            child: Text(entry.value, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (selected) {
        if (selected != null) onChanged(selected);
      },
    );
  }

  Widget _accentSwatch(ThemeData theme, int index, Color color) {
    final selected = _draft.accent == color;
    return InkWell(
      key: ValueKey('accentSwatch_$index'),
      onTap: () => _apply(_draft.copyWith(accent: color)),
      borderRadius: BorderRadius.circular(20),
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          color: color,
          shape: BoxShape.circle,
          border: Border.all(
            color: selected ? theme.colorScheme.onSurface : Colors.transparent,
            width: 2,
          ),
        ),
        child: selected
            ? const Icon(Icons.check_rounded, size: 18, color: Colors.white)
            : null,
      ),
    );
  }

  Widget _fontPicker({
    required Key key,
    required String label,
    required String value,
    required ValueChanged<String> onChanged,
  }) {
    return _FontPicker(
      key: key,
      label: label,
      value: value,
      onChanged: onChanged,
    );
  }

  Widget _sectionLabel(String text, Color muted) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Text(
      text,
      style: TextStyle(
        fontSize: 10,
        color: muted,
        fontWeight: FontWeight.w700,
        letterSpacing: 1.2,
      ),
    ),
  );

  Widget _panel(ThemeData theme, {required List<Widget> children}) => Container(
    width: double.infinity,
    padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
    decoration: BoxDecoration(
      color: theme.colorScheme.surface,
      borderRadius: BorderRadius.circular(10),
      border: Border.all(color: theme.dividerColor, width: .6),
    ),
    child: Material(
      type: MaterialType.transparency,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: children,
      ),
    ),
  );
}

/// Font name field with a list of every available font. Focusing the field
/// shows the full list; typing narrows it. Leaving the field without choosing
/// restores the current font name.
class _FontPicker extends StatefulWidget {
  const _FontPicker({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  State<_FontPicker> createState() => _FontPickerState();
}

class _FontPickerState extends State<_FontPicker> {
  final _controller = TextEditingController();
  final _focusNode = FocusNode();

  @override
  void initState() {
    super.initState();
    _controller.text = widget.value;
    _focusNode.addListener(_onFocusChanged);
  }

  @override
  void didUpdateWidget(_FontPicker oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.value != oldWidget.value && !_focusNode.hasFocus) {
      _controller.text = widget.value;
    }
  }

  @override
  void dispose() {
    _focusNode.removeListener(_onFocusChanged);
    _focusNode.dispose();
    _controller.dispose();
    super.dispose();
  }

  void _onFocusChanged() {
    if (_focusNode.hasFocus) {
      // Clearing the text opens the full list. Nothing changes until a font is
      // chosen or typed.
      if (_controller.text == widget.value) _controller.clear();
    } else if (_controller.text.trim().isEmpty) {
      _controller.text = widget.value;
    }
  }

  @override
  Widget build(BuildContext context) {
    return RawAutocomplete<String>(
      textEditingController: _controller,
      focusNode: _focusNode,
      optionsBuilder: (text) {
        final query = text.text.trim().toLowerCase();
        if (query.isEmpty) return kFontFamilies;
        return kFontFamilies.where((f) => f.toLowerCase().contains(query));
      },
      onSelected: widget.onChanged,
      fieldViewBuilder: (context, controller, focusNode, onFieldSubmitted) {
        return TextField(
          controller: controller,
          focusNode: focusNode,
          style: Theme.of(context).textTheme.bodyLarge,
          decoration: InputDecoration(
            labelText: widget.label,
            helperText: 'Any Google Font or installed system font',
            isDense: true,
          ),
          onChanged: (text) {
            final name = text.trim();
            if (name.isNotEmpty) widget.onChanged(name);
          },
          onSubmitted: (text) {
            onFieldSubmitted();
            final name = text.trim();
            if (name.isNotEmpty) widget.onChanged(name);
          },
        );
      },
      optionsViewBuilder: (context, onSelected, options) => Align(
        alignment: Alignment.topLeft,
        child: Material(
          elevation: 4,
          borderRadius: BorderRadius.circular(8),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 280, maxWidth: 320),
            child: ListView.builder(
              padding: EdgeInsets.zero,
              shrinkWrap: true,
              itemCount: options.length,
              itemBuilder: (context, index) {
                final option = options.elementAt(index);
                return ListTile(
                  dense: true,
                  title: Text(option),
                  onTap: () => onSelected(option),
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

/// Builds a custom quick-start preset.
class PresetEditorDialog extends StatefulWidget {
  const PresetEditorDialog({super.key});

  @override
  State<PresetEditorDialog> createState() => _PresetEditorDialogState();
}

class _PresetInterval {
  _PresetInterval({
    required String name,
    required int seconds,
    required this.color,
  }) : name = TextEditingController(text: name),
       seconds = TextEditingController(text: '$seconds');

  final TextEditingController name;
  final TextEditingController seconds;
  final Color color;

  void dispose() {
    name.dispose();
    seconds.dispose();
  }
}

class _PresetEditorDialogState extends State<PresetEditorDialog> {
  late final TextEditingController _name = TextEditingController(
    text: 'My preset',
  );
  late final TextEditingController _rounds = TextEditingController(text: '4');
  late final TextEditingController _rest = TextEditingController(text: '0');
  late final List<_PresetInterval> _intervals = [
    _PresetInterval(name: 'Focus', seconds: 600, color: kAccentPalette[0]),
  ];
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _rounds.dispose();
    _rest.dispose();
    for (final interval in _intervals) {
      interval.dispose();
    }
    super.dispose();
  }

  void _submit() {
    final rounds = int.tryParse(_rounds.text.trim());
    final rest = int.tryParse(_rest.text.trim());
    if (_name.text.trim().isEmpty ||
        rounds == null ||
        rounds < 1 ||
        rounds > 99 ||
        rest == null ||
        rest < 0 ||
        rest > 5999 ||
        _intervals.isEmpty) {
      setState(
        () => _error =
            'Add a name, at least one interval, and valid round/break values.',
      );
      return;
    }
    final segments = <TimerPresetSegment>[];
    for (final interval in _intervals) {
      final seconds = int.tryParse(interval.seconds.text.trim());
      if (interval.name.text.trim().isEmpty ||
          seconds == null ||
          seconds < 1 ||
          seconds > 599999) {
        setState(
          () => _error =
              'Each interval needs a name and duration of at least 1 second.',
        );
        return;
      }
      segments.add(
        TimerPresetSegment(
          name: interval.name.text.trim(),
          seconds: seconds,
          color: interval.color,
        ),
      );
    }
    Navigator.of(context).pop(
      TimerPreset(
        name: _name.text.trim(),
        segments: segments,
        rounds: rounds,
        restSeconds: rest,
        custom: true,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withAlpha(150);
    final accent = mahaAccent(context);
    return AlertDialog(
      titlePadding: const EdgeInsets.fromLTRB(28, 24, 20, 12),
      contentPadding: const EdgeInsets.fromLTRB(28, 8, 28, 12),
      actionsPadding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
      title: Row(
        children: [
          Expanded(
            child: Text('New preset', style: theme.textTheme.titleLarge),
          ),
          IconButton(
            tooltip: 'Close',
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.close_rounded, size: 19),
          ),
        ],
      ),
      content: SizedBox(
        width: (MediaQuery.sizeOf(context).width - 40).clamp(320.0, 520.0),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                key: const ValueKey('presetName'),
                controller: _name,
                decoration: const InputDecoration(
                  labelText: 'Preset name',
                  isDense: true,
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      key: const ValueKey('presetRounds'),
                      controller: _rounds,
                      keyboardType: TextInputType.number,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: const InputDecoration(
                        labelText: 'Rounds',
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextField(
                      key: const ValueKey('presetRest'),
                      controller: _rest,
                      keyboardType: TextInputType.number,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: const InputDecoration(
                        labelText: 'Break between rounds (sec)',
                        isDense: true,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'INTERVALS',
                      style: TextStyle(
                        fontSize: 10,
                        color: muted,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.2,
                      ),
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => setState(() {
                      _intervals.add(
                        _PresetInterval(
                          name: 'Interval ${_intervals.length + 1}',
                          seconds: 30,
                          color:
                              kAccentPalette[_intervals.length %
                                  kAccentPalette.length],
                        ),
                      );
                    }),
                    icon: const Icon(Icons.add_rounded, size: 16),
                    label: const Text(
                      'Add interval',
                      style: TextStyle(fontSize: 12),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              for (var i = 0; i < _intervals.length; i++) _intervalRow(i),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(
                  _error!,
                  style: TextStyle(
                    color: theme.colorScheme.error,
                    fontSize: 12,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          key: const ValueKey('savePreset'),
          onPressed: _submit,
          style: FilledButton.styleFrom(
            backgroundColor: accent,
            foregroundColor: Colors.white,
          ),
          child: const Text('Add preset'),
        ),
      ],
    );
  }

  Widget _intervalRow(int index) {
    final interval = _intervals[index];
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        children: [
          Container(
            width: 8,
            height: 30,
            decoration: BoxDecoration(
              color: interval.color,
              borderRadius: BorderRadius.circular(5),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 3,
            child: TextField(
              key: ValueKey('presetIntervalName_$index'),
              controller: interval.name,
              decoration: const InputDecoration(
                labelText: 'Interval name',
                isDense: true,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 2,
            child: TextField(
              key: ValueKey('presetIntervalSeconds_$index'),
              controller: interval.seconds,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(
                labelText: 'Seconds',
                isDense: true,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Remove interval',
            onPressed: _intervals.length == 1
                ? null
                : () => setState(() {
                    _intervals.removeAt(index).dispose();
                  }),
            icon: const Icon(Icons.remove_circle_outline_rounded, size: 19),
          ),
        ],
      ),
    );
  }
}
