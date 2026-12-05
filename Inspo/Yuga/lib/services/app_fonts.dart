import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'installed_fonts_web.dart' if (dart.library.io) 'installed_fonts_io.dart';

/// Font families chosen in settings. Each is either a Google font name or an
/// installed system font name. Updated by AppState when the user changes them.
class AppFonts {
  AppFonts._();

  static String heading = 'Space Grotesk';
  static String body = 'Inter';

  static final Set<String> _googleFamilies = GoogleFonts.asMap().keys.toSet();
  static List<String>? _installed;

  /// Google fonts available for selection, sorted.
  static List<String> get googleFamilies =>
      _googleFamilies.toList()..sort();

  /// Font families installed on the system (Windows only), sorted.
  static List<String> get installedFamilies =>
      _installed ??= installedFontFamilies();

  static bool isGoogle(String family) => _googleFamilies.contains(family);

  /// Text style for [family] with [textStyle] applied. Google fonts are
  /// loaded through the google_fonts package; other names are used as-is.
  static TextStyle fontStyleFor(String family, {TextStyle? textStyle}) {
    if (isGoogle(family)) {
      return GoogleFonts.getFont(family, textStyle: textStyle);
    }
    return (textStyle ?? const TextStyle()).copyWith(fontFamily: family);
  }

  static TextStyle _style(String family,
      {double? fontSize,
      FontWeight? fontWeight,
      Color? color,
      double? height,
      double? letterSpacing,
      FontStyle? fontStyle,
      TextDecoration? decoration,
      List<FontFeature>? fontFeatures}) {
    return fontStyleFor(
      family,
      textStyle: TextStyle(
        fontSize: fontSize,
        fontWeight: fontWeight,
        color: color,
        height: height,
        letterSpacing: letterSpacing,
        fontStyle: fontStyle,
        decoration: decoration,
        fontFeatures: fontFeatures,
      ),
    );
  }

  /// Style using the heading font.
  static TextStyle headingStyle({
    double? fontSize,
    FontWeight? fontWeight,
    Color? color,
    double? height,
    double? letterSpacing,
    FontStyle? fontStyle,
    TextDecoration? decoration,
    List<FontFeature>? fontFeatures,
  }) =>
      _style(heading,
          fontSize: fontSize,
          fontWeight: fontWeight,
          color: color,
          height: height,
          letterSpacing: letterSpacing,
          fontStyle: fontStyle,
          decoration: decoration,
          fontFeatures: fontFeatures);

  /// Style using the body font.
  static TextStyle bodyStyle({
    double? fontSize,
    FontWeight? fontWeight,
    Color? color,
    double? height,
    double? letterSpacing,
    FontStyle? fontStyle,
    TextDecoration? decoration,
    List<FontFeature>? fontFeatures,
  }) =>
      _style(body,
          fontSize: fontSize,
          fontWeight: fontWeight,
          color: color,
          height: height,
          letterSpacing: letterSpacing,
          fontStyle: fontStyle,
          decoration: decoration,
          fontFeatures: fontFeatures);

  /// Small body-font text for select and dropdown menus.
  static TextStyle menuStyle({Color? color}) =>
      bodyStyle(fontSize: 12, color: color);
}
