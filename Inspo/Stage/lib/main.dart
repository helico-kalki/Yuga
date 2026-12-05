import 'package:flutter/material.dart';

import 'state/editor.dart';
import 'ui/editor_page.dart';
import 'ui/style.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  EditorController controller;
  try {
    controller = await EditorController.load();
  } catch (_) {
    // Storage unavailable (private mode, blocked cookies): still usable.
    controller = EditorController.inMemory();
  }
  runApp(StageApp(controller: controller));
}

class StageApp extends StatelessWidget {
  const StageApp({super.key, required this.controller});

  final EditorController controller;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Stage',
      debugShowCheckedModeBanner: false,
      theme: stageTheme(),
      home: EditorPage(controller: controller),
    );
  }
}
