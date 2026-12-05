import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:stage/main.dart';
import 'package:stage/model/deck.dart';
import 'package:stage/state/editor.dart';
import 'package:stage/ui/export_pdf.dart';
import 'package:stage/ui/slide_view.dart';

/// A real PNG of [width] x [height], painted off screen.
Future<Uint8List> _png(int width, int height, Color color) async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.drawRect(
    Rect.fromLTWH(0, 0, width.toDouble(), height.toDouble()),
    Paint()..color = color,
  );
  final image = await recorder.endRecording().toImage(width, height);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('assembles one PDF page per slide image', (tester) async {
    // Image work needs the real event loop, not the test's fake clock.
    final bytes = await tester.runAsync(() async {
      final pages = [
        await _png(320, 180, const Color(0xFFFFFFFF)),
        await _png(320, 180, const Color(0xFF0A0A0A)),
        await _png(320, 180, const Color(0xFF5B8CFF)),
      ];
      return assembleDeckPdf(pages, title: 'Test deck');
    });

    final text = latin1.decode(bytes!);
    expect(text.startsWith('%PDF-'), isTrue);
    expect(RegExp(r'/Type\s*/Page[^s]').allMatches(text).length, 3);
  });

  testWidgets('a slide renders to PNG bytes', (tester) async {
    final deck = StageDeck.blank();
    deck.slides.first.elements.add(
      SlideElement(
        id: 'el-1',
        kind: ElementKind.text,
        x: 120,
        y: 300,
        w: 1200,
        h: 200,
        text: 'Hello',
        fontFamily: 'Geist',
        fontSize: 96,
      ),
    );
    final key = GlobalKey();
    await tester.pumpWidget(
      MaterialApp(
        home: Center(
          child: RepaintBoundary(
            key: key,
            child: SizedBox(
              width: 400,
              height: 225,
              child: FittedBox(
                child: SlideView(slide: deck.slides.first, deck: deck),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump();

    final boundary =
        key.currentContext!.findRenderObject() as RenderRepaintBoundary;
    final png = await tester.runAsync(() async {
      final image = await boundary.toImage(pixelRatio: 0.5);
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      return data!.buffer.asUint8List();
    });
    // PNG signature.
    expect(png!.sublist(1, 4), [0x50, 0x4E, 0x47]);

    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('top bar offers PDF export', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final controller = await EditorController.load();
    await tester.pumpWidget(StageApp(controller: controller));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.picture_as_pdf), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
    await tester.pump(const Duration(milliseconds: 800));
  });
}
