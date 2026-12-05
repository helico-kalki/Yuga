import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'package:audioplayers/audioplayers.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'desktop_services.dart';
import 'settings.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initDesktopServices();
  runApp(const IntervalTimerApp());
}

const _settingsKey = 'maha.settings';
const _historyKey = 'maha.history';

/// Keeps the saved focus history bounded.
const _maxFocusRecords = 2000;

/// Formats a focus total such as `1h 05m` or `42m`.
String formatFocusTotal(int seconds) {
  final minutes = seconds ~/ 60;
  final hours = minutes ~/ 60;
  final rest = (minutes % 60).toString().padLeft(2, '0');
  return hours > 0 ? '${hours}h ${rest}m' : '${minutes}m';
}

const _fallbackSounds = <SoundChoice>[
  SoundChoice(id: 'system-alert', name: 'System alert', builtin: true),
  SoundChoice(id: 'none', name: 'No sound', builtin: true),
];
/// Built-in melodies, synthesised once as WAVs so they need no assets. The
/// first one is the default finish sound.
final _melodySounds = <SoundChoice>[
  SoundChoice(
    id: 'finished-chime',
    name: 'Finished chime',
    builtin: true,
    bytes: _buildMelodyWav(const [
      _Note(0, 1318.5, 6),
      _Note(0.3, 2093, 5),
    ], 1.6),
    mimeType: 'audio/wav',
  ),
  SoundChoice(
    id: 'ascending',
    name: 'Ascending',
    builtin: true,
    bytes: _buildMelodyWav(const [
      _Note(0, 523.25, 5),
      _Note(0.18, 659.25, 5),
      _Note(0.36, 783.99, 5),
      _Note(0.54, 1046.5, 4),
    ], 1.8),
    mimeType: 'audio/wav',
  ),
  SoundChoice(
    id: 'bells',
    name: 'Bells',
    builtin: true,
    bytes: _buildMelodyWav(const [
      _Note(0, 880, 3.5),
      _Note(0.4, 1318.5, 3.5),
      _Note(0.8, 1760, 3),
    ], 2.0),
    mimeType: 'audio/wav',
  ),
  SoundChoice(
    id: 'marimba',
    name: 'Marimba',
    builtin: true,
    bytes: _buildMelodyWav(const [
      _Note(0, 587.33, 9),
      _Note(0.15, 739.99, 9),
      _Note(0.3, 880, 9),
      _Note(0.45, 1174.66, 8),
    ], 1.2),
    mimeType: 'audio/wav',
  ),
  SoundChoice(
    id: 'lullaby',
    name: 'Lullaby',
    builtin: true,
    bytes: _buildMelodyWav(const [
      _Note(0, 659.25, 2.5),
      _Note(0.5, 783.99, 2.5),
      _Note(1.0, 659.25, 2.5),
      _Note(1.5, 523.25, 2),
    ], 2.4),
    mimeType: 'audio/wav',
  ),
  SoundChoice(
    id: 'fanfare',
    name: 'Fanfare',
    builtin: true,
    bytes: _buildMelodyWav(const [
      _Note(0, 523.25, 4),
      _Note(0.2, 523.25, 4),
      _Note(0.4, 783.99, 3),
      _Note(0.8, 1046.5, 2.5),
    ], 2.0),
    mimeType: 'audio/wav',
  ),
];

/// One note of a built-in melody: when it starts (seconds), its pitch, and how
/// quickly it fades.
class _Note {
  const _Note(this.start, this.frequency, this.decay);
  final double start;
  final double frequency;
  final double decay;
}

Uint8List _buildMelodyWav(List<_Note> notes, double seconds) {
  const sampleRate = 44100;
  final frames = (sampleRate * seconds).round();
  final bytes = ByteData(44 + frames * 2);
  void writeAscii(int offset, String text) {
    for (var i = 0; i < text.length; i++) {
      bytes.setUint8(offset + i, text.codeUnitAt(i));
    }
  }

  writeAscii(0, 'RIFF');
  bytes.setUint32(4, 36 + frames * 2, Endian.little);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  bytes.setUint32(16, 16, Endian.little);
  bytes.setUint16(20, 1, Endian.little); // PCM
  bytes.setUint16(22, 1, Endian.little); // mono
  bytes.setUint32(24, sampleRate, Endian.little);
  bytes.setUint32(28, sampleRate * 2, Endian.little);
  bytes.setUint16(32, 2, Endian.little);
  bytes.setUint16(34, 16, Endian.little);
  writeAscii(36, 'data');
  bytes.setUint32(40, frames * 2, Endian.little);
  for (var i = 0; i < frames; i++) {
    final t = i / sampleRate;
    var sample = 0.0;
    for (final note in notes) {
      sample += _chimeNote(t, note);
    }
    bytes.setInt16(
      44 + i * 2,
      (sample.clamp(-1.0, 1.0) * 32767).round(),
      Endian.little,
    );
  }
  return bytes.buffer.asUint8List();
}

double _chimeNote(double t, _Note note) {
  if (t < note.start) return 0;
  final local = t - note.start;
  final envelope = math.exp(-note.decay * local) * math.min(1.0, local / 0.005);
  return 0.4 * envelope * math.sin(2 * math.pi * note.frequency * local);
}

const _supportedAudioExtensions = <String>[
  'mp3',
  'wav',
  'ogg',
  'oga',
  'opus',
  'm4a',
  'aac',
  'flac',
  'aiff',
  'wma',
];

/// How often running timers refresh. At roughly 60 Hz the ring and clock move
/// in step with the display instead of stepping once per coarse tick.
const _tickInterval = Duration(milliseconds: 16);

/// Running focus timers pause after this long without keyboard or mouse input.
const _idlePauseAfter = Duration(minutes: 3);

/// Idle time is checked about every five seconds, not on every tick.
const _idleCheckEvery = 300;

class SoundChoice {
  const SoundChoice({
    required this.id,
    required this.name,
    this.builtin = false,
    this.bytes,
    this.filePath,
    this.mimeType,
    this.duration,
  });

  final String id;
  final String name;
  final bool builtin;
  final Uint8List? bytes;
  final String? filePath;
  final String? mimeType;
  final Duration? duration;
}

class IntervalTimerApp extends StatefulWidget {
  const IntervalTimerApp({super.key});

  @override
  State<IntervalTimerApp> createState() => _IntervalTimerAppState();
}

class _IntervalTimerAppState extends State<IntervalTimerApp> {
  MahaSettings _settings = const MahaSettings();
  List<FocusRecord> _history = [];
  SharedPreferences? _prefs;

  @override
  void initState() {
    super.initState();
    _loadStored();
  }

  Future<void> _loadStored() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    final settingsJson = prefs.getString(_settingsKey);
    final historyJson = prefs.getString(_historyKey);
    setState(() {
      _prefs = prefs;
      // Corrupt saved data should not stop the app; start from defaults.
      try {
        if (settingsJson != null) {
          _settings = MahaSettings.fromJson(
            jsonDecode(settingsJson) as Map<String, dynamic>,
          );
        }
        if (historyJson != null) {
          _history = [
            for (final record in jsonDecode(historyJson) as List)
              FocusRecord.fromJson(record as Map<String, dynamic>),
          ];
        }
      } on Object {
        _settings = const MahaSettings();
        _history = [];
      }
    });
  }

  void _updateSettings(MahaSettings settings) {
    setState(() => _settings = settings);
    _prefs?.setString(_settingsKey, jsonEncode(settings.toJson()));
  }

  void _recordFocus(int seconds) {
    setState(() {
      _history = [
        ..._history,
        FocusRecord(endedAt: DateTime.now(), seconds: seconds),
      ];
      if (_history.length > _maxFocusRecords) {
        _history = _history.sublist(_history.length - _maxFocusRecords);
      }
    });
    _prefs?.setString(
      _historyKey,
      jsonEncode([for (final record in _history) record.toJson()]),
    );
  }

  /// Brightness the app is actually showing, which matters when the theme mode
  /// follows the system.
  Brightness _effectiveBrightness(BuildContext context) {
    switch (_settings.themeMode) {
      case ThemeMode.light:
        return Brightness.light;
      case ThemeMode.dark:
        return Brightness.dark;
      case ThemeMode.system:
        return MediaQuery.maybePlatformBrightnessOf(context) ?? Brightness.dark;
    }
  }

  void _toggleTheme(BuildContext context) {
    final dark = _effectiveBrightness(context) == Brightness.dark;
    _updateSettings(
      _settings.copyWith(themeMode: dark ? ThemeMode.light : ThemeMode.dark),
    );
  }

  /// Keeps zoom in steps and inside the allowed range.
  void _setZoom(double zoom) {
    final stepped = (zoom / kZoomStep).round() * kZoomStep;
    final clamped = stepped.clamp(kMinZoom, kMaxZoom).toDouble();
    if ((clamped - _settings.zoom).abs() < 0.001) return;
    _updateSettings(_settings.copyWith(zoom: clamped));
  }

  /// Ctrl + mouse wheel zooms in and out.
  void _onPointerSignal(PointerSignalEvent event) {
    if (event is! PointerScrollEvent) return;
    if (!HardwareKeyboard.instance.isControlPressed) return;
    final direction = event.scrollDelta.dy > 0 ? -1 : 1;
    _setZoom(_settings.zoom + direction * kZoomStep);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Maha',
      debugShowCheckedModeBanner: false,
      themeMode: _settings.themeMode,
      theme: _buildTheme(Brightness.light),
      darkTheme: _buildTheme(Brightness.dark),
      builder: (context, child) => CallbackShortcuts(
        bindings: <ShortcutActivator, VoidCallback>{
          const SingleActivator(LogicalKeyboardKey.equal, control: true): () =>
              _setZoom(_settings.zoom + kZoomStep),
          const SingleActivator(LogicalKeyboardKey.add, control: true): () =>
              _setZoom(_settings.zoom + kZoomStep),
          const SingleActivator(LogicalKeyboardKey.numpadAdd, control: true): () =>
              _setZoom(_settings.zoom + kZoomStep),
          const SingleActivator(LogicalKeyboardKey.minus, control: true): () =>
              _setZoom(_settings.zoom - kZoomStep),
          const SingleActivator(LogicalKeyboardKey.numpadSubtract, control: true): () =>
              _setZoom(_settings.zoom - kZoomStep),
          const SingleActivator(LogicalKeyboardKey.digit0, control: true): () =>
              _setZoom(1.0),
        },
        child: Listener(
          onPointerSignal: _onPointerSignal,
          child: _guiScaled(context, child!, _settings.zoom),
        ),
      ),
      home: Builder(
        builder: (context) => TimerDashboard(
          settings: _settings,
          onSettingsChanged: _updateSettings,
          onToggleTheme: () => _toggleTheme(context),
          history: _history,
          onFocusCompleted: _recordFocus,
        ),
      ),
    );
  }

  /// Scales the GUI text by [scale]. The window keeps its size, and the
  /// layout reflows around the larger text instead of being cropped.
  Widget _guiScaled(BuildContext context, Widget child, double scale) {
    if (scale == 1.0) return child;
    final media = MediaQuery.of(context);
    return MediaQuery(
      data: media.copyWith(textScaler: TextScaler.linear(scale)),
      child: child,
    );
  }

  ThemeData _buildTheme(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    const darkBackground = Color(0xFF232323);
    const darkSurface = Color(0xFF333333);
    const darkBorder = Color(0xFF404040);
    const lightBackground = Color(0xFFFFFFFF);
    const lightSurface = Color(0xFFEEEEEE);
    const lightBorder = Color(0xFFDDDDDD);
    final foreground = dark ? const Color(0xFFE0E0E0) : const Color(0xFF1A1A1A);
    final background = dark ? darkBackground : lightBackground;
    final surface = dark ? darkSurface : lightSurface;
    final border = dark ? darkBorder : lightBorder;
    final accent = _settings.accent;
    final scheme = ColorScheme.fromSeed(
      seedColor: accent,
      brightness: brightness,
      surface: background,
    );
    final bodyText = textThemeFor(
      _settings.bodyFont,
      ThemeData(brightness: brightness).textTheme,
    );
    TextStyle heading({
      required double fontSize,
      required FontWeight fontWeight,
    }) => fontStyleFor(
      _settings.headingFont,
      textStyle: TextStyle(
        fontSize: fontSize,
        fontWeight: fontWeight,
        color: foreground,
      ),
    );
    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme.copyWith(
        primary: accent,
        secondary: const Color(0xFF0094FF),
      ),
      scaffoldBackgroundColor: background,
      fontFamily: _settings.bodyFont,
      textTheme: bodyText
          .apply(bodyColor: foreground, displayColor: foreground)
          .copyWith(
            headlineLarge: heading(fontSize: 32, fontWeight: FontWeight.w700),
            headlineMedium: heading(fontSize: 28, fontWeight: FontWeight.w700),
            headlineSmall: heading(fontSize: 24, fontWeight: FontWeight.w700),
            titleLarge: heading(fontSize: 20, fontWeight: FontWeight.w600),
            titleMedium: heading(fontSize: 16, fontWeight: FontWeight.w600),
          ),
      extensions: [MahaTheme(accent: accent)],
      appBarTheme: AppBarTheme(
        backgroundColor: surface,
        foregroundColor: foreground,
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border, width: .6),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surface,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: accent),
        ),
      ),
      dividerColor: border,
    );
  }
}

class TimerSegment {
  TimerSegment({
    required this.name,
    required this.seconds,
    required this.color,
    this.soundId = 'none',
  });
  final String name;
  final int seconds;
  final Color color;

  /// Sound played when this interval ends; 'none' keeps it silent.
  final String soundId;
}

class TimerSession {
  TimerSession({
    required this.id,
    required this.name,
    required this.segments,
    required this.repetitions,
    required this.restSeconds,
    this.beginningSoundId = 'none',
    this.finishSoundId,
  });

  final int id;
  String name;
  List<TimerSegment> segments;
  int repetitions;
  int restSeconds;

  /// Sound played when this timer starts.
  String beginningSoundId;

  /// Sound for the final phase when the whole timer completes. Falls back to
  /// the sound of that phase when null.
  String? finishSoundId;
  int repetition = 0;
  int segmentIndex = 0;
  bool inRest = false;
  bool isRunning = false;
  bool isPaused = false;
  bool isComplete = false;
  DateTime? _phaseEndsAt;
  int _pausedRemainingMs = 0;

  TimerSegment get currentSegment => segments[segmentIndex];
  String get phaseName => inRest ? 'Break' : currentSegment.name;
  Color get phaseColor =>
      inRest ? const Color(0xFF0094FF) : currentSegment.color;
  int get phaseSeconds => inRest ? restSeconds : currentSegment.seconds;

  /// Sound that plays when the phase currently on screen finishes. Breaks are
  /// silent, and so are intervals without a sound of their own.
  String get phaseSoundId => inRest ? 'none' : currentSegment.soundId;
  int get remainingMilliseconds {
    if (isPaused) return _pausedRemainingMs;
    if (!isRunning || _phaseEndsAt == null) return phaseSeconds * 1000;
    return math.max(0, _phaseEndsAt!.difference(DateTime.now()).inMilliseconds);
  }

  int get remainingSeconds => (remainingMilliseconds / 1000).ceil();
  int get totalSeconds =>
      segments.fold<int>(0, (sum, segment) => sum + segment.seconds) *
          repetitions +
      math.max(0, repetitions - 1) * restSeconds;

  TimerDraft toDraft() => TimerDraft(
    name: name,
    segments: [
      for (final segment in segments)
        TimerSegment(
          name: segment.name,
          seconds: segment.seconds,
          color: segment.color,
          soundId: segment.soundId,
        ),
    ],
    repetitions: repetitions,
    restSeconds: restSeconds,
    beginningSoundId: beginningSoundId,
    finishSoundId: finishSoundId,
  );

  void applyDraft(TimerDraft draft) {
    final wasRunning = isRunning;
    final wasPaused = isPaused;
    name = draft.name;
    segments = [
      for (final segment in draft.segments)
        TimerSegment(
          name: segment.name,
          seconds: segment.seconds,
          color: segment.color,
          soundId: segment.soundId,
        ),
    ];
    repetitions = draft.repetitions;
    restSeconds = draft.restSeconds;
    beginningSoundId = draft.beginningSoundId;
    finishSoundId = draft.finishSoundId;
    reset();
    if (wasRunning) {
      start();
    } else if (wasPaused) {
      isPaused = true;
      _pausedRemainingMs = phaseSeconds * 1000;
    }
  }

  void start() {
    if (isComplete) reset();
    isRunning = true;
    isPaused = false;
    _phaseEndsAt = DateTime.now().add(
      Duration(
        milliseconds: _pausedRemainingMs > 0
            ? _pausedRemainingMs
            : phaseSeconds * 1000,
      ),
    );
    _pausedRemainingMs = 0;
  }

  void pause() {
    _pausedRemainingMs = remainingMilliseconds;
    _phaseEndsAt = null;
    isRunning = false;
    isPaused = true;
  }

  void resume() {
    if (!isPaused) return;
    isPaused = false;
    isRunning = true;
    _phaseEndsAt = DateTime.now().add(
      Duration(milliseconds: _pausedRemainingMs),
    );
    _pausedRemainingMs = 0;
  }

  void reset() {
    isRunning = false;
    isPaused = false;
    isComplete = false;
    inRest = false;
    repetition = 0;
    segmentIndex = 0;
    _phaseEndsAt = null;
    _pausedRemainingMs = 0;
  }

  bool skip() {
    if (!isRunning && !isPaused) return false;
    final nextBase = DateTime.now();
    if (!_advance()) return true;
    if (isRunning) _phaseEndsAt = nextBase.add(Duration(seconds: phaseSeconds));
    if (isPaused) _pausedRemainingMs = phaseSeconds * 1000;
    return false;
  }

  /// Advances elapsed phases against their original deadlines to avoid drift.
  bool tick(DateTime now) {
    if (!isRunning || _phaseEndsAt == null) return false;
    var ended = false;
    while (_phaseEndsAt != null && !now.isBefore(_phaseEndsAt!)) {
      final nextBase = _phaseEndsAt!;
      if (!_advance()) return true;
      _phaseEndsAt = nextBase.add(Duration(seconds: phaseSeconds));
      ended = true;
    }
    return ended;
  }

  bool _advance() {
    if (inRest) {
      inRest = false;
      segmentIndex = 0;
      return true;
    }
    if (segmentIndex + 1 < segments.length) {
      segmentIndex++;
      return true;
    }
    if (repetition + 1 >= repetitions) {
      isRunning = false;
      isPaused = false;
      isComplete = true;
      _phaseEndsAt = null;
      _pausedRemainingMs = 0;
      return false;
    }
    repetition++;
    segmentIndex = 0;
    inRest = restSeconds > 0;
    return true;
  }
}

class TimerDashboard extends StatefulWidget {
  const TimerDashboard({
    super.key,
    required this.settings,
    required this.onSettingsChanged,
    required this.onToggleTheme,
    required this.history,
    required this.onFocusCompleted,
  });
  final MahaSettings settings;
  final ValueChanged<MahaSettings> onSettingsChanged;
  final VoidCallback onToggleTheme;
  final List<FocusRecord> history;

  /// Called with the length in seconds of each finished focus interval.
  final ValueChanged<int> onFocusCompleted;

  @override
  State<TimerDashboard> createState() => _TimerDashboardState();
}

class _TimerDashboardState extends State<TimerDashboard> {
  final List<TimerSession> _sessions = [];
  Timer? _ticker;
  int _nextId = 1;
  final Map<String, SoundChoice> _sounds = {
    for (final sound in [..._fallbackSounds, ..._melodySounds])
      sound.id: sound,
  };
  final AudioPlayer _audioPlayer = AudioPlayer();
  String? _soundError;
  int _idleChecks = 0;
  bool _pipActive = false;
  TimerSession? _pipPick;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(_tickInterval, (_) {
      final now = DateTime.now();
      var changed = false;
      TimerSession? autoAdvanceFrom;
      for (final session in _sessions) {
        final endingSound = session.phaseSoundId;
        final endingName = session.phaseName;
        final endingSeconds = session.phaseSeconds;
        final endingIsBreak = session.inRest;
        final finished = session.tick(now);
        if (finished) {
          changed = true;
          _playSound(
            session.isComplete
                ? (session.finishSoundId ?? endingSound)
                : endingSound,
          );
          if (!endingIsBreak) widget.onFocusCompleted(endingSeconds);
          if (widget.settings.notifications) {
            showDesktopNotification(session.name, '$endingName finished');
          }
          if (session.isComplete && widget.settings.autoAdvance) {
            autoAdvanceFrom = session;
          }
        } else if (session.isRunning) {
          changed = true;
        }
      }
      if (autoAdvanceFrom != null) _startNextIdle(autoAdvanceFrom);
      if (widget.settings.pauseOnIdle && ++_idleChecks % _idleCheckEvery == 0) {
        changed = _pauseIfIdle() || changed;
      }
      if (_pipActive) {
        if (pipIsOpen()) {
          _syncPip();
        } else {
          _pipActive = false;
          changed = true;
        }
      }
      final command = pipTakeCommand();
      if (command != null) _pipCommand(command);
      if (changed && mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _audioPlayer.dispose();
    super.dispose();
  }

  Future<void> _playSound(String soundId) async {
    if (soundId == 'none') {
      return;
    }
    final sound = _sounds[soundId];
    if (sound == null || sound.id == 'system-alert') {
      try {
        await SystemSound.play(SystemSoundType.alert);
      } catch (_) {
        // Some hosts do not provide a system alert sound.
      }
      return;
    }
    try {
      await _audioPlayer.stop();
      await _audioPlayer.setVolume(widget.settings.volume);
      if (sound.bytes != null) {
        await _audioPlayer.setSourceBytes(
          sound.bytes!,
          mimeType: sound.mimeType,
        );
      } else if (sound.filePath != null) {
        await _audioPlayer.setSourceDeviceFile(
          sound.filePath!,
          mimeType: sound.mimeType,
        );
      }
      await _audioPlayer.resume();
    } catch (_) {
      if (mounted) {
        setState(() => _soundError = 'Could not play ${sound.name}.');
      }
    }
  }

  /// Reads a sound's length with a throwaway player. Null when unknown.
  Future<Duration?> _measureSound(
    Uint8List? bytes,
    String? filePath,
    String? mimeType,
  ) async {
    final probe = AudioPlayer();
    try {
      if (bytes != null) {
        await probe.setSourceBytes(bytes, mimeType: mimeType);
      } else if (filePath != null) {
        await probe.setSourceDeviceFile(filePath, mimeType: mimeType);
      } else {
        return null;
      }
      return await probe.getDuration();
    } catch (_) {
      return null;
    } finally {
      await probe.dispose();
    }
  }

  Future<void> _importSounds() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: _supportedAudioExtensions,
        allowMultiple: true,
        withData: true,
      );
      if (result == null || !mounted) {
        return;
      }
      final imported = <SoundChoice>[];
      for (final file in result.files) {
        final extension = (file.extension ?? '').toLowerCase();
        if (!_supportedAudioExtensions.contains(extension)) {
          continue;
        }
        final bytes = file.bytes;
        final path = file.path;
        if (bytes == null && path == null) {
          continue;
        }
        final id =
            'import-${DateTime.now().microsecondsSinceEpoch}-${imported.length}';
        imported.add(
          SoundChoice(
            id: id,
            name: file.name,
            bytes: bytes,
            filePath: bytes == null ? path : null,
            duration: await _measureSound(
              bytes,
              bytes == null ? path : null,
              _mimeTypeForExtension(extension),
            ),
            mimeType: _mimeTypeForExtension(extension),
          ),
        );
      }
      if (imported.isEmpty) {
        setState(
          () =>
              _soundError = 'No readable supported audio files were selected.',
        );
        return;
      }
      setState(() {
        for (final sound in imported) {
          _sounds[sound.id] = sound;
        }
        _soundError = null;
      });
    } catch (error) {
      if (mounted) {
        setState(() => _soundError = 'Could not import audio: $error');
      }
    }
  }

  Future<void> _manageSounds() async {
    final accent = mahaAccent(context);
    final action = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(
          'Sound library',
          style: _displayStyle(dialogContext, fontWeight: FontWeight.w700),
        ),
        content: SizedBox(
          width: 500,
          child: ListView(
            shrinkWrap: true,
            children: [
              for (final sound in _sounds.values)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    sound.builtin
                        ? Icons.notifications_active_rounded
                        : Icons.audio_file_rounded,
                    color: accent,
                  ),
                  title: Text(
                    sound.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  subtitle: Text(
                    sound.id == 'none'
                        ? 'Built-in'
                        : sound.builtin
                        ? 'Built-in system sound'
                        : 'Imported audio',
                    style: const TextStyle(fontSize: 12),
                  ),
                  trailing: Wrap(
                    children: [
                      IconButton(
                        tooltip: 'Preview ${sound.name}',
                        onPressed: () => _playSound(sound.id),
                        icon: const Icon(Icons.play_arrow_rounded),
                      ),
                      if (!sound.builtin)
                        IconButton(
                          tooltip: 'Remove ${sound.name}',
                          onPressed: () => Navigator.pop(
                            dialogContext,
                            'remove:${sound.id}',
                          ),
                          icon: const Icon(Icons.delete_outline_rounded),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Done'),
          ),
          FilledButton.icon(
            onPressed: () => Navigator.pop(dialogContext, 'import'),
            icon: const Icon(Icons.upload_file_rounded),
            label: const Text('Import audio'),
          ),
        ],
      ),
    );
    if (!mounted || action == null) return;
    if (action == 'import') {
      await _importSounds();
      if (mounted) await _manageSounds();
    } else if (action.startsWith('remove:')) {
      final id = action.substring('remove:'.length);
      setState(() {
        _sounds.remove(id);
        for (final session in _sessions) {
          if (session.beginningSoundId == id) {
            session.beginningSoundId = 'system-alert';
          }
          if (session.finishSoundId == id) session.finishSoundId = null;
          session.segments = [
            for (final segment in session.segments)
              segment.soundId == id
                  ? TimerSegment(
                      name: segment.name,
                      seconds: segment.seconds,
                      color: segment.color,
                      soundId: widget.settings.intervalSoundId,
                    )
                  : segment,
          ];
        }
        _soundError = null;
      });
      await _manageSounds();
    }
  }

  String? _mimeTypeForExtension(String extension) => switch (extension) {
    'mp3' => 'audio/mpeg',
    'wav' => 'audio/wav',
    'ogg' || 'oga' => 'audio/ogg',
    'opus' => 'audio/opus',
    'm4a' => 'audio/mp4',
    'aac' => 'audio/aac',
    'flac' => 'audio/flac',
    'aiff' => 'audio/aiff',
    'wma' => 'audio/x-ms-wma',
    _ => null,
  };

  Future<void> _createTimer() async {
    final draft = await showDialog<TimerDraft>(
      context: context,
      builder: (_) => TimerEditorDialog(
        sounds: _sounds,
        settings: widget.settings,
        onPreviewSound: _playSound,
        onManageSounds: _manageSounds,
      ),
    );
    if (draft == null || !mounted) return;
    _startTimer(draft);
  }

  Future<void> _openSettings() async {
    await showDialog<void>(
      context: context,
      builder: (_) => SettingsDialog(
        settings: widget.settings,
        soundNames: {for (final sound in _sounds.values) sound.id: sound.name},
        onChanged: widget.onSettingsChanged,
      ),
    );
  }

  void _startTimer(TimerDraft draft) {
    setState(
      () => _sessions.insert(
        0,
        TimerSession(
          id: _nextId++,
          name: draft.name,
          segments: draft.segments,
          repetitions: draft.repetitions,
          restSeconds: draft.restSeconds,
          beginningSoundId: draft.beginningSoundId,
          finishSoundId: draft.finishSoundId,
        ),
      ),
    );
  }

  void _duplicateTimer(TimerSession session) {
    final draft = session.toDraft();
    _startTimer(
      TimerDraft(
        name: '${draft.name} copy',
        segments: draft.segments,
        repetitions: draft.repetitions,
        restSeconds: draft.restSeconds,
        beginningSoundId: draft.beginningSoundId,
        finishSoundId: draft.finishSoundId,
      ),
    );
  }

  Future<void> _editTimer(TimerSession session) async {
    final draft = await showDialog<TimerDraft>(
      context: context,
      builder: (_) => TimerEditorDialog(
        initialDraft: session.toDraft(),
        isEditing: true,
        timerIsActive: session.isRunning || session.isPaused,
        sounds: _sounds,
        settings: widget.settings,
        onPreviewSound: _playSound,
        onManageSounds: _manageSounds,
      ),
    );
    if (draft == null || !mounted) return;
    setState(() => session.applyDraft(draft));
  }

  void _showFullscreen(TimerSession session) {
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (fullscreenContext) => Dialog.fullscreen(
        child: TimerFullscreenView(
          session: session,
          sounds: _sounds,
          onToggle: () => _toggle(session),
          onReset: () => setState(session.reset),
          onSkip: () => _skip(session),
          onEdit: () => _editTimer(session),
          onClose: () => Navigator.of(fullscreenContext).pop(),
        ),
      ),
    );
  }

  void _reorderPresets(int oldIndex, int newIndex) {
    final presets = [...widget.settings.presets];
    presets.insert(newIndex, presets.removeAt(oldIndex));
    widget.onSettingsChanged(widget.settings.copyWith(presets: presets));
  }

  void _addPreset(TimerPreset preset) {
    _startTimer(
      TimerDraft(
        name: preset.name,
        segments: [
          for (final segment in preset.segments)
            TimerSegment(
              name: segment.name,
              seconds: segment.seconds,
              color: segment.color,
              soundId: widget.settings.intervalSoundId,
            ),
        ],
        repetitions: preset.rounds,
        restSeconds: preset.restSeconds,
        beginningSoundId: widget.settings.beginningSoundId,
        finishSoundId: widget.settings.finishSoundId,
      ),
    );
  }

  /// The timer shown in picture-in-picture: the one the user browsed to,
  /// otherwise the first running timer, otherwise the first timer.
  TimerSession? _pipSession() {
    final pick = _pipPick;
    if (pick != null && _sessions.contains(pick)) return pick;
    for (final session in _sessions) {
      if (session.isRunning) return session;
    }
    return _sessions.isEmpty ? null : _sessions.first;
  }

  void _syncPip() {
    final session = _pipSession();
    final payload = <String, Object?>{
      'clock': session == null
          ? '--:--'
          : _formatClock(session.remainingSeconds),
      'name': session?.name ?? 'No timers',
      'phase': session == null
          ? ''
          : session.isComplete
          ? 'All done'
          : session.phaseName,
      'progress': session == null ? 0.0 : _sessionProgress(session),
      'running': session?.isRunning ?? false,
      'color': '#${hexOfColor(session?.phaseColor ?? mahaAccent(context))}',
      'index': session == null ? 0 : _sessions.indexOf(session) + 1,
      'count': _sessions.length,
    };
    pipUpdate(jsonEncode(payload));
  }

  /// Runs a command sent from the picture-in-picture window.
  void _pipCommand(String command) {
    final session = _pipSession();
    switch (command) {
      case 'toggle':
        if (session != null) _toggle(session);
      case 'skip':
        if (session != null) _skip(session);
      case 'reset':
        if (session != null) setState(session.reset);
      case 'prev':
        _pipStep(-1);
      case 'next':
        _pipStep(1);
      case 'exit':
        _togglePip();
    }
  }

  void _pipStep(int delta) {
    final current = _pipSession();
    if (current == null) return;
    final count = _sessions.length;
    final index = _sessions.indexOf(current);
    setState(() {
      _pipPick = _sessions[(index + delta + count) % count];
    });
  }

  /// Digits 1-9 start or pause that timer card. Shift + digit opens its
  /// fullscreen view.
  Map<ShortcutActivator, VoidCallback> _digitShortcuts() {
    return {
      for (var i = 0; i < _digitKeys.length; i++) ...{
        SingleActivator(_digitKeys[i]): () {
          if (i < _sessions.length) _toggle(_sessions[i]);
        },
        SingleActivator(_digitKeys[i], shift: true): () {
          if (i < _sessions.length) _showFullscreen(_sessions[i]);
        },
      },
    };
  }

  void _showShortcutHelp() {
    const shortcuts = <(String, String)>[
      ('Space', 'Start or pause the selected timer'),
      ('S', 'Skip the current phase'),
      ('R', 'Reset the timer'),
      ('Ctrl+N', 'New timer'),
      ('Ctrl+,', 'Settings'),
      ('Ctrl+M', 'Manage sounds'),
      ('Ctrl+T', 'Toggle light and dark theme'),
      ('Ctrl+P', 'Picture-in-picture (where supported)'),
      ('Ctrl++ / Ctrl+-', 'Increase and decrease GUI scale'),
      ('Ctrl+0', 'Reset GUI scale to 100%'),
      ('Ctrl+Scroll', 'Change GUI scale with the mouse wheel'),
      ('1 - 9', 'Start or pause that timer card'),
      ('Shift+1 - 9', 'Open that timer fullscreen'),
      ('Ctrl+/', 'Show this list'),
    ];
    showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Keyboard shortcuts'),
        content: SizedBox(
          width: 420,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final (keys, action) in shortcuts)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(action),
                  trailing: Text(
                    keys,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  void _togglePip() {
    if (_pipActive) {
      pipExit();
      setState(() => _pipActive = false);
      return;
    }
    if (!pipEnter()) return;
    setState(() {
      _pipActive = true;
      _pipPick = null;
    });
    _syncPip();
  }

  Widget _buildPip() {
    final session = _pipSession();
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.space): () =>
            _pipCommand('toggle'),
        const SingleActivator(LogicalKeyboardKey.keyS): () =>
            _pipCommand('skip'),
        const SingleActivator(LogicalKeyboardKey.keyR): () =>
            _pipCommand('reset'),
        const SingleActivator(LogicalKeyboardKey.arrowLeft): () =>
            _pipCommand('prev'),
        const SingleActivator(LogicalKeyboardKey.arrowRight): () =>
            _pipCommand('next'),
        const SingleActivator(LogicalKeyboardKey.keyP, control: true): () =>
            _pipCommand('exit'),
      },
      child: Focus(
        autofocus: true,
        child: Scaffold(
          body: _PipView(
            session: session,
            index: session == null ? 0 : _sessions.indexOf(session) + 1,
            count: _sessions.length,
            onCommand: _pipCommand,
          ),
        ),
      ),
    );
  }

  void _toggle(TimerSession session) {
    setState(() {
      if (session.isRunning) {
        session.pause();
      } else if (session.isPaused) {
        session.resume();
      } else {
        session.start();
        _playSound(session.beginningSoundId);
      }
    });
  }

  /// Starts the next timer that is idle, after [finished] completes.
  void _startNextIdle(TimerSession finished) {
    final index = _sessions.indexOf(finished);
    for (var offset = 1; offset < _sessions.length; offset++) {
      final next = _sessions[(index + offset) % _sessions.length];
      if (!next.isRunning && !next.isPaused && !next.isComplete) {
        next.start();
        return;
      }
    }
  }

  /// Pauses running focus timers after a long stretch without input.
  /// Returns true when any timer was paused.
  bool _pauseIfIdle() {
    final idle = timeSinceLastInput();
    if (idle == null || idle < _idlePauseAfter) return false;
    var paused = false;
    for (final session in _sessions) {
      if (session.isRunning && !session.inRest) {
        session.pause();
        paused = true;
      }
    }
    if (paused && widget.settings.notifications) {
      showDesktopNotification('Maha paused', 'No input for a few minutes.');
    }
    return paused;
  }

  // Keyboard shortcuts act on the first timer.
  void _shortcutToggle() {
    if (_sessions.isNotEmpty) _toggle(_sessions.first);
  }

  void _shortcutSkip() {
    if (_sessions.isNotEmpty) _skip(_sessions.first);
  }

  void _shortcutReset() {
    if (_sessions.isNotEmpty) setState(_sessions.first.reset);
  }

  int get _focusTodaySeconds {
    final now = DateTime.now();
    var total = 0;
    for (final record in widget.history) {
      final day = record.endedAt;
      if (day.year == now.year &&
          day.month == now.month &&
          day.day == now.day) {
        total += record.seconds;
      }
    }
    return total;
  }

  void _skip(TimerSession session) {
    setState(() {
      if (session.isRunning || session.isPaused) {
        final skippedSound = session.phaseSoundId;
        session.skip();
        _playSound(skippedSound);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_pipActive && !kIsWeb) return _buildPip();
    final activeCount = _sessions.where((s) => s.isRunning).length;
    return CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.space): _shortcutToggle,
        const SingleActivator(LogicalKeyboardKey.keyS): _shortcutSkip,
        const SingleActivator(LogicalKeyboardKey.keyR): _shortcutReset,
        ..._digitShortcuts(),
        const SingleActivator(LogicalKeyboardKey.keyN, control: true): _createTimer,
        const SingleActivator(LogicalKeyboardKey.comma, control: true): _openSettings,
        const SingleActivator(LogicalKeyboardKey.keyM, control: true): _manageSounds,
        const SingleActivator(LogicalKeyboardKey.keyT, control: true): widget.onToggleTheme,
        const SingleActivator(LogicalKeyboardKey.slash, control: true): _showShortcutHelp,
        if (pipSupported())
          const SingleActivator(LogicalKeyboardKey.keyP, control: true): _togglePip,
      },
      child: Focus(autofocus: true, child: Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            _TopBar(
              onToggleTheme: widget.onToggleTheme,
              onSettings: _openSettings,
              activeCount: activeCount,
              focusTodaySeconds: _focusTodaySeconds,
              onManageSounds: _manageSounds,
              onPip: pipSupported() ? _togglePip : null,
              pipActive: _pipActive,
            ),
            if (_soundError != null)
              MaterialBanner(
                content: Text(_soundError!),
                leading: const Icon(Icons.warning_amber_rounded),
                actions: [
                  TextButton(
                    onPressed: () => setState(() => _soundError = null),
                    child: const Text('Dismiss'),
                  ),
                ],
              ),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final wide = constraints.maxWidth >= 940;
                  return Row(
                    children: [
                      if (wide)
                        _SidePanel(
                          presets: widget.settings.presets,
                          onPreset: _addPreset,
                          onReorder: _reorderPresets,
                        ),
                      Expanded(child: _buildGallery(context, wide)),
                    ],
                  );
                },
              ),
            ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton(
        key: const ValueKey('addTimerFab'),
        tooltip: 'New timer',
        onPressed: _createTimer,
        shape: const CircleBorder(),
        backgroundColor: mahaAccent(context),
        foregroundColor: Colors.white,
        child: const Icon(Icons.add_rounded),
      ),
    )));
  }

  Widget _buildGallery(BuildContext context, bool wide) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: _sessions.isEmpty
              ? _EmptyState(onCreate: _createTimer)
              : LayoutBuilder(
                  builder: (context, constraints) {
                    final columns = (constraints.maxWidth / 390).floor().clamp(
                      1,
                      3,
                    );
                    return GridView.builder(
                      key: const ValueKey('timerGrid'),
                      padding: EdgeInsets.fromLTRB(wide ? 32 : 20, 24, 24, 28),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: 14,
                        mainAxisSpacing: 14,
                        mainAxisExtent: 310,
                      ),
                      itemCount: _sessions.length,
                      itemBuilder: (context, index) => TimerCard(
                        key: ValueKey(_sessions[index].id),
                        session: _sessions[index],
                        soundName: _phaseSoundName(_sessions[index], _sounds),
                        onToggle: () => _toggle(_sessions[index]),
                        onReset: () => setState(_sessions[index].reset),
                        onSkip: () => _skip(_sessions[index]),
                        onEdit: () => _editTimer(_sessions[index]),
                        onDuplicate: () => _duplicateTimer(_sessions[index]),
                        onFullscreen: () => _showFullscreen(_sessions[index]),
                        onDelete: () =>
                            setState(() => _sessions.removeAt(index)),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

/// Progress through the current phase, 0 to 1.
double _sessionProgress(TimerSession session) {
  if (session.isComplete) return 1;
  final durationMs = session.phaseSeconds * 1000;
  if (durationMs <= 0) return 0;
  return (session.remainingMilliseconds / durationMs).clamp(0.0, 1.0);
}

/// Compact always-on-top view shown in the Windows mini window.
const _digitKeys = <LogicalKeyboardKey>[
  LogicalKeyboardKey.digit1,
  LogicalKeyboardKey.digit2,
  LogicalKeyboardKey.digit3,
  LogicalKeyboardKey.digit4,
  LogicalKeyboardKey.digit5,
  LogicalKeyboardKey.digit6,
  LogicalKeyboardKey.digit7,
  LogicalKeyboardKey.digit8,
  LogicalKeyboardKey.digit9,
];

class _PipView extends StatefulWidget {
  const _PipView({
    required this.session,
    required this.index,
    required this.count,
    required this.onCommand,
  });
  final TimerSession? session;
  final int index;
  final int count;
  final ValueChanged<String> onCommand;

  @override
  State<_PipView> createState() => _PipViewState();
}

class _PipViewState extends State<_PipView> {
  bool _hovered = false;

  static const _background = Color(0xFF1E1E1E);

  Widget _control(
    IconData icon,
    String tooltip,
    String command, {
    bool primary = false,
    Color? color,
  }) {
    return IconButton(
      tooltip: tooltip,
      visualDensity: VisualDensity.compact,
      onPressed: () => widget.onCommand(command),
      icon: Icon(
        icon,
        size: primary ? 30 : 20,
        color: primary ? color : Colors.white70,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.session;
    final color = s?.phaseColor ?? mahaAccent(context);
    final muted = Colors.white.withAlpha(150);
    final clock = s == null ? '--:--' : _formatClock(s.remainingSeconds);
    final phase = s == null
        ? 'Create a timer to start'
        : s.isComplete
        ? 'All done'
        : s.phaseName;
    final running = s?.isRunning ?? false;
    return MouseRegion(
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: ColoredBox(
        color: _background,
        child: Stack(
          children: [
            // Dragging anywhere that is not a button moves the window.
            Positioned.fill(
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onPanStart: (_) => pipStartDrag(),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 6, 6, 6),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          s?.name ?? 'No timers',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: Colors.white70,
                          ),
                        ),
                      ),
                      if (widget.count > 1)
                        Text(
                          '${widget.index}/${widget.count}',
                          style: TextStyle(fontSize: 11, color: muted),
                        ),
                      _control(
                        Icons.open_in_full_rounded,
                        'Return to app',
                        'exit',
                      ),
                    ],
                  ),
                  Expanded(
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            clock,
                            style: TextStyle(
                              fontSize: 46,
                              height: 1.05,
                              fontWeight: FontWeight.w700,
                              color: color,
                              fontFeatures: const [FontFeature.tabularFigures()],
                            ),
                          ),
                          Text(
                            phase,
                            style: TextStyle(fontSize: 12, color: muted),
                          ),
                        ],
                      ),
                    ),
                  ),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(2),
                    child: LinearProgressIndicator(
                      value: s == null ? 0 : _sessionProgress(s),
                      minHeight: 4,
                      color: color,
                      backgroundColor: Colors.white12,
                    ),
                  ),
                  const SizedBox(height: 2),
                  AnimatedOpacity(
                    duration: const Duration(milliseconds: 150),
                    opacity: _hovered || s == null ? 1 : 0.35,
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                      children: [
                        _control(
                          Icons.skip_previous_rounded,
                          'Previous timer (Left)',
                          'prev',
                        ),
                        _control(
                          Icons.replay_rounded,
                          'Reset (R)',
                          'reset',
                        ),
                        _control(
                          running
                              ? Icons.pause_rounded
                              : Icons.play_arrow_rounded,
                          running ? 'Pause (Space)' : 'Start (Space)',
                          'toggle',
                          primary: true,
                          color: color,
                        ),
                        _control(
                          Icons.fast_forward_rounded,
                          'Skip phase (S)',
                          'skip',
                        ),
                        _control(
                          Icons.skip_next_rounded,
                          'Next timer (Right)',
                          'next',
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.onToggleTheme,
    required this.onSettings,
    required this.activeCount,
    required this.focusTodaySeconds,
    required this.onManageSounds,
    this.onPip,
    this.pipActive = false,
  });
  final VoidCallback onToggleTheme;
  final VoidCallback onSettings;
  final int activeCount;
  final int focusTodaySeconds;
  final VoidCallback onManageSounds;
  final VoidCallback? onPip;
  final bool pipActive;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final border = theme.dividerColor;
    final isDark = theme.brightness == Brightness.dark;
    return Container(
      height: 58,
      padding: const EdgeInsets.symmetric(horizontal: 20),
      decoration: BoxDecoration(
        color: theme.brightness == Brightness.dark
            ? const Color(0xFF2A2A2A)
            : const Color(0xFFF5F5F5),
        border: Border(bottom: BorderSide(color: border, width: .6)),
      ),
      child: Row(
        children: [
          Text(
            'Maha',
            style: TextStyle(
              fontFamily: theme.textTheme.titleLarge?.fontFamily,
              fontSize: 24,
              fontWeight: FontWeight.w700,
              color: theme.colorScheme.primary,
              letterSpacing: -.2,
            ),
          ),
          const Spacer(),
          Text(
            'Focus today ${formatFocusTotal(focusTodaySeconds)}',
            style: TextStyle(
              color: theme.colorScheme.onSurface.withAlpha(150),
              fontSize: 12,
            ),
          ),
          const SizedBox(width: 14),
          if (activeCount > 0) ...[
            Container(
              width: 7,
              height: 7,
              decoration: const BoxDecoration(
                color: Color(0xFF00B512),
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 7),
            Text(
              '$activeCount running',
              style: TextStyle(
                color: theme.colorScheme.onSurface.withAlpha(180),
                fontSize: 12,
              ),
            ),
            const SizedBox(width: 14),
          ],
          IconButton(
            tooltip: 'Manage sounds',
            onPressed: onManageSounds,
            icon: const Icon(Icons.library_music_rounded, size: 19),
          ),
          if (onPip != null)
            IconButton(
              tooltip: pipActive
                  ? 'Close picture in picture'
                  : 'Picture in picture',
              onPressed: onPip,
              icon: Icon(
                Icons.picture_in_picture_alt_rounded,
                size: 19,
                color: pipActive ? mahaAccent(context) : null,
              ),
            ),
          IconButton(
            tooltip: 'Settings',
            onPressed: onSettings,
            icon: const Icon(Icons.tune_rounded, size: 19),
          ),
          IconButton(
            tooltip: isDark ? 'Switch to light theme' : 'Switch to dark theme',
            onPressed: onToggleTheme,
            icon: Icon(
              isDark ? Icons.light_mode_rounded : Icons.dark_mode_rounded,
              size: 19,
            ),
          ),
        ],
      ),
    );
  }
}

class _SidePanel extends StatelessWidget {
  const _SidePanel({
    required this.presets,
    required this.onPreset,
    required this.onReorder,
  });
  final List<TimerPreset> presets;
  final ValueChanged<TimerPreset> onPreset;
  final void Function(int oldIndex, int newIndex) onReorder;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withAlpha(150);
    return Container(
      width: 228,
      padding: const EdgeInsets.fromLTRB(16, 24, 16, 16),
      decoration: BoxDecoration(
        color: theme.brightness == Brightness.dark
            ? const Color(0xFF2A2A2A)
            : const Color(0xFFF5F5F5),
        border: Border(right: BorderSide(color: theme.dividerColor, width: .6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'PRESETS',
            style: TextStyle(
              color: muted,
              fontSize: 10,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.4,
            ),
          ),
          const SizedBox(height: 9),
          Expanded(
            child: presets.isEmpty
                ? Text(
                    'Add presets in settings.',
                    style: TextStyle(fontSize: 11, color: muted),
                  )
                : ReorderableListView.builder(
                    padding: EdgeInsets.zero,
                    buildDefaultDragHandles: false,
                    itemCount: presets.length,
                    onReorderItem: onReorder,
                    itemBuilder: (context, index) {
                      final preset = presets[index];
                      return ReorderableDragStartListener(
                        key: ObjectKey(preset),
                        index: index,
                        child: _PresetButton(
                          preset: preset,
                          onTap: () => onPreset(preset),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class _PresetButton extends StatelessWidget {
  const _PresetButton({required this.preset, required this.onTap});
  final TimerPreset preset;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withAlpha(145);
    return InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 5),
        child: Row(
          children: [
            Icon(
              preset.custom
                  ? Icons.bookmark_added_rounded
                  : Icons.bookmark_rounded,
              color: muted,
              size: 18,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    preset.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    preset.shortDescription,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 10, color: muted),
                  ),
                ],
              ),
            ),
            Icon(Icons.drag_indicator_rounded, size: 16, color: muted),
            Icon(Icons.add_rounded, size: 16, color: muted),
          ],
        ),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.onCreate});
  final VoidCallback onCreate;

  @override
  Widget build(BuildContext context) {
    final accent = mahaAccent(context);
    return Center(
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(
                  color: accent.withAlpha(20),
                  borderRadius: BorderRadius.circular(22),
                ),
                child: Icon(
                  Icons.hourglass_empty_rounded,
                  color: accent,
                  size: 34,
                ),
              ),
              const SizedBox(height: 20),
              Wrap(
                spacing: 9,
                runSpacing: 9,
                alignment: WrapAlignment.center,
                children: [
                  FilledButton.icon(
                    key: const ValueKey('emptyCreateTimer'),
                    onPressed: onCreate,
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Create timer'),
                    style: FilledButton.styleFrom(
                      backgroundColor: accent,
                      foregroundColor: Colors.white,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

const _successColor = Color(0xFF00B512);

String _soundLabel(Map<String, SoundChoice> sounds, String id) =>
    sounds[id]?.name ?? 'System alert';

/// Name of the sound that plays when the phase on screen ends, or null when
/// that phase is silent.
String? _phaseSoundName(TimerSession session, Map<String, SoundChoice> sounds) {
  final id = session.phaseSoundId;
  return id == 'none' ? null : _soundLabel(sounds, id);
}

/// Status wording shared by the timer card and the fullscreen view.
String _statusLabel(TimerSession session) => session.isComplete
    ? 'COMPLETED'
    : session.isRunning
    ? 'RUNNING'
    : session.isPaused
    ? 'PAUSED'
    : 'READY';

Color _statusColor(TimerSession session, Color muted, Color accent) =>
    session.isComplete
    ? _successColor
    : session.isRunning
    ? accent
    : muted;

/// Rounded status chip, shared by the card and the fullscreen view.
class _StatusPill extends StatelessWidget {
  const _StatusPill({
    required this.label,
    required this.color,
    this.fontSize = 9,
    this.padding = const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
  });

  final String label;
  final Color color;
  final double fontSize;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color.withAlpha(22),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: fontSize,
          letterSpacing: .6,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }
}

/// Countdown ring shared by the card and the fullscreen view so both read the
/// same way: a full ring drains as the phase runs out.
class _ProgressRing extends StatelessWidget {
  const _ProgressRing({
    required this.size,
    required this.value,
    required this.strokeWidth,
    required this.color,
    required this.backgroundColor,
    this.child,
  });

  final double size;
  final double value;
  final double strokeWidth;
  final Color color;
  final Color backgroundColor;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          SizedBox.expand(
            child: CircularProgressIndicator(
              value: value.clamp(0.0, 1.0),
              strokeWidth: strokeWidth,
              backgroundColor: backgroundColor,
              valueColor: AlwaysStoppedAnimation<Color>(color),
              strokeCap: StrokeCap.round,
            ),
          ),
          ?child,
        ],
      ),
    );
  }
}

class TimerCard extends StatelessWidget {
  const TimerCard({
    super.key,
    required this.session,
    required this.soundName,
    required this.onToggle,
    required this.onReset,
    required this.onSkip,
    required this.onEdit,
    required this.onFullscreen,
    required this.onDuplicate,
    required this.onDelete,
  });
  final TimerSession session;
  final VoidCallback onToggle;
  final VoidCallback onReset;
  final VoidCallback onSkip;

  /// Name of the sound for the phase on screen, or null when it is silent.
  final String? soundName;
  final VoidCallback onEdit;
  final VoidCallback onFullscreen;
  final VoidCallback onDuplicate;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withAlpha(150);
    final accent = mahaAccent(context);
    final phaseDuration = session.phaseSeconds * 1000;
    final progress = phaseDuration == 0
        ? 0.0
        : (session.remainingMilliseconds / phaseDuration).clamp(0.0, 1.0);
    final running = session.isRunning;
    final status = _statusLabel(session);
    final statusColor = _statusColor(session, muted, accent);
    final clock = _formatClock(session.remainingSeconds);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            height: 3,
            color: session.isComplete ? _successColor : session.phaseColor,
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(17, 13, 17, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          session.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: _displayStyle(
                            context,
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      _StatusPill(label: status, color: statusColor),
                      IconButton(
                        tooltip: 'Open fullscreen',
                        onPressed: onFullscreen,
                        visualDensity: VisualDensity.compact,
                        icon: const Icon(Icons.fullscreen_rounded, size: 20),
                      ),
                      const SizedBox(width: 3),
                      PopupMenuButton<String>(
                        tooltip: 'Timer options',
                        padding: EdgeInsets.zero,
                        iconSize: 19,
                        onSelected: (value) {
                          if (value == 'edit') onEdit();
                          if (value == 'fullscreen') onFullscreen();
                          if (value == 'reset') onReset();
                          if (value == 'duplicate') onDuplicate();
                          if (value == 'delete') onDelete();
                        },
                        itemBuilder: (_) => const [
                          PopupMenuItem(
                            value: 'edit',
                            child: Text('Edit timer'),
                          ),
                          PopupMenuItem(
                            value: 'duplicate',
                            child: Text('Duplicate timer'),
                          ),
                          PopupMenuItem(
                            value: 'fullscreen',
                            child: Text('Open fullscreen'),
                          ),
                          PopupMenuItem(
                            value: 'reset',
                            child: Text('Reset timer'),
                          ),
                          PopupMenuItem(
                            value: 'delete',
                            child: Text('Remove timer'),
                          ),
                        ],
                      ),
                    ],
                  ),
                  if (soundName != null) ...[
                    const SizedBox(height: 7),
                    Row(
                      children: [
                        Icon(Icons.volume_up_rounded, size: 13, color: muted),
                        const SizedBox(width: 5),
                        Expanded(
                          child: Text(
                            soundName!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 10, color: muted),
                          ),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      _ProgressRing(
                        size: 82,
                        value: session.isComplete ? 1 : progress,
                        strokeWidth: 5,
                        backgroundColor: theme.dividerColor,
                        color: statusColor == muted
                            ? session.phaseColor
                            : statusColor,
                        child: Text(
                          session.isComplete ? '✓' : clock,
                          style: TextStyle(
                            fontFamily: _displayFamily(context),
                            fontSize: clock.length > 5 ? 13 : 15,
                            fontWeight: FontWeight.w700,
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              session.isComplete
                                  ? 'All done'
                                  : session.phaseName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: session.isComplete
                                    ? const Color(0xFF00B512)
                                    : session.phaseColor,
                              ),
                            ),
                            const SizedBox(height: 5),
                            Text(
                              session.isComplete
                                  ? 'Timer finished'
                                  : 'Round ${session.repetition + 1} of ${session.repetitions}',
                              style: TextStyle(fontSize: 11, color: muted),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${_formatClock(session.totalSeconds)} total',
                              style: TextStyle(fontSize: 10, color: muted),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 19,
                    child: Row(
                      children: [
                        for (var i = 0; i < session.segments.length; i++) ...[
                          if (i > 0) const SizedBox(width: 4),
                          Expanded(
                            child: Tooltip(
                              message:
                                  '${session.segments[i].name} · ${_formatClock(session.segments[i].seconds)}',
                              child: Container(
                                decoration: BoxDecoration(
                                  color: session.segments[i].color.withAlpha(
                                    session.inRest || i != session.segmentIndex
                                        ? 115
                                        : 255,
                                  ),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const Spacer(),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: onToggle,
                          icon: Icon(
                            session.isComplete
                                ? Icons.replay_rounded
                                : running
                                ? Icons.pause_rounded
                                : Icons.play_arrow_rounded,
                            size: 18,
                          ),
                          label: Text(
                            session.isComplete
                                ? 'Restart'
                                : running
                                ? 'Pause'
                                : session.isPaused
                                ? 'Resume'
                                : 'Start',
                          ),
                          style: FilledButton.styleFrom(
                            backgroundColor: running
                                ? const Color(0xFF555555)
                                : accent,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 11),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filledTonal(
                        tooltip: 'Skip phase',
                        onPressed: running || session.isPaused ? onSkip : null,
                        icon: const Icon(Icons.skip_next_rounded, size: 20),
                        style: IconButton.styleFrom(
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      IconButton(
                        tooltip: 'Reset timer',
                        onPressed: onReset,
                        icon: const Icon(Icons.restart_alt_rounded, size: 20),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class TimerFullscreenView extends StatefulWidget {
  const TimerFullscreenView({
    super.key,
    required this.session,
    required this.sounds,
    required this.onToggle,
    required this.onReset,
    required this.onSkip,
    required this.onEdit,
    required this.onClose,
  });

  final TimerSession session;

  /// Sound library, used to name the sound of the phase on screen.
  final Map<String, SoundChoice> sounds;
  final VoidCallback onToggle;
  final VoidCallback onReset;
  final VoidCallback onSkip;
  final Future<void> Function() onEdit;
  final VoidCallback onClose;

  @override
  State<TimerFullscreenView> createState() => _TimerFullscreenViewState();
}

class _TimerFullscreenViewState extends State<TimerFullscreenView> {
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(_tickInterval, (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  Future<void> _edit() async {
    await widget.onEdit();
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    final theme = Theme.of(context);
    final foreground = theme.colorScheme.onSurface;
    final muted = foreground.withAlpha(150);
    final accent = mahaAccent(context);
    final durationMs = session.phaseSeconds * 1000;
    final progress = session.isComplete
        ? 1.0
        : durationMs == 0
        ? 0.0
        : (session.remainingMilliseconds / durationMs).clamp(0.0, 1.0);
    final running = session.isRunning;
    final status = _statusLabel(session);
    final statusColor = _statusColor(session, muted, accent);
    final phaseSoundName = _phaseSoundName(session, widget.sounds);
    final clock = _formatClock(session.remainingSeconds);

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                children: [
                  IconButton(
                    tooltip: 'Close fullscreen',
                    onPressed: widget.onClose,
                    style: IconButton.styleFrom(
                      fixedSize: const Size(56, 56),
                    ),
                    icon: const Icon(Icons.close_fullscreen_rounded, size: 24),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      session.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: _displayStyle(
                        context,
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  _StatusPill(
                    label: status,
                    color: statusColor,
                    fontSize: 10,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                  ),
                  const SizedBox(width: 6),
                  IconButton(
                    tooltip: 'Edit timer',
                    onPressed: _edit,
                    style: IconButton.styleFrom(
                      fixedSize: const Size(56, 56),
                    ),
                    icon: const Icon(Icons.edit_rounded, size: 24),
                  ),
                ],
              ),
            ),
            Container(
              height: 3,
              color: session.isComplete ? _successColor : session.phaseColor,
            ),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final diameter = math.min(
                    620.0,
                    math.max(
                      220.0,
                      math.min(
                        constraints.maxWidth * .74,
                        constraints.maxHeight * .6,
                      ),
                    ),
                  );
                  return SingleChildScrollView(
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        minHeight: constraints.maxHeight,
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            _ProgressRing(
                              size: diameter,
                              value: progress,
                              strokeWidth: (diameter * .058).clamp(14.0, 26.0),
                              backgroundColor: theme.dividerColor,
                              color: session.isComplete
                                  ? _successColor
                                  : session.phaseColor,
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    session.isComplete ? '✓' : clock,
                                    style: _displayStyle(
                                      context,
                                      fontSize: diameter * .19,
                                      fontWeight: FontWeight.w700,
                                      color: foreground,
                                      height: 1.1,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    session.isComplete
                                        ? 'All done'
                                        : session.phaseName,
                                    style: _displayStyle(
                                      context,
                                      color: session.isComplete
                                          ? _successColor
                                          : session.phaseColor,
                                      fontSize: 18,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 18),
                            Text(
                              session.isComplete
                                  ? 'Timer finished'
                                  : 'Round ${session.repetition + 1} of ${session.repetitions}',
                              style: TextStyle(color: muted, fontSize: 18),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              '${_formatClock(session.totalSeconds)} total',
                              style: TextStyle(color: muted, fontSize: 15),
                            ),
                            if (phaseSoundName != null) ...[
                              const SizedBox(height: 9),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.volume_up_rounded,
                                    size: 15,
                                    color: muted,
                                  ),
                                  const SizedBox(width: 6),
                                  Text(
                                    phaseSoundName,
                                    style: TextStyle(
                                      color: muted,
                                      fontSize: 16,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                            const SizedBox(height: 28),
                            ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 760),
                              child: Row(
                                children: [
                                  for (
                                    var i = 0;
                                    i < session.segments.length;
                                    i++
                                  ) ...[
                                    if (i > 0) const SizedBox(width: 5),
                                    Expanded(
                                      child: Tooltip(
                                        message:
                                            '${session.segments[i].name} · ${_formatClock(session.segments[i].seconds)}',
                                        child: Container(
                                          height: 10,
                                          decoration: BoxDecoration(
                                            color: session.segments[i].color
                                                .withAlpha(
                                                  !session.inRest &&
                                                          i ==
                                                              session
                                                                  .segmentIndex
                                                      ? 255
                                                      : 115,
                                                ),
                                            borderRadius: BorderRadius.circular(
                                              5,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(height: 24),
                            Wrap(
                              spacing: 10,
                              runSpacing: 10,
                              alignment: WrapAlignment.center,
                              children: [
                                FilledButton(
                                  onPressed: widget.onToggle,
                                  style: FilledButton.styleFrom(
                                    backgroundColor: running
                                        ? const Color(0xFF555555)
                                        : accent,
                                    foregroundColor: Colors.white,
                                    fixedSize: const Size(56, 56),
                                    padding: EdgeInsets.zero,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                  ),
                                  child: Icon(
                                    session.isComplete
                                        ? Icons.replay_rounded
                                        : running
                                        ? Icons.pause_rounded
                                        : Icons.play_arrow_rounded,
                                  ),
                                ),
                                OutlinedButton(
                                  onPressed: running || session.isPaused
                                      ? widget.onSkip
                                      : null,
                                  style: OutlinedButton.styleFrom(
                                    fixedSize: const Size(56, 56),
                                    padding: EdgeInsets.zero,
                                    side: BorderSide(
                                      color: theme.dividerColor,
                                      width: .6,
                                    ),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                  ),
                                  child: const Icon(Icons.skip_next_rounded),
                                ),
                                IconButton.filledTonal(
                                  tooltip: 'Reset timer',
                                  onPressed: widget.onReset,
                                  icon: const Icon(Icons.restart_alt_rounded),
                                  style: IconButton.styleFrom(
                                    fixedSize: const Size(56, 56),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class TimerDraft {
  const TimerDraft({
    required this.name,
    required this.segments,
    required this.repetitions,
    required this.restSeconds,
    this.beginningSoundId = 'none',
    this.finishSoundId,
  });
  final String name;
  final List<TimerSegment> segments;
  final int repetitions;
  final int restSeconds;

  /// Sound played when the timer starts.
  final String beginningSoundId;

  /// Sound played when every round is done; null follows the last interval.
  final String? finishSoundId;
}

class _IntervalDraft {
  _IntervalDraft({
    required String name,
    required int seconds,
    required this.color,
    this.soundId = 'none',
  }) : name = TextEditingController(text: name),
       duration = TextEditingController(text: '$seconds');
  final TextEditingController name;
  final TextEditingController duration;
  Color color;
  String soundId;
  void dispose() {
    name.dispose();
    duration.dispose();
  }
}

class TimerEditorDialog extends StatefulWidget {
  const TimerEditorDialog({
    super.key,
    this.initialDraft,
    this.isEditing = false,
    this.timerIsActive = false,
    this.sounds = const {
      'system-alert': SoundChoice(
        id: 'system-alert',
        name: 'System alert',
        builtin: true,
      ),
      'none': SoundChoice(id: 'none', name: 'No sound', builtin: true),
    },
    this.settings = const MahaSettings(),
    this.onPreviewSound = _previewSystemSound,
    this.onManageSounds,
  });
  final TimerDraft? initialDraft;
  final bool isEditing;
  final bool timerIsActive;
  final Map<String, SoundChoice> sounds;

  /// Supplies the new-timer defaults and the quick-start presets.
  final MahaSettings settings;
  final Future<void> Function(String soundId) onPreviewSound;
  final VoidCallback? onManageSounds;

  @override
  State<TimerEditorDialog> createState() => _TimerEditorDialogState();
}

Future<void> _previewSystemSound(String soundId) =>
    SystemSound.play(SystemSoundType.alert);

class _TimerEditorDialogState extends State<TimerEditorDialog> {
  late final TextEditingController _name;
  late String _beginningSoundId;
  late String _finishSoundId;
  late final TextEditingController _repetitions;
  late final TextEditingController _rest;
  late final List<_IntervalDraft> _intervals;
  String? _error;

  @override
  void initState() {
    super.initState();
    final draft = widget.initialDraft;
    final defaults = widget.settings;
    _name = TextEditingController(text: draft?.name ?? defaults.timerName);
    _repetitions = TextEditingController(
      text: '${draft?.repetitions ?? defaults.rounds}',
    );
    _rest = TextEditingController(
      text: '${draft?.restSeconds ?? defaults.restSeconds}',
    );
    _beginningSoundId = draft?.beginningSoundId ?? defaults.beginningSoundId;
    _finishSoundId = draft?.finishSoundId ?? defaults.finishSoundId;
    _intervals = draft == null
        ? [
            _IntervalDraft(
              name: defaults.intervalName,
              seconds: defaults.intervalSeconds,
              color: defaults.intervalColor,
              soundId: defaults.intervalSoundId,
            ),
          ]
        : [
            for (var i = 0; i < draft.segments.length; i++)
              _IntervalDraft(
                name: draft.segments[i].name,
                seconds: draft.segments[i].seconds,
                color: draft.segments[i].color,
                soundId: draft.segments[i].soundId,
              ),
          ];
  }

  @override
  void dispose() {
    _name.dispose();
    _repetitions.dispose();
    _rest.dispose();
    for (final interval in _intervals) {
      interval.dispose();
    }
    super.dispose();
  }

  void _applyPreset(TimerPreset preset) {
    setState(() {
      for (final interval in _intervals) {
        interval.dispose();
      }
      _name.text = preset.name;
      _beginningSoundId = widget.settings.beginningSoundId;
      _finishSoundId = widget.settings.finishSoundId;
      _repetitions.text = '${preset.rounds}';
      _rest.text = '${preset.restSeconds}';
      _intervals
        ..clear()
        ..addAll([
          for (final segment in preset.segments)
            _IntervalDraft(
              name: segment.name,
              seconds: segment.seconds,
              color: segment.color,
              soundId: widget.settings.intervalSoundId,
            ),
        ]);
      _error = null;
    });
  }

  /// Every sound the user can pick, including the silent "No sound" entry.
  List<DropdownMenuItem<String>> _soundMenuItems() {
    return [
      for (final sound in widget.sounds.values)
        DropdownMenuItem<String>(
          value: sound.id,
          child: Text(
            sound.duration == null
                ? sound.name
                : '${sound.name} · ${formatClock(sound.duration!.inSeconds)}',
            overflow: TextOverflow.ellipsis,
          ),
        ),
    ];
  }

  Widget _soundDropdown({
    required Key key,
    required String label,
    required String selected,
    required ValueChanged<String> onChanged,
  }) {
    final value = widget.sounds.containsKey(selected) ? selected : 'none';
    return DropdownButtonFormField<String>(
      key: key,
      initialValue: value,
      isExpanded: true,
      icon: const Icon(Icons.expand_more_rounded, size: 18),
      style: Theme.of(context).textTheme.bodyLarge,
      decoration: InputDecoration(
        labelText: label,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 12,
          vertical: 13,
        ),
      ),
      items: _soundMenuItems(),
      onChanged: (next) {
        if (next == null) return;
        setState(() => onChanged(next));
      },
    );
  }

  Widget _buildSoundSection(Color muted) {
    final theme = Theme.of(context);
    final accent = mahaAccent(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: theme.dividerColor, width: .6),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.notifications_active_rounded, size: 17, color: accent),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'SOUNDS',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 1,
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Manage sounds',
                onPressed: widget.onManageSounds,
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.library_music_rounded, size: 19),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: _soundDropdown(
                  key: const ValueKey('beginningSoundPicker'),
                  label: 'Beginning sound',
                  selected: _beginningSoundId,
                  onChanged: (value) => _beginningSoundId = value,
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filledTonal(
                tooltip: 'Preview beginning sound',
                onPressed: _beginningSoundId == 'none'
                    ? null
                    : () => widget.onPreviewSound(_beginningSoundId),
                icon: const Icon(Icons.play_arrow_rounded),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _soundDropdown(
                  key: const ValueKey('finishSoundPicker'),
                  label: 'Finish sound',
                  selected: _finishSoundId,
                  onChanged: (value) => _finishSoundId = value,
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filledTonal(
                tooltip: 'Preview finish sound',
                onPressed: _finishSoundId == 'none'
                    ? null
                    : () => widget.onPreviewSound(_finishSoundId),
                icon: const Icon(Icons.play_arrow_rounded),
              ),
            ],
          ),
        ],
      ),
    );
  }

  void _submit() {
    final repetitions = int.tryParse(_repetitions.text.trim());
    final rest = int.tryParse(_rest.text.trim());
    if (_name.text.trim().isEmpty ||
        repetitions == null ||
        repetitions < 1 ||
        repetitions > 99 ||
        rest == null ||
        rest < 0 ||
        rest > 5999 ||
        _intervals.isEmpty) {
      setState(
        () => _error =
            'Add a name, at least one interval, and valid round/rest values.',
      );
      return;
    }
    final segments = <TimerSegment>[];
    for (final interval in _intervals) {
      final seconds = int.tryParse(interval.duration.text.trim());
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
        TimerSegment(
          name: interval.name.text.trim(),
          seconds: seconds,
          color: interval.color,
          soundId: interval.soundId,
        ),
      );
    }
    Navigator.of(context).pop(
      TimerDraft(
        name: _name.text.trim(),
        segments: segments,
        repetitions: repetitions,
        restSeconds: rest,
        beginningSoundId: _beginningSoundId,
        finishSoundId: _finishSoundId,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withAlpha(150);
    final accent = mahaAccent(context);
    return AlertDialog(
      titlePadding: const EdgeInsets.fromLTRB(28, 26, 20, 12),
      contentPadding: const EdgeInsets.fromLTRB(28, 12, 28, 12),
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
            child: Icon(Icons.timer_rounded, size: 19, color: accent),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Text(
              widget.isEditing ? 'Edit timer' : 'Create timer',
              style: _displayStyle(
                context,
                fontSize: 18,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Close',
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.close_rounded, size: 19),
          ),
        ],
      ),
      content: SizedBox(
        key: const ValueKey('timerEditorContent'),
        width: math.min(560.0, MediaQuery.sizeOf(context).width - 40),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'START WITH A PRESET',
                style: TextStyle(
                  fontSize: 10,
                  color: muted,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 1,
                ),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  for (final preset in widget.settings.presets)
                    ActionChip(
                      avatar: Icon(
                        preset.custom
                            ? Icons.bookmark_added_rounded
                            : Icons.bookmark_rounded,
                        size: 15,
                      ),
                      label: Text(preset.name),
                      onPressed: () => _applyPreset(preset),
                    ),
                  if (widget.settings.presets.isEmpty)
                    Text(
                      'No presets yet — add one in settings.',
                      style: TextStyle(color: muted, fontSize: 11),
                    ),
                ],
              ),
              if (widget.isEditing && widget.timerIsActive) ...[
                const SizedBox(height: 5),
                Text(
                  'Saving changes restarts this timer from the first interval.',
                  style: TextStyle(fontSize: 11, color: muted),
                ),
              ],
              const SizedBox(height: 18),
              TextField(
                controller: _name,
                decoration: const InputDecoration(
                  labelText: 'Timer name',
                  isDense: true,
                ),
              ),
              const SizedBox(height: 22),
              Row(
                children: [
                  Expanded(child: _numberField(_repetitions, 'Rounds')),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _numberField(_rest, 'Break between rounds (sec)'),
                  ),
                ],
              ),
              const SizedBox(height: 22),
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'INTERVALS',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1,
                      ),
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => setState(() {
                      _intervals.add(
                        _IntervalDraft(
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
              const SizedBox(height: 12),
              _buildSoundSection(muted),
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
        FilledButton.icon(
          onPressed: _submit,
          icon: Icon(
            widget.isEditing ? Icons.save_rounded : Icons.add_rounded,
            size: 18,
          ),
          label: Text(widget.isEditing ? 'Save changes' : 'Create timer'),
          style: FilledButton.styleFrom(
            backgroundColor: accent,
            foregroundColor: Colors.white,
          ),
        ),
      ],
    );
  }

  Widget _numberField(TextEditingController controller, String label) {
    return TextField(
      controller: controller,
      keyboardType: TextInputType.number,
      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
      decoration: InputDecoration(labelText: label, isDense: true),
    );
  }

  Future<void> _pickIntervalColor(_IntervalDraft interval) async {
    final picked = await showDialog<Color>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Interval colour'),
        content: Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            for (final color in kAccentPalette)
              InkWell(
                customBorder: const CircleBorder(),
                onTap: () => Navigator.of(dialogContext).pop(color),
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: color == interval.color
                          ? Theme.of(dialogContext).colorScheme.onSurface
                          : Colors.transparent,
                      width: 3,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
    if (picked == null || !mounted) return;
    setState(() => interval.color = picked);
  }

  Widget _intervalRow(int index) {
    final interval = _intervals[index];
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Tooltip(
            message: 'Change interval colour',
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => _pickIntervalColor(interval),
              child: Container(
                width: 8,
                height: 30,
                decoration: BoxDecoration(
                  color: interval.color,
                  borderRadius: BorderRadius.circular(5),
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      flex: 3,
                      child: TextField(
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
                        controller: interval.duration,
                        keyboardType: TextInputType.number,
                        inputFormatters: [
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: const InputDecoration(
                          labelText: 'Seconds',
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                _soundDropdown(
                  key: ValueKey('intervalSound_$index'),
                  label: 'Interval sound',
                  selected: interval.soundId,
                  onChanged: (value) => interval.soundId = value,
                ),
              ],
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

String _formatClock(int seconds) => formatClock(seconds);

/// Heading style that follows the heading font chosen in settings.
TextStyle _displayStyle(
  BuildContext context, {
  double? fontSize,
  FontWeight? fontWeight,
  Color? color,
  double? height,
  double? letterSpacing,
}) {
  return TextStyle(
    fontFamily: _displayFamily(context),
    fontSize: fontSize,
    fontWeight: fontWeight,
    color: color,
    height: height,
    letterSpacing: letterSpacing,
  );
}

String? _displayFamily(BuildContext context) =>
    Theme.of(context).textTheme.headlineSmall?.fontFamily;
