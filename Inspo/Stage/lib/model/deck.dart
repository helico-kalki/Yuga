import 'dart:math' as math;
import 'dart:ui';

import 'palettes.dart';

/// Logical slide dimensions. Everything on a slide is laid out in this space
/// and scaled to fit whatever surface it is shown on.
const double kSlideWidth = 1600;
const double kSlideHeight = 900;

int _idCounter = 0;

String newId(String prefix) {
  _idCounter++;
  final stamp = DateTime.now().microsecondsSinceEpoch.toRadixString(36);
  return '$prefix-$stamp-${_idCounter.toRadixString(36)}';
}

enum ElementKind { text, icon, shape, table }

enum ShapeKind { rect, rounded, ellipse, pill, triangle, diamond, arrow, doubleArrow }

/// Repeating background dressing painted behind a slide's elements.
enum SlidePattern { none, dots, grid, lines, diagonal, checker }

int? _asInt(Object? value) => value is num ? value.toInt() : null;
double _asDouble(Object? value, double fallback) =>
    value is num ? value.toDouble() : fallback;

/// Starting attributes for newly inserted elements. Editable in the defaults
/// dialog and saved with the deck, so a deck keeps its own house style.
class ElementDefaults {
  ElementDefaults({
    this.titleSize = 96,
    this.titleWeight = 600,
    this.titleLineHeight = 1.05,
    this.titleTracking = -0.04,
    this.textSize = 40,
    this.textWeight = 400,
    this.textLineHeight = 1.3,
    this.textTracking = -0.01,
    this.iconSize = 200,
    this.shapeWidth = 720,
    this.shapeHeight = 420,
  });

  double titleSize;
  int titleWeight;
  double titleLineHeight;
  double titleTracking;

  double textSize;
  int textWeight;
  double textLineHeight;
  double textTracking;

  double iconSize;

  double shapeWidth;
  double shapeHeight;

  Map<String, dynamic> toJson() => {
    'titleSize': titleSize,
    'titleWeight': titleWeight,
    'titleLineHeight': titleLineHeight,
    'titleTracking': titleTracking,
    'textSize': textSize,
    'textWeight': textWeight,
    'textLineHeight': textLineHeight,
    'textTracking': textTracking,
    'iconSize': iconSize,
    'shapeWidth': shapeWidth,
    'shapeHeight': shapeHeight,
  };

  factory ElementDefaults.fromJson(Map<String, dynamic> json) {
    final d = ElementDefaults();
    return ElementDefaults(
      titleSize: _asDouble(json['titleSize'], d.titleSize),
      titleWeight: _asInt(json['titleWeight']) ?? d.titleWeight,
      titleLineHeight: _asDouble(json['titleLineHeight'], d.titleLineHeight),
      titleTracking: _asDouble(json['titleTracking'], d.titleTracking),
      textSize: _asDouble(json['textSize'], d.textSize),
      textWeight: _asInt(json['textWeight']) ?? d.textWeight,
      textLineHeight: _asDouble(json['textLineHeight'], d.textLineHeight),
      textTracking: _asDouble(json['textTracking'], d.textTracking),
      iconSize: _asDouble(json['iconSize'], d.iconSize),
      shapeWidth: _asDouble(json['shapeWidth'], d.shapeWidth),
      shapeHeight: _asDouble(json['shapeHeight'], d.shapeHeight),
    );
  }
}

/// A single object placed on a slide.
class SlideElement {
  SlideElement({
    required this.id,
    required this.kind,
    required this.x,
    required this.y,
    required this.w,
    required this.h,
    this.opacity = 1,
    this.color,
    this.colorRole,
    this.text = '',
    this.fontFamily = 'Geist',
    this.fontSize = 64,
    this.fontWeight = 500,
    this.lineHeight = 1.15,
    this.letterSpacing = -0.02,
    this.align = 0,
    this.italic = false,
    this.underline = false,
    this.textCase = 0,
    this.iconName = 'star',
    this.shapeKind = ShapeKind.rect,
    this.radius = 0,
    this.strokeColor,
    this.strokeColorRole,
    this.strokeWidth = 0,
    this.shadow = true,
    this.tableRows = 3,
    this.tableCols = 3,
    this.tableHeader = true,
    List<String>? cells,
    this.appear = 0,
  }) : cells = cells ?? [];

  final String id;
  final ElementKind kind;

  /// Position and size in logical slide units.
  double x;
  double y;
  double w;
  double h;

  double opacity;

  /// ARGB fill/text color. Null follows the deck theme.
  int? color;

  /// Palette slot this element follows (background/surface/ink/muted/accent).
  /// Beats the theme default but loses to an explicit [color].
  String? colorRole;

  // Text
  String text;
  String fontFamily;
  double fontSize;
  int fontWeight;

  /// Multiplier of the font size.
  double lineHeight;

  /// In em.
  double letterSpacing;

  /// 0 left, 1 center, 2 right, 3 justify.
  int align;
  bool italic;
  bool underline;

  /// 0 as typed, 1 uppercase, 2 lowercase.
  int textCase;

  // Icon
  String iconName;

  // Shape
  ShapeKind shapeKind;
  double radius;
  int? strokeColor;
  String? strokeColorRole;
  double strokeWidth;

  /// Soft drop shadow behind the element. On for every new element; decks
  /// saved before the effect existed read as on too.
  bool shadow;

  // Table. Rows include the header row when [tableHeader] is set.
  int tableRows;
  int tableCols;
  bool tableHeader;

  /// Row-major cell text, [tableRows] x [tableCols] entries.
  List<String> cells;

  String cellAt(int index) =>
      index >= 0 && index < cells.length ? cells[index] : '';

  void setCell(int index, String value) {
    if (index < 0 || index >= tableRows * tableCols) return;
    while (cells.length <= index) {
      cells.add('');
    }
    cells[index] = value;
  }

  /// Grows or crops the grid, keeping the text that still fits.
  void resizeTable(int rows, int cols) {
    final nextRows = rows.clamp(1, 30);
    final nextCols = cols.clamp(1, 12);
    final next = <String>[];
    for (var r = 0; r < nextRows; r++) {
      for (var c = 0; c < nextCols; c++) {
        final fits = r < tableRows && c < tableCols;
        next.add(fits ? cellAt(r * tableCols + c) : '');
      }
    }
    tableRows = nextRows;
    tableCols = nextCols;
    cells = next;
  }

  /// 1-based build step: when this element enters during a presentation.
  /// 0 means it is on screen the moment the slide appears.
  int appear;

  SlideElement copy() => SlideElement(
    id: id,
    kind: kind,
    x: x,
    y: y,
    w: w,
    h: h,
    opacity: opacity,
    color: color,
    colorRole: colorRole,
    text: text,
    fontFamily: fontFamily,
    fontSize: fontSize,
    fontWeight: fontWeight,
    lineHeight: lineHeight,
    letterSpacing: letterSpacing,
    align: align,
    italic: italic,
    underline: underline,
    textCase: textCase,
    iconName: iconName,
    shapeKind: shapeKind,
    radius: radius,
    strokeColor: strokeColor,
    strokeColorRole: strokeColorRole,
    strokeWidth: strokeWidth,
    shadow: shadow,
    tableRows: tableRows,
    tableCols: tableCols,
    tableHeader: tableHeader,
    cells: [...cells],
    appear: appear,
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'kind': kind.name,
    'x': x,
    'y': y,
    'w': w,
    'h': h,
    'opacity': opacity,
    if (!shadow) 'shadow': false,
    if (appear != 0) 'appear': appear,
    if (color != null) 'color': color,
    if (colorRole != null) 'colorRole': colorRole,
    if (kind == ElementKind.text || kind == ElementKind.table) ...{
      'text': text,
      'fontFamily': fontFamily,
      'fontSize': fontSize,
      'fontWeight': fontWeight,
      'lineHeight': lineHeight,
      'letterSpacing': letterSpacing,
      'align': align,
      'italic': italic,
      'underline': underline,
      'textCase': textCase,
    },
    if (kind == ElementKind.icon) 'iconName': iconName,
    if (kind == ElementKind.table) ...{
      'tableRows': tableRows,
      'tableCols': tableCols,
      'tableHeader': tableHeader,
      'cells': cells,
    },
    if (kind == ElementKind.shape) ...{
      'shapeKind': shapeKind.name,
      'radius': radius,
      if (strokeColor != null) 'strokeColor': strokeColor,
      if (strokeColorRole != null) 'strokeColorRole': strokeColorRole,
      'strokeWidth': strokeWidth,
    },
  };

  factory SlideElement.fromJson(Map<String, dynamic> json) {
    final kind = ElementKind.values.firstWhere(
      (k) => k.name == json['kind'],
      orElse: () => ElementKind.text,
    );
    return SlideElement(
      id: json['id'] as String? ?? newId('el'),
      kind: kind,
      x: _asDouble(json['x'], 0),
      y: _asDouble(json['y'], 0),
      w: _asDouble(json['w'], 400),
      h: _asDouble(json['h'], 120),
      opacity: _asDouble(json['opacity'], 1),
      color: _asInt(json['color']),
      colorRole: json['colorRole'] as String?,
      text: json['text'] as String? ?? '',
      fontFamily: json['fontFamily'] as String? ?? 'Geist',
      fontSize: _asDouble(json['fontSize'], 64),
      fontWeight: _asInt(json['fontWeight']) ?? 500,
      lineHeight: _asDouble(json['lineHeight'], 1.15),
      letterSpacing: _asDouble(json['letterSpacing'], -0.02),
      align: _asInt(json['align']) ?? 0,
      italic: json['italic'] == true,
      underline: json['underline'] == true,
      textCase: _asInt(json['textCase']) ?? 0,
      iconName: json['iconName'] as String? ?? 'star',
      shapeKind: ShapeKind.values.firstWhere(
        (k) => k.name == json['shapeKind'],
        orElse: () => ShapeKind.rect,
      ),
      radius: _asDouble(json['radius'], 0),
      strokeColor: _asInt(json['strokeColor']),
      strokeColorRole: json['strokeColorRole'] as String?,
      strokeWidth: _asDouble(json['strokeWidth'], 0),
      shadow: json['shadow'] != false,
      tableRows: _asInt(json['tableRows']) ?? 3,
      tableCols: _asInt(json['tableCols']) ?? 3,
      tableHeader: json['tableHeader'] != false,
      cells: ((json['cells'] as List?) ?? const [])
          .map((c) => c?.toString() ?? '')
          .toList(),
      appear: _asInt(json['appear']) ?? 0,
    );
  }
}

class StageSlide {
  StageSlide({
    required this.id,
    this.background,
    this.backgroundRole,
    this.pattern = SlidePattern.none,
    this.patternColor,
    this.patternColorRole,
    this.patternScale = 1,
    List<SlideElement>? elements,
  }) : elements = elements ?? [];

  final String id;

  /// ARGB slide background. Null uses the deck background.
  int? background;

  /// Palette slot the ground follows instead of the deck background.
  String? backgroundRole;

  /// Pattern dressing painted over the ground, behind the elements.
  SlidePattern pattern;

  /// Pattern paint. Null derives a subtle tone from the background.
  int? patternColor;

  /// Palette slot the pattern follows instead of the derived tone.
  String? patternColorRole;

  /// Spacing multiplier for the pattern.
  double patternScale;
  final List<SlideElement> elements;

  StageSlide copy({bool freshIds = false}) {
    return StageSlide(
      id: freshIds ? newId('sl') : id,
      background: background,
      backgroundRole: backgroundRole,
      pattern: pattern,
      patternColor: patternColor,
      patternColorRole: patternColorRole,
      patternScale: patternScale,
      elements: [
        for (final e in elements)
          SlideElement.fromJson(
            e.toJson()..['id'] = freshIds ? newId('el') : e.id,
          ),
      ],
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    if (background != null) 'background': background,
    if (backgroundRole != null) 'backgroundRole': backgroundRole,
    if (pattern != SlidePattern.none) 'pattern': pattern.name,
    if (patternColor != null) 'patternColor': patternColor,
    if (patternColorRole != null) 'patternColorRole': patternColorRole,
    if (patternScale != 1) 'patternScale': patternScale,
    'elements': elements.map((e) => e.toJson()).toList(),
  };

  factory StageSlide.fromJson(Map<String, dynamic> json) => StageSlide(
    id: json['id'] as String? ?? newId('sl'),
    background: _asInt(json['background']),
    backgroundRole: json['backgroundRole'] as String?,
    pattern: SlidePattern.values.firstWhere(
      (p) => p.name == json['pattern'],
      orElse: () => SlidePattern.none,
    ),
    patternColor: _asInt(json['patternColor']),
    patternColorRole: json['patternColorRole'] as String?,
    patternScale: _asDouble(json['patternScale'], 1),
    elements: ((json['elements'] as List?) ?? const [])
        .whereType<Map>()
        .map((e) => SlideElement.fromJson(e.cast<String, dynamic>()))
        .toList(),
  );
}

class StageDeck {
  StageDeck({
    required this.title,
    required this.slides,
    this.paletteId = 'mono',
    this.background = 0xFFFFFFFF,
    this.surface = 0xFFF1F1F1,
    this.ink = 0xFF0A0A0A,
    this.muted = 0xFF6E6E6E,
    this.accent = 0xFF0A0A0A,
    List<StagePalette>? customPalettes,
    ElementDefaults? defaults,
  }) : customPalettes = customPalettes ?? [],
       defaults = defaults ?? ElementDefaults();

  String title;
  List<StageSlide> slides;

  /// Attributes new elements start with.
  ElementDefaults defaults;
  String paletteId;
  int background;
  int surface;
  int ink;
  int muted;
  int accent;

  /// User-made palettes, saved with the deck.
  List<StagePalette> customPalettes;

  int colorFor(SlideElement e) {
    if (e.color != null) return e.color!;
    if (e.colorRole != null) return roleColor(e.colorRole!);
    if (e.kind == ElementKind.shape) return surface;
    // Icons are punctuation: they start on the accent rather than the ink.
    if (e.kind == ElementKind.icon) return accent;
    return ink;
  }

  /// The live value of a palette slot. Elements that reference a slot
  /// repaint themselves whenever the palette changes.
  int roleColor(String role) => switch (role) {
    'background' => background,
    'surface' => surface,
    'ink' => ink,
    'muted' => muted,
    'accent' => accent,
    _ => ink,
  };

  int slideBackground(StageSlide slide) {
    if (slide.background != null) return slide.background!;
    if (slide.backgroundRole != null) return roleColor(slide.backgroundRole!);
    return background;
  }

  /// Effective pattern paint: explicit choice, then an optional slot,
  /// otherwise a whisper of contrast derived from the ground so patterns
  /// never fight the palette.
  int patternColorFor(StageSlide slide) {
    if (slide.patternColor != null) return slide.patternColor!;
    if (slide.patternColorRole != null) {
      return roleColor(slide.patternColorRole!);
    }
    final onDark = Color(slideBackground(slide)).computeLuminance() < 0.45;
    return onDark ? 0x1AFFFFFF : 0x140A0A0A;
  }

  Map<String, dynamic> toJson() => {
    'title': title,
    'paletteId': paletteId,
    'background': background,
    'surface': surface,
    'ink': ink,
    'muted': muted,
    'accent': accent,
    if (customPalettes.isNotEmpty)
      'customPalettes': customPalettes.map((p) => p.toJson()).toList(),
    'defaults': defaults.toJson(),
    'slides': slides.map((s) => s.toJson()).toList(),
  };

  factory StageDeck.fromJson(Map<String, dynamic> json) {
    final slides = ((json['slides'] as List?) ?? const [])
        .whereType<Map>()
        .map((s) => StageSlide.fromJson(s.cast<String, dynamic>()))
        .toList();
    return StageDeck(
      title: json['title'] as String? ?? 'Untitled deck',
      slides: slides.isEmpty ? [StageSlide(id: newId('sl'))] : slides,
      customPalettes: ((json['customPalettes'] as List?) ?? const [])
          .whereType<Map>()
          .map((p) => StagePalette.fromJson(p.cast<String, dynamic>()))
          .toList(),
      paletteId: json['paletteId'] as String? ?? 'mono',
      background: _asInt(json['background']) ?? 0xFFFFFFFF,
      surface: _asInt(json['surface']) ?? 0xFFF1F1F1,
      ink: _asInt(json['ink']) ?? 0xFF0A0A0A,
      muted: _asInt(json['muted']) ?? 0xFF6E6E6E,
      accent: _asInt(json['accent']) ?? 0xFF0A0A0A,
      defaults: json['defaults'] is Map
          ? ElementDefaults.fromJson(
              (json['defaults'] as Map).cast<String, dynamic>(),
            )
          : null,
    );
  }

  /// The deck a new user starts with: one empty slide, nothing else.
  /// No seed content, no templates — the canvas speaks for itself.
  factory StageDeck.blank() {
    return StageDeck(
      title: 'Untitled deck',
      slides: [StageSlide(id: newId('sl'))],
    );
  }
}

/// Small helper used when resizing so a rect can never invert or leave the slide.
({double x, double y, double w, double h}) constrainedRect(
  double x,
  double y,
  double w,
  double h,
) {
  final width = math.max(16.0, w);
  final height = math.max(16.0, h);
  final left = x.clamp(0.0, math.max(0.0, kSlideWidth - width)).toDouble();
  final top = y.clamp(0.0, math.max(0.0, kSlideHeight - height)).toDouble();
  return (x: left, y: top, w: width, h: height);
}
