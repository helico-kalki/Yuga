import 'dart:async';

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'style.dart';

/// Resolves slide type. Geist ships with the app; every other family comes
/// from Google Fonts at runtime, with a rebuild signal when a file lands so
/// the canvas repaints in the new face.
class Fonts {
  static const String geist = 'Geist';
  static const String geistMono = 'Geist Mono';

  /// Bumped whenever a Google Font finishes loading.
  static final ValueNotifier<int> version = ValueNotifier<int>(0);

  /// Every family Google Fonts offers, alphabetical.
  static final List<String> families = (GoogleFonts.asMap().keys.toList())
    ..sort();

  static final Map<String, TextStyle> _cache = {};
  static final Set<String> _requested = {};
  static Timer? _bumpTimer;

  static bool isBundled(String family) =>
      family == geist || family == geistMono;

  static TextStyle style(
    String family, {
    required double size,
    int weight = 400,
    bool italic = false,
    double letterSpacing = 0,
    double lineHeight = 1.2,
    Color? color,
    TextDecoration? decoration,
  }) {
    final key =
        '$family|$size|$weight|$italic|$letterSpacing|$lineHeight|'
        '${color?.toARGB32()}|${decoration?.hashCode}';
    final cached = _cache[key];
    if (cached != null) return cached;

    TextStyle result;
    final bundled = isBundled(family);
    if (bundled) {
      result = TextStyle(
        fontFamily: family == geist ? 'Geist UI' : 'Geist Mono UI',
        fontSize: size,
        fontWeight: T.weightOf(weight),
        fontVariations: [FontVariation('wght', weight.toDouble())],
        fontStyle: italic ? FontStyle.italic : FontStyle.normal,
        letterSpacing: letterSpacing * size,
        height: lineHeight,
        color: color,
        decoration: decoration,
      );
    } else {
      try {
        result = GoogleFonts.getFont(
          family,
          fontSize: size,
          fontWeight: T.weightOf(weight),
          fontStyle: italic ? FontStyle.italic : FontStyle.normal,
          letterSpacing: letterSpacing * size,
          height: lineHeight,
          color: color,
          decoration: decoration,
        );
        _request(family);
      } catch (_) {
        result = TextStyle(
          fontFamily: 'Geist UI',
          fontSize: size,
          fontWeight: T.weightOf(weight),
          fontVariations: [FontVariation('wght', weight.toDouble())],
          letterSpacing: letterSpacing * size,
          height: lineHeight,
          color: color,
          decoration: decoration,
        );
      }
    }

    if (_cache.length > 4000) _cache.clear();
    _cache[key] = result;
    return result;
  }

  static void _request(String family) {
    if (!_requested.add(family)) return;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        await GoogleFonts.pendingFonts();
      } catch (_) {
        // Offline or blocked: the fallback face stays in place.
      }
      _bumpTimer?.cancel();
      _bumpTimer = Timer(
        const Duration(milliseconds: 60),
        () => version.value = version.value + 1,
      );
    });
  }

  /// Warms the list for the picker without painting.
  static TextStyle preview(String family, {double size = 16}) =>
      style(family, size: size, lineHeight: 1.2);
}
