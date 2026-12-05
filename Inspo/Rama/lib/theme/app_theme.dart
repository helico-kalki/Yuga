import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Rama app theme constants and builders.
/// Matches Yuga's design system: dark mode, Space Grotesk/Inter fonts,
/// Obsidian-inspired clean look with subtle borders.
class AppTheme {
  // Dark mode colors
  static const Color menuBackground = Color(0xFF2A2A2A);
  static const Color contentBackground = Color(0xFF232323);
  static const Color surfaceColor = Color(0xFF333333);
  static const Color borderColor = Color(0xFF404040);

  // Light mode colors
  static const Color lightMenuBg = Color(0xFFF5F5F5);
  static const Color lightContentBg = Color(0xFFFFFFFF);
  static const Color lightSurface = Color(0xFFEEEEEE);
  static const Color lightBorder = Color(0xFFDDDDDD);

  // Menu-specific accent colors
  static const Color calculatorColor = Color(0xFF0094FF);
  static const Color equationColor = Color(0xFF00B512);
  static const Color graphColor = Color(0xFFFFD800);
  static const Color graphColorLight = Color(0xFFDAA520);
  static const Color converterColor = Color(0xFF9B59B6);
  static const Color tableColor = Color(0xFFFF3030);
  static const Color settingsColor = Color(0xFF909090);

  // Text colors
  static const Color textPrimary = Color(0xFFE0E0E0);
  static const Color textSecondary = Color(0xFFA0A0A0);
  static const Color textHint = Color(0xFF707070);
  static const Color lightTextPrimary = Color(0xFF1A1A1A);
  static const Color lightTextSecondary = Color(0xFF666666);
  static const Color lightTextHint = Color(0xFF999999);

  static Color menuBg(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? menuBackground
          : lightMenuBg;

  static Color contentBg(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? contentBackground
          : lightContentBg;

  static Color surface(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? surfaceColor
          : lightSurface;

  static Color border(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? borderColor
          : lightBorder;

  static Color textPri(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? textPrimary
          : lightTextPrimary;

  static Color textSec(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? textSecondary
          : lightTextSecondary;

  static Color textHin(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? textHint
          : lightTextHint;

  static Color graphAccent(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? graphColor
          : graphColorLight;

  static Color colorForMenu(int index) {
    switch (index) {
      case 0:
        return calculatorColor;
      case 1:
        return equationColor;
      case 2:
        return graphColor;
      case 3:
        return converterColor;
      case 4:
        return tableColor;
      default:
        return settingsColor;
    }
  }

  static ThemeData get darkTheme => _buildTheme(
        brightness: Brightness.dark,
        menuBg: menuBackground,
        contentBg: contentBackground,
        surface: surfaceColor,
        border: borderColor,
        textPri: textPrimary,
        textSec: textSecondary,
        textHin: textHint,
      );

  static ThemeData get lightTheme => _buildTheme(
        brightness: Brightness.light,
        menuBg: lightMenuBg,
        contentBg: lightContentBg,
        surface: lightSurface,
        border: lightBorder,
        textPri: lightTextPrimary,
        textSec: lightTextSecondary,
        textHin: lightTextHint,
      );

  static ThemeData _buildTheme({
    required Brightness brightness,
    required Color menuBg,
    required Color contentBg,
    required Color surface,
    required Color border,
    required Color textPri,
    required Color textSec,
    required Color textHin,
  }) {
    return ThemeData(
      brightness: brightness,
      scaffoldBackgroundColor: contentBg,
      colorScheme: brightness == Brightness.dark
          ? ColorScheme.dark(
              surface: contentBg,
              primary: calculatorColor,
              secondary: equationColor,
              tertiary: converterColor,
              error: tableColor,
            )
          : ColorScheme.light(
              surface: contentBg,
              primary: calculatorColor,
              secondary: equationColor,
              tertiary: converterColor,
              error: tableColor,
            ),
      appBarTheme: AppBarTheme(
        backgroundColor: menuBg,
        foregroundColor: textPri,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: GoogleFonts.spaceGrotesk(
          fontSize: 24,
          fontWeight: FontWeight.w600,
          color: textPri,
        ),
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: BorderSide(color: border, width: 0.5),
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
          borderSide: const BorderSide(color: calculatorColor),
        ),
        hintStyle: GoogleFonts.inter(color: textHin, fontSize: 16),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      ),
      textTheme: TextTheme(
        bodyLarge: GoogleFonts.inter(fontSize: 20, color: textPri),
        bodyMedium: GoogleFonts.inter(fontSize: 18, color: textPri),
        bodySmall: GoogleFonts.inter(fontSize: 15, color: textSec),
        titleLarge: GoogleFonts.spaceGrotesk(
          fontSize: 26, fontWeight: FontWeight.w700, color: textPri,
        ),
        titleMedium: GoogleFonts.spaceGrotesk(
          fontSize: 21, fontWeight: FontWeight.w600, color: textPri,
        ),
        titleSmall: GoogleFonts.spaceGrotesk(
          fontSize: 18, fontWeight: FontWeight.w500, color: textPri,
        ),
      ),
      dividerColor: border,
      dialogTheme: DialogThemeData(
        backgroundColor: menuBg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: menuBg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
        ),
      ),
    );
  }
}
