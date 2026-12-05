import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../model/deck.dart';
import '../model/palettes.dart';

/// Everything the editor reads and writes. One controller, one deck, one
/// selection — kept deliberately small so undo and autosave stay honest.
class EditorController extends ChangeNotifier {
  EditorController._(this.deck);

  static const String storageKey = 'stage.deck.v2';

  StageDeck deck;
  int slideIndex = 0;

  String? selectedId;
  String? editingId;

  /// Smart guide lines shown while dragging, in slide coordinates.
  double? guideV;
  double? guideH;

  bool canUndo = false;
  bool canRedo = false;
  DateTime? savedAt;

  // ------------------------------------------------------------ view state
  // Canvas zoom and pan. Deliberately outside undo history and autosave:
  // the view is ephemeral, the deck is not.

  /// Zoom multiplier applied on top of the fit-to-canvas scale.
  double viewZoom = 1.0;

  /// Screen-pixel offset of the slide from the canvas center.
  Offset viewPan = Offset.zero;

  /// Fit-to-canvas scale reported by the canvas each layout. Lets keyboard
  /// shortcuts ("1" for actual size) work without knowing the viewport.
  double viewFit = 1.0;

  /// Canvas size reported by the canvas each layout, for pan clamping.
  Size viewSize = Size.zero;

  /// Space held while the canvas has focus: left-drag pans.
  bool spaceHeld = false;

  void setZoom(double zoom) {
    final z = zoom.clamp(0.2, 5.0);
    if (z == viewZoom) return;
    viewPan = clampViewPan(viewPan * (z / viewZoom), viewFit * z, viewSize);
    viewZoom = z;
    notifyListeners();
  }

  /// Step the zoom around the viewport center (keyboard +/-).
  void zoomStep(double factor) => setZoom(viewZoom * factor);

  /// Zoom keeping [focal] (a viewport-local point) pinned under the cursor.
  /// [fit] and [viewport] describe the current canvas geometry.
  void zoomAt(Offset focal, double factor, double fit, Size viewport) {
    final clampedFactor = factor.clamp(0.5, 2.0).toDouble();
    final scale = fit * viewZoom;
    final next = (scale * clampedFactor).clamp(0.02, 9.0);
    final center = Offset(viewport.width / 2, viewport.height / 2);
    final content = (focal - center - viewPan) / scale;
    viewZoom = (next / fit).clamp(0.2, 5.0);
    viewPan = clampViewPan(
      focal - center - content * (fit * viewZoom),
      fit * viewZoom,
      viewport,
    );
    notifyListeners();
  }

  void panBy(Offset delta) {
    if (delta == Offset.zero) return;
    viewPan += delta;
    notifyListeners();
  }

  /// Absolute pan that keeps the slide on screen. Canvas gestures route
  /// through here instead of [panBy].
  void setPan(Offset pan) {
    final clamped = clampViewPan(pan, viewFit * viewZoom, viewSize);
    if (clamped == viewPan) return;
    viewPan = clamped;
    notifyListeners();
  }

  void resetView() {
    if (viewZoom == 1.0 && viewPan == Offset.zero) return;
    viewZoom = 1.0;
    viewPan = Offset.zero;
    notifyListeners();
  }

  /// Zoom so one slide unit equals one screen pixel, centered.
  void zoomActual() {
    viewZoom = (1.0 / viewFit).clamp(0.2, 5.0);
    viewPan = Offset.zero;
    notifyListeners();
  }

  void setSpaceHeld(bool held) {
    if (held == spaceHeld) return;
    spaceHeld = held;
    notifyListeners();
  }

  final List<String> _undo = [];
  final List<String> _redo = [];
  String? _lastKey;
  int _lastKeyAt = 0;
  Timer? _saveTimer;
  SharedPreferences? _prefs;

  /// Starts a fresh deck without touching browser storage.
  factory EditorController.inMemory() => EditorController._(StageDeck.blank());

  static Future<EditorController> load() async {
    final prefs = await SharedPreferences.getInstance();
    StageDeck? deck;
    final raw = prefs.getString(storageKey);
    if (raw != null) {
      try {
        deck = StageDeck.fromJson(jsonDecode(raw) as Map<String, dynamic>);
      } catch (_) {
        deck = null;
      }
    }
    final controller = EditorController._(deck ?? StageDeck.blank());
    controller._prefs = prefs;
    return controller;
  }

  StageSlide get slide =>
      deck.slides[slideIndex.clamp(0, deck.slides.length - 1)];

  SlideElement? get selectedElement {
    for (final e in slide.elements) {
      if (e.id == selectedId) return e;
    }
    return null;
  }

  SlideElement? get editingElement {
    if (editingId == null) return null;
    for (final e in slide.elements) {
      if (e.id == editingId) return e;
    }
    return null;
  }

  /// 0 is the design panel, 1 the element (layers) list.
  int panelView = 0;

  void setPanelView(int view) {
    if (view == panelView) return;
    panelView = view;
    notifyListeners();
  }

  /// The shape kind the insert bar and shortcuts reach for.
  ShapeKind lastShapeKind = ShapeKind.rect;

  StagePalette get palette {
    for (final p in deck.customPalettes) {
      if (p.id == deck.paletteId) return p;
    }
    return paletteById(deck.paletteId);
  }

  List<StagePalette> get allPalettes => [...deck.customPalettes, ...kPalettes];

  // ---------------------------------------------------------------- history

  String _snapshot() => jsonEncode(deck.toJson());

  /// Records the current deck so it can be restored. Repeats of the same
  /// [key] within a short window (a slider drag, typing in a field) collapse
  /// into a single undo step.
  void checkpoint([String? key]) {
    final now = DateTime.now().millisecondsSinceEpoch;
    if (key != null && key == _lastKey && now - _lastKeyAt < 900) {
      _lastKeyAt = now;
      return;
    }
    final snap = _snapshot();
    if (_undo.isNotEmpty && _undo.last == snap) {
      _lastKey = key;
      _lastKeyAt = now;
      return;
    }
    _undo.add(snap);
    if (_undo.length > 120) _undo.removeAt(0);
    _redo.clear();
    _lastKey = key;
    _lastKeyAt = now;
    _syncHistoryFlags();
  }

  void _syncHistoryFlags() {
    canUndo = _undo.isNotEmpty;
    canRedo = _redo.isNotEmpty;
  }

  void undo() {
    if (_undo.isEmpty) return;
    _redo.add(_snapshot());
    deck = StageDeck.fromJson(
      jsonDecode(_undo.removeLast()) as Map<String, dynamic>,
    );
    _resetVolatileState();
    _syncHistoryFlags();
    _afterChange();
  }

  void redo() {
    if (_redo.isEmpty) return;
    _undo.add(_snapshot());
    deck = StageDeck.fromJson(
      jsonDecode(_redo.removeLast()) as Map<String, dynamic>,
    );
    _resetVolatileState();
    _syncHistoryFlags();
    _afterChange();
  }

  void _resetVolatileState() {
    slideIndex = slideIndex.clamp(0, deck.slides.length - 1);
    editingId = null;
    if (selectedElement == null) selectedId = null;
    guideV = null;
    guideH = null;
  }

  void _afterChange() {
    notifyListeners();
    _scheduleSave();
  }

  /// Mutates the deck. `history` defaults to true and records a checkpoint.
  void mutate(void Function() fn, {String? key, bool history = true}) {
    if (history) checkpoint(key);
    fn();
    _afterChange();
  }

  void mutateElement(
    SlideElement e,
    void Function(SlideElement) fn, {
    String? key,
    bool history = true,
  }) {
    mutate(() => fn(e), key: key, history: history);
  }

  void mutateSelected(
    void Function(SlideElement) fn, {
    String? key,
    bool history = true,
  }) {
    final e = selectedElement;
    if (e == null) return;
    mutateElement(e, fn, key: key, history: history);
  }

  // -------------------------------------------------------------- selection

  void select(String? id, {bool editing = false}) {
    if (selectedId == id && (editingId != null) == editing) return;
    selectedId = id;
    if (!editing) editingId = null;
    notifyListeners();
  }

  void clearSelection() {
    if (selectedId == null && editingId == null) return;
    selectedId = null;
    editingId = null;
    notifyListeners();
  }

  void startEditing(String id) {
    selectedId = id;
    editingId = id;
    notifyListeners();
  }

  void stopEditing() {
    if (editingId == null) return;
    editingId = null;
    notifyListeners();
  }

  void setGuides(double? v, double? h) {
    if (guideV == v && guideH == h) return;
    guideV = v;
    guideH = h;
    notifyListeners();
  }

  // ----------------------------------------------------------------- slides

  void goToSlide(int index) {
    if (index < 0 || index >= deck.slides.length) return;
    slideIndex = index;
    selectedId = null;
    editingId = null;
    guideV = null;
    guideH = null;
    notifyListeners();
  }

  void addSlide() {
    checkpoint();
    final s = StageSlide(id: newId('sl'));
    deck.slides.insert(slideIndex + 1, s);
    slideIndex += 1;
    selectedId = null;
    editingId = null;
    _afterChange();
  }

  void duplicateSlide([int? index]) {
    final i = index ?? slideIndex;
    if (i < 0 || i >= deck.slides.length) return;
    checkpoint();
    deck.slides.insert(i + 1, deck.slides[i].copy(freshIds: true));
    slideIndex = i + 1;
    selectedId = null;
    editingId = null;
    _afterChange();
  }

  void deleteSlide([int? index]) {
    final i = index ?? slideIndex;
    if (deck.slides.length <= 1) return;
    checkpoint();
    deck.slides.removeAt(i);
    slideIndex = i.clamp(0, deck.slides.length - 1);
    selectedId = null;
    editingId = null;
    _afterChange();
  }

  /// [newIndex] is the final slot after the item is lifted out, which is what
  /// ReorderableListView's onReorderItem reports.
  void reorderSlide(int oldIndex, int newIndex) {
    if (oldIndex == newIndex) return;
    checkpoint();
    final s = deck.slides.removeAt(oldIndex);
    final target = newIndex.clamp(0, deck.slides.length);
    deck.slides.insert(target, s);
    slideIndex = target;
    selectedId = null;
    editingId = null;
    _afterChange();
  }

  void setSlideBackground(int? color, [String? role]) {
    mutate(() {
      slide.background = color;
      slide.backgroundRole = color != null ? null : role;
    }, key: 'slide-bg');
  }

  /// Flips theme-colored text and icons to solid black or white when a slide
  /// background is repainted, so nothing disappears.
  void adaptSlideContrast() {
    final bg = Color(deck.slideBackground(slide));
    final onDark = bg.computeLuminance() < 0.45;
    final ink = onDark ? 0xFFFAFAFA : 0xFF0A0A0A;
    mutate(() {
      for (final e in slide.elements) {
        if (e.color != null) continue;
        if (e.kind == ElementKind.shape) continue;
        e.color = ink;
      }
    });
  }

  void applyPalette(StagePalette p) {
    mutate(() => applyPaletteColors(p));
  }

  void setSlidePattern(SlidePattern pattern) {
    mutate(() => slide.pattern = pattern, key: 'pattern');
  }

  void setPatternColor(int? color, [String? role]) {
    mutate(() {
      slide.patternColor = color;
      slide.patternColorRole = color != null ? null : role;
    }, key: 'pattern-color');
  }

  void setPatternScale(double scale) {
    mutate(
      () => slide.patternScale = scale.clamp(0.5, 2.5),
      key: 'pattern-scale',
    );
  }

  /// Reorders elements from a top-first id list, as reported by the
  /// layers panel's drag and drop.
  void setElementOrder(List<String> topFirstIds) {
    final byId = <String, SlideElement>{
      for (final e in slide.elements) e.id: e,
    };
    mutate(() {
      slide.elements
        ..clear()
        ..addAll([
          for (final id in topFirstIds.reversed)
            if (byId[id] != null) byId[id]!,
        ]);
    });
  }

  void addCustomPalette(StagePalette palette) {
    mutate(() {
      deck.customPalettes.add(palette);
      applyPaletteColors(palette);
    });
  }

  void updateCustomPalette(StagePalette palette) {
    mutate(() {
      final i = deck.customPalettes.indexWhere((p) => p.id == palette.id);
      if (i < 0) return;
      deck.customPalettes[i] = palette;
      if (deck.paletteId == palette.id) applyPaletteColors(palette);
    });
  }

  void deleteCustomPalette(String id) {
    mutate(() {
      deck.customPalettes.removeWhere((p) => p.id == id);
      // The deck keeps its colors; only the saved swatch goes away.
      if (deck.paletteId == id) deck.paletteId = 'mono';
    });
  }

  void applyPaletteColors(StagePalette p) {
    deck
      ..paletteId = p.id
      ..background = p.background
      ..surface = p.surface
      ..ink = p.ink
      ..muted = p.muted
      ..accent = p.accent;
  }

  void setDeckColor({int? background, int? ink, int? accent}) {
    mutate(() {
      if (background != null) deck.background = background;
      if (ink != null) deck.ink = ink;
      if (accent != null) deck.accent = accent;
    });
  }

  void setTitle(String title) {
    mutate(() => deck.title = title, key: 'title');
  }

  // --------------------------------------------------------------- elements

  /// New elements join the slide as it is; a build step is opt-in. 0 means
  /// the element is on screen the moment the slide appears.
  void setAppearSelected(int step) {
    mutateSelected(
      (el) => el.appear = step.clamp(0, 99),
      key: 'appear:${selectedId ?? ''}',
    );
  }

  /// Starts from the deck's title defaults, editable in the defaults dialog.
  void addTitle() {
    checkpoint();
    final d = deck.defaults;
    final e = SlideElement(
      id: newId('el'),
      kind: ElementKind.text,
      x: 200,
      y: 350,
      w: 1200,
      h: 200,
      text: 'Title',
      fontFamily: 'Geist',
      fontSize: d.titleSize,
      fontWeight: d.titleWeight,
      lineHeight: d.titleLineHeight,
      letterSpacing: d.titleTracking,
    );
    _insertText(e);
  }

  /// The smaller body-text preset.
  void addText() {
    checkpoint();
    final d = deck.defaults;
    final e = SlideElement(
      id: newId('el'),
      kind: ElementKind.text,
      x: 350,
      y: 420,
      w: 900,
      h: 140,
      text: 'Text',
      fontFamily: 'Geist',
      fontSize: d.textSize,
      fontWeight: d.textWeight,
      lineHeight: d.textLineHeight,
      letterSpacing: d.textTracking,
    );
    _insertText(e);
  }

  void _insertText(SlideElement e) {
    slide.elements.add(e);
    selectedId = e.id;
    editingId = e.id;
    _afterChange();
  }

  void addIcon([String name = 'star']) {
    checkpoint();
    final size = deck.defaults.iconSize;
    final e = SlideElement(
      id: newId('el'),
      kind: ElementKind.icon,
      x: (kSlideWidth - size) / 2,
      y: (kSlideHeight - size) / 2,
      w: size,
      h: size,
      iconName: name,
      // Icons take the accent slot, so they follow the palette live.
      colorRole: 'accent',
    );
    slide.elements.add(e);
    selectedId = e.id;
    editingId = null;
    _afterChange();
  }

  void addShape([ShapeKind? kind]) {
    checkpoint();
    final shapeKind = kind ?? lastShapeKind;
    lastShapeKind = shapeKind;
    final squarish =
        shapeKind == ShapeKind.triangle || shapeKind == ShapeKind.diamond;
    final w = squarish ? 560.0 : deck.defaults.shapeWidth;
    final h = squarish ? 560.0 : deck.defaults.shapeHeight;
    final e = SlideElement(
      id: newId('el'),
      kind: ElementKind.shape,
      x: (kSlideWidth - w) / 2,
      y: (kSlideHeight - h) / 2,
      w: w,
      h: h,
      shapeKind: shapeKind,
      radius: shapeKind == ShapeKind.rounded ? 48 : 0,
    );
    slide.elements.add(e);
    selectedId = e.id;
    editingId = null;
    _afterChange();
  }

  /// A header row plus two rows of empty cells, ready to be filled in.
  void addTable() {
    checkpoint();
    const rows = 3;
    const cols = 3;
    final e = SlideElement(
      id: newId('el'),
      kind: ElementKind.table,
      x: 300,
      y: 300,
      w: 1000,
      h: 360,
      tableRows: rows,
      tableCols: cols,
      tableHeader: true,
      cells: [
        for (var c = 0; c < cols; c++) 'Column ${c + 1}',
        for (var i = cols; i < rows * cols; i++) '',
      ],
      fontFamily: 'Geist',
      fontSize: 34,
      fontWeight: 500,
      lineHeight: 1.1,
    );
    slide.elements.add(e);
    selectedId = e.id;
    editingId = null;
    _afterChange();
  }

  void deleteSelected() {
    final e = selectedElement;
    if (e == null) return;
    checkpoint();
    slide.elements.remove(e);
    selectedId = null;
    editingId = null;
    _afterChange();
  }

  void duplicateSelected() {
    final e = selectedElement;
    if (e == null) return;
    checkpoint();
    final copy = e.copy()
      ..x = e.x + 32
      ..y = e.y + 32;
    // A duplicate keeps the step it copied, so layouts clone in place.
    final dup = SlideElement.fromJson({
      ...copy.toJson(),
      'id': newId('el'),
    });
    final clamped = constrainedRect(dup.x, dup.y, dup.w, dup.h);
    dup
      ..x = clamped.x
      ..y = clamped.y;
    slide.elements.add(dup);
    selectedId = dup.id;
    editingId = null;
    _afterChange();
  }

  void nudgeSelected(double dx, double dy) {
    final e = selectedElement;
    if (e == null) return;
    mutate(() {
      final r = constrainedRect(e.x + dx, e.y + dy, e.w, e.h);
      e
        ..x = r.x
        ..y = r.y;
    }, key: 'nudge:${e.id}');
  }

  void bringToFront() => _reorderLayer(toFront: true, forward: true);
  void sendToBack() => _reorderLayer(toFront: false, forward: false);
  void bringForward() => _reorderLayer(toFront: true, forward: false);
  void sendBackward() => _reorderLayer(toFront: false, forward: true);

  void _reorderLayer({required bool toFront, required bool forward}) {
    final e = selectedElement;
    if (e == null) return;
    final list = slide.elements;
    final i = list.indexOf(e);
    if (i < 0) return;
    int target;
    if (toFront) {
      target = forward ? list.length - 1 : (i + 1).clamp(0, list.length - 1);
    } else {
      target = forward ? (i - 1).clamp(0, list.length - 1) : 0;
    }
    if (target == i) return;
    mutate(() {
      list.removeAt(i);
      list.insert(target.clamp(0, list.length), e);
    });
  }

  /// 0 left, 1 center, 2 right, 3 top, 4 middle, 5 bottom.
  void alignSelected(int mode) {
    final e = selectedElement;
    if (e == null) return;
    mutate(() {
      switch (mode) {
        case 0:
          e.x = 0;
        case 1:
          e.x = (kSlideWidth - e.w) / 2;
        case 2:
          e.x = kSlideWidth - e.w;
        case 3:
          e.y = 0;
        case 4:
          e.y = (kSlideHeight - e.h) / 2;
        case 5:
          e.y = kSlideHeight - e.h;
      }
    }, key: 'align:${e.id}');
  }

  /// Resizes an icon element around its center.
  /// Edits the deck's element defaults; undoable like any other change.
  void updateDefaults(void Function(ElementDefaults defaults) edit) {
    mutate(() => edit(deck.defaults), key: 'defaults');
  }

  void setIconSize(double size) {
    mutateSelected((e) {
      final cx = e.x + e.w / 2;
      final cy = e.y + e.h / 2;
      e
        ..w = size
        ..h = size
        ..x = (cx - size / 2).clamp(0.0, kSlideWidth - size)
        ..y = (cy - size / 2).clamp(0.0, kSlideHeight - size);
    }, key: 'icon-size');
  }

  // ---------------------------------------------------------------- persist

  void _scheduleSave() {
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 500), () => _saveNow());
  }

  Future<void> _saveNow() async {
    try {
      final prefs = _prefs ??= await SharedPreferences.getInstance();
      await prefs.setString(storageKey, _snapshot());
      savedAt = DateTime.now();
      notifyListeners();
    } catch (_) {
      // Private browsing and blocked storage: keep editing in memory.
    }
  }

  @override
  void dispose() {
    _saveTimer?.cancel();
    super.dispose();
  }
}

/// Clamps a canvas pan so the slide can never leave the viewport entirely:
/// at least [margin] screen pixels stay visible on each axis. Zoomed out
/// past the budget, the slide locks centered instead of drifting.
Offset clampViewPan(
  Offset pan,
  double scale,
  Size viewport, [
  double margin = 120,
]) {
  if (viewport.isEmpty || scale <= 0) return pan;
  double clampAxis(double panC, double center, double size, double total) {
    final minOrigin = margin - size;
    final maxOrigin = total - margin;
    if (minOrigin > maxOrigin) return total / 2 - center;
    final origin = (center + panC - size / 2).clamp(minOrigin, maxOrigin);
    return (origin - center + size / 2).toDouble();
  }

  return Offset(
    clampAxis(pan.dx, viewport.width / 2, kSlideWidth * scale, viewport.width),
    clampAxis(
      pan.dy,
      viewport.height / 2,
      kSlideHeight * scale,
      viewport.height,
    ),
  );
}
