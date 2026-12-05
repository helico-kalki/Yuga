import 'dart:math';
import 'dart:typed_data';
import 'package:audioplayers/audioplayers.dart';

/// In-memory sound playback service using programmatically generated WAV tones.
/// No external audio files needed — generates simple sine/square wave beeps.
class SoundService {
  static final SoundService _instance = SoundService._();
  factory SoundService() => _instance;
  SoundService._();

  final _player = AudioPlayer();
  final Map<String, Uint8List> _cache = {};

  static const _sampleRate = 44100;

  /// Play a sound by name from the predefined list:
  /// 'none' (silent), 'bell', 'chime', 'alarm', 'beep', 'ringtone', 'digital'
  /// [volume] ranges from 0.0 to 1.0, defaults to 1.0 (full volume)
  Future<void> play(String sound, {double volume = 1.0}) async {
    if (sound == 'none' || sound.isEmpty) return;
    if (!_cache.containsKey(sound)) {
      _cache[sound] = _generate(sound);
    }
    final bytes = _cache[sound]!;
    try {
      await _player.stop();
      await _player.setVolume(volume.clamp(0.0, 1.0));
      await _player.play(BytesSource(bytes));
    } catch (_) {
      // Silently ignore playback errors (e.g., on platforms without audio support)
    }
  }

  /// Generate a simple WAV file in memory for the given sound type.
  Uint8List _generate(String sound) {
    switch (sound) {
      case 'bell': return _tone(880.0, 0.15, waveType: _WaveType.sine);
      case 'chime': return _chime();
      case 'alarm': return _alarmTone();
      case 'beep': return _tone(1000.0, 0.1, waveType: _WaveType.square);
      case 'ringtone': return _ringtone();
      case 'digital': return _digital();
      default: return _tone(800.0, 0.12, waveType: _WaveType.sine);
    }
  }

  /// Plays a two-tone ascending chime (ding-dong)
  Uint8List _chime() {
    final first = _toneRaw(660.0, 0.12, _WaveType.sine);
    final second = _toneRaw(880.0, 0.12, _WaveType.sine);
    final gap = Uint8List((_sampleRate * 0.04 * 2).toInt());
    return _concatBytes([first, gap, second]);
  }

  /// Alarm: rapid alternating beeps
  Uint8List _alarmTone() {
    final buffers = <Uint8List>[];
    for (int i = 0; i < 4; i++) {
      buffers.add(_toneRaw(1200.0, 0.08, _WaveType.square));
      buffers.add(Uint8List((_sampleRate * 0.06 * 2).toInt()));
    }
    return _concatBytes(buffers);
  }

  /// Ringtone: three ascending tones
  Uint8List _ringtone() {
    final buffers = <Uint8List>[];
    final freqs = [523.0, 659.0, 784.0]; // C5, E5, G5
    for (final f in freqs) {
      buffers.add(_toneRaw(f, 0.25, _WaveType.sine));
      buffers.add(Uint8List((_sampleRate * 0.03 * 2).toInt()));
    }
    return _concatBytes(buffers);
  }

  /// Digital: short beep-boop
  Uint8List _digital() {
    final first = _toneRaw(1500.0, 0.06, _WaveType.square);
    final second = _toneRaw(1000.0, 0.08, _WaveType.square);
    final gap = Uint8List((_sampleRate * 0.02 * 2).toInt());
    return _concatBytes([first, gap, second]);
  }

  /// Generate a single-tone WAV as bytes
  Uint8List _tone(double freq, double durationSec, {_WaveType waveType = _WaveType.sine}) {
    return _toneRaw(freq, durationSec, waveType);
  }

  Uint8List _toneRaw(double freq, double durationSec, _WaveType waveType) {
    final numSamples = (_sampleRate * durationSec).toInt();
    final data = Int16List(numSamples);
    const maxAmp = 12000; // moderate volume

    for (int i = 0; i < numSamples; i++) {
      final t = i / _sampleRate;
      double sample;
      switch (waveType) {
        case _WaveType.sine:
          sample = sin(2 * pi * freq * t);
          break;
        case _WaveType.square:
          sample = sin(2 * pi * freq * t) > 0 ? 1.0 : -1.0;
          break;
      }
      // Apply fade-in/out envelope
      final fadeIn = (i / (_sampleRate * 0.005)).clamp(0.0, 1.0);
      final fadeOut = ((numSamples - i) / (_sampleRate * 0.01)).clamp(0.0, 1.0);
      sample *= fadeIn * fadeOut * (maxAmp - 1);
      data[i] = sample.round().clamp(-32768, 32767);
    }

    return _encodeWav(data);
  }

  /// Encode Int16List as a WAV file bytes with proper header
  Uint8List _encodeWav(Int16List samples) {
    final byteData = ByteData(samples.length * 2);
    for (int i = 0; i < samples.length; i++) {
      byteData.setInt16(i * 2, samples[i], Endian.little);
    }
    final pcmData = byteData.buffer.asUint8List();
    final dataSize = pcmData.length;
    final fileSize = 36 + dataSize;

    final header = ByteData(44);
    // RIFF header
    header.setUint8(0, 0x52); header.setUint8(1, 0x49); header.setUint8(2, 0x46); header.setUint8(3, 0x46); // "RIFF"
    header.setUint32(4, fileSize, Endian.little);
    header.setUint8(8, 0x57); header.setUint8(9, 0x41); header.setUint8(10, 0x56); header.setUint8(11, 0x45); // "WAVE"
    // fmt chunk
    header.setUint8(12, 0x66); header.setUint8(13, 0x6D); header.setUint8(14, 0x74); header.setUint8(15, 0x20); // "fmt "
    header.setUint32(16, 16, Endian.little); // chunk size
    header.setUint16(20, 1, Endian.little); // PCM format
    header.setUint16(22, 1, Endian.little); // mono
    header.setUint32(24, _sampleRate, Endian.little);
    header.setUint32(28, _sampleRate * 2, Endian.little); // byte rate
    header.setUint16(32, 2, Endian.little); // block align
    header.setUint16(34, 16, Endian.little); // bits per sample
    // data chunk
    header.setUint8(36, 0x64); header.setUint8(37, 0x61); header.setUint8(38, 0x74); header.setUint8(39, 0x61); // "data"
    header.setUint32(40, dataSize, Endian.little);

    final result = Uint8List(44 + dataSize);
    result.setRange(0, 44, header.buffer.asUint8List());
    result.setRange(44, 44 + dataSize, pcmData);
    return result;
  }

  Uint8List _concatBytes(List<Uint8List> buffers) {
    int total = 0;
    for (final b in buffers) {
      total += b.length;
    }
    final result = Uint8List(total);
    int offset = 0;
    for (final b in buffers) {
      result.setRange(offset, offset + b.length, b);
      offset += b.length;
    }
    return result;
  }

  /// Preview a sound without stopping current playback (for sound picker UI).
  /// Uses a slightly lower default volume suitable for UI previews.
  Future<void> preview(String sound, {double volume = 0.8}) async {
    await play(sound, volume: volume);
  }

  void dispose() {
    try { _player.dispose(); } catch (_) {}
  }
}

enum _WaveType { sine, square }
