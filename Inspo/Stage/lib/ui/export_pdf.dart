import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../model/deck.dart';
import '../state/editor.dart';
import 'slide_view.dart';
import 'style.dart';

/// A4-landscape-proportioned 16:9 page at 72dpi base units.
const PdfPageFormat _pageFormat = PdfPageFormat(1152, 648);

/// Pure assembly: one full-bleed page per rendered slide. Kept separate so
/// tests can verify the document without touching platform sharing.
Future<Uint8List> assembleDeckPdf(List<Uint8List> pages, {String title = ''}) {
  final doc = pw.Document(title: title, author: 'Stage');
  for (final png in pages) {
    final image = pw.MemoryImage(png);
    doc.addPage(
      pw.Page(
        pageFormat: _pageFormat,
        margin: pw.EdgeInsets.zero,
        build: (_) => pw.Image(image, fit: pw.BoxFit.fill),
      ),
    );
  }
  return doc.save();
}

/// Renders every slide off screen, assembles a PDF and hands it to the
/// platform share sheet (a file download on the web).
Future<void> exportDeckPdf(
  BuildContext context,
  EditorController controller,
) async {
  final deck = controller.deck;
  final progress = ValueNotifier<double>(0);
  final label = ValueNotifier<String>('Preparing…');
  final total = deck.slides.length;

  if (!context.mounted) return;
  final overlay = Overlay.of(context);
  showDialog<void>(
    context: context,
    barrierDismissible: false,
    barrierColor: const Color(0xCC000000),
    builder: (_) => _ExportProgress(progress: progress, label: label),
  );

  try {
    final pages = <Uint8List>[];
    for (var i = 0; i < total; i++) {
      label.value = 'Rendering slide ${i + 1} of $total…';
      // Let the dialog paint before the capture work blocks the frame.
      await Future<void>.delayed(Duration.zero);
      pages.add(await _renderSlide(overlay, deck.slides[i], deck));
      progress.value = (i + 1) / (total + 1);
    }
    label.value = 'Building PDF…';
    final bytes = await assembleDeckPdf(pages, title: deck.title);
    progress.value = 1;
    if (!context.mounted) return;
    Navigator.of(context).pop();
    await Printing.sharePdf(
      bytes: bytes,
      filename: '${_safeName(deck.title)}.pdf',
    );
  } catch (e) {
    if (!context.mounted) return;
    Navigator.of(context).pop();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Export failed: $e'), backgroundColor: T.field),
    );
  } finally {
    progress.dispose();
    label.dispose();
  }
}

/// Paints one slide in an off-screen overlay and captures it at 2x.
Future<Uint8List> _renderSlide(
  OverlayState overlay,
  StageSlide slide,
  StageDeck deck,
) async {
  final key = GlobalKey();
  final entry = OverlayEntry(
    builder: (_) => Positioned(
      left: -20000,
      top: 0,
      child: SizedBox(
        width: kSlideWidth,
        height: kSlideHeight,
        child: RepaintBoundary(
          key: key,
          child: SlideView(slide: slide, deck: deck),
        ),
      ),
    ),
  );
  overlay.insert(entry);
  try {
    await WidgetsBinding.instance.endOfFrame;
    final boundary =
        key.currentContext?.findRenderObject() as RenderRepaintBoundary?;
    if (boundary == null) throw StateError('Slide did not paint');
    final image = await boundary.toImage(pixelRatio: 2.0);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    if (data == null) throw StateError('Slide capture produced no pixels');
    return data.buffer.asUint8List();
  } finally {
    entry.remove();
  }
}

String _safeName(String title) {
  final cleaned = title.replaceAll(RegExp(r'[^a-zA-Z0-9-_ ]'), '').trim();
  return cleaned.isEmpty ? 'stage-deck' : cleaned;
}

class _ExportProgress extends StatelessWidget {
  const _ExportProgress({required this.progress, required this.label});

  final ValueNotifier<double> progress;
  final ValueNotifier<String> label;

  @override
  Widget build(BuildContext context) {
    return Dialog(
      insetPadding: const EdgeInsets.all(24),
      backgroundColor: Colors.transparent,
      elevation: 0,
      child: Container(
        width: 300,
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
        decoration: BoxDecoration(
          color: T.panel,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: T.lineStrong),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Exporting PDF', style: T.ui(13.5, weight: 600)),
            const SizedBox(height: 4),
            ValueListenableBuilder<String>(
              valueListenable: label,
              builder: (context, text, _) =>
                  Text(text, style: T.ui(11, color: T.muted)),
            ),
            const SizedBox(height: 14),
            ValueListenableBuilder<double>(
              valueListenable: progress,
              builder: (context, value, _) => ClipRRect(
                borderRadius: BorderRadius.circular(3),
                child: LinearProgressIndicator(
                  value: value <= 0 ? null : value,
                  minHeight: 4,
                  backgroundColor: T.field,
                  valueColor: const AlwaysStoppedAnimation<Color>(T.fg),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
