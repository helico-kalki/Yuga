import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/yuga_object.dart';

/// Recycle bin page showing deleted items with restore/permanent delete.
class RecycleBinPage extends StatefulWidget {
  const RecycleBinPage({super.key});

  @override
  State<RecycleBinPage> createState() => _RecycleBinPageState();
}

class _RecycleBinPageState extends State<RecycleBinPage> {
  RecycleSortMode _sortMode = RecycleSortMode.deletedRecent;

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        var items = state.deletedItems;
        _sortItems(items);

        return Scaffold(
          backgroundColor: AppTheme.contentBg(context),
          appBar: AppBar(
            title: Row(
              children: [
                const Icon(Icons.delete_outline_rounded,
                    size: 20, color: AppTheme.textSecondary),
                const SizedBox(width: 8),
                Text('Recycle Bin',
                    style: AppFonts.headingStyle(fontSize: 20,
                        fontWeight: FontWeight.w600,
                        color: AppTheme.textPrimary)),
              ],
            ),
            actions: [
              if (items.isNotEmpty)
                TextButton(
                  onPressed: () => _confirmEmptyBin(context, state),
                  child: Text('Empty Bin',
                      style: AppFonts.headingStyle(
                          color: AppTheme.tasksColor,
                          fontSize: 12)),
                ),
            ],
          ),
          body: Column(
            children: [
              // Sort bar
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: AppTheme.menuBg(context),
                  border: Border(
                      bottom: BorderSide(
                          color: AppTheme.border(context), width: 0.5)),
                ),
                child: Row(
                  children: [
                    Text('${items.length} item${items.length != 1 ? 's' : ''}',
                        style: TextStyle(
                            fontSize: 11,
                            color: AppTheme.textSec(context))),
                    const Spacer(),
                    _sortButton('Recent', RecycleSortMode.deletedRecent),
                    _sortButton('Name', RecycleSortMode.nameAsc),
                    _sortButton('Type', RecycleSortMode.type),
                  ],
                ),
              ),
              Expanded(
                child: items.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.delete_sweep_rounded,
                                size: 48,
                                color: AppTheme.textSec(context).withAlpha(80)),
                            const SizedBox(height: 12),
                            Text('Recycle bin is empty',
                                style: TextStyle(
                                    color: AppTheme.textSec(context))),
                          ],
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        itemCount: items.length,
                        itemBuilder: (ctx, i) =>
                            _RecycleItemCard(item: items[i]),
                      ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _sortButton(String label, RecycleSortMode mode) {
    final isActive = _sortMode == mode;
    return GestureDetector(
      onTap: () => setState(() => _sortMode = mode),
      child: Container(
        margin: const EdgeInsets.only(left: 4),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: isActive ? AppTheme.surface(context) : null,
          borderRadius: BorderRadius.circular(4),
        ),
        child: Text(label,
            style: AppFonts.bodyStyle(fontSize: 11,
                color: isActive
                    ? AppTheme.tasksColor
                    : AppTheme.textSec(context))),
      ),
    );
  }

  void _sortItems(List<YugaObject> items) {
    switch (_sortMode) {
      case RecycleSortMode.deletedRecent:
        items.sort((a, b) => b.deletedAt!.compareTo(a.deletedAt!));
        break;
      case RecycleSortMode.nameAsc:
        items.sort((a, b) => a.title.compareTo(b.title));
        break;
      case RecycleSortMode.type:
        items.sort((a, b) => a.type.name.compareTo(b.type.name));
        break;
    }
  }

  void _confirmEmptyBin(BuildContext context, AppState state) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Empty Recycle Bin'),
        content: const Text(
            'Permanently delete all items? This cannot be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              final items = List<YugaObject>.from(state.deletedItems);
              for (final item in items) {
                state.permanentlyDeleteItem(item);
              }
              Navigator.pop(ctx);
              if (mounted) Navigator.pop(context); // close bin page
            },
            child: const Text('Delete All',
                style: TextStyle(color: AppTheme.tasksColor)),
          ),
        ],
      ),
    );
  }
}

class _RecycleItemCard extends StatelessWidget {
  final YugaObject item;

  const _RecycleItemCard({required this.item});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final color = AppTheme.colorForMenu(item.type.name);
    final df = DateFormat('MMM d, yyyy HH:mm');

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: color.withAlpha(30),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(_iconForType(item.type), size: 18, color: color),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item.title,
                      style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
                          fontSize: 14)),
                  const SizedBox(height: 2),
                  Text(
                    '${_typeLabel(item.type)} · Deleted ${df.format(item.deletedAt!)}',
                    style: TextStyle(
                        fontSize: 11, color: AppTheme.textSec(context)),
                  ),
                ],
              ),
            ),
            // Restore button
            IconButton(
              icon: const Icon(Icons.restore_rounded,
                  size: 18, color: AppTheme.dictionaryColor),
              onPressed: () {
                state.restoreItem(item);
              },
              tooltip: 'Restore',
              padding: const EdgeInsets.all(4),
              constraints:
                  const BoxConstraints(minWidth: 28, minHeight: 28),
            ),
            // Permanent delete
            IconButton(
              icon: const Icon(Icons.delete_forever_rounded,
                  size: 18, color: AppTheme.tasksColor),
              onPressed: () => _confirmDelete(context, state),
              tooltip: 'Delete permanently',
              padding: const EdgeInsets.all(4),
              constraints:
                  const BoxConstraints(minWidth: 28, minHeight: 28),
            ),
          ],
        ),
      ),
    );
  }

  void _confirmDelete(BuildContext context, AppState state) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Permanently'),
        content: Text('Permanently delete "${item.title}"?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              state.permanentlyDeleteItem(item);
              Navigator.pop(ctx);
            },
            child: const Text('Delete',
                style: TextStyle(color: AppTheme.tasksColor)),
          ),
        ],
      ),
    );
  }

  IconData _iconForType(YugaObjectType type) {
    switch (type) {
      case YugaObjectType.contact:
      case YugaObjectType.dictionaryEntry:
        return Icons.book_rounded;
      case YugaObjectType.appointment:
        return Icons.calendar_today;
      case YugaObjectType.task:
        return Icons.task_alt;
      case YugaObjectType.note:
        return Icons.sticky_note_2_outlined;
      default:
        return Icons.help_outline_rounded;
    }
  }

  String _typeLabel(YugaObjectType type) {
    switch (type) {
      case YugaObjectType.contact:
      case YugaObjectType.dictionaryEntry:
        return 'Dictionary';
      case YugaObjectType.appointment:
        return 'Calendar';
      case YugaObjectType.task:
        return 'Tasks';
      case YugaObjectType.note:
        return 'Notes';
      default:
        return type.name;
    }
  }
}

enum RecycleSortMode { deletedRecent, nameAsc, type }
