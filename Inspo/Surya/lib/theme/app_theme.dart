import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Colours and text styles taken from the Yuga app.
class AppTheme {
  AppTheme._();

  // Dark mode surfaces
  static const Color menuBackground = Color(0xFF2A2A2A);
  static const Color contentBackground = Color(0xFF232323);
  static const Color surfaceColor = Color(0xFF333333);
  static const Color borderColor = Color(0xFF404040);

  // Accents (same palette as Yuga's menus)
  static const Color calendarColor = Color(0xFF0094FF);
  static const Color notesColor = Color(0xFFFFD800);
  static const Color dictionaryColor = Color(0xFF00B512);
  static const Color tasksColor = Color(0xFFFF3030);
  static const Color searchColor = Color(0xFF909090);

  // Text
  static const Color textPrimary = Color(0xFFE0E0E0);
  static const Color textSecondary = Color(0xFFA0A0A0);
  static const Color textHint = Color(0xFF707070);

  static TextStyle title({double size = 18, FontWeight weight = FontWeight.w700, Color color = textPrimary}) =>
      GoogleFonts.spaceGrotesk(fontSize: size, fontWeight: weight, color: color);

  static TextStyle body({double size = 13, FontWeight weight = FontWeight.w400, Color color = textPrimary}) =>
      GoogleFonts.inter(fontSize: size, fontWeight: weight, color: color);

  static ThemeData get darkTheme => ThemeData(
        brightness: Brightness.dark,
        useMaterial3: true,
        scaffoldBackgroundColor: contentBackground,
        colorScheme: const ColorScheme.dark(
          surface: contentBackground,
          primary: calendarColor,
          secondary: notesColor,
          tertiary: dictionaryColor,
          error: tasksColor,
        ),
        dividerColor: borderColor,
        tooltipTheme: TooltipThemeData(
          decoration: BoxDecoration(
            color: surfaceColor,
            borderRadius: BorderRadius.circular(6),
            border: Border.all(color: borderColor, width: 0.5),
          ),
          textStyle: body(size: 12),
        ),
      );
}
