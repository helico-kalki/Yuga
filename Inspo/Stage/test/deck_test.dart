import 'package:flutter_test/flutter_test.dart';
import 'package:stage/model/deck.dart';
import 'package:stage/model/palettes.dart';

void main() {
  test('a fresh deck is a single empty slide', () {
    final deck = StageDeck.blank();

    expect(deck.title, 'Untitled deck');
    expect(deck.slides.length, 1);
    expect(deck.slides.first.elements, isEmpty);
  });

  test('deck survives a JSON round trip', () {
    final deck = StageDeck.blank();
    deck.slides.first.elements.add(
      SlideElement(
        id: 'el-1',
        kind: ElementKind.text,
        x: 120,
        y: 220,
        w: 1280,
        h: 200,
        text: 'Hello',
        fontFamily: 'Geist',
      ),
    );
    final restored = StageDeck.fromJson(deck.toJson());

    expect(restored.slides.length, 1);
    expect(restored.title, deck.title);
    final element = restored.slides.first.elements.single;
    expect(element.kind, ElementKind.text);
    expect(element.x, 120);
    expect(element.text, 'Hello');
    expect(element.fontFamily, 'Geist');
  });

  test('duplicating a slide gives every element a fresh id', () {
    final deck = StageDeck.blank();
    deck.slides.first.elements.add(
      SlideElement(
        id: 'el-1',
        kind: ElementKind.icon,
        x: 100,
        y: 100,
        w: 200,
        h: 200,
        iconName: 'star',
      ),
    );
    final copy = deck.slides.first.copy(freshIds: true);
    final originals = deck.slides.first.elements.map((e) => e.id).toSet();
    final copies = copy.elements.map((e) => e.id).toSet();

    expect(copy.id, isNot(deck.slides.first.id));
    expect(copies.intersection(originals), isEmpty);
    expect(copies.length, originals.length);
  });

  test('patterns and custom palettes survive a JSON round trip', () {
    final deck = StageDeck.blank();
    deck.customPalettes.add(
      const StagePalette(
        id: 'pal-1',
        name: 'Mine',
        background: 0xFF112233,
        surface: 0xFF445566,
        ink: 0xFF778899,
        muted: 0xFFAABBCC,
        accent: 0xFFDDEEFF,
        custom: true,
      ),
    );
    deck.paletteId = 'pal-1';
    deck.slides.first
      ..pattern = SlidePattern.diagonal
      ..patternColor = 0xFF123456
      ..patternScale = 1.8;

    final restored = StageDeck.fromJson(deck.toJson());

    expect(restored.customPalettes.length, 1);
    expect(restored.customPalettes.first.name, 'Mine');
    expect(restored.customPalettes.first.custom, isTrue);
    expect(restored.customPalettes.first.background, 0xFF112233);
    expect(restored.paletteId, 'pal-1');
    expect(restored.slides.first.pattern, SlidePattern.diagonal);
    expect(restored.slides.first.patternColor, 0xFF123456);
    expect(restored.slides.first.patternScale, 1.8);
  });

  test('color roles survive a JSON round trip', () {
    final deck = StageDeck.blank();
    deck.slides.first.elements.add(
      SlideElement(
        id: 'el-1',
        kind: ElementKind.text,
        x: 10,
        y: 10,
        w: 100,
        h: 40,
        text: 'Hi',
        colorRole: 'accent',
      ),
    );
    deck.slides.first.backgroundRole = 'surface';
    deck.slides.first.patternColorRole = 'muted';

    final restored = StageDeck.fromJson(deck.toJson());
    final element = restored.slides.first.elements.single;
    expect(element.colorRole, 'accent');
    expect(element.color, isNull);
    expect(restored.slides.first.backgroundRole, 'surface');
    expect(restored.slides.first.patternColorRole, 'muted');
    expect(restored.colorFor(element), restored.roleColor('accent'));
  });

  test('new shape kinds survive a JSON round trip', () {
    final deck = StageDeck.blank();
    for (final kind in ShapeKind.values) {
      deck.slides.first.elements.add(
        SlideElement(
          id: 'el-${kind.name}',
          kind: ElementKind.shape,
          x: 10,
          y: 10,
          w: 100,
          h: 100,
          shapeKind: kind,
        ),
      );
    }
    final restored = StageDeck.fromJson(deck.toJson());
    expect(
      restored.slides.first.elements.map((e) => e.shapeKind).toList(),
      ShapeKind.values,
    );
  });

  test('elements stay inside the slide when duplicated near an edge', () {
    final rect = constrainedRect(1580, 880, 200, 100);
    expect(rect.x + rect.w <= kSlideWidth, isTrue);
    expect(rect.y + rect.h <= kSlideHeight, isTrue);
  });
}
