/// Active UI language. Set by AppState from the settings ('en' or 'de').
class AppLanguage {
  AppLanguage._();

  static String code = 'en';
}

/// German translations of the UI strings. English is the source text.
const Map<String, String> _de = {
  'Search (Ctrl+F)': 'Suche (Strg+F)',
  'Settings': 'Einstellungen',
  'Notes': 'Notizen',
  'Tasks': 'Aufgaben',
  'Calendar': 'Kalender',
  'Dictionary': 'Wörterbuch',
  'Time': 'Zeit',
  'Appearance': 'Darstellung',
  'Font Size': 'Schriftgröße',
  'Theme Mode': 'Designmodus',
  'Dark': 'Dunkel',
  'Light': 'Hell',
  'Automatic': 'Automatisch',
  'Standard Values': 'Standardwerte',
  'Date Format': 'Datumsformat',
  'Show Tooltips': 'Tooltips anzeigen',
  'Time Element Standards': 'Zeitelement-Standards',
  'Fonts': 'Schriftarten',
  'Heading font': 'Überschriftenschrift',
  'Body font': 'Textschrift',
  'Language': 'Sprache',
  'Time element names': 'Namen der Zeitelemente',
  'Timer': 'Timer',
  'Stopwatch': 'Stoppuhr',
  'World Clock': 'Weltuhr',
  'Alarm': 'Wecker',
};

/// Returns [text] in the active language, or [text] itself when no
/// translation exists.
String tr(String text) {
  if (AppLanguage.code == 'de') return _de[text] ?? text;
  return text;
}
