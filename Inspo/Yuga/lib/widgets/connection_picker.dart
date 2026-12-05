import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/yuga_object.dart';

/// Shows a dialog to pick an object from any menu to connect to the given source object.
Future<void> showConnectionPicker(
  BuildContext context,
  YugaObject source,
) async {
  showDialog(
    context: context,
    builder: (ctx) => _ConnectionPickerDialog(source: source),
  );
}

class _ConnectionPickerDialog extends StatefulWidget {
  final YugaObject source;
  const _ConnectionPickerDialog({required this.source});

  @override
  State<_ConnectionPickerDialog> createState() => _ConnectionPickerDialogState();
}

class _ConnectionPickerDialogState extends State<_ConnectionPickerDialog> {
  final _searchCtrl = TextEditingController();
  String _filter = '';

  @override
  void initState() {
    super.initState();
    _searchCtrl.addListener(() => setState(() => _filter = _searchCtrl.text));
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<YugaObject> _getFilteredItems(AppState state) {
    final allItems = <YugaObject>[];
    allItems.addAll(state.contacts.where((c) => c.deletedAt == null));
    allItems.addAll(state.appointments.where((a) => a.deletedAt == null));
    allItems.addAll(state.tasks.where((t) => t.deletedAt == null));
    allItems.addAll(state.notes.where((n) => n.deletedAt == null));
    allItems.addAll(
        state.dictionaryEntries.where((e) => e.deletedAt == null));

    // Exclude self
    allItems.removeWhere((item) => item.id == widget.source.id);

    // Exclude already connected items
    final connectedIds =
        widget.source.connections.map((c) => c.targetId).toSet();
    allItems.removeWhere((item) => connectedIds.contains(item.id));

    if (_filter.isEmpty) return allItems;

    final tokens = _filter
        .toLowerCase()
        .split(RegExp(r'\s+'))
        .where((t) => t.isNotEmpty)
        .toList();
    return allItems.where((item) {
      final lower = item.title.toLowerCase();
      return tokens.every((t) => lower.contains(t));
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final items = _getFilteredItems(state);

    return AlertDialog(
      title: Text('Connect to...',
          style: AppFonts.headingStyle(
              fontWeight: FontWeight.w600, fontSize: 16)),
      content: SizedBox(
        width: double.maxFinite,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search objects...',
                prefixIcon:
                    Icon(Icons.search_rounded, size: 18, color: AppTheme.textHin(context)),
              ),
              autofocus: true,
            ),
            const SizedBox(height: 12),
            Flexible(
              child: items.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text('No matching objects found',
                          textAlign: TextAlign.center,
                          style: AppFonts.bodyStyle(
                              color: AppTheme.textSecondary)),
                    )
                  : ListView.builder(
                      shrinkWrap: true,
                      itemCount: items.length,
                      itemBuilder: (ctx, i) {
                        final item = items[i];
                        final color =
                            AppTheme.colorForMenu(item.type.name);
                        return ListTile(
                          dense: true,
                          leading: Container(
                            width: 28,
                            height: 28,
                            decoration: BoxDecoration(
                              color: color.withAlpha(30),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Icon(
                              _iconForType(item.type),
                              size: 14,
                              color: color,
                            ),
                          ),
                          title: Text(item.title,
                              style: AppFonts.headingStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600)),
                          subtitle: Text(
                            _menuLabel(item.type),
                            style: AppFonts.bodyStyle(
                                fontSize: 10, color: color),
                          ),
                          onTap: () {
                            state.addConnection(widget.source, item);
                            Navigator.pop(context);
                          },
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
      ],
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
        return Icons.link_rounded;
    }
  }

  String _menuLabel(YugaObjectType type) {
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
        return '';
    }
  }
}
