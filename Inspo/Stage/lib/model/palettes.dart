/// Curated color palettes. A palette is not a template — it only sets the
/// deck's ground, surface, ink and accent so type and shapes stay coherent.
class StagePalette {
  const StagePalette({
    required this.id,
    required this.name,
    required this.background,
    required this.surface,
    required this.ink,
    required this.muted,
    required this.accent,
    this.custom = false,
  });

  final String id;
  final String name;
  final int background;
  final int surface;
  final int ink;
  final int muted;
  final int accent;

  /// True for user-made palettes, which live in the deck instead of here.
  final bool custom;

  List<int> get colors => [background, surface, ink, muted, accent];

  StagePalette copyWith({
    String? name,
    int? background,
    int? surface,
    int? ink,
    int? muted,
    int? accent,
  }) {
    return StagePalette(
      id: id,
      name: name ?? this.name,
      background: background ?? this.background,
      surface: surface ?? this.surface,
      ink: ink ?? this.ink,
      muted: muted ?? this.muted,
      accent: accent ?? this.accent,
      custom: custom,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'background': background,
    'surface': surface,
    'ink': ink,
    'muted': muted,
    'accent': accent,
  };

  factory StagePalette.fromJson(Map<String, dynamic> json) {
    int color(Object? value, int fallback) =>
        value is num ? value.toInt() : fallback;
    return StagePalette(
      id: json['id'] as String? ?? 'custom',
      name: json['name'] as String? ?? 'Custom',
      background: color(json['background'], 0xFFFFFFFF),
      surface: color(json['surface'], 0xFFF1F1F1),
      ink: color(json['ink'], 0xFF0A0A0A),
      muted: color(json['muted'], 0xFF6E6E6E),
      accent: color(json['accent'], 0xFF0A0A0A),
      custom: true,
    );
  }
}

const List<StagePalette> kPalettes = [
  StagePalette(
    id: 'mono',
    name: 'Mono',
    background: 0xFFFFFFFF,
    surface: 0xFFF1F1F1,
    ink: 0xFF0A0A0A,
    muted: 0xFF6E6E6E,
    accent: 0xFF0A0A0A,
  ),
  StagePalette(
    id: 'ink',
    name: 'Ink',
    background: 0xFF0A0A0A,
    surface: 0xFF1A1A1A,
    ink: 0xFFFAFAFA,
    muted: 0xFF8C8C8C,
    accent: 0xFFFFFFFF,
  ),
  StagePalette(
    id: 'paper',
    name: 'Paper',
    background: 0xFFF6F1E8,
    surface: 0xFFE8DFD0,
    ink: 0xFF1B1712,
    muted: 0xFF7A7063,
    accent: 0xFFB4472A,
  ),
  StagePalette(
    id: 'cobalt',
    name: 'Cobalt',
    background: 0xFF0A1120,
    surface: 0xFF141E32,
    ink: 0xFFF1F6FF,
    muted: 0xFF8DA0BE,
    accent: 0xFF5B8CFF,
  ),
  StagePalette(
    id: 'forest',
    name: 'Forest',
    background: 0xFF0B1A13,
    surface: 0xFF13261C,
    ink: 0xFFEDF6F0,
    muted: 0xFF88A899,
    accent: 0xFF5FE0A0,
  ),
  StagePalette(
    id: 'clay',
    name: 'Clay',
    background: 0xFFE9DED2,
    surface: 0xFFD7C8B7,
    ink: 0xFF291F18,
    muted: 0xFF7C6A5A,
    accent: 0xFF9A4B2F,
  ),
  StagePalette(
    id: 'signal',
    name: 'Signal',
    background: 0xFF0C0C0E,
    surface: 0xFF18181C,
    ink: 0xFFF6F6F8,
    muted: 0xFF8B8B94,
    accent: 0xFFFF5C38,
  ),
  StagePalette(
    id: 'rose',
    name: 'Rose',
    background: 0xFFFBF1F2,
    surface: 0xFFF2DEE1,
    ink: 0xFF1F141A,
    muted: 0xFF8B6C74,
    accent: 0xFFC4244E,
  ),
  StagePalette(
    id: 'sky',
    name: 'Sky',
    background: 0xFFF0F4F8,
    surface: 0xFFDFE7F0,
    ink: 0xFF101720,
    muted: 0xFF657687,
    accent: 0xFF1F6FEB,
  ),
  StagePalette(
    id: 'slate',
    name: 'Slate',
    background: 0xFF2B3038,
    surface: 0xFF383E47,
    ink: 0xFFF5F7F9,
    muted: 0xFFA8AFB9,
    accent: 0xFFFFC24B,
  ),
];

StagePalette paletteById(String id) =>
    kPalettes.firstWhere((p) => p.id == id, orElse: () => kPalettes.first);

/// A palette slot that elements can point at instead of a fixed hex value.
/// Editing the palette then repaints everything that references the slot.
class ColorRole {
  const ColorRole(this.id, this.name);

  /// background, surface, ink, muted or accent.
  final String id;

  /// Ground, Surface, Ink, Muted or Accent.
  final String name;
}

const List<ColorRole> kColorRoles = [
  ColorRole('background', 'Ground'),
  ColorRole('surface', 'Surface'),
  ColorRole('ink', 'Ink'),
  ColorRole('muted', 'Muted'),
  ColorRole('accent', 'Accent'),
];

String roleDisplayName(String id) => kColorRoles
    .firstWhere((r) => r.id == id, orElse: () => kColorRoles[2])
    .name;

/// Neutral ramp offered alongside palette colors in the color picker.
const List<int> kNeutrals = [
  0xFFFFFFFF,
  0xFFF5F5F5,
  0xFFE5E5E5,
  0xFFD4D4D4,
  0xFFA3A3A3,
  0xFF737373,
  0xFF525252,
  0xFF404040,
  0xFF262626,
  0xFF171717,
  0xFF0A0A0A,
  0xFF000000,
];
