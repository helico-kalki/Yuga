import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import 'package:collection/collection.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/task.dart';
import '../models/task_folder.dart';
import '../models/appointment.dart';
import '../models/dictionary.dart';
import '../models/yuga_object.dart';
import '../widgets/connection_chips.dart';
import '../widgets/connection_picker.dart';
import '../widgets/symbol_picker.dart';

/// Tasks page with list view and Kanban board by categories (dictionary entries).
class TasksPage extends StatefulWidget {
  const TasksPage({super.key});
  @override
  State<TasksPage> createState() => _TasksPageState();
}

class _TasksPageState extends State<TasksPage> {
  TaskViewMode _viewMode = TaskViewMode.list;
  TaskSortMode _sortMode = TaskSortMode.recent;
  String? _selectedTaskId;
  String? _kanbanDictionaryId;
  String? _kanbanFolderId; // Folder filter for kanban view
  bool _sidebarExpanded = true;
  final Set<String> _expandedFolderIds = {};
  bool _isSelecting = false;
  final Set<String> _selectedIds = {};
  // Rectangle/marquee selection state
  final GlobalKey _listContainerKey = GlobalKey();
  final Map<String, GlobalKey> _itemKeys = {};
  Rect? _marqueeRect;
  Offset? _marqueeStart;

  String? get _currentFolderId => context.read<AppState>().selectedTaskFolderId;

  void _navigateToFolder(String? folderId) {
    context.read<AppState>().setSelectedTaskFolder(folderId);
    if (folderId != null) _expandedFolderIds.add(folderId);
    setState(() {});
  }

  void _navigateUp() {
    final state = context.read<AppState>();
    final current = _currentFolderId;
    if (current == null) return;
    final folder = state.getTaskFolder(current);
    _navigateToFolder(folder?.parentFolderId);
  }

  List<TaskFolder> _getFolderPath(AppState state) {
    final path = <TaskFolder>[];
    String? current = _currentFolderId;
    while (current != null) {
      final f = state.getTaskFolder(current);
      if (f != null) {
        path.insert(0, f);
        current = f.parentFolderId;
      } else { break; }
    }
    return path;
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        if (state.navTargetTab == 2 && state.navTargetId != null) {
          final targetId = state.navTargetId!;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) {
              setState(() => _selectedTaskId = targetId);
              state.clearNavigation();
            }
          });
        }

        if (_selectedTaskId != null) {
          final task = state.tasks.cast<Task?>().firstWhere(
                (t) => t!.id == _selectedTaskId && t.deletedAt == null,
                orElse: () => null,
              );
          if (task != null) {
            return _TaskDetailView(
              task: task,
              onBack: () => setState(() => _selectedTaskId = null),
              onNavigateToTask: (id) => setState(() => _selectedTaskId = id),
            );
          }
        }

        var tasks = state.tasks.where((t) => t.deletedAt == null).toList();
        final selFolderId = _currentFolderId;
        if (selFolderId != null) {
          tasks = tasks.where((t) => t.folderId == selFolderId).toList();
        } else {
          tasks = tasks.where((t) => t.folderId == null).toList();
        }
        _sortTasks(tasks);
        // Sort pinned tasks to the top
        tasks.sort((a, b) {
          if (a.isPinned && !b.isPinned) return -1;
          if (!a.isPinned && b.isPinned) return 1;
          return 0;
        });

        return Column(children: [
          _buildBreadcrumbBar(state),
          Expanded(
            child: Row(children: [
              _buildFolderSidebar(state),
              Container(width: 0.5, color: AppTheme.border(context)),
              Expanded(
                child: _viewMode == TaskViewMode.list
                    ? _buildMainContent(state, tasks)
                    : _buildKanbanView(tasks, state),
              ),
            ]),
          ),
        ]);
      },
    );
  }

  Widget _buildBreadcrumbBar(AppState state) {
    final path = _getFolderPath(state);
    final activeDicts = state.dictionaries.where((d) => d.deletedAt == null).toList();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: AppTheme.menuBg(context),
          border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5))),
      child: Row(children: [
        GestureDetector(
          onTap: _currentFolderId != null ? () => _navigateUp() : null,
          child: Icon(Icons.arrow_back_rounded, size: 20,
              color: _currentFolderId != null ? AppTheme.tasksColor : AppTheme.textHin(context)),
        ),
        const SizedBox(width: 6),
        Icon(Icons.folder_rounded, size: 18, color: AppTheme.tasksColor),
        const SizedBox(width: 4),
        Flexible(
          child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
            DragTarget<Task>(
              onWillAcceptWithDetails: (d) => d.data.folderId != null,
              onAcceptWithDetails: (d) => _updateTaskFolderId(state, d.data, null),
              builder: (ctx, cd, rd) => Container(
                color: cd.isNotEmpty ? AppTheme.tasksColor.withAlpha(30) : null,
                child: GestureDetector(
                  onTap: () => _navigateToFolder(null),
                  child: Text('Tasks', style: AppFonts.headingStyle(fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: _currentFolderId == null ? AppTheme.tasksColor : AppTheme.textSec(context))),
                ),
              ),
            ),
            for (final f in path) ...[
              Text(' > ', style: TextStyle(color: AppTheme.textHin(context), fontSize: 14)),
              GestureDetector(
                onTap: () => _navigateToFolder(f.id),
                child: Text(f.name, style: AppFonts.headingStyle(fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: f.id == _currentFolderId ? AppTheme.tasksColor : AppTheme.textSec(context))),
              ),
            ],
          ])),
        ),
        const Spacer(),
        _modeButton('List', TaskViewMode.list),
        _modeButton('Kanban', TaskViewMode.kanban),
        if (_viewMode == TaskViewMode.kanban) ...[
          const SizedBox(width: 6),
          GestureDetector(
            onTap: () => _showKanbanDictionaryPicker(state, activeDicts),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
              decoration: BoxDecoration(color: AppTheme.tasksColor.withAlpha(20), borderRadius: BorderRadius.circular(4),
                  border: Border.all(color: AppTheme.tasksColor.withAlpha(80), width: 0.5)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Text(state.getDictionary(_kanbanDictionaryId ?? '')?.name ?? 'Dict.',
                    style: AppFonts.bodyStyle(fontSize: 11, color: AppTheme.tasksColor)),
                const Icon(Icons.arrow_drop_down_rounded, size: 14, color: AppTheme.tasksColor),
              ]),
            ),
          ),
          const SizedBox(width: 4),
          AppTheme.maybeTooltip(context, 'Go to Dictionary',
            GestureDetector(
              onTap: () => state.requestNavigation(4, ''),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(20), borderRadius: BorderRadius.circular(4),
                    border: Border.all(color: AppTheme.dictionaryColor.withAlpha(80), width: 0.5)),
                child: Icon(Icons.menu_book_rounded, size: 14, color: AppTheme.dictionaryColor),
              ),
            ),
          ),
          const SizedBox(width: 4),
          GestureDetector(
            onTap: () => _showKanbanFolderPicker(state),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
              decoration: BoxDecoration(color: AppTheme.tasksColor.withAlpha(20), borderRadius: BorderRadius.circular(4),
                  border: Border.all(color: AppTheme.tasksColor.withAlpha(80), width: 0.5)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.folder_rounded, size: 12, color: AppTheme.tasksColor),
                const SizedBox(width: 3),
                Text(_kanbanFolderId != null
                    ? (state.getTaskFolder(_kanbanFolderId!)?.name ?? 'Folder')
                    : 'Folder',
                    style: AppFonts.bodyStyle(fontSize: 11, color: AppTheme.tasksColor)),
                const Icon(Icons.arrow_drop_down_rounded, size: 14, color: AppTheme.tasksColor),
              ]),
            ),
          ),
        ],
        const SizedBox(width: 6),
        IconButton(
          icon: Icon(_isSelecting ? Icons.check_box_rounded : Icons.check_box_outline_blank_rounded, size: 16,
              color: _isSelecting ? AppTheme.tasksColor : AppTheme.textSec(context)),
          onPressed: _toggleSelectMode, tooltip: 'Select',
          padding: EdgeInsets.zero, constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
        ),
        _sortButton('A-Z', TaskSortMode.nameAsc),
        _sortButton('Recent', TaskSortMode.recent),
      ]),
    );
  }

  Widget _buildFolderSidebar(AppState state) {
    if (!_sidebarExpanded) {
      return GestureDetector(
        onTap: () => setState(() => _sidebarExpanded = true),
        child: AppTheme.maybeTooltip(context, 'Show folders', Container(width: 24, color: AppTheme.surface(context),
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
            Icon(Icons.folder_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 6),
            Text('Folders', style: AppFonts.headingStyle(fontSize: 12,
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
            DragTarget<Task>(
              onWillAcceptWithDetails: (d) => d.data.folderId != null,
              onAcceptWithDetails: (d) => _updateTaskFolderId(state, d.data, null),
              builder: (ctx, cd, rd) => Material(
                color: cd.isNotEmpty ? AppTheme.tasksColor.withAlpha(30) : Colors.transparent,
                child: ListTile(
                  dense: true, contentPadding: const EdgeInsets.only(left: 8, right: 4),
                  leading: Icon(Icons.folder_open_rounded, size: 18,
                      color: _currentFolderId == null ? AppTheme.tasksColor : AppTheme.textSec(context)),
                  title: Text('All Tasks', style: TextStyle(fontSize: 13,
                      fontWeight: _currentFolderId == null ? FontWeight.w700 : FontWeight.w500,
                      color: _currentFolderId == null ? AppTheme.tasksColor : AppTheme.textPri(context))),
                  selected: _currentFolderId == null,
                  selectedTileColor: AppTheme.tasksColor.withAlpha(15),
                  onTap: () => _navigateToFolder(null),
                ),
              ),
            ),
            ..._buildFolderTreeEntries(state, null, 0),
          ]),
        ),
      ]),
    );
  }

  List<Widget> _buildFolderTreeEntries(AppState state, String? parentId, int depth) {
    final subfolders = state.getTaskSubfolders(parentId);
    final widgets = <Widget>[];
    for (final f in subfolders) {
      final hasChildren = state.getTaskSubfolders(f.id).isNotEmpty;
      final isExpanded = _expandedFolderIds.contains(f.id);
      final isSelected = f.id == _currentFolderId;
      widgets.add(DragTarget<Task>(
        onWillAcceptWithDetails: (d) => d.data.folderId != f.id,
        onAcceptWithDetails: (d) => _updateTaskFolderId(state, d.data, f.id),
        builder: (ctx, cd, rd) => Container(
          color: cd.isNotEmpty ? AppTheme.tasksColor.withAlpha(30) : null,
          child: ListTile(
            dense: true, contentPadding: EdgeInsets.only(left: 4.0 + depth * 16.0, right: 4),
            leading: hasChildren
                ? GestureDetector(
                    onTap: () => setState(() {
                      if (isExpanded) { _expandedFolderIds.remove(f.id); }
                      else { _expandedFolderIds.add(f.id); }
                    }),
                    child: Icon(isExpanded ? Icons.expand_more_rounded : Icons.chevron_right_rounded,
                        size: 16, color: AppTheme.textHin(context)),
                  )
                : const SizedBox(width: 16),
            title: Row(children: [
              Icon(hasChildren && isExpanded ? Icons.folder_open_rounded : Icons.folder_rounded,
                  size: 16, color: isSelected ? AppTheme.tasksColor : AppTheme.textSec(context)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(f.name, style: TextStyle(fontSize: 12.5,
                    fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                    color: isSelected ? AppTheme.tasksColor : AppTheme.textPri(context)),
                    overflow: TextOverflow.ellipsis),
              ),
              PopupMenuButton<String>(
                padding: EdgeInsets.zero, iconSize: 14,
                icon: Icon(Icons.more_horiz_rounded, size: 14, color: AppTheme.textHin(context)),
                color: AppTheme.menuBg(context),
                onSelected: (action) {
                  if (action == 'rename') {
                    _renameTaskFolder(state, f);
                  } else if (action == 'delete') {
                    state.deleteTaskFolder(f.id);
                  } else if (action == 'newSub') {
                    _createTaskFolder(state, parentId: f.id);
                  }
                },
                itemBuilder: (_) => [
                  PopupMenuItem(value: 'newSub', height: 30,
                      child: Text('New Subfolder', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
                  PopupMenuItem(value: 'rename', height: 30,
                      child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
                  PopupMenuItem(value: 'delete', height: 30,
                      child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
                ],
              ),
            ]),
            selected: isSelected,
            selectedTileColor: AppTheme.tasksColor.withAlpha(15),
            onTap: () => _navigateToFolder(f.id),
          ),
        ),
      ));
      if (isExpanded) widgets.addAll(_buildFolderTreeEntries(state, f.id, depth + 1));
    }
    return widgets;
  }

  Widget _buildMainContent(AppState state, List<Task> tasks) {
    final subfolders = state.getTaskSubfolders(_currentFolderId);
    final hasContent = subfolders.isNotEmpty || tasks.isNotEmpty;

    if (!hasContent) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.folder_open_rounded, size: 48, color: AppTheme.tasksColor.withAlpha(80)),
        const SizedBox(height: 12),
        Text('Empty folder', style: TextStyle(color: AppTheme.textSec(context))),
        const SizedBox(height: 4),
        Text('Add a folder or task to get started',
            style: TextStyle(color: AppTheme.textHin(context), fontSize: 13)),
      ]));
    }

    final flatList = <Task>[];
    final depth = <int>[];
    for (final task in tasks.where((t) => t.parentTaskId == null)) {
      _flattenTasks(task, tasks, flatList, depth, 0);
    }

    // Count non-reorderable items before the task cards
    final entryStartIndex = (_currentFolderId != null ? 1 : 0) + subfolders.length + (subfolders.isNotEmpty && flatList.isNotEmpty ? 1 : 0);

    // In select mode: show checkable list with batch actions
    if (_isSelecting) {
      final children = <Widget>[
        if (_currentFolderId != null)
          ListTile(key: const ValueKey('back'), leading: Icon(Icons.subdirectory_arrow_left_rounded, size: 20, color: AppTheme.textSec(context)),
            title: Text('.. (back)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            dense: true, onTap: _navigateUp),
        for (final f in subfolders)
          ListTile(key: ValueKey('folder_${f.id}'), leading: Icon(Icons.folder_rounded, size: 22, color: AppTheme.tasksColor.withAlpha(200)),
            title: Text(f.name, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
            dense: true, onTap: () => _navigateToFolder(f.id)),
        if (subfolders.isNotEmpty && flatList.isNotEmpty)
          Padding(key: const ValueKey('divider'), padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Divider(color: AppTheme.border(context), height: 1)),
        for (int i = 0; i < flatList.length; i++)
          _SelectableTaskTile(
            key: _itemKeys.putIfAbsent(flatList[i].id, () => GlobalKey()),
            task: flatList[i], depth: depth[i], isSelected: _selectedIds.contains(flatList[i].id),
            onTap: () => setState(() => _selectedTaskId = flatList[i].id),
            onToggle: () {
              setState(() {
                if (_selectedIds.contains(flatList[i].id)) { _selectedIds.remove(flatList[i].id); }
                else { _selectedIds.add(flatList[i].id); }
              });
            }),
      ];
      return Column(children: [
        if (_selectedIds.isNotEmpty)
          Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: AppTheme.tasksColor.withAlpha(30),
                border: Border(bottom: BorderSide(color: AppTheme.tasksColor.withAlpha(80)))),
            child: Row(children: [
              GestureDetector(onTap: () => setState(() => _selectedIds.clear()),
                child: Icon(Icons.close_rounded, size: 18, color: AppTheme.textSec(context))),
              const SizedBox(width: 8),
              Text('${_selectedIds.length} selected', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor, fontWeight: FontWeight.w600)),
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
                  Positioned.fromRect(rect: _marqueeRect!, child: Container(decoration: BoxDecoration(color: AppTheme.tasksColor.withAlpha(50), border: Border.all(color: AppTheme.tasksColor, width: 1.0)))),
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
        final entryOld = (oldIndex - entryStartIndex).clamp(0, flatList.length - 1);
        final entryNew = (newIndex - entryStartIndex).clamp(0, flatList.length - 1);
        final item = flatList.removeAt(entryOld);
        flatList.insert(entryNew, item);
        for (int i = 0; i < flatList.length; i++) {
          state.updateTask(Task(id: flatList[i].id, createdAt: flatList[i].createdAt, modifiedAt: DateTime.now().add(Duration(seconds: flatList.length - i)),
              title: flatList[i].title, isCompleted: flatList[i].isCompleted, parentTaskId: flatList[i].parentTaskId,
              noteId: flatList[i].noteId, folderId: flatList[i].folderId, connections: flatList[i].connections,
              isPinned: flatList[i].isPinned, symbol: flatList[i].symbol, colorValue: flatList[i].colorValue));
        }
        // Switch to Recent sort so manual ordering is preserved
        _sortMode = TaskSortMode.recent;
        setState(() {});
      },
      buildDefaultDragHandles: false,
      children: [
        if (_currentFolderId != null)
          ListTile(
            key: const ValueKey('back'),
            leading: Icon(Icons.subdirectory_arrow_left_rounded, size: 20, color: AppTheme.textSec(context)),
            title: Text('.. (back)', style: AppFonts.headingStyle(fontSize: 14,
                fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            dense: true, onTap: _navigateUp,
          ),
        for (final f in subfolders)
          GestureDetector(
            key: ValueKey('folder_${f.id}'),
            onSecondaryTapUp: (d) => _showFolderContextMenu(f, state, d.globalPosition),
            child: ListTile(
              leading: Icon(Icons.folder_rounded, size: 22, color: AppTheme.tasksColor.withAlpha(200)),
              title: Text(f.name, style: AppFonts.headingStyle(fontSize: 14,
                  fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
              subtitle: Text('${state.getTasksForFolder(f.id).length} tasks',
                  style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
              trailing: Icon(Icons.chevron_right_rounded, size: 18, color: AppTheme.textHin(context)),
              dense: true, onTap: () => _navigateToFolder(f.id),
            ),
          ),
        if (subfolders.isNotEmpty && flatList.isNotEmpty)
          Padding(
            key: const ValueKey('divider'),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Divider(color: AppTheme.border(context), height: 1),
          ),
        if (flatList.isEmpty && subfolders.isEmpty)
          Center(key: const ValueKey('empty'), child: Padding(padding: const EdgeInsets.all(24),
              child: Text('No tasks', style: TextStyle(color: AppTheme.textSec(context))))),
        // Non-select card list entry follows the back/subfolder/divider items above.\n        // Data cards with drag support
        for (int i = 0; i < flatList.length; i++)
          ReorderableDragStartListener(
            key: ValueKey('task_${flatList[i].id}'),
            index: entryStartIndex + i,
            child: LongPressDraggable<Task>(
              data: flatList[i],
              delay: const Duration(milliseconds: 300),
              feedback: Material(color: Colors.transparent, child: Opacity(opacity: 0.8, child: SizedBox(width: 300, child: _TaskCard(task: flatList[i], onTap: () {})))),
              childWhenDragging: Opacity(opacity: 0.3, child: _TaskCard(task: flatList[i], onTap: () {})),
              child: Padding(
                padding: EdgeInsets.only(left: depth[i] * 20.0),
                child: _TaskCard(task: flatList[i], onTap: () => setState(() => _selectedTaskId = flatList[i].id)),
              ),
            ),
          ),
      ],
    );
  }

  void _showFolderContextMenu(TaskFolder folder, AppState state, Offset position) {
    showMenu<String>(
      context: context,
      position: RelativeRect.fromLTRB(position.dx, position.dy, position.dx, position.dy),
      color: AppTheme.menuBg(context),
      items: [
        PopupMenuItem(value: 'newSub', height: 32,
            child: Text('New Subfolder', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
        PopupMenuItem(value: 'rename', height: 32,
            child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
        PopupMenuItem(value: 'delete', height: 32,
            child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
      ],
    ).then((action) {
      if (action == 'rename') {
        _renameTaskFolder(state, folder);
      } else if (action == 'delete') {
        state.deleteTaskFolder(folder.id);
      } else if (action == 'newSub') {
        _createTaskFolder(state, parentId: folder.id);
      }
    });
  }

  void _createTaskFolder(AppState state, {String? parentId}) {
    final nameCtrl = TextEditingController();
    String? selectedParentId = parentId;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final activeFolders = state.taskFolders.where((f) => f.deletedAt == null).toList();
          return AlertDialog(
            title: Text('New Task Folder', style: TextStyle(color: AppTheme.tasksColor)),
            content: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(controller: nameCtrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
              const SizedBox(height: 12),
              DropdownButtonFormField<String?>( style: AppFonts.menuStyle(),
                initialValue: selectedParentId,
                decoration: const InputDecoration(labelText: 'Parent Folder (optional)'),
                dropdownColor: AppTheme.menuBg(context),
                items: [
                  DropdownMenuItem<String?>(
                    value: null,
                    child: Text('None (root)', style: TextStyle(color: AppTheme.textSec(context))),
                  ),
                  ...activeFolders.map((f) => DropdownMenuItem<String?>(
                    value: f.id,
                    child: Text(f.name),
                  )),
                ],
                onChanged: (v) => setDlg(() => selectedParentId = v),
              ),
            ]),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              TextButton(onPressed: () {
                if (nameCtrl.text.trim().isNotEmpty) {
                  state.addTaskFolder(TaskFolder(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(), parentFolderId: selectedParentId,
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

  void _renameTaskFolder(AppState state, TaskFolder folder) {
    final ctrl = TextEditingController(text: folder.name);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Rename Folder'),
        content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () {
            if (ctrl.text.trim().isNotEmpty) {
              state.updateTaskFolder(TaskFolder(
                id: folder.id, createdAt: folder.createdAt, modifiedAt: DateTime.now(),
                name: ctrl.text.trim(),
              ));
              Navigator.pop(ctx);
            }
          }, child: const Text('Save')),
        ],
      ),
    );
  }

  void _showKanbanFolderPicker(AppState state) {
    final folders = state.taskFolders.where((f) => f.deletedAt == null).toList();
    showModalBottomSheet(context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Filter by Folder', style: AppFonts.headingStyle(fontSize: 16,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          ListTile(
            leading: Icon(Icons.all_inclusive_rounded, color: AppTheme.tasksColor),
            title: Text('All Folders', style: const TextStyle(fontWeight: FontWeight.w600)),
            trailing: _kanbanFolderId == null ? const Icon(Icons.check_rounded, color: AppTheme.tasksColor) : null,
            onTap: () { setState(() => _kanbanFolderId = null); Navigator.pop(ctx); },
          ),
          ...folders.map((f) => ListTile(
            leading: Icon(Icons.folder_rounded, color: AppTheme.tasksColor.withAlpha(180)),
            title: Text(f.name, style: const TextStyle(fontWeight: FontWeight.w600)),
            subtitle: Text('${state.getTasksForFolder(f.id).length} tasks',
                style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
            trailing: _kanbanFolderId == f.id ? const Icon(Icons.check_rounded, color: AppTheme.tasksColor) : null,
            onTap: () { setState(() => _kanbanFolderId = f.id); Navigator.pop(ctx); },
          )),
        ])),
    );
  }

  void _showKanbanDictionaryPicker(AppState state, List<Dictionary> activeDicts) {
    showModalBottomSheet(context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Group by Dictionary', style: AppFonts.headingStyle(fontSize: 16,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          ...activeDicts.map((d) => ListTile(
            leading: const Icon(Icons.menu_book, color: AppTheme.dictionaryColor),
            title: Text(d.name, style: const TextStyle(fontWeight: FontWeight.w600)),
            subtitle: Text('${state.getEntriesForDictionary(d.id).length} entries',
                style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
            trailing: _kanbanDictionaryId == d.id ? const Icon(Icons.check_rounded, color: AppTheme.tasksColor) : null,
            onTap: () { setState(() => _kanbanDictionaryId = d.id); Navigator.pop(ctx); },
          )),
          const Divider(),
          ListTile(
            leading: const Icon(Icons.add_rounded, color: AppTheme.dictionaryColor),
            title: const Text('New Dictionary', style: TextStyle(color: AppTheme.dictionaryColor)),
            onTap: () { Navigator.pop(ctx); _createDictionaryFromKanban(state); },
          ),
        ])),
    );
  }

  void _createDictionaryFromKanban(AppState state) {
    final ctrl = TextEditingController();
    showDialog(context: context, builder: (ctx) => AlertDialog(
      title: const Text('New Dictionary'),
      content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            final dict = Dictionary(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), name: ctrl.text.trim());
            state.addDictionary(dict);
            setState(() => _kanbanDictionaryId = dict.id);
            Navigator.pop(ctx);
          }
        }, child: const Text('Create')),
      ],
    ));
  }

  Widget _modeButton(String label, TaskViewMode mode) {
    final isActive = _viewMode == mode;
    return GestureDetector(onTap: () => setState(() => _viewMode = mode),
      child: Container(margin: const EdgeInsets.only(left: 4),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: isActive ? AppTheme.tasksColor.withAlpha(30) : null, borderRadius: BorderRadius.circular(4)),
        child: Text(label, style: AppFonts.bodyStyle(fontSize: 13, color: isActive ? AppTheme.tasksColor : AppTheme.textSec(context)))),
    );
  }

  Widget _sortButton(String label, TaskSortMode mode) {
    final isActive = _sortMode == mode;
    return GestureDetector(onTap: () => setState(() => _sortMode = mode),
      child: Container(margin: const EdgeInsets.only(left: 2),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(color: isActive ? AppTheme.surface(context) : Colors.transparent, borderRadius: BorderRadius.circular(4)),
        child: Text(label, style: AppFonts.bodyStyle(fontSize: 13, color: isActive ? AppTheme.tasksColor : AppTheme.textSec(context)))),
    );
  }

  void _sortTasks(List<Task> tasks) {
    switch (_sortMode) {
      case TaskSortMode.nameAsc: tasks.sort((a, b) => a.title.compareTo(b.title));
      case TaskSortMode.nameDesc: tasks.sort((a, b) => b.title.compareTo(a.title));
      case TaskSortMode.recent: tasks.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
    }
  }

  void _flattenTasks(Task task, List<Task> allTasks, List<Task> result, List<int> depth, int currentDepth) {
    result.add(task);
    depth.add(currentDepth);
    for (final sub in allTasks.where((t) => t.parentTaskId == task.id)) {
      _flattenTasks(sub, allTasks, result, depth, currentDepth + 1);
    }
  }

  // --- Kanban View (includes ALL tasks including subtasks) ---
  Widget _buildKanbanView(List<Task> tasks, AppState state) {
    var dictId = _kanbanDictionaryId;
    if (dictId == null) {
      final catsDict = state.dictionaries.cast<Dictionary?>().firstWhere(
        (d) => (d!.name == 'Categories' || d.name == 'Compartments') && d.deletedAt == null,
        orElse: () => state.dictionaries.cast<Dictionary?>().firstWhere(
          (d) => d!.deletedAt == null, orElse: () => null as Dictionary?,
        ),
      );
      if (catsDict != null) { dictId = catsDict.id; _kanbanDictionaryId = dictId; }
    }

    // Apply folder filter to tasks if set
    var filteredTasks = tasks;
    if (_kanbanFolderId != null) {
      filteredTasks = tasks.where((t) => t.folderId == _kanbanFolderId).toList();
    }

    final entryTasks = <String, List<Task>>{};
    final uncategorized = <Task>[];

    if (dictId != null) {
      final entries = state.getEntriesForDictionary(dictId);
      for (final entry in entries) { entryTasks[entry.id] = []; }
      for (final task in filteredTasks) {
        bool found = false;
        for (final conn in task.connections) {
          if (conn.targetType == YugaObjectType.dictionaryEntry && entryTasks.containsKey(conn.targetId)) {
            entryTasks[conn.targetId]!.add(task);
            found = true;
            break;
          }
        }
        if (!found) { uncategorized.add(task); }
      }

      return SingleChildScrollView(scrollDirection: Axis.horizontal,
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          _KanbanColumn(title: 'Uncategorized', color: AppTheme.textHin(context),
            tasks: uncategorized, dictId: dictId,
            onTaskTap: (id) => setState(() => _selectedTaskId = id),
            onTaskDropped: (task) => _changeTaskCategory(task, null, dictId!),
          ),
          ...entries.map((entry) => _KanbanColumn(
            title: entry.title, color: entry.colorValue != null ? Color(entry.colorValue!) : AppTheme.dictionaryColor,
            tasks: entryTasks[entry.id] ?? [], dictId: dictId!, entryId: entry.id,
            onTaskTap: (id) => setState(() => _selectedTaskId = id),
            onTaskDropped: (task) => _changeTaskCategory(task, entry.id, dictId!),
          )),
        ]),
      );
    }
    return Center(child: Text('No dictionary selected', style: TextStyle(color: AppTheme.textSec(context))));
  }

  void _toggleSelectMode() {
    setState(() {
      _isSelecting = !_isSelecting;
      if (!_isSelecting) _selectedIds.clear();
    });
  }

  void _batchDelete(AppState state) {
    for (final id in _selectedIds.toList()) {
      state.deleteTask(id);
    }
    setState(() { _selectedIds.clear(); _isSelecting = false; });
  }

  void _updateTaskFolderId(AppState state, Task task, String? newFolderId) {
    if (task.folderId == newFolderId) return;
    state.updateTask(Task(
      id: task.id, createdAt: task.createdAt, modifiedAt: DateTime.now(),
      title: task.title, isCompleted: task.isCompleted, parentTaskId: task.parentTaskId,
      noteId: task.noteId, folderId: newFolderId, connections: task.connections,
      isPinned: task.isPinned, symbol: task.symbol, colorValue: task.colorValue,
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

  void _changeTaskCategory(Task task, String? entryId, String dictId) {
    final state = context.read<AppState>();
    // Remove connections to entries of SAME dictionary only (keep connections to other dictionaries)
    final oldConns = task.connections.where((c) {
      if (c.targetType != YugaObjectType.dictionaryEntry) return false;
      try {
        final entry = state.dictionaryEntries.firstWhere((e) => e.id == c.targetId);
        return entry.dictionaryId == dictId;
      } catch (_) { return false; }
    }).toList();
    for (final old in oldConns) { state.removeConnection(task, old.targetId); }
    if (entryId != null) {
      try {
        final entry = state.dictionaryEntries.firstWhere((e) => e.id == entryId);
        state.addConnection(task, entry);
      } catch (_) {}
    }
    setState(() {});
  }
}

// --- Selectable Task Tile (for batch selection) ---
class _SelectableTaskTile extends StatelessWidget {
  final Task task;
  final int depth;
  final bool isSelected;
  final VoidCallback onTap;
  final VoidCallback onToggle;

  const _SelectableTaskTile({super.key, required this.task, required this.depth, required this.isSelected, required this.onTap, required this.onToggle});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    return GestureDetector(
      onTap: onToggle,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: isSelected ? AppTheme.tasksColor.withAlpha(20) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: isSelected ? AppTheme.tasksColor : AppTheme.border(context), width: 0.5),
        ),
        child: Row(children: [
          SizedBox(width: depth * 16.0),
          Container(width: 24, height: 24,
            decoration: BoxDecoration(shape: BoxShape.circle,
              border: Border.all(color: isSelected ? AppTheme.tasksColor : AppTheme.textHin(context), width: 2),
              color: isSelected ? AppTheme.tasksColor : Colors.transparent),
            child: isSelected ? const Icon(Icons.check_rounded, size: 14, color: Colors.white) : null),
          const SizedBox(width: 12),
          GestureDetector(onTap: () => state.toggleTaskComplete(task.id),
            child: Container(width: 20, height: 20,
              decoration: BoxDecoration(shape: BoxShape.circle,
                border: Border.all(color: task.isCompleted ? AppTheme.dictionaryColor : AppTheme.textHin(context), width: 1.5),
                color: task.isCompleted ? AppTheme.dictionaryColor : Colors.transparent),
              child: task.isCompleted ? const Icon(Icons.check_rounded, size: 14, color: Colors.white) : null)),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(task.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 14,
                decoration: task.isCompleted ? TextDecoration.lineThrough : null,
                color: task.isCompleted ? AppTheme.textHin(context) : AppTheme.textPri(context))),
          ])),
          GestureDetector(onTap: onTap, child: Icon(Icons.chevron_right_rounded, color: AppTheme.textHin(context), size: 20)),
          GestureDetector(
            onTap: () => context.read<AppState>().toggleTaskPin(task.id),
            child: Icon(
              task.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
              size: 16,
              color: task.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context),
            ),
          ),
        ]),
      ),
    );
  }
}

// --- Task Card ---
class _TaskCard extends StatelessWidget {
  final Task task;
  final VoidCallback onTap;
  const _TaskCard({required this.task, required this.onTap});

  void _showContextMenu(BuildContext context, Offset position) {
    final state = context.read<AppState>();
    showMenu<String>(context: context,
      position: RelativeRect.fromLTRB(position.dx, position.dy, position.dx, position.dy),
      color: AppTheme.menuBg(context),
      elevation: 8,
      shadowColor: Colors.black.withAlpha(60),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: AppTheme.border(context), width: 0.5),
      ),
      items: <PopupMenuEntry<String>>[
        PopupMenuItem<String>(value: 'edit', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12), onTap: onTap,
          child: Row(children: [Icon(Icons.open_in_full_rounded, size: 15, color: AppTheme.tasksColor), SizedBox(width: 10), Text('View Details', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context)))])),
        PopupMenuItem<String>(value: 'toggle', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.check_circle_outline_rounded, size: 15, color: AppTheme.dictionaryColor), SizedBox(width: 10), Text('Toggle Complete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.dictionaryColor))]),
          onTap: () => state.toggleTaskComplete(task.id)),
        PopupMenuItem<String>(value: 'folder', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.folder_rounded, size: 15, color: AppTheme.tasksColor), SizedBox(width: 10), Text('Move to Folder', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor))]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            _showTaskFolderPicker(context);
          })),
        PopupMenuItem<String>(value: 'category', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.label_rounded, size: 15, color: AppTheme.dictionaryColor), SizedBox(width: 10), Text('Set Category', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.dictionaryColor))]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            _showCategoryPicker(context);
          })),
        PopupMenuItem<String>(value: 'subtask', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.subdirectory_arrow_right_rounded, size: 15, color: AppTheme.tasksColor), SizedBox(width: 10), Text('New Subtask', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor))]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            _createSubtaskFromMenu(context);
          })),
        PopupMenuItem<String>(value: 'connect', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.link_rounded, size: 15, color: AppTheme.searchColor), SizedBox(width: 10), Text('Connect', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.searchColor))]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            showConnectionPicker(context, task);
          })),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(value: 'delete', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor), SizedBox(width: 10), Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor))]),
          onTap: () => state.deleteTask(task.id)),
      ],
    );
  }

  void _createSubtaskFromMenu(BuildContext ctxt) {
    final state = ctxt.read<AppState>();
    final ctrl = TextEditingController();
    showDialog(context: ctxt, builder: (ctx) => AlertDialog(
      title: const Text('New Subtask'),
      content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Title')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            final subtask = Task(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                title: ctrl.text.trim(), parentTaskId: task.id, folderId: task.folderId);
            state.addTask(subtask);
            for (final conn in task.connections.where((c) => c.targetType == YugaObjectType.dictionaryEntry)) {
              final target = state.dictionaryEntries.cast<DictionaryEntry?>().firstWhere((e) => e!.id == conn.targetId, orElse: () => null);
              if (target != null) state.addConnection(subtask, target);
            }
            Navigator.pop(ctx);
          }
        }, child: const Text('Create')),
      ],
    ));
  }

  void _showTaskFolderPicker(BuildContext ctxt) {
    final state = ctxt.read<AppState>();
    showModalBottomSheet(
      context: ctxt,
      backgroundColor: AppTheme.menuBg(ctxt),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Move to Folder', style: AppFonts.headingStyle(fontSize: 16,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(ctxt))),
          const SizedBox(height: 12),
          Flexible(
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                ListTile(
                  leading: Icon(Icons.folder_open_rounded, color: AppTheme.tasksColor),
                  title: Text('No Folder', style: TextStyle(fontWeight: FontWeight.w600, color: AppTheme.textPri(ctxt))),
                  trailing: task.folderId == null ? Icon(Icons.check_rounded, color: AppTheme.tasksColor) : null,
                  onTap: () {
                    state.updateTask(Task(id: task.id, createdAt: task.createdAt, modifiedAt: DateTime.now(), title: task.title, isCompleted: task.isCompleted, parentTaskId: task.parentTaskId, noteId: task.noteId, folderId: null, connections: task.connections, isPinned: task.isPinned, symbol: task.symbol, colorValue: task.colorValue));
                    Navigator.pop(ctx);
                  },
                ),
                ..._buildTaskFolderTreeForPicker(state, null, 0, ctx, ctxt),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _buildTaskFolderTreeForPicker(AppState state, String? parentId, int depth, BuildContext sheetCtx, BuildContext widgetCtx) {
    final subfolders = state.getTaskSubfolders(parentId);
    final widgets = <Widget>[];
    for (final f in subfolders) {
      widgets.add(ListTile(
        contentPadding: EdgeInsets.only(left: 16.0 + depth * 20.0),
        leading: Icon(Icons.folder_outlined, size: 20, color: AppTheme.tasksColor.withAlpha(180)),
        title: Text(f.name, style: TextStyle(fontWeight: FontWeight.w600, color: AppTheme.textPri(widgetCtx))),
        trailing: task.folderId == f.id ? Icon(Icons.check_rounded, color: AppTheme.tasksColor) : null,
        onTap: () {
          state.updateTask(Task(id: task.id, createdAt: task.createdAt, modifiedAt: DateTime.now(), title: task.title, isCompleted: task.isCompleted, parentTaskId: task.parentTaskId, noteId: task.noteId, folderId: f.id, connections: task.connections, isPinned: task.isPinned, symbol: task.symbol, colorValue: task.colorValue));
          Navigator.pop(sheetCtx);
        },
      ));
      widgets.addAll(_buildTaskFolderTreeForPicker(state, f.id, depth + 1, sheetCtx, widgetCtx));
    }
    return widgets;
  }

  void _showCategoryPicker(BuildContext ctxt) {
    final state = ctxt.read<AppState>();
    showModalBottomSheet(context: ctxt, backgroundColor: AppTheme.menuBg(ctxt),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Set Category', style: AppFonts.headingStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppTheme.textPri(ctxt))),
          const SizedBox(height: 12),
          ...state.dictionaries.where((d) => d.deletedAt == null).map((dict) {
            final entries = state.getEntriesForDictionary(dict.id);
            if (entries.isEmpty) return const SizedBox.shrink();
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Padding(padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text(dict.name, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.textSec(ctxt)))),
              ...entries.map((entry) {
                final isConnected = task.connections.any((c) => c.targetId == entry.id);
                return ListTile(dense: true,
                  leading: Container(width: 12, height: 12, decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(180), shape: BoxShape.circle)),
                  title: Text(entry.title, style: const TextStyle(fontSize: 14)),
                  trailing: isConnected ? const Icon(Icons.check_rounded, color: AppTheme.dictionaryColor, size: 16) : null,
                  onTap: () {
                    if (isConnected) { state.removeConnection(task, entry.id); }
                    else { state.addConnection(task, entry); }
                    Navigator.pop(ctx);
                  },
                );
              }),
            ]);
          }),
          ListTile(leading: Icon(Icons.clear_rounded, size: 18, color: AppTheme.textSec(ctxt)),
            title: Text('Clear All', style: TextStyle(color: AppTheme.textSec(ctxt))),
            onTap: () {
              for (final c in task.connections.where((c) => c.targetType == YugaObjectType.dictionaryEntry).toList()) {
                state.removeConnection(task, c.targetId);
              }
              Navigator.pop(ctx);
            },
          ),
        ])),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final cats = task.connections.where((c) => c.targetType == YugaObjectType.dictionaryEntry).toList();
    final subtasks = state.getSubtasks(task.id);
    return Card(margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      child: InkWell(onTap: onTap, onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
        borderRadius: BorderRadius.circular(8),
        child: Padding(padding: const EdgeInsets.all(12), child: Row(children: [
          // Symbol/color avatar
          Container(width: 36, height: 36,
            decoration: BoxDecoration(
              color: task.colorValue != null ? Color(task.colorValue!).withAlpha(40) : AppTheme.tasksColor.withAlpha(40),
              borderRadius: BorderRadius.circular(18)),
            child: Center(child: task.symbol != null
              ? Icon(iconForSymbol(task.symbol!), size: 18, color: task.colorValue != null ? Color(task.colorValue!) : AppTheme.tasksColor)
              : GestureDetector(onTap: () => state.toggleTaskComplete(task.id),
                  child: Container(width: 20, height: 20,
                    decoration: BoxDecoration(shape: BoxShape.circle,
                      border: Border.all(color: task.isCompleted ? AppTheme.dictionaryColor : AppTheme.textHin(context), width: 1.5),
                      color: task.isCompleted ? AppTheme.dictionaryColor : Colors.transparent),
                    child: task.isCompleted ? const Icon(Icons.check_rounded, size: 14, color: Colors.white) : null)))),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(task.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 14,
                  decoration: task.isCompleted ? TextDecoration.lineThrough : null,
                  color: task.isCompleted ? AppTheme.textHin(context) : AppTheme.textPri(context)))),
              GestureDetector(
                onTap: () => context.read<AppState>().toggleTaskPin(task.id),
                child: Icon(
                  task.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
                  size: 15,
                  color: task.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context),
                ),
              ),
              if (task.folderId != null) ...[
                const SizedBox(width: 4),
                Consumer<AppState>(builder: (ctx, st, _) {
                  final folder = st.getTaskFolder(task.folderId!);
                  if (folder == null) return const SizedBox.shrink();
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                    decoration: BoxDecoration(color: AppTheme.tasksColor.withAlpha(30), borderRadius: BorderRadius.circular(4)),
                    child: Text(folder.name, style: TextStyle(fontSize: 9, color: AppTheme.tasksColor)),
                  );
                }),
              ],
            ]),
            if (task.parentTaskId != null)
              Padding(padding: const EdgeInsets.only(top: 2),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.subdirectory_arrow_right_rounded, size: 12, color: AppTheme.textHin(context)),
                  const SizedBox(width: 2),
                  Text('Subtask', style: TextStyle(fontSize: 10, color: AppTheme.textHin(context))),
                ])),
            if (cats.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 2),
                child: Wrap(spacing: 4, runSpacing: 2, children: cats.map((c) => Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                  decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(30), borderRadius: BorderRadius.circular(4)),
                  child: Text(c.targetTitle, style: TextStyle(fontSize: 10, color: AppTheme.dictionaryColor)),
                )).toList())),
            if (subtasks.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 2),
                child: Text('${subtasks.length} subtask(s)', style: TextStyle(fontSize: 10, color: AppTheme.textSec(context)))),
            if (task.connections.where((c) => c.targetType != YugaObjectType.dictionaryEntry).isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 4),
                child: ConnectionChips(connections: task.connections.where((c) => c.targetType != YugaObjectType.dictionaryEntry).toList(), source: task)),
          ])),
        ]))),
    );
  }
}

// --- Kanban Column ---
class _KanbanColumn extends StatelessWidget {
  final String title;
  final Color color;
  final List<Task> tasks;
  final String dictId;
  final String? entryId;
  final void Function(String) onTaskTap;
  final void Function(Task) onTaskDropped;

  const _KanbanColumn({required this.title, required this.color, required this.tasks,
    required this.onTaskTap, required this.onTaskDropped, required this.dictId, this.entryId});

  @override
  Widget build(BuildContext context) {
    return DragTarget<Task>(
      onWillAcceptWithDetails: (_) => true,
      onAcceptWithDetails: (details) => onTaskDropped(details.data),
      builder: (ctx, candidateData, _) {
        final isDark = Theme.of(ctx).brightness == Brightness.dark;
        final surfaceCol = isDark ? AppTheme.surfaceColor : AppTheme.lightSurface;
        final borderCol = isDark ? AppTheme.borderColor : AppTheme.lightBorder;
        final isHovered = candidateData.isNotEmpty;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOutCubic,
          width: 220, margin: const EdgeInsets.all(6),
          decoration: BoxDecoration(
            color: isHovered ? color.withAlpha(50) : surfaceCol,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(
              color: isHovered ? color.withAlpha(200) : borderCol,
              width: isHovered ? 2.0 : 0.5),
            boxShadow: isHovered ? [
              BoxShadow(color: color.withAlpha(60), blurRadius: 12, offset: const Offset(0, 4)),
            ] : null,
          ),
          child: Column(children: [
            // Header
            AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              width: double.infinity, padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: isHovered ? color.withAlpha(40) : color.withAlpha(20),
                borderRadius: const BorderRadius.vertical(top: Radius.circular(10)),
              ),
              child: Row(children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  width: isHovered ? 10 : 8, height: isHovered ? 10 : 8,
                  decoration: BoxDecoration(
                    color: isHovered ? color : color,
                    shape: BoxShape.circle,
                    boxShadow: isHovered ? [BoxShadow(color: color.withAlpha(100), blurRadius: 4)] : null,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(child: Text(title,
                    style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
                        fontSize: isHovered ? 14 : 13, color: color))),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 250),
                  switchInCurve: Curves.easeOutBack,
                  child: Text('${tasks.length}',
                      key: ValueKey('count_${tasks.length}'),
                      style: AppFonts.headingStyle(fontSize: isHovered ? 13 : 12, color: color)),
                ),
              ]),
            ),
            // Task list with slide/fade animation
            Expanded(child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 300),
              switchInCurve: Curves.easeOutCubic,
              switchOutCurve: Curves.easeInCubic,
              transitionBuilder: (child, anim) {
                return FadeTransition(
                  opacity: anim,
                  child: SlideTransition(
                    position: Tween<Offset>(
                      begin: const Offset(0, 0.05),
                      end: Offset.zero,
                    ).animate(CurvedAnimation(parent: anim, curve: Curves.easeOutCubic)),
                    child: child,
                  ),
                );
              },
              child: tasks.isEmpty
                  ? Center(
                      key: const ValueKey('empty'),
                      child: Text('Empty', style: TextStyle(fontSize: 11, color: AppTheme.textHin(ctx))))
                  : ListView.builder(
                      key: ValueKey('list_${tasks.map((t) => t.id).join()}'),
                      padding: const EdgeInsets.all(6),
                      itemCount: tasks.length,
                      itemBuilder: (ctx, i) => _KanbanCard(
                          task: tasks[i], onTap: () => onTaskTap(tasks[i].id))),
            )),
          ]));
      });
  }
}

class _KanbanCard extends StatelessWidget {
  final Task task;
  final VoidCallback onTap;
  const _KanbanCard({required this.task, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Draggable<Task>(data: task,
      feedback: Transform.scale(
        scale: 1.03,
        child: Material(
          color: Colors.transparent,
          child: Container(
            width: 200, padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppTheme.menuBg(context),
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: AppTheme.border(context), width: 1),
              boxShadow: [
                BoxShadow(color: Colors.black.withAlpha(120), blurRadius: 12, offset: const Offset(0, 6)),
              ],
            ),
            child: Text(task.title,
                style: AppFonts.bodyStyle(fontSize: 13,
                    fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ),
        ),
      ),
      childWhenDragging: AnimatedOpacity(
        duration: const Duration(milliseconds: 150),
        opacity: 0.25,
        child: _buildCard(context),
      ),
      child: _buildCard(context));
  }

  Widget _buildCard(BuildContext context) {
    return GestureDetector(onTap: onTap,
      child: Container(margin: const EdgeInsets.only(bottom: 4), padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(6),
            border: Border.all(color: AppTheme.border(context), width: 0.3)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          if (task.parentTaskId != null) ...[
            Icon(Icons.subdirectory_arrow_right_rounded, size: 12, color: AppTheme.textHin(context)),
            const SizedBox(width: 4),
          ],
          Expanded(child: Text(task.title, style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500,
              color: AppTheme.textPri(context), decoration: task.isCompleted ? TextDecoration.lineThrough : null))),
          const SizedBox(width: 4),
          Icon(Icons.drag_indicator_rounded, size: 14, color: AppTheme.textHin(context)),
        ])));
  }
}

// --- Task Detail View ---
class _TaskDetailView extends StatefulWidget {
  final Task task;
  final VoidCallback onBack;
  final void Function(String)? onNavigateToTask;
  const _TaskDetailView({required this.task, required this.onBack, this.onNavigateToTask});
  @override
  State<_TaskDetailView> createState() => _TaskDetailViewState();
}

class _TaskDetailViewState extends State<_TaskDetailView> {
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final cats = widget.task.connections.where((c) => c.targetType == YugaObjectType.dictionaryEntry).toList();
    final subtasks = state.getSubtasks(widget.task.id);
    final dueConn = widget.task.connections.where((c) => c.targetType == YugaObjectType.appointment).firstOrNull;
    final dueAppt = dueConn != null ? state.appointments.cast<Appointment?>().firstWhere(
      (a) => a!.id == dueConn.targetId && a.deletedAt == null, orElse: () => null) : null;

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.delete): () => _deleteTask(state),
        const SingleActivator(LogicalKeyboardKey.escape): widget.onBack,
      },
      child: Focus(autofocus: false, child: Column(children: [
      Container(padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: AppTheme.menuBg(context), border: Border(bottom: BorderSide(color: AppTheme.border(context)))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            GestureDetector(onTap: widget.onBack, child: Icon(Icons.arrow_back_rounded, color: AppTheme.textPri(context), size: 22)),
            const SizedBox(width: 12),
            GestureDetector(onTap: () => state.toggleTaskComplete(widget.task.id),
              child: Container(width: 24, height: 24,
                decoration: BoxDecoration(shape: BoxShape.circle,
                  border: Border.all(color: widget.task.isCompleted ? AppTheme.dictionaryColor : AppTheme.textHin(context), width: 2),
                  color: widget.task.isCompleted ? AppTheme.dictionaryColor : Colors.transparent),
                child: widget.task.isCompleted ? const Icon(Icons.check_rounded, size: 16, color: Colors.white) : null)),
            const SizedBox(width: 10),
            Expanded(child: Text(widget.task.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w700, fontSize: 18,
              decoration: widget.task.isCompleted ? TextDecoration.lineThrough : null,
              color: widget.task.isCompleted ? AppTheme.textHin(context) : AppTheme.textPri(context)))),
          ]),
          if (cats.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8, left: 44),
            child: Wrap(spacing: 6, runSpacing: 4, children: cats.map((c) => Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(30), borderRadius: BorderRadius.circular(4)),
              child: Text(c.targetTitle, style: TextStyle(fontSize: 12, color: AppTheme.dictionaryColor)))).toList())),
        ])),
      Expanded(child: ListView(padding: const EdgeInsets.all(16), children: [
        _buildActionButtons(state),
        const SizedBox(height: 16),
        if (dueAppt != null) _buildInfoRow(Icons.calendar_today, 'Connected Date', DateFormat('MMM d, yyyy').format(dueAppt.startTime)),
        if (subtasks.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text('Subtasks', style: TextStyle(fontSize: 12, color: AppTheme.textSec(context), fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          ...subtasks.map((st) => ListTile(dense: true,
            leading: GestureDetector(onTap: () => state.toggleTaskComplete(st.id),
              child: Icon(st.isCompleted ? Icons.check_circle_rounded : Icons.circle_outlined, size: 20,
                  color: st.isCompleted ? AppTheme.dictionaryColor : AppTheme.textHin(context))),
            title: Text(st.title, style: TextStyle(fontSize: 14, color: AppTheme.textPri(context),
                decoration: st.isCompleted ? TextDecoration.lineThrough : null)),
            trailing: Icon(Icons.chevron_right_rounded, size: 18, color: AppTheme.textHin(context)),
            onTap: () { if (widget.onNavigateToTask != null) widget.onNavigateToTask!(st.id); },
          )),
        ],
        const SizedBox(height: 12),
        if (cats.isNotEmpty) ...[
          Text('Categories', style: TextStyle(fontSize: 12, color: AppTheme.textSec(context), fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Wrap(spacing: 6, runSpacing: 4, children: cats.map((c) => Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(30), borderRadius: BorderRadius.circular(4)),
            child: Text(c.targetTitle, style: TextStyle(fontSize: 12, color: AppTheme.dictionaryColor)),
          )).toList()),
          const SizedBox(height: 8),
        ],
        Text('Connections', style: TextStyle(fontSize: 12, color: AppTheme.textSec(context), fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        ConnectionChips(connections: widget.task.connections.where((c) => c.targetType != YugaObjectType.dictionaryEntry).toList(), source: widget.task),
      ])),
      ])));
    // closing CallbackShortcuts+Focus+Column
  }

  Widget _buildInfoRow(IconData icon, String label, String value) {
    return Padding(padding: const EdgeInsets.only(bottom: 8),
      child: Row(children: [
        Icon(icon, size: 16, color: AppTheme.textSec(context)),
        const SizedBox(width: 8),
        Text('$label: ', style: TextStyle(fontSize: 12, color: AppTheme.textSec(context))),
        Text(value, style: TextStyle(fontSize: 13, color: AppTheme.textPri(context))),
      ]));
  }

  Widget _buildActionButtons(AppState state) {
    return Wrap(spacing: 8, runSpacing: 8, children: [
      _actionChip(Icons.label_rounded, 'Category', AppTheme.dictionaryColor, () => _pickCategory(state)),
      _actionChip(Icons.calendar_today, 'Create Connected Appointment', AppTheme.calendarColor, () => _connectAppointment(state)),
      _actionChip(Icons.subdirectory_arrow_right_rounded, 'Subtask', AppTheme.tasksColor, () => _createSubtask(state)),
      _actionChip(Icons.link_rounded, 'Connect', AppTheme.searchColor, () => _addConnection(state)),
      _actionChip(widget.task.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
          widget.task.isPinned ? 'Unpin' : 'Pin',
          widget.task.isPinned ? AppTheme.calendarColor : AppTheme.textSecondary, () => state.toggleTaskPin(widget.task.id)),
      _actionChip(Icons.delete_outline_rounded, 'Delete', AppTheme.tasksColor, () => _deleteTask(state)),
    ]);
  }

  void _deleteTask(AppState state) { state.deleteTask(widget.task.id); widget.onBack(); }

  Widget _actionChip(IconData icon, String label, Color color, VoidCallback onTap) {
    return GestureDetector(onTap: onTap, child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: color.withAlpha(25), borderRadius: BorderRadius.circular(6),
          border: Border.all(color: color.withAlpha(80), width: 0.5)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 14, color: color), const SizedBox(width: 6),
        Text(label, style: AppFonts.bodyStyle(fontSize: 11, color: color)),
      ])));
  }

  void _pickCategory(AppState state) {
    showModalBottomSheet(context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Set Category', style: AppFonts.headingStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          ...state.dictionaries.where((d) => d.deletedAt == null).map((dict) {
            final entries = state.getEntriesForDictionary(dict.id);
            if (entries.isEmpty) return const SizedBox.shrink();
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Padding(padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text(dict.name, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.textSec(context)))),
              ...entries.map((entry) {
                final isConnected = widget.task.connections.any((c) => c.targetId == entry.id);
                return ListTile(dense: true,
                  leading: Container(width: 12, height: 12, decoration: BoxDecoration(color: AppTheme.dictionaryColor.withAlpha(180), shape: BoxShape.circle)),
                  title: Text(entry.title, style: const TextStyle(fontSize: 14)),
                  trailing: isConnected ? const Icon(Icons.check_rounded, color: AppTheme.dictionaryColor, size: 16) : null,
                  onTap: () {
                    if (isConnected) { state.removeConnection(widget.task, entry.id); }
                    else { state.addConnection(widget.task, entry); }
                    Navigator.pop(ctx);
                  },
                );
              }),
            ]);
          }),
          ListTile(leading: Icon(Icons.clear_rounded, size: 18, color: AppTheme.textSec(context)),
            title: Text('Clear All', style: TextStyle(color: AppTheme.textSec(context))),
            onTap: () {
              for (final c in widget.task.connections.where((c) => c.targetType == YugaObjectType.dictionaryEntry).toList()) {
                state.removeConnection(widget.task, c.targetId);
              }
              Navigator.pop(ctx);
            }),
        ])));
  }

  void _connectAppointment(AppState state) async {
    final cals = state.calendars.where((c) => c.deletedAt == null).toList();
    final now = DateTime.now();
    DateTime startTime = DateTime(now.year, now.month, now.day, now.hour, 0);
    DateTime endTime = startTime.add(Duration(minutes: state.defaultApptDuration));
    bool isAllDay = false;
    String selectedCalId = state.defaultCalendarId ?? (cals.isNotEmpty ? cals.first.id : '');
    int colorValue = 0xFFFF3030;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('Create Connected Appointment',
              style: AppFonts.headingStyle(fontWeight: FontWeight.w600, color: AppTheme.calendarColor)),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const SizedBox(height: 4),
              // Date
              Row(children: [
                const Icon(Icons.calendar_today, size: 16, color: AppTheme.textSecondary),
                const SizedBox(width: 8),
                Text(DateFormat('EEE, MMM d, yyyy').format(startTime), style: const TextStyle(fontSize: 14)),
                const Spacer(),
                TextButton(
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: ctx, initialDate: startTime,
                      firstDate: DateTime(2020), lastDate: DateTime(2100),
                    );
                    if (picked != null) {
                      setDlg(() {
                        startTime = DateTime(picked.year, picked.month, picked.day, startTime.hour, startTime.minute);
                        endTime = DateTime(picked.year, picked.month, picked.day, endTime.hour, endTime.minute);
                      });
                    }
                  },
                  child: const Text('Change', style: TextStyle(fontSize: 13)),
                ),
              ]),
              const SizedBox(height: 8),
              // Time pickers
              if (!isAllDay) ...[Row(children: [
                const Icon(Icons.access_time_rounded, size: 16, color: AppTheme.textSecondary),
                const SizedBox(width: 8),
                Expanded(
                  child: InkWell(
                    onTap: () async {
                      final time = await showTimePicker(
                        context: ctx, initialTime: TimeOfDay.fromDateTime(startTime),
                      );
                      if (time != null) {
                        setDlg(() {
                          startTime = DateTime(startTime.year, startTime.month, startTime.day, time.hour, time.minute);
                          endTime = startTime.add(Duration(minutes: state.defaultApptDuration));
                        });
                      }
                    },
                    child: Text(DateFormat('HH:mm').format(startTime),
                        style: const TextStyle(fontSize: 14, color: AppTheme.calendarColor)),
                  ),
                ),
                const Text(' - ', style: TextStyle(color: AppTheme.textSecondary)),
                Expanded(
                  child: InkWell(
                    onTap: () async {
                      final time = await showTimePicker(
                        context: ctx, initialTime: TimeOfDay.fromDateTime(endTime),
                      );
                      if (time != null) {
                        setDlg(() {
                          endTime = DateTime(endTime.year, endTime.month, endTime.day, time.hour, time.minute);
                        });
                      }
                    },
                    child: Text(DateFormat('HH:mm').format(endTime),
                        style: const TextStyle(fontSize: 14, color: AppTheme.calendarColor)),
                  ),
                ),
              ]),
              const SizedBox(height: 8)],
              // All day toggle
              Row(children: [
                const Icon(Icons.wb_sunny_rounded, size: 16, color: AppTheme.textSecondary),
                const SizedBox(width: 8),
                const Text('All day', style: TextStyle(fontSize: 14)),
                const Spacer(),
                Switch(value: isAllDay, activeThumbColor: AppTheme.calendarColor,
                    onChanged: (v) => setDlg(() => isAllDay = v)),
              ]),
              const SizedBox(height: 8),
              // Calendar picker
              if (cals.isNotEmpty) ...[Row(children: [
                const Icon(Icons.folder_rounded, size: 16, color: AppTheme.textSecondary),
                const SizedBox(width: 8),
                const Text('Calendar', style: TextStyle(fontSize: 14)),
                const Spacer(),
                DropdownButton<String>( style: AppFonts.menuStyle(color: AppTheme.textPri(context)),
                  value: cals.any((c) => c.id == selectedCalId) ? selectedCalId : cals.first.id,
                  underline: const SizedBox(),
                  dropdownColor: AppTheme.menuBg(context),
                  items: cals.map((c) => DropdownMenuItem<String>(
                    value: c.id,
                    child: Row(children: [
                      Container(width: 10, height: 10,
                          decoration: BoxDecoration(color: Color(c.colorValue), shape: BoxShape.circle)),
                      const SizedBox(width: 6),
                      Text(c.name),
                    ]),
                  )).toList(),
                  onChanged: (v) { if (v != null) setDlg(() => selectedCalId = v); },
                ),
              ]),
              const SizedBox(height: 8)],
              // Color picker
              Row(children: [
                const Icon(Icons.palette_rounded, size: 16, color: AppTheme.textSecondary),
                const SizedBox(width: 8),
                const Text('Color', style: TextStyle(fontSize: 14)),
                const Spacer(),
                ...[0xFF0094FF, 0xFF00B512, 0xFFFFD800, 0xFFFF3030, 0xFF9B59B6, 0xFFFF9800, 0xFF00BCD4, 0xFFE91E63]
                    .map((c) => GestureDetector(
                  onTap: () => setDlg(() => colorValue = c),
                  child: Container(
                    width: 22, height: 22, margin: const EdgeInsets.only(left: 4),
                    decoration: BoxDecoration(
                      color: Color(c), shape: BoxShape.circle,
                      border: colorValue == c ? Border.all(color: Colors.white, width: 2) : null,
                    ),
                  ),
                )),
              ]),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            TextButton(onPressed: () {
              final dueAppt = Appointment(
                id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                title: 'Connected: ${widget.task.title}',
                startTime: startTime,
                endTime: endTime,
                isAllDay: isAllDay, colorValue: colorValue, calendarId: selectedCalId, timeZone: state.defaultTimeZone,
              );
              state.addAppointment(dueAppt);
              state.addConnection(widget.task, dueAppt);
              Navigator.pop(ctx);
            }, child: const Text('Create')),
          ],
        ),
      ),
    );
  }

  void _createSubtask(AppState state) {
    final ctrl = TextEditingController();
    showDialog(context: context, builder: (ctx) => AlertDialog(
      title: const Text('New Subtask'),
      content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Title')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            final subtask = Task(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                title: ctrl.text.trim(), parentTaskId: widget.task.id);
            state.addTask(subtask);
            for (final conn in widget.task.connections.where((c) => c.targetType == YugaObjectType.dictionaryEntry)) {
              final target = state.dictionaryEntries.cast<DictionaryEntry?>().firstWhere((e) => e!.id == conn.targetId, orElse: () => null);
              if (target != null) state.addConnection(subtask, target);
            }
            Navigator.pop(ctx);
          }
        }, child: const Text('Create')),
    ]));
  }

  void _addConnection(AppState state) { showConnectionPicker(context, widget.task); }
}

enum TaskViewMode { list, kanban }
enum TaskSortMode { nameAsc, nameDesc, recent }
