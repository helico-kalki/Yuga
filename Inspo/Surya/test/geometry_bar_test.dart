import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vector/models/vector_object.dart';
import 'package:vector/state/canvas_state.dart';
import 'package:vector/widgets/menus.dart';

void main() {
  testWidgets('typing a width into the geometry bar resizes the selected shape', (tester) async {
    final s = CanvasState()..setViewport(const Size(800, 600));
    s.setTool(ToolType.shape);
    s.beginDraft(const Offset(0, 0));
    s.updateDraft(const Offset(80, 40));
    s.commitDraft();
    s.selectAll();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(width: 1200, child: GeometryBar(state: s)),
        ),
      ),
    );

    final widthField = find.byType(TextField).at(2); // X, Y, W, H
    await tester.enterText(widthField, '30');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pump();

    expect((s.objects.single as ShapeObject).rect, const Rect.fromLTWH(0, 0, 30, 40));
  });
}
