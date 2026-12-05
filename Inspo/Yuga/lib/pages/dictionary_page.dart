import '../services/app_fonts.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/dictionary.dart';
import '../widgets/connection_chips.dart';
import '../widgets/connection_picker.dart';
import '../widgets/symbol_picker.dart';

/// Dictionary/Address Book page with entry list, detail view, and editing.
class DictionaryPage extends StatefulWidget {
  const DictionaryPage({super.key});

  @override
  State<DictionaryPage> createState() => _DictionaryPageState();
}

class _DictionaryPageState extends State<DictionaryPage> {
  SortMode _sortMode = SortMode.nameAsc;
  String? _selectedEntryId;
  bool _sidebarExpanded = true;
  final Set<String> _expandedDictIds = {};
  bool _isSelecting = false;
  final Set<String> _selectedIds = {};
  // Rectangle/marquee selection state
  final GlobalKey _listContainerKey = GlobalKey();
  final Map<String, GlobalKey> _itemKeys = {};
  Rect? _marqueeRect;
  Offset? _marqueeStart;

  String? get _currentDictId => context.read<AppState>().selectedDictionaryId;

  void _navigateToDict(String? dictId) {
    context.read<AppState>().setSelectedDictionary(dictId);
    if (dictId != null) _expandedDictIds.add(dictId);
    setState(() {});
  }

  void _navigateUp() {
    final state = context.read<AppState>();
    final current = _currentDictId;
    if (current == null) return;
    final dict = state.getDictionary(current);
    _navigateToDict(dict?.parentDictionaryId);
  }

  List<Dictionary> _getDictPath(AppState state) {
    final path = <Dictionary>[];
    String? current = _currentDictId;
    while (current != null) {
      final d = state.getDictionary(current);
      if (d != null) {
        path.insert(0, d);
        current = d.parentDictionaryId;
      } else { break; }
    }
    return path;
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        if (state.navTargetTab == 4 && state.navTargetId != null) {
          final targetId = state.navTargetId!;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) {
              setState(() => _selectedEntryId = targetId);
              state.clearNavigation();
            }
          });
        }

        var entries = state.dictionaryEntries.where((e) => e.deletedAt == null).toList();
        final selDictId = _currentDictId;
        if (selDictId != null) {
          entries = entries.where((e) => e.dictionaryId == selDictId).toList();
        }
        _sortEntries(entries);
        // Sort pinned entries to the top
        entries.sort((a, b) {
          if (a.isPinned && !b.isPinned) return -1;
          if (!a.isPinned && b.isPinned) return 1;
          return 0;
        });

        if (_selectedEntryId != null) {
          final entry = entries.cast<DictionaryEntry?>().firstWhere(
                (e) => e!.id == _selectedEntryId,
                orElse: () => null,
              );
          if (entry != null) {
            return _EntryDetailView(
              entry: entry,
              onBack: () => setState(() => _selectedEntryId = null),
            );
          }
        }

        return Column(children: [
          _buildBreadcrumbBar(state),
          Expanded(
            child: Row(children: [
              _buildDictSidebar(state),
              Container(width: 0.5, color: AppTheme.border(context)),
              Expanded(child: _buildMainContent(state, entries)),
            ]),
          ),
        ]);
      },
    );
  }

  Widget _buildBreadcrumbBar(AppState state) {
    final path = _getDictPath(state);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5)),
      ),
      child: Row(children: [
        GestureDetector(
          onTap: _currentDictId != null ? () => _navigateUp() : null,
          child: Icon(Icons.arrow_back_rounded, size: 20,
              color: _currentDictId != null ? AppTheme.dictionaryColor : AppTheme.textHin(context)),
        ),
        const SizedBox(width: 6),
        Icon(Icons.folder_rounded, size: 18, color: AppTheme.dictionaryColor),
        const SizedBox(width: 4),
        Flexible(
          child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
            DragTarget<DictionaryEntry>(
              onWillAcceptWithDetails: (dd) => dd.data.dictionaryId != (_currentDictId ?? ''),
              onAcceptWithDetails: (dd) => _updateDictFolderId(state, dd.data, _currentDictId),
              builder: (ctx, cd, rd) => Container(
                color: cd.isNotEmpty ? AppTheme.dictionaryColor.withAlpha(30) : null,
                child: GestureDetector(
                  onTap: () => _navigateToDict(null),
                  child: Text('Dictionary', style: AppFonts.headingStyle(fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: _currentDictId == null ? AppTheme.dictionaryColor : AppTheme.textSec(context))),
                ),
              ),
            ),
            for (final d in path) ...[
              Text(' > ', style: TextStyle(color: AppTheme.textHin(context), fontSize: 14)),
              GestureDetector(
                onTap: () => _navigateToDict(d.id),
                child: Text(d.name, style: AppFonts.headingStyle(fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: d.id == _currentDictId ? AppTheme.dictionaryColor : AppTheme.textSec(context))),
              ),
            ],
          ])),
        ),
        const Spacer(),
        _sortButton('A-Z', SortMode.nameAsc),
        _sortButton('Z-A', SortMode.nameDesc),
        _sortButton('Recent', SortMode.recent),
        const SizedBox(width: 4),
        IconButton(
          icon: Icon(_isSelecting ? Icons.check_box_rounded : Icons.check_box_outline_blank_rounded, size: 16,
              color: _isSelecting ? AppTheme.dictionaryColor : AppTheme.textSec(context)),
          onPressed: _toggleSelectMode, tooltip: 'Select',
          padding: EdgeInsets.zero, constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
        ),
      ]),
    );
  }

  Widget _buildDictSidebar(AppState state) {
    if (!_sidebarExpanded) {
      return GestureDetector(
        onTap: () => setState(() => _sidebarExpanded = true),
        child: AppTheme.maybeTooltip(context, 'Show dictionaries', Container(width: 24, color: AppTheme.surface(context),
            child: Center(child: Icon(Icons.chevron_right_rounded, size: 16, color: AppTheme.textSec(context)))),
        ),
      );
    }
    return Container(
      width: 200,
      decoration: BoxDecoration(color: AppTheme.surface(context),
          border: Border(right: BorderSide(color: AppTheme.border(context), width: 0.5))),
      child: Column(children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: BoxDecoration(border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.3))),
          child: Row(children: [
            Icon(Icons.folder_rounded, size: 15, color: AppTheme.dictionaryColor),
            const SizedBox(width: 6),
            Text('Dictionaries', style: AppFonts.headingStyle(fontSize: 12,
                fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            const Spacer(),
            GestureDetector(
              onTap: () => setState(() => _sidebarExpanded = false),
              child: Icon(Icons.chevron_left_rounded, size: 16, color: AppTheme.textSec(context)),
            ),
          ]),
        ),
        Expanded(
          child: ListView(padding: const EdgeInsets.symmetric(vertical: 4), children: [
            DragTarget<DictionaryEntry>(
              onWillAcceptWithDetails: (d) => d.data.dictionaryId != (_currentDictId ?? ''),
              onAcceptWithDetails: (d) => _updateDictFolderId(state, d.data, _currentDictId),
              builder: (ctx, cd, rd) => Material(
                color: cd.isNotEmpty ? AppTheme.dictionaryColor.withAlpha(30) : Colors.transparent,
                child: ListTile(
                  dense: true, contentPadding: const EdgeInsets.only(left: 8, right: 4),
                  leading: Icon(Icons.menu_book, size: 18,
                      color: _currentDictId == null ? AppTheme.dictionaryColor : AppTheme.textSec(context)),
                  title: Text('All Dicts', style: TextStyle(fontSize: 13,
                      fontWeight: _currentDictId == null ? FontWeight.w700 : FontWeight.w500,
                      color: _currentDictId == null ? AppTheme.dictionaryColor : AppTheme.textPri(context))),
                  selected: _currentDictId == null,
                  selectedTileColor: AppTheme.dictionaryColor.withAlpha(15),
                  onTap: () => _navigateToDict(null),
                ),
              ),
            ),
            ..._buildDictTreeEntries(state, null, 0),
          ]),
        ),
      ]),
    );
  }

  List<Widget> _buildDictTreeEntries(AppState state, String? parentId, int depth) {
    final subDicts = state.getSubdictionaries(parentId);
    final widgets = <Widget>[];
    for (final d in subDicts) {
      final hasChildren = state.getSubdictionaries(d.id).isNotEmpty;
      final isExpanded = _expandedDictIds.contains(d.id);
      final isSelected = d.id == _currentDictId;
      widgets.add(DragTarget<DictionaryEntry>(
        onWillAcceptWithDetails: (dd) => dd.data.dictionaryId != d.id,
        onAcceptWithDetails: (dd) => _updateDictFolderId(state, dd.data, d.id),
        builder: (ctx, cd, rd) => Material(
          color: cd.isNotEmpty ? AppTheme.dictionaryColor.withAlpha(30) : Colors.transparent,
          child: ListTile(
            dense: true, contentPadding: EdgeInsets.only(left: 4.0 + depth * 16.0, right: 4),
            leading: hasChildren
                ? GestureDetector(
                    onTap: () => setState(() {
                      if (isExpanded) { _expandedDictIds.remove(d.id); }
                      else { _expandedDictIds.add(d.id); }
                    }),
                    child: Icon(isExpanded ? Icons.expand_more_rounded : Icons.chevron_right_rounded,
                        size: 16, color: AppTheme.textHin(context)),
                  )
                : const SizedBox(width: 16),
            title: Row(children: [
              Icon(hasChildren && isExpanded ? Icons.folder_open_rounded : Icons.folder_rounded,
                  size: 16, color: isSelected ? AppTheme.dictionaryColor : AppTheme.textSec(context)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(d.name, style: TextStyle(fontSize: 12.5,
                    fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                    color: isSelected ? AppTheme.dictionaryColor : AppTheme.textPri(context)),
                    overflow: TextOverflow.ellipsis),
              ),
              PopupMenuButton<String>(
            padding: EdgeInsets.zero, iconSize: 14,
            icon: Icon(Icons.more_horiz_rounded, size: 14, color: AppTheme.textHin(context)),
            color: AppTheme.menuBg(context),
            onSelected: (action) {
              if (action == 'rename') {
                _renameDictionary(context, state, d);
              } else if (action == 'delete') {
                state.deleteDictionary(d.id);
              } else if (action == 'newSub') {
                _createDictionary(context, state, parentId: d.id);
              }
            },
            itemBuilder: (_) => [
              PopupMenuItem(value: 'newSub', height: 30,
                  child: Text('New Sub-dict', style: TextStyle(fontSize: 12, color: AppTheme.dictionaryColor))),
              PopupMenuItem(value: 'rename', height: 30,
                  child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
              PopupMenuItem(value: 'delete', height: 30,
                  child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
            ],
          ),
        ]),
            selected: isSelected,
            selectedTileColor: AppTheme.dictionaryColor.withAlpha(15),
            onTap: () => _navigateToDict(d.id),
          ),
        ),
      ));
      if (isExpanded) widgets.addAll(_buildDictTreeEntries(state, d.id, depth + 1));
    }
    return widgets;
  }

  Widget _buildMainContent(AppState state, List<DictionaryEntry> entries) {
    final subDicts = state.getSubdictionaries(_currentDictId);
    final hasContent = subDicts.isNotEmpty || entries.isNotEmpty;

    if (!hasContent) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.folder_open_rounded, size: 48, color: AppTheme.dictionaryColor.withAlpha(80)),
        const SizedBox(height: 12),
        Text('Empty dictionary', style: TextStyle(color: AppTheme.textSec(context))),
        const SizedBox(height: 4),
        Text('Add a sub-dictionary or entry', style: TextStyle(color: AppTheme.textHin(context), fontSize: 13)),
      ]));
    }

    final entryStartIndex = (_currentDictId != null ? 1 : 0) + subDicts.length + (subDicts.isNotEmpty && entries.isNotEmpty ? 1 : 0);

    // In select mode: show checkable list with batch actions
    if (_isSelecting) {
      final children = <Widget>[
        if (_currentDictId != null)
          ListTile(key: const ValueKey('back'), leading: Icon(Icons.subdirectory_arrow_left_rounded, size: 20, color: AppTheme.textSec(context)),
            title: Text('.. (back)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            dense: true, onTap: _navigateUp),
        for (final d in subDicts)
          ListTile(key: ValueKey('dict_${d.id}'), leading: Icon(Icons.folder_rounded, size: 22, color: AppTheme.dictionaryColor.withAlpha(200)),
            title: Text(d.name, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
            dense: true, onTap: () => _navigateToDict(d.id)),
        if (subDicts.isNotEmpty && entries.isNotEmpty)
          Padding(key: const ValueKey('divider'), padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Divider(color: AppTheme.border(context), height: 1)),
        for (int i = 0; i < entries.length; i++)
          _SelectableEntryTile(
            key: _itemKeys.putIfAbsent(entries[i].id, () => GlobalKey()),
            entry: entries[i], isSelected: _selectedIds.contains(entries[i].id),
            onTap: () => setState(() => _selectedEntryId = entries[i].id),
            onToggle: () {
              setState(() {
                if (_selectedIds.contains(entries[i].id)) { _selectedIds.remove(entries[i].id); }
                else { _selectedIds.add(entries[i].id); }
              });
            }),
      ];
      return Column(children: [
        if (_selectedIds.isNotEmpty)
          Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(30),
                border: Border(bottom: BorderSide(color: AppTheme.dictionaryColor.withAlpha(80)))),
            child: Row(children: [
              GestureDetector(onTap: () => setState(() => _selectedIds.clear()),
                child: Icon(Icons.close_rounded, size: 18, color: AppTheme.textSec(context))),
              const SizedBox(width: 8),
              Text('${_selectedIds.length} selected', style: TextStyle(fontSize: 12, color: AppTheme.dictionaryColor, fontWeight: FontWeight.w600)),
              const Spacer(),
              GestureDetector(onTap: () => _batchDelete(state),
                child: Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: AppTheme.tasksColor.withAlpha(40), borderRadius: BorderRadius.circular(6)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(Icons.delete_outline_rounded, size: 14, color: AppTheme.tasksColor),
                    const SizedBox(width: 4),
                    Text('Delete', style: TextStyle(fontSize: 11, color: AppTheme.tasksColor)),
                  ]))),
            ])),
        Expanded(
          child: Listener(
            onPointerDown: (e) => setState(() { _marqueeStart = e.localPosition; _marqueeRect = Rect.fromPoints(e.localPosition, e.localPosition); }),
            onPointerMove: (e) { if (_marqueeStart != null) setState(() => _marqueeRect = Rect.fromPoints(_marqueeStart!, e.localPosition)); },
            onPointerUp: (e) { if (_marqueeRect != null) { _applyMarqueeSelection(); setState(() { _marqueeStart = null; _marqueeRect = null; }); } },
            child: Stack(
              key: _listContainerKey,
              children: [
                ListView(padding: const EdgeInsets.all(8), physics: _marqueeRect != null ? const NeverScrollableScrollPhysics() : null, children: children),
                if (_marqueeRect != null)
                  Positioned.fromRect(rect: _marqueeRect!, child: Container(decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(50), border: Border.all(color: AppTheme.dictionaryColor, width: 1.0)))),
              ],
            ),
          ),
        ),
      ]);
    }

    return ReorderableListView(
      padding: const EdgeInsets.all(8),
      onReorderItem: (oldIndex, newIndex) {
        final state = context.read<AppState>();
        final entryOld = (oldIndex - entryStartIndex).clamp(0, entries.length - 1);
        final entryNew = (newIndex - entryStartIndex).clamp(0, entries.length - 1);
        final item = entries.removeAt(entryOld);
        entries.insert(entryNew, item);
        for (int i = 0; i < entries.length; i++) {
          state.updateDictionaryEntry(DictionaryEntry(
            id: entries[i].id, createdAt: entries[i].createdAt, modifiedAt: DateTime.now().add(Duration(seconds: entries.length - i)),
            title: entries[i].title, dictionaryId: entries[i].dictionaryId,
            fields: entries[i].fields, connections: entries[i].connections,
            symbol: entries[i].symbol, colorValue: entries[i].colorValue,
            isPinned: entries[i].isPinned,
          ));
        }
        // Switch to Recent sort so manual ordering is preserved
        _sortMode = SortMode.recent;
        setState(() {});
      },
      buildDefaultDragHandles: false,
      children: [
        if (_currentDictId != null)
          ListTile(
            key: const ValueKey('back'),
            leading: Icon(Icons.subdirectory_arrow_left_rounded, size: 20, color: AppTheme.textSec(context)),
            title: Text('.. (back)', style: AppFonts.headingStyle(fontSize: 14,
                fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            dense: true, onTap: _navigateUp,
          ),
        for (final d in subDicts)
          GestureDetector(
            key: ValueKey('dict_${d.id}'),
            onSecondaryTapUp: (dd) => _showDictContextMenu(d, state, dd.globalPosition),
            child: ListTile(
              leading: Icon(Icons.folder_rounded, size: 22, color: AppTheme.dictionaryColor.withAlpha(200)),
              title: Text(d.name, style: AppFonts.headingStyle(fontSize: 14,
                  fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
              subtitle: Text('${state.getEntriesForDictionary(d.id).length} entries',
                  style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
              trailing: Icon(Icons.chevron_right_rounded, size: 18, color: AppTheme.textHin(context)),
              dense: true, onTap: () => _navigateToDict(d.id),
            ),
          ),
        if (subDicts.isNotEmpty && entries.isNotEmpty)
          Padding(
            key: const ValueKey('divider'),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Divider(color: AppTheme.border(context), height: 1),
          ),
        if (entries.isEmpty && subDicts.isEmpty)
          Center(key: const ValueKey('empty'), child: Padding(padding: const EdgeInsets.all(24),
              child: Text('No entries', style: TextStyle(color: AppTheme.textSec(context))))),
        for (int i = 0; i < entries.length; i++)
          if (_isSelecting)
            _SelectableEntryTile(entry: entries[i], isSelected: _selectedIds.contains(entries[i].id),
              onTap: () => setState(() => _selectedEntryId = entries[i].id),
              onToggle: () {
                setState(() {
                  if (_selectedIds.contains(entries[i].id)) { _selectedIds.remove(entries[i].id); }
                  else { _selectedIds.add(entries[i].id); }
                });
              })
          else
            ReorderableDragStartListener(
              key: ValueKey('entry_${entries[i].id}'),
              index: entryStartIndex + i,
              child: LongPressDraggable<DictionaryEntry>(
                data: entries[i],
                delay: const Duration(milliseconds: 300),
                feedback: Material(color: Colors.transparent, child: Opacity(opacity: 0.8, child: SizedBox(width: 300, child: _EntryCard(entry: entries[i], onTap: () {})))),
                childWhenDragging: Opacity(opacity: 0.3, child: _EntryCard(entry: entries[i], onTap: () {})),
                child: _EntryCard(entry: entries[i], onTap: () => setState(() => _selectedEntryId = entries[i].id)),
              ),
            ),
      ],
    );
  }

  void _showDictContextMenu(Dictionary dict, AppState state, Offset position) {
    showMenu<String>(
      context: context,
      position: RelativeRect.fromLTRB(position.dx, position.dy, position.dx, position.dy),
      color: AppTheme.menuBg(context),
      items: [
        PopupMenuItem(value: 'newSub', height: 32,
            child: Text('New Sub-dictionary', style: TextStyle(fontSize: 12, color: AppTheme.dictionaryColor))),
        PopupMenuItem(value: 'rename', height: 32,
            child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
        PopupMenuItem(value: 'delete', height: 32,
            child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
      ],
    ).then((action) {
      if (!mounted) return;
      if (action == 'rename') {
        _renameDictionary(context, state, dict);
      } else if (action == 'delete') {
        state.deleteDictionary(dict.id);
      } else if (action == 'newSub') {
        _createDictionary(context, state, parentId: dict.id);
      }
    });
  }

  void _toggleSelectMode() {
    setState(() {
      _isSelecting = !_isSelecting;
      if (!_isSelecting) _selectedIds.clear();
    });
  }

  void _batchDelete(AppState state) {
    for (final id in _selectedIds.toList()) {
      state.deleteDictionaryEntry(id);
    }
    setState(() { _selectedIds.clear(); _isSelecting = false; });
  }

  void _updateDictFolderId(AppState state, DictionaryEntry entry, String? newDictId) {
    if (entry.dictionaryId == newDictId) return;
    state.updateDictionaryEntry(DictionaryEntry(
      id: entry.id, createdAt: entry.createdAt, modifiedAt: DateTime.now(),
      title: entry.title, dictionaryId: newDictId ?? '',
      fields: entry.fields, connections: entry.connections,
      symbol: entry.symbol, colorValue: entry.colorValue,
      isPinned: entry.isPinned,
    ));
  }

  void _applyMarqueeSelection() {
    if (_marqueeRect == null) return;
    final containerBox = _listContainerKey.currentContext?.findRenderObject() as RenderBox?;
    if (containerBox == null) return;
    final globalRect = _marqueeRect!.shift(containerBox.localToGlobal(Offset.zero));
    setState(() {
      for (final id in _itemKeys.keys) {
        final key = _itemKeys[id];
        final ctx = key?.currentContext;
        if (ctx != null) {
          final box = ctx.findRenderObject() as RenderBox?;
          if (box != null) {
            final itemGlobalRect = box.localToGlobal(Offset.zero) & box.size;
            if (globalRect.overlaps(itemGlobalRect)) _selectedIds.add(id);
          }
        }
      }
    });
  }

  Widget _sortButton(String label, SortMode mode) {
    final isActive = _sortMode == mode;
    return GestureDetector(
      onTap: () => setState(() => _sortMode = mode),
      child: Container(
        margin: const EdgeInsets.only(left: 4),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: isActive ? AppTheme.surface(context) : Colors.transparent,
          borderRadius: BorderRadius.circular(4),
        ),
        child: Text(label,
            style: AppFonts.bodyStyle(fontSize: 13,
                color: isActive ? AppTheme.dictionaryColor : AppTheme.textSec(context))),
      ),
    );
  }

  void _sortEntries(List<DictionaryEntry> entries) {
    switch (_sortMode) {
      case SortMode.nameAsc:
        entries.sort((a, b) => a.title.compareTo(b.title));
        break;
      case SortMode.nameDesc:
        entries.sort((a, b) => b.title.compareTo(a.title));
        break;
      case SortMode.recent:
        entries.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
        break;
    }
  }

  // CSV export removed

  void _renameDictionary(BuildContext context, AppState state, Dictionary dict) {
    final ctrl = TextEditingController(text: dict.name);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Rename Dictionary'),
        content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () {
            if (ctrl.text.trim().isNotEmpty) {
              final updated = Dictionary(
                id: dict.id, createdAt: dict.createdAt, modifiedAt: DateTime.now(),
                name: ctrl.text.trim(),
              );
              state.updateDictionary(updated);
              Navigator.pop(ctx);
            }
          }, child: const Text('Save')),
        ],
      ),
    );
  }
  void _createDictionary(BuildContext context, AppState state, {String? parentId}) {
    final nameCtrl = TextEditingController();
    String? selectedParentId = parentId;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final activeDicts = state.dictionaries.where((d) => d.deletedAt == null).toList();
          return AlertDialog(
            title: const Text('New Dictionary'),
            content: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(controller: nameCtrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
              const SizedBox(height: 12),
              DropdownButtonFormField<String?>( style: AppFonts.menuStyle(),
                initialValue: selectedParentId,
                decoration: const InputDecoration(labelText: 'Parent Dictionary (optional)'),
                dropdownColor: AppTheme.menuBg(context),
                items: [
                  DropdownMenuItem<String?>(
                    value: null,
                    child: Text('None (root)', style: TextStyle(color: AppTheme.textSec(context))),
                  ),
                  ...activeDicts.map((d) => DropdownMenuItem<String?>(
                    value: d.id,
                    child: Text(d.name),
                  )),
                ],
                onChanged: (v) => setDlg(() => selectedParentId = v),
              ),
            ]),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              TextButton(onPressed: () {
                if (nameCtrl.text.trim().isNotEmpty) {
                  state.addDictionary(Dictionary(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(), parentDictionaryId: selectedParentId,
                  ));
                  Navigator.pop(ctx);
                }
              }, child: const Text('Create')),
            ],
          );
        },
      ),
    );
  }
}

class _SelectableEntryTile extends StatelessWidget {
  final DictionaryEntry entry;
  final bool isSelected;
  final VoidCallback onTap;
  final VoidCallback onToggle;

  const _SelectableEntryTile({super.key, required this.entry, required this.isSelected, required this.onTap, required this.onToggle});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onToggle,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: isSelected ? AppTheme.dictionaryColor.withAlpha(20) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: isSelected ? AppTheme.dictionaryColor : AppTheme.border(context), width: 0.5),
        ),
        child: Row(children: [
          Container(width: 24, height: 24,
            decoration: BoxDecoration(shape: BoxShape.circle,
              border: Border.all(color: isSelected ? AppTheme.dictionaryColor : AppTheme.textHin(context), width: 2),
              color: isSelected ? AppTheme.dictionaryColor : Colors.transparent),
            child: isSelected ? const Icon(Icons.check_rounded, size: 14, color: Colors.white) : null),
          const SizedBox(width: 12),
          _buildAvatar(context),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(entry.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 14, color: AppTheme.textPri(context))),
          ])),
          GestureDetector(onTap: onTap, child: Icon(Icons.chevron_right_rounded, color: AppTheme.textHin(context), size: 20)),
          GestureDetector(
            onTap: () => context.read<AppState>().toggleDictionaryEntryPin(entry.id),
            child: Icon(
              entry.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
              size: 16,
              color: entry.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _buildAvatar(BuildContext context) {
    return Container(width: 40, height: 40,
      decoration: BoxDecoration(
        color: entry.colorValue != null ? Color(entry.colorValue!).withAlpha(40) : AppTheme.dictionaryColor.withAlpha(40),
        borderRadius: BorderRadius.circular(20)),
      child: Center(
        child: entry.symbol != null
          ? Icon(iconForSymbol(entry.symbol!), size: 20, color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor)
          : Text(entry.title.isNotEmpty ? entry.title[0].toUpperCase() : '?',
              style: TextStyle(color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor, fontWeight: FontWeight.w600, fontSize: 16)),
      ));
  }
}

class _EntryCard extends StatelessWidget {
  final DictionaryEntry entry;
  final VoidCallback onTap;

  const _EntryCard({required this.entry, required this.onTap});

  void _showContextMenu(BuildContext context, Offset position) {
    final state = context.read<AppState>();
    showMenu<String>(
      context: context,
      position: RelativeRect.fromLTRB(position.dx, position.dy, position.dx, position.dy),
      color: AppTheme.menuBg(context),
      elevation: 8,
      shadowColor: Colors.black.withAlpha(60),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: AppTheme.border(context), width: 0.5),
      ),
      items: <PopupMenuEntry<String>>[
        PopupMenuItem<String>(
          value: 'edit',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          onTap: onTap,
          child: Row(children: [
            const Icon(Icons.edit_rounded, size: 15, color: AppTheme.dictionaryColor),
            const SizedBox(width: 10),
            Text('Edit', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
        ),
        PopupMenuItem<String>(
          value: 'connect',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            const Icon(Icons.link_rounded, size: 15, color: AppTheme.searchColor),
            const SizedBox(width: 10),
            Text('Connect', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.searchColor)),
          ]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            showConnectionPicker(context, entry);
          }),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(
          value: 'delete',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            const Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 10),
            Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor)),
          ]),
          onTap: () => state.deleteDictionaryEntry(entry.id),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final dict = state.getDictionary(entry.dictionaryId);

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      child: InkWell(
        onTap: onTap,
        onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
        borderRadius: BorderRadius.circular(8),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              // Avatar with symbol or initial
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: entry.colorValue != null
                      ? Color(entry.colorValue!).withAlpha(40)
                      : AppTheme.dictionaryColor.withAlpha(40),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Center(
                  child: entry.symbol != null
                      ? Icon(iconForSymbol(entry.symbol!), size: 20,
                          color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor)
                      : Text(
                          entry.title.isNotEmpty
                              ? entry.title[0].toUpperCase()
                              : '?',
                          style: TextStyle(
                            color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor,
                            fontWeight: FontWeight.w600,
                            fontSize: 16,
                          ),
                        ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(entry.title,
                        style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
                            fontSize: 14,
                            color: AppTheme.textPri(context))),
                    if (dict != null)
                      Text(dict.name,
                          style: TextStyle(
                              fontSize: 11,
                              color: AppTheme.textSec(context))),
                    if (entry.connections.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: ConnectionChips(connections: entry.connections, source: entry),
                      ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded,
                  color: AppTheme.textHin(context), size: 20),
              GestureDetector(
                onTap: () => context.read<AppState>().toggleDictionaryEntryPin(entry.id),
                child: Icon(
                  entry.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
                  size: 16,
                  color: entry.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EntryDetailView extends StatelessWidget {
  final DictionaryEntry entry;
  final VoidCallback onBack;

  const _EntryDetailView({required this.entry, required this.onBack});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final dict = state.getDictionary(entry.dictionaryId);

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.delete): () => _deleteEntry(context, state),
        const SingleActivator(LogicalKeyboardKey.escape): onBack,
      },
      child: Focus(autofocus: false, child: Column(
      children: [
        // Header
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context),
            border: Border(bottom: BorderSide(color: AppTheme.border(context))),
          ),
          child: Row(
            children: [
              GestureDetector(
                onTap: onBack,
                child: Icon(Icons.arrow_back_rounded,
                    color: AppTheme.textPri(context), size: 22),
              ),
              const SizedBox(width: 12),
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: entry.colorValue != null
                      ? Color(entry.colorValue!).withAlpha(40)
                      : AppTheme.dictionaryColor.withAlpha(40),
                  borderRadius: BorderRadius.circular(24),
                ),
                child: Center(
                  child: entry.symbol != null
                      ? Icon(iconForSymbol(entry.symbol!), size: 24,
                          color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor)
                      : Text(
                          entry.title.isNotEmpty
                              ? entry.title[0].toUpperCase()
                              : '?',
                          style: TextStyle(
                              color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor,
                              fontWeight: FontWeight.w700,
                              fontSize: 20),
                        ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(entry.title,
                        style: AppFonts.headingStyle(fontWeight: FontWeight.w700,
                            fontSize: 18,
                            color: AppTheme.textPri(context))),
                    if (dict != null)
                      Text(dict.name,
                          style: TextStyle(
                              fontSize: 12, color: AppTheme.textSec(context))),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(Icons.link_rounded,
                    color: AppTheme.textSec(context), size: 20),
                onPressed: () => showConnectionPicker(context, entry),
              ),
              IconButton(
                icon: Icon(entry.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
                    color: entry.isPinned ? AppTheme.calendarColor : AppTheme.textSec(context), size: 20),
                onPressed: () => context.read<AppState>().toggleDictionaryEntryPin(entry.id),
              ),
              IconButton(
                icon: Icon(Icons.edit_rounded,
                    color: AppTheme.textSec(context), size: 20),
                onPressed: () => _editEntry(context, state),
              ),
              IconButton(
                icon: const Icon(Icons.delete_outline_rounded,
                    color: AppTheme.tasksColor, size: 20),
                onPressed: () => _deleteEntry(context, state),
              ),
            ],
          ),
        ),
        // Fields
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              ...entry.fields.entries.map((field) => Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(field.key,
                            style: TextStyle(
                                fontSize: 11,
                                color: AppTheme.textSec(context),
                                fontWeight: FontWeight.w600)),
                        const SizedBox(height: 4),
                        Text(field.value.isNotEmpty ? field.value : '-',
                            style: TextStyle(fontSize: 14, color: AppTheme.textPri(context))),
                      ],
                    ),
                  )),
              if (entry.connections.isNotEmpty) ...[
                Divider(color: AppTheme.border(context)),
                Text('Connections',
                    style: TextStyle(
                        fontSize: 11,
                        color: AppTheme.textSec(context),
                        fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                ConnectionChips(connections: entry.connections, source: entry),
              ],
              const SizedBox(height: 16),
            ],
          ),
        ),
      ],
    )));
  }

  void _deleteEntry(BuildContext context, AppState state) {
    state.deleteDictionaryEntry(entry.id);
    onBack();
  }

  void _editEntry(BuildContext context, AppState state) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) => _EditEntrySheet(entry: entry),
    );
  }
}

class _EditEntrySheet extends StatefulWidget {
  final DictionaryEntry entry;
  const _EditEntrySheet({required this.entry});

  @override
  State<_EditEntrySheet> createState() => _EditEntrySheetState();
}

class _EditEntrySheetState extends State<_EditEntrySheet> {
  late TextEditingController _nameCtrl;
  late List<_FieldEntry> _fields;
  String? _selectedSymbol;
  int? _selectedColor;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController(text: widget.entry.title);
    _selectedSymbol = widget.entry.symbol;
    _selectedColor = widget.entry.colorValue;
    _fields = widget.entry.fields.entries
        .map((e) => _FieldEntry(
              keyCtrl: TextEditingController(text: e.key),
              valueCtrl: TextEditingController(text: e.value),
            ))
        .toList();
    if (_fields.isEmpty) {
      _fields.add(_FieldEntry(
        keyCtrl: TextEditingController(),
        valueCtrl: TextEditingController(),
      ));
    }
  }

  void _addField() {
    setState(() {
      _fields.add(_FieldEntry(
        keyCtrl: TextEditingController(),
        valueCtrl: TextEditingController(),
      ));
    });
  }

  void _removeField(int index) {
    setState(() {
      _fields[index].dispose();
      _fields.removeAt(index);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(
        left: 16, right: 16, top: 16,
        bottom: 24,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('Edit Entry',
              style: AppFonts.headingStyle(fontSize: 17,
                  fontWeight: FontWeight.w600)),
          const SizedBox(height: 16),
          TextField(
            controller: _nameCtrl,
            decoration: const InputDecoration(labelText: 'Name'),
          ),
          const SizedBox(height: 16),
          // Symbol and Color picker
          SymbolPickerChip(
            selectedSymbol: _selectedSymbol,
            selectedColor: _selectedColor,
            onSymbolChanged: (v) => setState(() => _selectedSymbol = v),
            onColorChanged: (v) => setState(() => _selectedColor = v),
          ),
          const SizedBox(height: 16),
          // Dynamic fields
          ..._fields.asMap().entries.map((entry) {
            final i = entry.key;
            final field = entry.value;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: TextField(
                      controller: field.keyCtrl,
                      decoration: InputDecoration(
                        hintText: 'Field',
                        hintStyle: TextStyle(color: AppTheme.textHin(context), fontSize: 14),
                        isDense: true,
                        filled: false,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    flex: 3,
                    child: TextField(
                      controller: field.valueCtrl,
                      decoration: InputDecoration(
                        hintText: 'Value',
                        hintStyle: TextStyle(color: AppTheme.textHin(context), fontSize: 14),
                        isDense: true,
                        filled: false,
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  GestureDetector(
                    onTap: () => _removeField(i),
                    child: const Icon(Icons.remove_circle_outline_rounded,
                        size: 20, color: AppTheme.textHint),
                  ),
                ],
              ),
            );
          }),
          const SizedBox(height: 4),
          // Add field button
          GestureDetector(
            onTap: _addField,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 8),
              decoration: BoxDecoration(
                border: Border.all(
                    color: AppTheme.dictionaryColor.withAlpha(80), width: 0.5),
                borderRadius: BorderRadius.circular(6),
                color: AppTheme.dictionaryColor.withAlpha(20),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.add_rounded,
                      size: 16, color: AppTheme.dictionaryColor),
                  const SizedBox(width: 6),
                  Text('Add Field',
                      style: AppFonts.bodyStyle(
                          color: AppTheme.dictionaryColor,
                          fontSize: 13)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () {
                final state = context.read<AppState>();
                final fieldsMap = <String, String>{};
                for (final f in _fields) {
                  final key = f.keyCtrl.text.trim();
                  if (key.isNotEmpty) {
                    fieldsMap[key] = f.valueCtrl.text;
                  }
                }
                final updated = DictionaryEntry(
                  id: widget.entry.id,
                  createdAt: widget.entry.createdAt,
                  modifiedAt: DateTime.now(),
                  title: _nameCtrl.text.trim(),
                  dictionaryId: widget.entry.dictionaryId,
                  fields: fieldsMap,
                  connections: widget.entry.connections,
                  symbol: _selectedSymbol,
                  colorValue: _selectedColor,
                  isPinned: widget.entry.isPinned,
                );
                state.updateDictionaryEntry(updated);
                Navigator.pop(context);
              },
              child: const Text('Save'),
            ),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    for (final f in _fields) {
      f.dispose();
    }
    super.dispose();
  }
}

class _FieldEntry {
  final TextEditingController keyCtrl;
  final TextEditingController valueCtrl;

  _FieldEntry({required this.keyCtrl, required this.valueCtrl});

  void dispose() {
    keyCtrl.dispose();
    valueCtrl.dispose();
  }
}

enum SortMode { nameAsc, nameDesc, recent }


