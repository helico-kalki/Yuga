import 'package:flutter/material.dart';

/// Stage's chrome: black, white, and one functional blue for selection.
/// The deck itself can be any color the palette allows.
class T {
  static const Color bg = Color(0xFF070707);
  static const Color panel = Color(0xFF0B0B0B);
  static const Color raise = Color(0xFF111111);
  static const Color field = Color(0xFF141414);
  static const Color hover = Color(0xFF181818);
  static const Color active = Color(0xFF212121);
  static const Color line = Color(0xFF1B1B1B);
  static const Color lineStrong = Color(0xFF2A2A2A);
  static const Color fg = Color(0xFFEDEDED);
  static const Color dim = Color(0xFF9E9E9E);
  static const Color muted = Color(0xFF6A6A6A);
  static const Color blue = Color(0xFF3B82F6);
  static const Color danger = Color(0xFFFF6B6B);

  /// Chrome type runs two points larger than the values written at call
  /// sites, which keeps every size in this file readable at a glance.
  static const double typeGrow = 2;

  static FontWeight weightOf(int weight) =>
      FontWeight.values[(weight ~/ 100 - 1).clamp(0, 8)];

  /// Interface type. Geist is bundled, so the chrome never waits on a network.
  static TextStyle ui(
    double size, {
    int weight = 400,
    Color color = fg,
    double? height,
    double letterSpacing = 0,
    bool mono = false,
    FontStyle? fontStyle,
    TextDecoration? decoration,
  }) {
    return TextStyle(
      fontFamily: mono ? 'Geist Mono UI' : 'Geist UI',
      fontSize: size + typeGrow,
      fontWeight: weightOf(weight),
      fontVariations: [FontVariation('wght', weight.toDouble())],
      color: color,
      height: height,
      letterSpacing: letterSpacing,
      fontStyle: fontStyle,
      decoration: decoration,
    );
  }

  /// Small caps-ish section label used throughout the right sidebar.
  static TextStyle label = ui(
    10,
    weight: 500,
    color: muted,
    letterSpacing: 0.13,
    mono: true,
  );

  static TextStyle value = ui(11.5, weight: 500, color: fg, mono: true);

  static BoxDecoration get panelBorder => const BoxDecoration(
    border: Border(left: BorderSide(color: line)),
  );
}

ThemeData stageTheme() {
  const scheme = ColorScheme.dark(
    primary: T.fg,
    onPrimary: Color(0xFF0A0A0A),
    secondary: T.blue,
    onSecondary: Colors.black,
    surface: T.panel,
    onSurface: T.fg,
    error: T.danger,
    onError: Colors.black,
  );
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: scheme,
    fontFamily: 'Geist UI',
    scaffoldBackgroundColor: T.bg,
    canvasColor: T.panel,
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.transparent,
    hoverColor: Colors.transparent,
    dividerColor: T.line,
    iconTheme: const IconThemeData(color: Color(0xFFB6B6B6), size: 18),
    textSelectionTheme: const TextSelectionThemeData(
      cursorColor: T.fg,
      selectionColor: Color(0x553B82F6),
      selectionHandleColor: T.fg,
    ),
    inputDecorationTheme: InputDecorationTheme(
      isDense: true,
      filled: false,
      border: InputBorder.none,
      contentPadding: EdgeInsets.zero,
      hintStyle: T.ui(12, color: T.muted),
    ),
    tooltipTheme: TooltipThemeData(
      waitDuration: const Duration(milliseconds: 400),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
      textStyle: T.ui(11, color: T.fg, letterSpacing: 0.01),
      decoration: BoxDecoration(
        color: const Color(0xFF1C1C1C),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: T.lineStrong),
      ),
    ),
    scrollbarTheme: ScrollbarThemeData(
      thickness: const WidgetStatePropertyAll(5),
      radius: const Radius.circular(8),
      thumbColor: const WidgetStatePropertyAll(Color(0xFF2E2E2E)),
      crossAxisMargin: 2,
    ),
    dialogTheme: const DialogThemeData(
      backgroundColor: T.panel,
      surfaceTintColor: Colors.transparent,
      elevation: 24,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.all(Radius.circular(14)),
        side: BorderSide(color: T.lineStrong),
      ),
    ),
    popupMenuTheme: const PopupMenuThemeData(
      color: T.raise,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.all(Radius.circular(10)),
        side: BorderSide(color: T.lineStrong),
      ),
      textStyle: TextStyle(fontFamily: 'Geist UI', fontSize: 12),
    ),
  );
}
