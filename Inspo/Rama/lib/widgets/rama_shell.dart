import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../pages/calculator_page.dart';
import '../pages/equation_page.dart';
import '../pages/graph_page.dart';
import '../pages/converter_page.dart';
import '../pages/table_page.dart';
import '../pages/settings_page.dart';
import 'bottom_nav.dart';
import 'top_bar.dart';

/// Main shell widget for Rama with bottom navigation, top bar, and content area.
class RamaShell extends StatefulWidget {
  const RamaShell({super.key});

  @override
  State<RamaShell> createState() => _RamaShellState();
}

class _RamaShellState extends State<RamaShell> {
  int _currentIndex = 0;

  // GlobalKeys to access child page states for the New button
  final _calculatorKey = GlobalKey<CalculatorPageState>();
  final _equationKey = GlobalKey<EquationPageState>();
  final _graphKey = GlobalKey<GraphPageState>();
  final _tableKey = GlobalKey<TablePageState>();

  late final List<Widget> _pages;

  @override
  void initState() {
    super.initState();
    _pages = [
      CalculatorPage(key: _calculatorKey),
      EquationPage(key: _equationKey),
      GraphPage(key: _graphKey),
      ConverterPage(),
      TablePage(key: _tableKey),
    ];
  }

  void _onTabSelected(int index) {
    setState(() => _currentIndex = index);
  }

  void _nextTab() {
    setState(() => _currentIndex = (_currentIndex + 1) % _pages.length);
  }

  void _prevTab() {
    setState(
        () => _currentIndex = (_currentIndex - 1 + _pages.length) % _pages.length);
  }

  void _navigateToSettings() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const SettingsPage()),
    );
  }

  void _showHistory() {
    final state = context.read<AppState>();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('History', style: GoogleFonts.spaceGrotesk(fontWeight: FontWeight.w600)),
        content: SizedBox(
          width: 400,
          height: 400,
          child: state.history.isEmpty
              ? Center(
                  child: Text('No history yet',
                      style: TextStyle(color: AppTheme.textHin(context))))
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        icon: const Icon(Icons.delete_sweep_rounded, size: 16),
                        label: const Text('Clear'),
                        onPressed: () {
                          state.clearHistory();
                          if (state.history.isEmpty) Navigator.pop(ctx);
                        },
                      ),
                    ),
                    Expanded(
                      child: ListView.builder(
                        itemCount: state.history.length,
                        itemBuilder: (_, i) {
                          final entry =
                              state.history[state.history.length - 1 - i];
                          return ListTile(
                            dense: true,
                            title: Text(entry,
                                style: const TextStyle(
                                    fontSize: 13, fontFamily: 'Inter')),
                          );
                        },
                      ),
                    ),
                  ],
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  void _onNewButtonPressed() {
    switch (_currentIndex) {
      case 0: // Calculator
        _calculatorKey.currentState?.clearAll();
        break;
      case 1: // Equation
        _equationKey.currentState?.clear();
        break;
      case 2: // Graph
        _graphKey.currentState?.openAddFunctionDialog();
        break;
      case 3: // Converter
        // Show quick converter options
        _showConverterNewOptions();
        break;
      case 4: // Table
        _tableKey.currentState?.addRow();
        break;
    }
  }

  void _showConverterNewOptions() {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Converter Quick Actions',
                style: GoogleFonts.spaceGrotesk(
                    fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 12),
            ListTile(
              leading: Icon(Icons.swap_horiz_rounded, color: AppTheme.converterColor),
              title: const Text('Swap Units'),
              onTap: () => Navigator.pop(ctx),
            ),
            ListTile(
              leading: Icon(Icons.cleaning_services_rounded, color: AppTheme.converterColor),
              title: const Text('Clear Values'),
              onTap: () => Navigator.pop(ctx),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNewButton() {
    final color = AppTheme.colorForMenu(_currentIndex);
    final labels = ['Clear', 'New Eq', 'Add Func', 'Quick', 'Add Row'];
    final icons = [
      Icons.refresh_rounded,
      Icons.add_rounded,
      Icons.show_chart_rounded,
      Icons.swap_horiz_rounded,
      Icons.table_rows_rounded,
    ];

    return Container(
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
      ),
      padding: const EdgeInsets.only(bottom: 4, right: 12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          GestureDetector(
            onTap: _onNewButtonPressed,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              decoration: BoxDecoration(
                color: color.withAlpha(180),
                borderRadius: BorderRadius.circular(8),
                boxShadow: [
                  BoxShadow(
                    color: color.withAlpha(60),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(icons[_currentIndex], size: 18, color: Colors.white),
                  const SizedBox(width: 6),
                  Text(
                    labels[_currentIndex],
                    style: GoogleFonts.spaceGrotesk(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: Colors.white,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.keyF, control: true):
            () => _nextTab(),
        const SingleActivator(LogicalKeyboardKey.keyF, control: true, shift: true):
            () => _prevTab(),
        const SingleActivator(LogicalKeyboardKey.digit1, control: true):
            () => _onTabSelected(0),
        const SingleActivator(LogicalKeyboardKey.digit2, control: true):
            () => _onTabSelected(1),
        const SingleActivator(LogicalKeyboardKey.digit3, control: true):
            () => _onTabSelected(2),
        const SingleActivator(LogicalKeyboardKey.digit4, control: true):
            () => _onTabSelected(3),
        const SingleActivator(LogicalKeyboardKey.digit5, control: true):
            () => _onTabSelected(4),
      },
      child: Focus(
        autofocus: true,
        child: Scaffold(
          backgroundColor: AppTheme.contentBg(context),
          appBar: RamaTopBar(
            onHistoryTap: _showHistory,
            onSettingsTap: _navigateToSettings,
          ),
          body: IndexedStack(
            index: _currentIndex,
            children: _pages,
          ),
          bottomNavigationBar: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _buildNewButton(),
              RamaBottomNav(
                currentIndex: _currentIndex,
                onTap: _onTabSelected,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
