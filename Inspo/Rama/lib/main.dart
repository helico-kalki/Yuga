import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'theme/app_theme.dart';
import 'services/app_state.dart';
import 'widgets/rama_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AppState(),
      child: const RamaApp(),
    ),
  );
}

class RamaApp extends StatelessWidget {
  const RamaApp({super.key});

  ThemeMode _resolveTheme(AppThemeMode mode) {
    switch (mode) {
      case AppThemeMode.dark:
        return ThemeMode.dark;
      case AppThemeMode.light:
        return ThemeMode.light;
      case AppThemeMode.system:
        return ThemeMode.system;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        return MediaQuery.withClampedTextScaling(
          minScaleFactor: state.appFontScale,
          maxScaleFactor: state.appFontScale,
          child: MaterialApp(
            title: 'Rama',
            debugShowCheckedModeBanner: false,
            theme: AppTheme.lightTheme,
            darkTheme: AppTheme.darkTheme,
            themeMode: _resolveTheme(state.themeMode),
            home: const RamaShell(),
          ),
        );
      },
    );
  }
}
