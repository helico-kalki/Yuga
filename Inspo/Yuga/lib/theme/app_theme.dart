import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';

/// Yuga app theme constants and builders.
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

  // Menu-specific accent colors (same in both modes)
  static const Color dictionaryColor = Color(0xFF00B512);
  static const Color calendarColor = Color(0xFF0094FF);
  static const Color tasksColor = Color(0xFFFF3030);
  static const Color notesColor = Color(0xFFFFD800);
  static const Color notesColorLight = Color(0xFFDAA520); // Darker goldenrod for light mode visibility
  static const Color searchColor = Color(0xFF909090);
  static const Color timeColor = Color(0xFF9B59B6); // Now the purple goes to Time

  // Text colors - dark
  static const Color textPrimary = Color(0xFFE0E0E0);
  static const Color textSecondary = Color(0xFFA0A0A0);
  static const Color textHint = Color(0xFF707070);

  // Text colors - light
  static const Color lightTextPrimary = Color(0xFF1A1A1A);
  static const Color lightTextSecondary = Color(0xFF666666);
  static const Color lightTextHint = Color(0xFF999999);

  /// Returns the appropriate background color based on current theme brightness.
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

  static Color notesAccent(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark
          ? notesColor
          : notesColorLight;

  /// Conditionally wrap a widget with Tooltip based on showTooltips setting from AppState.
  /// Falls back to showing tooltip if AppState is not available.
  static Widget maybeTooltip(BuildContext context, String message, Widget child) {
    try {
      final state = context.read<AppState>();
      if (!state.showTooltips) return child;
    } catch (_) {}
    return Tooltip(message: message, child: child);
  }

  static Color colorForMenu(String menu) {
    switch (menu) {
      case 'dictionary':
      case 'dictionaryEntry':
        return dictionaryColor;
      case 'calendar':
      case 'appointment':
        return calendarColor;
      case 'tasks':
      case 'task':
        return tasksColor;
      case 'notes':
      case 'note':
        return notesColor;
      default:
        return searchColor;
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
        surfaceColor: surfaceColor,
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
        surfaceColor: lightSurface,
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
    required Color surfaceColor,
  }) {
    return ThemeData(
      brightness: brightness,
      scaffoldBackgroundColor: contentBg,
      colorScheme: brightness == Brightness.dark
          ? ColorScheme.dark(
              surface: contentBg,
              primary: calendarColor,
              secondary: notesColor,
              tertiary: dictionaryColor,
              error: tasksColor,
            )
          : ColorScheme.light(
              surface: contentBg,
              primary: calendarColor,
              secondary: notesColor,
              tertiary: dictionaryColor,
              error: tasksColor,
            ),
      appBarTheme: AppBarTheme(
        backgroundColor: menuBg,
        foregroundColor: textPri,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: AppFonts.headingStyle(
          fontSize: 24,
          fontWeight: FontWeight.w600,
          color: textPri,
        ),
      ),
      bottomNavigationBarTheme: BottomNavigationBarThemeData(
        backgroundColor: menuBg,
        selectedItemColor: textPri,
        unselectedItemColor: textSec,
        type: BottomNavigationBarType.fixed,
        elevation: 0,
        selectedLabelStyle: AppFonts.headingStyle(
          fontSize: 15,
          fontWeight: FontWeight.w600,
        ),
        unselectedLabelStyle: AppFonts.headingStyle(
          fontSize: 15,
          fontWeight: FontWeight.w400,
        ),
      ),
      cardTheme: CardThemeData(
        color: surfaceColor,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: BorderSide(color: border, width: 0.5),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surfaceColor,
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
          borderSide: const BorderSide(color: calendarColor),
        ),
        hintStyle: AppFonts.bodyStyle(color: textHin, fontSize: 16),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      ),
      textTheme: TextTheme(
        bodyLarge: AppFonts.bodyStyle(fontSize: 20, color: textPri),
        bodyMedium: AppFonts.bodyStyle(fontSize: 18, color: textPri),
        bodySmall: AppFonts.bodyStyle(fontSize: 15, color: textSec),
        titleLarge: AppFonts.headingStyle(
          fontSize: 26, fontWeight: FontWeight.w700, color: textPri,
        ),
        titleMedium: AppFonts.headingStyle(
          fontSize: 21, fontWeight: FontWeight.w600, color: textPri,
        ),
        titleSmall: AppFonts.headingStyle(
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
