import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stage/model/deck.dart';
import 'package:stage/ui/present.dart';

void main() {
  SlideElement el(String id, String text, int appear) => SlideElement(
    id: id,
    kind: ElementKind.text,
    x: 200,
    y: 200,
    w: 800,
    h: 200,
    text: text,
    appear: appear,
  );

  double opacityOf(WidgetTester tester, String text) {
    final opacity = find.ancestor(
      of: find.text(text),
      matching: find.byType(Opacity),
    );
    return tester.widget<Opacity>(opacity.first).opacity;
  }

  testWidgets('present mode walks the build steps, then the slides',
      (tester) async {
    final deck = StageDeck.blank();
    deck.slides.first.elements.addAll([
      el('a', 'one', 1),
      el('b', 'two', 2),
    ]);
    deck.slides.add(StageDeck.blank().slides.first);

    await tester.pumpWidget(
      MaterialApp(
        home: PresentPage(deck: deck),
      ),
    );
    await tester.pumpAndSettle();

    // The slide arrives on step one; step two is still waiting.
    expect(opacityOf(tester, 'one'), 1);
    expect(opacityOf(tester, 'two'), 0);

    // A press reveals step two without leaving the slide.
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    await tester.pumpAndSettle();
    expect(opacityOf(tester, 'one'), 1);
    expect(opacityOf(tester, 'two'), 1);

    // Backing up hides step two again, staying on the slide.
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await tester.pumpAndSettle();
    expect(find.text('two'), findsOneWidget);
    expect(opacityOf(tester, 'two'), 0);

    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await tester.pumpAndSettle();
    expect(opacityOf(tester, 'two'), 1);

    // Sequence exhausted: the next press advances to the following slide.
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    await tester.pumpAndSettle();
    expect(find.text('one'), findsNothing);
    expect(find.text('two'), findsNothing);

    // Going back lands on the previous slide fully revealed.
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await tester.pumpAndSettle();
    expect(opacityOf(tester, 'one'), 1);
    expect(opacityOf(tester, 'two'), 1);

    // Unmount so the idle timer does not outlive the test.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 3));
  });
}
