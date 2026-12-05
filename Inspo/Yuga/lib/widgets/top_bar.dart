import 'dart:async';
import 'dart:io' show Platform;
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:file_picker/file_picker.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../services/app_fonts.dart';
import '../services/i18n.dart';

/// Clock in the top bar: time with seconds, short timezone and date. Ticks every second.
class _TopBarClock extends StatefulWidget {
  const _TopBarClock();

  @override
  State<_TopBarClock> createState() => _TopBarClockState();
}

class _TopBarClockState extends State<_TopBarClock> {
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final now = DateTime.now();
    final dateStr = DateFormat(state.dateFormat).format(now);
    final timeStr = DateFormat('HH:mm:ss').format(now);
    final tzName = now.timeZoneName;
    final tzShort = tzName.length > 8
        ? tzName.split(' ').map((w) => w.isNotEmpty ? w[0] : '').join('').toUpperCase()
        : tzName;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(timeStr, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
        const SizedBox(width: 4),
        Text(tzShort, style: AppFonts.bodyStyle(fontSize: 9, color: AppTheme.textHint)),
        const SizedBox(width: 8),
        Text(dateStr, style: AppFonts.bodyStyle(fontSize: 12, color: AppTheme.textSecondary)),
      ],
    );
  }
}

/// Top bar with time/date, sort controls, file operations, and recycle bin access.
class YugaTopBar extends StatelessWidget implements PreferredSizeWidget {
  final VoidCallback onRecycleBinTap;
  final VoidCallback onSettingsTap;
  final VoidCallback? onGraphTap;
  final VoidCallback? onSearchTap;
  final bool isSearchOpen;
  final TextEditingController? searchCtrl;
  final FocusNode? searchFocus;

  const YugaTopBar({
    super.key,
    required this.onRecycleBinTap,
    required this.onSettingsTap,
    this.onGraphTap,
    this.onSearchTap,
    this.isSearchOpen = false,
    this.searchCtrl,
    this.searchFocus,
  });

  bool get _isMobile {
    try {
      return Platform.isAndroid || Platform.isIOS;
    } catch (_) {
      return false;
    }
  }

  @override
  Size get preferredSize => const Size.fromHeight(48);

  @override
  Widget build(BuildContext context) {
    final showTimeDate = !_isMobile;

    return Container(
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(
          bottom: BorderSide(color: AppTheme.border(context), width: 0.5),
        ),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SafeArea(
        bottom: false,
        child: Row(
          children: [
            // Time and date with short timezone - hidden on mobile
            if (showTimeDate) const _TopBarClock(),
            if (showTimeDate) const SizedBox(width: 8),
            // Centered search button (like VS Code)
            Expanded(
              child: Center(
                child: GestureDetector(
                  onTap: onSearchTap,
                  child: Container(
                    height: 32,
                    width: 360,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: isSearchOpen ? AppTheme.searchColor.withAlpha(20) : AppTheme.surface(context),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: isSearchOpen ? AppTheme.searchColor.withAlpha(80) : AppTheme.border(context), width: 0.5),
                    ),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.search_rounded, size: 16, color: isSearchOpen ? AppTheme.searchColor : AppTheme.textHin(context)),
                      const SizedBox(width: 6),
                      Text(tr('Search (Ctrl+F)'), style: AppFonts.bodyStyle(fontSize: 12, color: AppTheme.textHin(context))),
                    ]),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
            // Yuga file path display
            Consumer<AppState>(
              builder: (context, state, _) {
                final path = state.currentFilePath;
                if (path == null) return const SizedBox.shrink();
                return GestureDetector(
                  onTap: () => _showFileOptions(context, state),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(6)),
                    child: Text(_fileName(path), style: AppFonts.bodyStyle(fontSize: 11, color: AppTheme.textSecondary)),
                  ),
                );
              },
            ),
            const SizedBox(width: 8),
            // Graph view (Ctrl+G)
            if (onGraphTap != null)
              AppTheme.maybeTooltip(context, 'Graph View (Ctrl+G)',
                IconButton(
                  icon: Icon(Icons.hub_rounded, size: 20, color: AppTheme.textSec(context)),
                  onPressed: onGraphTap,
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                ),
              ),
            // Settings
            AppTheme.maybeTooltip(context, 'Settings',
              IconButton(
                icon: Icon(Icons.settings_rounded, size: 20, color: AppTheme.textSec(context)),
                onPressed: onSettingsTap,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
              ),
            ),
            // Recycle bin
            AppTheme.maybeTooltip(context, 'Recycle Bin',
              IconButton(
                icon: Icon(Icons.delete_outline_rounded, size: 20, color: AppTheme.textSec(context)),
                onPressed: onRecycleBinTap,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _fileName(String path) {
    final parts = path.split('/');
    return parts.isNotEmpty ? parts.last : path;
  }

  void _showFileOptions(BuildContext context, AppState state) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Yuga File'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Current file:', style: TextStyle(color: AppTheme.textSecondary)),
            const SizedBox(height: 4),
            Text(state.currentFilePath ?? 'None',
                style: const TextStyle(fontSize: 12)),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                icon: const Icon(Icons.add_rounded, size: 18),
                onPressed: () {
                  Navigator.pop(ctx);
                  _createNewFile(context, state);
                },
                label: const Text('Create New File'),
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                icon: const Icon(Icons.file_open_rounded, size: 18),
                onPressed: () {
                  Navigator.pop(ctx);
                  _importFile(context);
                },
                label: const Text('Open / Import File'),
              ),
            ),
          ],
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

  void _createNewFile(BuildContext context, AppState state) async {
    // On mobile, skip FilePicker.saveFile and use text fallback
    try {
      if (Platform.isAndroid || Platform.isIOS) {
        if (context.mounted) _createNewFileFallback(context, state);
        return;
      }
    } catch (_) {}
    try {
      String? path = await FilePicker.platform.saveFile(
        dialogTitle: 'Create New Yuga File',
        fileName: 'yuga_data.json',
        type: FileType.custom,
        allowedExtensions: ['json'],
      );
      if (path != null && context.mounted) {
        state.createNewFile(path);
      } else if (context.mounted) {
        _createNewFileFallback(context, state);
      }
    } catch (_) {
      if (context.mounted) _createNewFileFallback(context, state);
    }
  }

  void _createNewFileFallback(BuildContext context, AppState state) {
    final controller = TextEditingController(text: 'yuga_data.json');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Yuga File'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            labelText: 'File path',
            hintText: '/path/to/yuga_data.json',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              state.createNewFile(controller.text.trim());
              Navigator.pop(ctx);
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  void _importFile(BuildContext context) async {
    try {
      if (Platform.isAndroid || Platform.isIOS) {
        if (context.mounted) _importFileFallback(context);
        return;
      }
    } catch (_) {}
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['json', 'yuga'],
        allowCompression: true,
      );
      if (result != null && result.files.isNotEmpty) {
        final path = result.files.single.path;
        if (path != null && context.mounted) {
          context.read<AppState>().loadFromFile(path);
        }
      } else if (context.mounted) {
        _importFileFallback(context);
      }
    } catch (_) {
      if (context.mounted) _importFileFallback(context);
    }
  }

  void _importFileFallback(BuildContext context) {
    final controller = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Open Yuga File'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            labelText: 'File path',
            hintText: '/cloud/path/yuga_data.json',
          ),
          autofocus: true,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              final path = controller.text.trim();
              if (path.isNotEmpty) {
                context.read<AppState>().loadFromFile(path);
              }
              Navigator.pop(ctx);
            },
            child: const Text('Open'),
          ),
        ],
      ),
    );
  }
}
