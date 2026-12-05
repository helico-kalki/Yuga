import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:yuga/main.dart';
import 'package:yuga/services/app_state.dart';

void main() {
  testWidgets('Yuga app renders', (WidgetTester tester) async {
    // main() supplies AppState above YugaApp; the test does the same.
    await tester.pumpWidget(
      ChangeNotifierProvider(create: (_) => AppState(), child: const YugaApp()),
    );
    expect(find.text('Dictionary'), findsOneWidget);
    expect(find.text('Calendar'), findsOneWidget);
    expect(find.text('Tasks'), findsOneWidget);
    // 'Notes' is shown in more than one navigation widget.
    expect(find.text('Notes'), findsWidgets);
    expect(find.text('Search (Ctrl+F)'), findsOneWidget);
  });
}
