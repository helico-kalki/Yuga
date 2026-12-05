import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:maha/main.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  /// Sends Ctrl + [key] the way a keyboard does.
  Future<void> sendZoomKey(WidgetTester tester, LogicalKeyboardKey key) async {
    await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await tester.sendKeyEvent(key);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    await tester.pump();
  }

  Future<void> pumpAtSize(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const IntervalTimerApp());
    await tester.pumpAndSettle();
  }

  testWidgets('sound library fits a short window', (tester) async {
    await pumpAtSize(tester, const Size(640, 400));
    await tester.tap(find.byTooltip('Manage sounds'));
    await tester.pumpAndSettle();
    expect(find.text('Sound library'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('top bar fits a narrow window', (tester) async {
    await pumpAtSize(tester, const Size(520, 400));
    expect(tester.takeException(), isNull);
  });

  testWidgets('dashboard lays out without overflow at 150% and 80% zoom', (
    tester,
  ) async {
    await pumpAtSize(tester, const Size(900, 600));
    for (var i = 0; i < 10; i++) {
      await sendZoomKey(tester, LogicalKeyboardKey.equal);
    }
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byTooltip('Manage sounds'), findsOneWidget);

    await sendZoomKey(tester, LogicalKeyboardKey.digit0);
    for (var i = 0; i < 4; i++) {
      await sendZoomKey(tester, LogicalKeyboardKey.minus);
    }
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byTooltip('Manage sounds'), findsOneWidget);
  });
}
