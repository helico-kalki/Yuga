import 'dart:io' show File;
import '../services/app_fonts.dart';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:provider/provider.dart';
import 'package:file_picker/file_picker.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/note.dart';
import '../models/note_folder.dart';
import '../widgets/connection_chips.dart';
import '../widgets/connection_picker.dart';
import '../widgets/symbol_picker.dart';

/// Notes page with list view, markdown editing, and drawing support.
class NotesPage extends StatefulWidget {
  const NotesPage({super.key});
  @override
  State<NotesPage> createState() => _NotesPageState();
}

class _NotesPageState extends State<NotesPage> {
  NoteSortMode _sortMode = NoteSortMode.recent;
  String? _selectedNoteId;
  bool _sidebarExpanded = true;
  final Set<String> _expandedFolderIds = {};
  bool _isSelecting = false;
  final Set<String> _selectedIds = {};
  // Rectangle/marquee selection state
  final GlobalKey _listContainerKey = GlobalKey();
  final Map<String, GlobalKey> _itemKeys = {};
  Rect? _marqueeRect;
  Offset? _marqueeStart;

  String? get _currentFolderId => context.read<AppState>().selectedNoteFolderId;

  void _navigateToFolder(String? folderId) {
    context.read<AppState>().setSelectedNoteFolder(folderId);
    if (folderId != null) _expandedFolderIds.add(folderId);
    setState(() {});
  }

  void _navigateUp() {
    final state = context.read<AppState>();
    final current = _currentFolderId;
    if (current == null) return;
    final folder = state.getNoteFolder(current);
    _navigateToFolder(folder?.parentFolderId);
  }

  List<NoteFolder> _getFolderPath(AppState state) {
    final path = <NoteFolder>[];
    String? current = _currentFolderId;
    while (current != null) {
      final f = state.getNoteFolder(current);
      if (f != null) {
        path.insert(0, f);
        current = f.parentFolderId;
      } else {
        break;
      }
    }
    return path;
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        if (state.navTargetTab == 1 && state.navTargetId != null) {
          final targetId = state.navTargetId!;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) {
              setState(() => _selectedNoteId = targetId);
              state.clearNavigation();
            }
          });
        }
        if (_selectedNoteId != null) {
          final note = state.notes.cast<Note?>().firstWhere(
                (n) => n!.id == _selectedNoteId && n.deletedAt == null,
                orElse: () => null,
              );
          if (note != null) {
            return _NoteEditorView(
              note: note,
              onBack: () => setState(() => _selectedNoteId = null),
            );
          }
        }
        var notes = state.notes.where((n) => n.deletedAt == null).toList();
        final selFolderId = _currentFolderId;
        if (selFolderId != null) {
          notes = notes.where((n) => n.folderId == selFolderId).toList();
        } else {
          notes = notes.where((n) => n.folderId == null).toList();
        }
        _sortNotes(notes);
        // Sort pinned notes to the top
        notes.sort((a, b) {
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
              Expanded(child: _buildMainContent(state, notes)),
            ]),
          ),
        ]);
      },
    );
  }

  Widget _buildBreadcrumbBar(AppState state) {
    final path = _getFolderPath(state);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5)),
      ),
      child: Row(children: [
        // Back/up button
        GestureDetector(
          onTap: _currentFolderId != null ? () => _navigateUp() : null,
          child: Icon(Icons.arrow_back_rounded, size: 20,
              color: _currentFolderId != null ? AppTheme.notesAccent(context) : AppTheme.textHin(context)),
        ),
        const SizedBox(width: 6),
        Icon(Icons.folder_rounded, size: 18, color: AppTheme.notesAccent(context)),
        const SizedBox(width: 4),
        // Breadcrumb path
        Flexible(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              DragTarget<Note>(
                onWillAcceptWithDetails: (d) => d.data.folderId != null,
                onAcceptWithDetails: (d) => _updateNoteFolderId(state, d.data, null),
                builder: (ctx, cd, rd) => Container(
                  color: cd.isNotEmpty ? AppTheme.notesAccent(context).withAlpha(30) : null,
                  child: GestureDetector(
                    onTap: () => _navigateToFolder(null),
                    child: Text('Notes', style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600,
                        color: _currentFolderId == null ? AppTheme.notesAccent(context) : AppTheme.textSec(context))),
                  ),
                ),
              ),
              for (final f in path) ...[
                Text(' > ', style: TextStyle(color: AppTheme.textHin(context), fontSize: 14)),
                DragTarget<Note>(
                  onWillAcceptWithDetails: (d) => d.data.folderId != f.id,
                  onAcceptWithDetails: (d) => _updateNoteFolderId(state, d.data, f.id),
                  builder: (ctx, cd, rd) => Container(
                    color: cd.isNotEmpty ? AppTheme.notesAccent(context).withAlpha(30) : null,
                    child: GestureDetector(
                      onTap: () => _navigateToFolder(f.id),
                      child: Text(f.name, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600,
                          color: f.id == _currentFolderId ? AppTheme.notesAccent(context) : AppTheme.textSec(context))),
                    ),
                  ),
                ),
              ],
            ]),
          ),
        ),
        const Spacer(),
        IconButton(
          icon: Icon(_isSelecting ? Icons.check_box_rounded : Icons.check_box_outline_blank_rounded, size: 16,
              color: _isSelecting ? AppTheme.notesAccent(context) : AppTheme.textSec(context)),
          onPressed: _toggleSelectMode, tooltip: 'Select',
          padding: EdgeInsets.zero, constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
        ),
        _sortButton('A-Z', NoteSortMode.nameAsc),
        _sortButton('Z-A', NoteSortMode.nameDesc),
        _sortButton('Recent', NoteSortMode.recent),
      ]),
    );
  }

  Widget _buildFolderSidebar(AppState state) {
    if (!_sidebarExpanded) {
      return GestureDetector(
        onTap: () => setState(() => _sidebarExpanded = true),
        child: AppTheme.maybeTooltip(context, 'Show folders', Container(
            width: 24,
            color: AppTheme.surface(context),
            child: Center(
              child: Icon(Icons.chevron_right_rounded, size: 16, color: AppTheme.textSec(context)),
            ),
          ),
        ),
      );
    }
    return Container(
      width: 200,
      decoration: BoxDecoration(
        color: AppTheme.surface(context),
        border: Border(right: BorderSide(color: AppTheme.border(context), width: 0.5)),
      ),
      child: Column(children: [
        // Sidebar header
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: BoxDecoration(
            border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.3)),
          ),
          child: Row(children: [
            Icon(Icons.folder_rounded, size: 15, color: AppTheme.notesAccent(context)),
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
        // Tree
        Expanded(
          child: ListView(
            padding: const EdgeInsets.symmetric(vertical: 4),
            children: [
              // Root entry
              DragTarget<Note>(
                onWillAcceptWithDetails: (d) => d.data.folderId != null,
                onAcceptWithDetails: (d) => _updateNoteFolderId(state, d.data, null),
                builder: (ctx, cd, rd) => Material(
                  color: cd.isNotEmpty ? AppTheme.notesAccent(context).withAlpha(30) : Colors.transparent,
                  child: ListTile(
                    dense: true,
                    contentPadding: const EdgeInsets.only(left: 8, right: 4),
                    leading: Icon(Icons.folder_open_rounded, size: 18,
                        color: _currentFolderId == null ? AppTheme.notesAccent(context) : AppTheme.textSec(context)),
                    title: Text('All Notes', style: TextStyle(fontSize: 13,
                        fontWeight: _currentFolderId == null ? FontWeight.w700 : FontWeight.w500,
                        color: _currentFolderId == null ? AppTheme.notesAccent(context) : AppTheme.textPri(context))),
                    selected: _currentFolderId == null,
                    selectedTileColor: AppTheme.notesAccent(context).withAlpha(15),
                    onTap: () => _navigateToFolder(null),
                  ),
                ),
              ),
              ..._buildFolderTreeEntries(state, null, 0),
            ],
          ),
        ),
      ]),
    );
  }

  List<Widget> _buildFolderTreeEntries(AppState state, String? parentId, int depth) {
    final subfolders = state.getNoteSubfolders(parentId);
    final widgets = <Widget>[];
    for (final f in subfolders) {
      final hasChildren = state.getNoteSubfolders(f.id).isNotEmpty;
      final isExpanded = _expandedFolderIds.contains(f.id);
      final isSelected = f.id == _currentFolderId;
      widgets.add(DragTarget<Note>(
        onWillAcceptWithDetails: (d) => d.data.folderId != f.id,
        onAcceptWithDetails: (d) => _updateNoteFolderId(state, d.data, f.id),
        builder: (ctx, cd, rd) => Material(
          color: cd.isNotEmpty ? AppTheme.notesAccent(context).withAlpha(30) : Colors.transparent,
          child: ListTile(
            dense: true,
            contentPadding: EdgeInsets.only(left: 4.0 + depth * 16.0, right: 4),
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
                  size: 16, color: isSelected ? AppTheme.notesAccent(context) : AppTheme.textSec(context)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(f.name, style: TextStyle(fontSize: 12.5,
                    fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                    color: isSelected ? AppTheme.notesAccent(context) : AppTheme.textPri(context)),
                    overflow: TextOverflow.ellipsis),
              ),
              // Context menu button
              PopupMenuButton<String>(
                padding: EdgeInsets.zero,
                iconSize: 14,
                icon: Icon(Icons.more_horiz_rounded, size: 14, color: AppTheme.textHin(context)),
                color: AppTheme.menuBg(context),
                onSelected: (action) {
                  if (action == 'rename') {
                    _renameNoteFolder(state, f);
                  } else if (action == 'delete') {
                    state.deleteNoteFolder(f.id);
                  } else if (action == 'newSub') {
                    _createNoteFolder(state, parentId: f.id);
                  }
                },
                itemBuilder: (_) => [
                  PopupMenuItem(value: 'newSub', height: 30,
                      child: Text('New Subfolder', style: TextStyle(fontSize: 12, color: AppTheme.notesAccent(context)))),
                  PopupMenuItem(value: 'rename', height: 30,
                      child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
                  PopupMenuItem(value: 'delete', height: 30,
                      child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
                ],
              ),
            ]),
            selected: isSelected,
            selectedTileColor: AppTheme.notesAccent(context).withAlpha(15),
            onTap: () => _navigateToFolder(f.id),
          ),
        ),
      ));
      if (isExpanded) {
        widgets.addAll(_buildFolderTreeEntries(state, f.id, depth + 1));
      }
    }
    return widgets;
  }

  Widget _buildMainContent(AppState state, List<Note> notes) {
    final subfolders = state.getNoteSubfolders(_currentFolderId);
    final hasContent = subfolders.isNotEmpty || notes.isNotEmpty;

    if (!hasContent) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.folder_open_rounded, size: 48, color: AppTheme.notesAccent(context).withAlpha(80)),
        const SizedBox(height: 12),
        Text('Empty folder', style: TextStyle(color: AppTheme.textSec(context), fontSize: 16)),
        const SizedBox(height: 4),
        Text('Add a folder or note to get started',
            style: TextStyle(color: AppTheme.textHin(context), fontSize: 13)),
      ]));
    }

    // Count non-reorderable items before the note cards
    final entryStartIndex = (_currentFolderId != null ? 1 : 0) + subfolders.length + (subfolders.isNotEmpty && notes.isNotEmpty ? 1 : 0);

    // In select mode: show checkable list with batch actions
    if (_isSelecting) {
      final children = <Widget>[
        if (_currentFolderId != null)
          ListTile(key: const ValueKey('back'), leading: Icon(Icons.subdirectory_arrow_left_rounded, size: 20, color: AppTheme.textSec(context)),
            title: Text('.. (back)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            dense: true, onTap: _navigateUp),
        for (final f in subfolders)
          ListTile(key: ValueKey('folder_${f.id}'), leading: Icon(Icons.folder_rounded, size: 22, color: AppTheme.notesAccent(context).withAlpha(200)),
            title: Text(f.name, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
            dense: true, onTap: () => _navigateToFolder(f.id)),
        if (subfolders.isNotEmpty && notes.isNotEmpty)
          Padding(key: const ValueKey('divider'), padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Divider(color: AppTheme.border(context), height: 1)),
        for (int i = 0; i < notes.length; i++)
          _SelectableNoteTile(
            key: _itemKeys.putIfAbsent(notes[i].id, () => GlobalKey()),
            note: notes[i], isSelected: _selectedIds.contains(notes[i].id),
            onTap: () => setState(() => _selectedNoteId = notes[i].id),
            onToggle: () {
              setState(() {
                if (_selectedIds.contains(notes[i].id)) { _selectedIds.remove(notes[i].id); }
                else { _selectedIds.add(notes[i].id); }
              });
            }),
      ];
      return Column(children: [
        if (_selectedIds.isNotEmpty)
          Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: AppTheme.notesAccent(context).withAlpha(30),
                border: Border(bottom: BorderSide(color: AppTheme.notesAccent(context).withAlpha(80)))),
            child: Row(children: [
              GestureDetector(onTap: () => setState(() => _selectedIds.clear()),
                child: Icon(Icons.close_rounded, size: 18, color: AppTheme.textSec(context))),
              const SizedBox(width: 8),
              Text('${_selectedIds.length} selected', style: TextStyle(fontSize: 12, color: AppTheme.notesAccent(context), fontWeight: FontWeight.w600)),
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
                  Positioned.fromRect(rect: _marqueeRect!, child: Container(decoration: BoxDecoration(color: AppTheme.notesAccent(context).withAlpha(50), border: Border.all(color: AppTheme.notesAccent(context), width: 1.0)))),
              ],
            ),
          ),
        ),
      ]);
    }

    return ReorderableListView(
      padding: const EdgeInsets.all(8),
      onReorderItem: (oldIndex, newIndex) {
        final entryOld = (oldIndex - entryStartIndex).clamp(0, notes.length - 1);
        final entryNew = (newIndex - entryStartIndex).clamp(0, notes.length - 1);
        final item = notes.removeAt(entryOld);
        notes.insert(entryNew, item);
        // Persist the reorder by updating modification times
        for (int i = 0; i < notes.length; i++) {
          state.updateNote(Note(
            id: notes[i].id, createdAt: notes[i].createdAt, modifiedAt: DateTime.now().add(Duration(seconds: notes.length - i)),
            title: notes[i].title, noteType: notes[i].noteType, content: notes[i].content,
            parentNoteId: notes[i].parentNoteId, folderId: notes[i].folderId, connections: notes[i].connections,
            filePath: notes[i].filePath, filePathSource: notes[i].filePathSource,
            isPinned: notes[i].isPinned, symbol: notes[i].symbol, colorValue: notes[i].colorValue,
          ));
        }
        // Switch to Recent sort so manual ordering is preserved
        _sortMode = NoteSortMode.recent;
        setState(() {});
      },
      buildDefaultDragHandles: false,
      children: [
        // ".." back item
        if (_currentFolderId != null)
          ListTile(
            key: const ValueKey('back'),
            leading: Icon(Icons.subdirectory_arrow_left_rounded, size: 20, color: AppTheme.textSec(context)),
            title: Text('.. (back)', style: AppFonts.headingStyle(fontSize: 14,
                fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            dense: true,
            onTap: _navigateUp,
          ),
        // Subfolders
        for (final f in subfolders)
          GestureDetector(
            key: ValueKey('folder_${f.id}'),
            onSecondaryTapUp: (d) => _showFolderContextMenu(f, state, d.globalPosition),
            child: ListTile(
              leading: Icon(Icons.folder_rounded, size: 22, color: AppTheme.notesAccent(context).withAlpha(200)),
              title: Text(f.name, style: AppFonts.headingStyle(fontSize: 14,
                  fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
              subtitle: Text('${state.getNotesForFolder(f.id).length} notes',
                  style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
              trailing: Icon(Icons.chevron_right_rounded, size: 18, color: AppTheme.textHin(context)),
              dense: true,
              onTap: () => _navigateToFolder(f.id),
            ),
          ),
        // Separator between folders and notes
        if (subfolders.isNotEmpty && notes.isNotEmpty)
          Padding(
            key: const ValueKey('divider'),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Divider(color: AppTheme.border(context), height: 1),
          ),
        // Notes with drag handle
        for (int i = 0; i < notes.length; i++)
          ReorderableDragStartListener(
            key: ValueKey('note_${notes[i].id}'),
            index: entryStartIndex + i,
            child: LongPressDraggable<Note>(
              data: notes[i],
              delay: const Duration(milliseconds: 300),
              feedback: Material(color: Colors.transparent, child: Opacity(opacity: 0.8, child: SizedBox(width: 300, child: _NoteCard(note: notes[i], onTap: () {})))),
              childWhenDragging: Opacity(opacity: 0.3, child: _NoteCard(note: notes[i], onTap: () {})),
              child: _NoteCard(note: notes[i], onTap: () => setState(() => _selectedNoteId = notes[i].id)),
            ),
          ),
      ],
    );
  }

  void _showFolderContextMenu(NoteFolder folder, AppState state, Offset position) {
    showMenu<String>(
      context: context,
      position: RelativeRect.fromLTRB(position.dx, position.dy, position.dx, position.dy),
      color: AppTheme.menuBg(context),
      items: [
        PopupMenuItem(value: 'newSub', height: 32,
            child: Text('New Subfolder', style: TextStyle(fontSize: 12, color: AppTheme.notesAccent(context)))),
        PopupMenuItem(value: 'rename', height: 32,
            child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
        PopupMenuItem(value: 'delete', height: 32,
            child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
      ],
    ).then((action) {
      if (action == 'rename') {
        _renameNoteFolder(state, folder);
      } else if (action == 'delete') {
        state.deleteNoteFolder(folder.id);
      } else if (action == 'newSub') {
        _createNoteFolder(state, parentId: folder.id);
      }
    });
  }

  void _createNoteFolder(AppState state, {String? parentId}) {
    final nameCtrl = TextEditingController();
    String? selectedParentId = parentId;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final activeFolders = state.noteFolders.where((f) => f.deletedAt == null).toList();
          return AlertDialog(
            title: Text('New Note Folder', style: TextStyle(color: AppTheme.notesAccent(context))),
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
                  state.addNoteFolder(NoteFolder(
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

  void _renameNoteFolder(AppState state, NoteFolder folder) {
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
              final updated = NoteFolder(
                id: folder.id, createdAt: folder.createdAt, modifiedAt: DateTime.now(),
                name: ctrl.text.trim(),
              );
              state.updateNoteFolder(updated);
              Navigator.pop(ctx);
            }
          }, child: const Text('Save')),
        ],
      ),
    );
  }

  Widget _sortButton(String label, NoteSortMode mode) {
    final isActive = _sortMode == mode;
    return GestureDetector(
      onTap: () => setState(() => _sortMode = mode),
      child: Container(
        margin: const EdgeInsets.only(left: 2),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
        decoration: BoxDecoration(
            color: isActive ? AppTheme.surface(context) : Colors.transparent,
            borderRadius: BorderRadius.circular(4)),
        child: Text(label, style: AppFonts.bodyStyle(fontSize: 13,
            color: isActive ? AppTheme.notesAccent(context) : AppTheme.textSec(context))),
      ),
    );
  }

  void _sortNotes(List<Note> notes) {
    switch (_sortMode) {
      case NoteSortMode.nameAsc: notes.sort((a, b) => a.title.compareTo(b.title));
      case NoteSortMode.nameDesc: notes.sort((a, b) => b.title.compareTo(a.title));
      case NoteSortMode.recent: notes.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
    }
  }
  void _toggleSelectMode() {
    setState(() {
      _isSelecting = !_isSelecting;
      if (!_isSelecting) _selectedIds.clear();
    });
  }

  void _batchDelete(AppState state) {
    for (final id in _selectedIds.toList()) {
      state.deleteNote(id);
    }
    setState(() { _selectedIds.clear(); _isSelecting = false; });
  }

  void _updateNoteFolderId(AppState state, Note note, String? newFolderId) {
    if (note.folderId == newFolderId) return;
    state.updateNote(Note(
      id: note.id, createdAt: note.createdAt, modifiedAt: DateTime.now(),
      title: note.title, noteType: note.noteType, content: note.content,
      parentNoteId: note.parentNoteId, folderId: newFolderId, connections: note.connections,
      filePath: note.filePath, filePathSource: note.filePathSource,
      isPinned: note.isPinned, symbol: note.symbol, colorValue: note.colorValue,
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
}

// --- Selectable Note Tile (for batch selection) ---
class _SelectableNoteTile extends StatelessWidget {
  final Note note;
  final bool isSelected;
  final VoidCallback onTap;
  final VoidCallback onToggle;

  const _SelectableNoteTile({super.key, required this.note, required this.isSelected, required this.onTap, required this.onToggle});

  @override
  Widget build(BuildContext context) {
    final content = _extractTextContent(note.content);
    final preview = content.isEmpty ? 'Empty note' : content.length > 80 ? '${content.substring(0, 80)}...' : content;
    return GestureDetector(
      onTap: onToggle,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: isSelected ? AppTheme.notesAccent(context).withAlpha(20) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: isSelected ? AppTheme.notesAccent(context) : AppTheme.border(context), width: 0.5),
        ),
        child: Row(children: [
          Container(width: 24, height: 24,
            decoration: BoxDecoration(shape: BoxShape.circle,
              border: Border.all(color: isSelected ? AppTheme.notesAccent(context) : AppTheme.textHin(context), width: 2),
              color: isSelected ? AppTheme.notesAccent(context) : Colors.transparent),
            child: isSelected ? const Icon(Icons.check_rounded, size: 14, color: Colors.white) : null),
          const SizedBox(width: 12),
          Container(width: 36, height: 36,
            decoration: BoxDecoration(
              color: note.colorValue != null ? Color(note.colorValue!).withAlpha(40) : AppTheme.notesAccent(context).withAlpha(40),
              borderRadius: BorderRadius.circular(18)),
            child: Center(child: note.symbol != null
              ? Icon(iconForSymbol(note.symbol!), size: 18, color: note.colorValue != null ? Color(note.colorValue!) : AppTheme.notesAccent(context))
              : Icon(Icons.sticky_note_2_outlined, size: 18, color: AppTheme.notesAccent(context)))),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(note.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 14, color: AppTheme.textPri(context)))),
              GestureDetector(
                onTap: () => context.read<AppState>().toggleNotePin(note.id),
                child: Icon(
                  note.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
                  size: 16,
                  color: note.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context),
                ),
              ),
              if (note.folderId != null) ...[
                const SizedBox(width: 6),
                Consumer<AppState>(builder: (ctx, st, _) {
                  final folder = st.getNoteFolder(note.folderId!);
                  if (folder == null) return const SizedBox.shrink();
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppTheme.notesAccent(context).withAlpha(30),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(folder.name, style: TextStyle(fontSize: 10, color: AppTheme.notesAccent(context))),
                  );
                }),
              ],
            ]),
            const SizedBox(height: 2),
            Text(preview, maxLines: 1, overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12, color: AppTheme.textSec(context))),
          ])),
          GestureDetector(onTap: onTap, child: Icon(Icons.chevron_right_rounded, color: AppTheme.textHin(context), size: 20)),
        ]),
      ),
    );
  }
}

// --- Note Card with right-click context menu and drawing preview ---
class _NoteCard extends StatelessWidget {
  final Note note;
  final VoidCallback onTap;
  const _NoteCard({required this.note, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final preview = _getPreview();
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      child: InkWell(
        onTap: onTap,
        onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
        borderRadius: BorderRadius.circular(8),
        child: Padding(padding: const EdgeInsets.all(12), child: Row(children: [
          SizedBox(width: 42, height: 42, child: note.symbol != null
            ? Container(
                decoration: BoxDecoration(
                  color: note.colorValue != null ? Color(note.colorValue!).withAlpha(40) : AppTheme.notesAccent(context).withAlpha(40),
                  borderRadius: BorderRadius.circular(8)),
                child: Center(child: Icon(iconForSymbol(note.symbol!), size: 22, color: note.colorValue != null ? Color(note.colorValue!) : AppTheme.notesAccent(context))))
            : _buildThumbnail(context)),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(note.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 16, color: AppTheme.textPri(context)))),
              GestureDetector(
                onTap: () => context.read<AppState>().toggleNotePin(note.id),
                child: Icon(
                  note.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
                  size: 16,
                  color: note.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context),
                ),
              ),
              if (note.folderId != null) ...[
                const SizedBox(width: 6),
                Consumer<AppState>(builder: (ctx, st, _) {
                  final folder = st.getNoteFolder(note.folderId!);
                  if (folder == null) return const SizedBox.shrink();
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppTheme.notesAccent(context).withAlpha(30),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(folder.name, style: TextStyle(fontSize: 10, color: AppTheme.notesAccent(context))),
                  );
                }),
              ],
            ]),
            const SizedBox(height: 2),
            Text(preview, maxLines: 2, overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 14, color: AppTheme.textSec(context))),
            if (note.connections.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 4),
                  child: ConnectionChips(connections: note.connections, source: note)),
          ])),
          Icon(Icons.chevron_right_rounded, color: AppTheme.textHin(context), size: 22),
        ])),
      ),
    );
  }

  Widget _buildThumbnail(BuildContext context) {
    final drawingData = _extractDrawingContent(note.content);
    if (drawingData.isNotEmpty) {
      final elements = _parseElementsForPreview(drawingData);
      if (elements.isNotEmpty) {
        return ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: CustomPaint(
            size: const Size(42, 42),
            painter: _ThumbnailPainter(elements: elements, bgColor: AppTheme.notesColor.withAlpha(30)),
          ),
        );
      }
    }
    return Container(
      decoration: BoxDecoration(
        color: AppTheme.notesColor.withAlpha(30),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Icon(Icons.sticky_note_2_outlined, size: 22, color: AppTheme.notesAccent(context)),
    );
  }

  String _getPreview() {
    if (note.content.isEmpty) return 'Empty note';
    final textContent = _extractTextContent(note.content);
    if (textContent.trim().isNotEmpty) {
      return textContent.length > 100 ? '${textContent.substring(0, 100)}...' : textContent;
    }
    final drawingContent = _extractDrawingContent(note.content);
    if (drawingContent.trim().isNotEmpty) return 'Drawing note';
    return note.content.length > 100 ? '${note.content.substring(0, 100)}...' : note.content;
  }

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
            const Icon(Icons.edit_rounded, size: 15, color: AppTheme.notesColorLight),
            const SizedBox(width: 10),
            Text('Edit', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
        ),
        PopupMenuItem<String>(
          value: 'folder',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            const Icon(Icons.folder_rounded, size: 15, color: AppTheme.notesColorLight),
            const SizedBox(width: 10),
            Text('Move to Folder', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.notesColorLight)),
          ]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            _showFolderPicker(context, state);
          }),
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
            showConnectionPicker(context, note);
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
          onTap: () => state.deleteNote(note.id),
        ),
      ],
    );
  }

  void _showFolderPicker(BuildContext context, AppState state) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Move to Folder', style: AppFonts.headingStyle(fontSize: 16,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          Flexible(
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                ListTile(
                  leading: Icon(Icons.folder_open_rounded, color: AppTheme.notesAccent(context)),
                  title: Text('No Folder', style: TextStyle(fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
                  trailing: note.folderId == null ? Icon(Icons.check_rounded, color: AppTheme.notesAccent(context)) : null,
                  onTap: () {
                    final updated = Note(
                      id: note.id, createdAt: note.createdAt, modifiedAt: DateTime.now(),
                      title: note.title, noteType: note.noteType, content: note.content,
                      parentNoteId: note.parentNoteId, folderId: null, connections: note.connections,
                      filePath: note.filePath, filePathSource: note.filePathSource,
                      isPinned: note.isPinned, symbol: note.symbol, colorValue: note.colorValue,
                    );
                    state.updateNote(updated);
                    Navigator.pop(ctx);
                  },
                ),
                ..._buildNoteFolderTreeForPicker(state, null, 0, ctx, context),
                const Divider(),
                ListTile(
                  leading: Icon(Icons.create_new_folder_rounded, color: AppTheme.notesAccent(context)),
                  title: Text('New Folder', style: TextStyle(color: AppTheme.notesAccent(context))),
                  onTap: () {
                    Navigator.pop(ctx);
                    final nameCtrl = TextEditingController();
                    showDialog(
                      context: context,
                      builder: (dCtx) => AlertDialog(
                        title: Text('New Note Folder', style: TextStyle(color: AppTheme.notesAccent(context))),
                        content: TextField(controller: nameCtrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
                        actions: [
                          TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Cancel')),
                          TextButton(onPressed: () {
                            if (nameCtrl.text.trim().isNotEmpty) {
                              final newFolder = NoteFolder(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), name: nameCtrl.text.trim());
                              state.addNoteFolder(newFolder);
                              final updated = Note(
                                id: note.id, createdAt: note.createdAt, modifiedAt: DateTime.now(),
                                title: note.title, noteType: note.noteType, content: note.content,
                                parentNoteId: note.parentNoteId, folderId: newFolder.id, connections: note.connections,
                                filePath: note.filePath, filePathSource: note.filePathSource,
                              );
                              state.updateNote(updated);
                              Navigator.pop(dCtx);
                            }
                          }, child: const Text('Create & Assign')),
                        ],
                      ),
                    );
                  },
                ),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _buildNoteFolderTreeForPicker(AppState state, String? parentId, int depth, BuildContext sheetCtx, BuildContext widgetCtx) {
    final subfolders = state.getNoteSubfolders(parentId);
    final widgets = <Widget>[];
    for (final f in subfolders) {
      widgets.add(ListTile(
        contentPadding: EdgeInsets.only(left: 16.0 + depth * 20.0),
        leading: Icon(Icons.folder_outlined, size: 20, color: AppTheme.notesAccent(widgetCtx).withAlpha(180)),
        title: Text(f.name, style: TextStyle(fontWeight: FontWeight.w600, color: AppTheme.textPri(widgetCtx))),
        trailing: note.folderId == f.id ? Icon(Icons.check_rounded, color: AppTheme.notesAccent(widgetCtx)) : null,
        onTap: () {
          final updated = Note(
            id: note.id, createdAt: note.createdAt, modifiedAt: DateTime.now(),
            title: note.title, noteType: note.noteType, content: note.content,
            parentNoteId: note.parentNoteId, folderId: f.id, connections: note.connections,
            filePath: note.filePath, filePathSource: note.filePathSource,
            isPinned: note.isPinned, symbol: note.symbol, colorValue: note.colorValue,
          );
          state.updateNote(updated);
          Navigator.pop(sheetCtx);
        },
      ));
      widgets.addAll(_buildNoteFolderTreeForPicker(state, f.id, depth + 1, sheetCtx, widgetCtx));
    }
    return widgets;
  }
}

// --- Note Editor View ---
class _NoteEditorView extends StatefulWidget {
  final Note note;
  final VoidCallback onBack;
  const _NoteEditorView({required this.note, required this.onBack});
  @override
  State<_NoteEditorView> createState() => _NoteEditorViewState();
}

enum DrawTool { pen, marker, eraser, rect, circle, line, text, select }

class _NoteEditorViewState extends State<_NoteEditorView> {
  late TextEditingController _textCtrl;
  bool _isDrawingMode = false;
  bool _showPreview = true; // live preview on by default

  // Drawing state
  List<DrawElement> _elements = [];
  DrawElement? _currentElement;
  DrawTool _currentTool = DrawTool.pen;
  double _penThickness = 2.5;
  Color _penColor = Colors.white;
  double _zoomLevel = 1.0;

  // Canvas panning
  Offset _canvasOffset = Offset.zero;
  Offset? _panStart;

  // Selection state
  DrawElement? _selectedElement;
  List<DrawElement> _selectedElements = [];
  Offset? _selectionStart;
  bool _isDragging = false;
  int _resizeHandle = -1;

  // Text tool
  Offset? _textPos;

  // Rect select
  Rect? _selectionRect;

  // Undo/redo
  final List<List<DrawElement>> _undoStack = [];
  final List<List<DrawElement>> _redoStack = [];

  // Clipboard
  DrawElement? _clipboard;

  @override
  void initState() {
    super.initState();
    _textCtrl = TextEditingController(text: _extractTextContent(widget.note.content));
    _loadDrawing();
  }

  @override
  void dispose() {
    _textCtrl.dispose();
    super.dispose();
  }

  void _pushUndo() {
    _undoStack.add(List<DrawElement>.from(_elements.map((e) => e.clone())));
    if (_undoStack.length > 50) _undoStack.removeAt(0);
    _redoStack.clear();
  }

  void _undo() {
    if (_undoStack.isEmpty) return;
    _redoStack.add(List<DrawElement>.from(_elements.map((e) => e.clone())));
    _elements = _undoStack.removeLast();
    _selectedElement = null;
    _selectedElements = [];
    setState(() {});
    _saveCombined();
  }

  void _redo() {
    if (_redoStack.isEmpty) return;
    _undoStack.add(List<DrawElement>.from(_elements.map((e) => e.clone())));
    _elements = _redoStack.removeLast();
    _selectedElement = null;
    _selectedElements = [];
    setState(() {});
    _saveCombined();
  }

  void _copy() {
    if (_selectedElement != null) _clipboard = _selectedElement!.clone();
  }

  void _selectAll() {
    setState(() {
      _selectedElements = List<DrawElement>.from(_elements);
      _selectedElement = _selectedElements.isNotEmpty ? _selectedElements.first : null;
    });
  }

  void _paste() {
    if (_clipboard != null) {
      _pushUndo();
      final pasted = _clipboard!.clone();
      pasted.topLeft = pasted.topLeft + const Offset(30, 30);
      _elements.add(pasted);
      _selectedElement = pasted;
      setState(() {});
      _saveCombined();
    }
  }

  void _deleteSelected() {
    if (_selectedElements.isNotEmpty) {
      _pushUndo();
      _elements.removeWhere((e) => _selectedElements.contains(e));
      _selectedElement = null;
      _selectedElements = [];
      setState(() {});
      _saveCombined();
    }
  }

  void _loadDrawing() {
    final drawingData = _extractDrawingContent(widget.note.content);
    if (drawingData.isEmpty) return;
    try {
      _elements = [];
      final lines = drawingData.split('\n');
      for (final line in lines) {
        if (line.isEmpty) continue;
        final element = DrawElement.fromString(line);
        if (element != null) _elements.add(element);
      }
    } catch (_) {}
  }

  void _saveCombined() {
    final buffer = StringBuffer();
    buffer.writeln('[yuga-text]');
    buffer.writeln(_textCtrl.text);
    buffer.writeln('[/yuga-text]');
    buffer.writeln('[yuga-drawing]');
    for (final e in _elements) {
      buffer.writeln(e.toString());
    }
    buffer.writeln('[/yuga-drawing]');
    final state = context.read<AppState>();
    final updated = Note(
      id: widget.note.id, createdAt: widget.note.createdAt, modifiedAt: DateTime.now(),
      title: widget.note.title, noteType: NoteType.markdown, content: buffer.toString(),
      parentNoteId: widget.note.parentNoteId, folderId: widget.note.folderId, connections: widget.note.connections,
      isPinned: widget.note.isPinned, symbol: widget.note.symbol, colorValue: widget.note.colorValue,
    );
    state.updateNote(updated);
  }

  void _saveNoteToFile() async {
    try {
      String? path = await FilePicker.platform.saveFile(
        dialogTitle: 'Save Note', fileName: '${widget.note.title}.md',
        type: FileType.custom, allowedExtensions: ['md', 'txt', 'markdown'],
      );
      if (path != null) {
        final textContent = _extractTextContent(widget.note.content);
        File(path).writeAsStringSync(textContent);
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Saved to $path'), backgroundColor: AppTheme.notesColor),
        );
        final state = context.read<AppState>();
        final updated = Note(
          id: widget.note.id, createdAt: widget.note.createdAt, modifiedAt: DateTime.now(),
          title: widget.note.title, noteType: widget.note.noteType, content: widget.note.content,
          parentNoteId: widget.note.parentNoteId, folderId: widget.note.folderId, connections: widget.note.connections, filePath: path,
          isPinned: widget.note.isPinned, symbol: widget.note.symbol, colorValue: widget.note.colorValue,
        );
        state.updateNote(updated);
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.keyS, control: true): _saveCombined,
        const SingleActivator(LogicalKeyboardKey.escape): widget.onBack,
      },
      child: Focus(autofocus: false, child: Column(children: [
      // Main toolbar
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(color: AppTheme.menuBg(context),
            border: Border(bottom: BorderSide(color: AppTheme.border(context)))),
        child: Row(children: [
          GestureDetector(onTap: widget.onBack,
            child: Icon(Icons.arrow_back_rounded, color: AppTheme.textPri(context), size: 24)),
          const SizedBox(width: 8),
          Expanded(child: Text(widget.note.title,
              style: AppFonts.headingStyle(fontWeight: FontWeight.w700, fontSize: 18,
                  color: AppTheme.textPri(context)))),
          _toolBtn(icon: _isDrawingMode ? Icons.edit_rounded : Icons.brush_rounded,
              tooltip: _isDrawingMode ? 'Text' : 'Draw', onTap: () => setState(() {
                _isDrawingMode = !_isDrawingMode;
                _selectedElement = null;
                _canvasOffset = Offset.zero;
              })),
          if (!_isDrawingMode)
            _toolBtn(icon: _showPreview ? Icons.edit_rounded : Icons.visibility_rounded,
                tooltip: _showPreview ? 'Edit Raw' : 'Preview',
                onTap: () => setState(() => _showPreview = !_showPreview)),
          if (!_isDrawingMode)
            _toolBtn(icon: Icons.folder_rounded, tooltip: 'Move to Folder',
                onTap: () => _showEditorFolderPicker()),
          if (!_isDrawingMode)
            _toolBtn(icon: Icons.link_rounded, tooltip: 'Connect',
                onTap: () => showConnectionPicker(context, widget.note)),
          _toolBtn(icon: Icons.save_rounded, tooltip: 'Save', onTap: _saveCombined),
          _toolBtn(icon: Icons.file_download_rounded, tooltip: 'Save to file', onTap: _saveNoteToFile),
          _toolBtn(icon: widget.note.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
              tooltip: widget.note.isPinned ? 'Unpin' : 'Pin',
              onTap: () => context.read<AppState>().toggleNotePin(widget.note.id),
              color: widget.note.isPinned ? AppTheme.calendarColor : null),
          _toolBtn(icon: Icons.delete_outline_rounded, tooltip: 'Delete',
              onTap: () => _deleteNote(), color: AppTheme.tasksColor),
        ]),
      ),
      // Drawing toolbar
      if (_isDrawingMode) _buildDrawingToolbar(),
      // Content
      Expanded(
        child: _isDrawingMode ? _buildDrawingCanvas() : _buildTextEditor(),
      ),
    ])));
  }

  Widget _buildTextEditor() {
    if (_showPreview) {
      // Live preview with rendered markdown in scrollable view
      return SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: SizedBox(
          width: double.infinity,
          child: MarkdownBody(
            data: _textCtrl.text,
            styleSheet: MarkdownStyleSheet(
              p: AppFonts.bodyStyle(fontSize: 17, color: AppTheme.textPri(context)),
              h1: AppFonts.headingStyle(fontSize: 26, fontWeight: FontWeight.w700, color: AppTheme.textPri(context)),
              h2: AppFonts.headingStyle(fontSize: 22, fontWeight: FontWeight.w600, color: AppTheme.textPri(context)),
              h3: AppFonts.headingStyle(fontSize: 19, fontWeight: FontWeight.w600, color: AppTheme.textPri(context)),
              code: TextStyle(fontFamily: 'monospace', fontSize: 15, color: AppTheme.notesAccent(context), backgroundColor: AppTheme.surface(context)),
              codeblockDecoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(8)),
              blockquoteDecoration: BoxDecoration(border: Border(left: BorderSide(color: AppTheme.notesAccent(context), width: 3))),
              checkbox: TextStyle(color: AppTheme.notesAccent(context), fontSize: 17),
            ),
          ),
        ),
      );
    }
    // Raw edit mode: text field with markdown toolbar
    return Column(children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(color: AppTheme.surface(context),
            border: Border(bottom: BorderSide(color: AppTheme.border(context)))),
        child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
          _mdBtn(Icons.format_bold_rounded, '**', '**'),
          _mdBtn(Icons.format_italic_rounded, '*', '*'),
          _mdBtn(Icons.format_strikethrough_rounded, '~~', '~~'),
          const SizedBox(width: 8),
          _mdBtn(Icons.title_rounded, '# ', ''),
          _mdBtn(Icons.subtitles_rounded, '## ', ''),
          _mdBtn(Icons.format_size_rounded, '### ', ''),
          const SizedBox(width: 8),
          _mdBtn(Icons.check_box_outline_blank_rounded, '- [ ] ', ''),
          _mdBtn(Icons.format_list_bulleted_rounded, '- ', ''),
          _mdBtn(Icons.format_list_numbered_rounded, '1. ', ''),
          const SizedBox(width: 8),
          _mdBtn(Icons.format_quote_rounded, '> ', ''),
          _mdBtn(Icons.code_rounded, '```\n', '\n```'),
          _mdBtn(Icons.horizontal_rule_rounded, '\n---\n', ''),
        ])),
      ),
      Expanded(
        child: TextField(
          controller: _textCtrl,
          maxLines: null, expands: true,
          textAlign: TextAlign.start,
          textAlignVertical: TextAlignVertical.top,
          style: AppFonts.bodyStyle(fontSize: 17, color: AppTheme.textPri(context), height: 1.5),
          decoration: InputDecoration(
            border: InputBorder.none,
            contentPadding: const EdgeInsets.only(top: 16, left: 20, right: 20, bottom: 16),
            hintText: 'Write in Markdown...',
            hintStyle: TextStyle(color: AppTheme.textHin(context)),
          ),
          onChanged: (_) => _saveCombined(),
        ),
      ),
    ]);
  }

  Widget _mdBtn(IconData icon, String prefix, String suffix) {
    return GestureDetector(
      onTap: () => _insertMarkdown(prefix, suffix),
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 2),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(4),
            border: Border.all(color: AppTheme.border(context), width: 0.3)),
        child: Icon(icon, size: 17, color: AppTheme.textSec(context)),
      ),
    );
  }

  void _insertMarkdown(String prefix, String suffix) {
    final text = _textCtrl.text;
    final selection = _textCtrl.selection;
    if (selection.isValid && selection.start != selection.end) {
      final selected = text.substring(selection.start, selection.end);
      final newText = text.replaceRange(selection.start, selection.end, '$prefix$selected$suffix');
      _textCtrl.text = newText;
      _textCtrl.selection = TextSelection.collapsed(offset: selection.start + prefix.length + selected.length);
    } else {
      final pos = selection.baseOffset;
      final newText = '${text.substring(0, pos)}$prefix$suffix${text.substring(pos)}';
      _textCtrl.text = newText;
      _textCtrl.selection = TextSelection.collapsed(offset: pos + prefix.length);
    }
    _saveCombined();
  }

  // --- Drawing Toolbar ---
  Widget _buildDrawingToolbar() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: AppTheme.surface(context),
          border: Border(bottom: BorderSide(color: AppTheme.border(context)))),
      child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
        _drawToolBtn(DrawTool.select, Icons.near_me_rounded, 'Select'),
        _drawToolBtn(DrawTool.pen, Icons.edit_rounded, 'Pen'),
        _drawToolBtn(DrawTool.marker, Icons.format_color_text_rounded, 'Marker'),
        _drawToolBtn(DrawTool.eraser, Icons.auto_fix_high_rounded, 'Eraser'),
        _drawToolBtn(DrawTool.rect, Icons.rectangle_outlined, 'Rect'),
        _drawToolBtn(DrawTool.circle, Icons.circle_outlined, 'Circle'),
        _drawToolBtn(DrawTool.line, Icons.show_chart_rounded, 'Line'),
        _drawToolBtn(DrawTool.text, Icons.text_fields_rounded, 'Text'),
        const SizedBox(width: 8),
        GestureDetector(
          onTap: () => _showThicknessPicker(),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
            decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(4),
                border: Border.all(color: AppTheme.border(context), width: 0.3)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.circle_rounded, size: _penThickness * 3.5, color: AppTheme.textPri(context)),
              const SizedBox(width: 4),
              Text('Size', style: AppFonts.bodyStyle(fontSize: 11, color: AppTheme.textSec(context))),
            ]),
          ),
        ),
        const SizedBox(width: 6),
        GestureDetector(
          onTap: _showColorPicker,
          child: Container(
            width: 26, height: 26,
            decoration: BoxDecoration(color: _penColor, shape: BoxShape.circle,
                border: Border.all(color: AppTheme.border(context), width: 0.5)),
          ),
        ),
        const SizedBox(width: 6),
        _drawActionBtn(Icons.undo_rounded, 'Undo', _undo),
        _drawActionBtn(Icons.redo_rounded, 'Redo', _redo),
        _drawActionBtn(Icons.copy_rounded, 'Copy', _copy),
        _drawActionBtn(Icons.paste_rounded, 'Paste', _paste),
        _drawActionBtn(Icons.delete_outline_rounded, 'Del', _deleteSelected),
        _drawActionBtn(Icons.select_all_rounded, 'Select All', _selectAll),
        const SizedBox(width: 8),
        _drawActionBtn(Icons.link_rounded, 'Connect', () => showConnectionPicker(context, widget.note)),
        const SizedBox(width: 6),
        GestureDetector(
          onTap: () {
            _pushUndo();
            setState(() { _elements.clear(); _selectedElement = null; _selectedElements = []; _canvasOffset = Offset.zero; });
            _saveCombined();
          },
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(4),
                border: Border.all(color: AppTheme.border(context), width: 0.3)),
            child: Icon(Icons.delete_sweep_rounded, size: 16, color: AppTheme.textSec(context)),
          ),
        ),
      ])),
    );
  }

  Widget _drawToolBtn(DrawTool tool, IconData icon, String label) {
    final isActive = _currentTool == tool;
    return GestureDetector(
      onTap: () => setState(() { _currentTool = tool; _selectedElement = null; }),
      child: Container(
        margin: const EdgeInsets.only(right: 4),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        decoration: BoxDecoration(
          color: isActive ? AppTheme.notesAccent(context).withAlpha(40) : AppTheme.menuBg(context),
          borderRadius: BorderRadius.circular(4),
          border: Border.all(color: isActive ? AppTheme.notesColor : AppTheme.border(context), width: 0.3),
        ),
        child: AppTheme.maybeTooltip(context, label, Icon(icon, size: 16,
            color: isActive ? AppTheme.notesAccent(context) : AppTheme.textSec(context))),
      ),
    );
  }

  Widget _drawActionBtn(IconData icon, String tooltip, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 4), padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(4),
            border: Border.all(color: AppTheme.border(context), width: 0.3)),
        child: AppTheme.maybeTooltip(context, tooltip, Icon(icon, size: 16, color: AppTheme.textSec(context))),
      ),
    );
  }

  // --- Drawing Canvas ---
  Widget _buildDrawingCanvas() {
    return Stack(children: [
      Positioned.fill(
        child: Listener(
          onPointerSignal: (event) {
            if (event is PointerScrollEvent) {
              if (HardwareKeyboard.instance.isControlPressed) {
                // Ctrl+scroll: zoom centered on mouse position
                final mousePos = event.localPosition;
                final oldZoom = _zoomLevel;
                final newZoom = (_zoomLevel - event.scrollDelta.dy / 200).clamp(0.25, 4.0);
                if (oldZoom != newZoom) {
                  setState(() {
                    final factor = newZoom / oldZoom;
                    _canvasOffset = mousePos - (mousePos - _canvasOffset) * factor;
                    _zoomLevel = newZoom;
                  });
                }
              } else {
                // Middle mouse scroll handles pan
                setState(() {
                  _canvasOffset = _canvasOffset - event.scrollDelta;
                });
              }
            }
          },
          onPointerDown: (event) {
            if (event.buttons == kMiddleMouseButton) {
              _panStart = event.localPosition;
            }
          },
          onPointerMove: (event) {
            if (_panStart != null && event.buttons == kMiddleMouseButton) {
              final delta = event.localPosition - _panStart!;
              setState(() { _canvasOffset += delta; _panStart = event.localPosition; });
            }
          },
          onPointerUp: (event) { _panStart = null; },
          child: GestureDetector(
            onPanStart: _onDrawStart,
            onPanUpdate: _onDrawUpdate,
            onPanEnd: _onDrawEnd,
            child: CustomPaint(
              painter: _DrawingPainter(
                elements: _elements,
                currentElement: _currentElement,
                selectedElement: _selectedElement,
                selectedElements: _selectedElements,
                selectionRect: _selectionRect,
                canvasOffset: _canvasOffset,
                backgroundColor: AppTheme.contentBg(context),
                zoomLevel: _zoomLevel,
              ),
              size: Size.infinite,
            ),
          ),
        ),
      ),
      // Zoom controls - left bottom corner, compact
      Positioned(
        left: 12,
        bottom: 12,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context).withAlpha(220),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: AppTheme.border(context), width: 0.5),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            GestureDetector(
              onTap: () => setState(() => _zoomLevel = (_zoomLevel - 0.25).clamp(0.25, 4.0)),
              child: Icon(Icons.remove_rounded, size: 14, color: AppTheme.textSec(context)),
            ),
            SizedBox(
              width: 80,
              child: SliderTheme(
                data: SliderThemeData(
                  trackHeight: 3,
                  thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 0),
                  overlayShape: SliderComponentShape.noOverlay,
                  activeTrackColor: AppTheme.notesAccent(context),
                  inactiveTrackColor: AppTheme.border(context),
                ),
                child: Slider(
                  value: _zoomLevel, min: 0.25, max: 4.0,
                  onChanged: (v) => setState(() => _zoomLevel = v),
                ),
              ),
            ),
            GestureDetector(
              onTap: () => setState(() => _zoomLevel = (_zoomLevel + 0.25).clamp(0.25, 4.0)),
              child: Icon(Icons.add_rounded, size: 14, color: AppTheme.textSec(context)),
            ),
            const SizedBox(width: 4),
            Text('${(_zoomLevel * 100).round()}%',
                style: TextStyle(fontSize: 10, color: AppTheme.textSec(context))),
          ]),
        ),
      ),
    ]);
  }

  Offset _toCanvas(Offset pos) => (pos - _canvasOffset) / _zoomLevel;

  void _onDrawStart(DragStartDetails details) {
    final pos = _toCanvas(details.localPosition);

    // Middle mouse button always pans (detected via PointerSignalScrollEvent)
    // For drag gestures, we use the pan tool instead.

    if (_currentTool == DrawTool.select) {
      // First, check if clicking on a resize handle of the ALREADY selected element
      if (_selectedElement != null) {
        final rsHandle = _selectedElement!.hitTestResize(pos);
        if (rsHandle >= 0) {
          _pushUndo();
          setState(() {
            _selectionStart = pos;
            _isDragging = false;
            _resizeHandle = rsHandle;
          });
          return;
        }
      }
      // Otherwise, try to hit test and enter drag/move mode
      final hit = _hitTest(pos);
      if (hit != null) {
        _pushUndo();
        setState(() {
          _selectedElement = hit;
          _selectedElements = [hit];
          _selectionStart = pos;
          _isDragging = true;
          _resizeHandle = -1;
        });
      } else {
        setState(() {
          _selectedElement = null;
          _selectedElements = [];
          _selectionStart = pos;
          _isDragging = true;
          _selectionRect = Rect.fromPoints(pos, pos);
        });
      }
      return;
    }

    if (_currentTool == DrawTool.text) {
      _textPos = pos;
      _showTextInputDialog();
      return;
    }

    _pushUndo();

    if (_currentTool == DrawTool.pen) {
      setState(() => _currentElement = DrawElement(type: DrawElementType.freehand, color: _penColor, thickness: _penThickness, points: [pos]));
    } else if (_currentTool == DrawTool.marker) {
      setState(() => _currentElement = DrawElement(type: DrawElementType.freehand, color: _penColor.withAlpha(160), thickness: _penThickness * 3.5, points: [pos], blending: true));
    } else if (_currentTool == DrawTool.eraser) {
      _elements.removeWhere((e) => e.containsPoint(pos, 12));
      setState(() {});
      _saveCombined();
    } else if (_currentTool == DrawTool.rect) {
      setState(() => _currentElement = DrawElement(type: DrawElementType.rect, color: _penColor, thickness: _penThickness, topLeft: pos, size: Size.zero));
    } else if (_currentTool == DrawTool.circle) {
      setState(() => _currentElement = DrawElement(type: DrawElementType.circle, color: _penColor, thickness: _penThickness, topLeft: pos, size: Size.zero));
    } else if (_currentTool == DrawTool.line) {
      setState(() => _currentElement = DrawElement(type: DrawElementType.line, color: _penColor, thickness: _penThickness, topLeft: pos, size: Size.zero));
    }
  }

  void _onDrawUpdate(DragUpdateDetails details) {
    final pos = _toCanvas(details.localPosition);

    if (_currentTool == DrawTool.select && _selectionStart != null) {
      if (_selectedElement != null && _resizeHandle >= 0) {
        _resizeElement(_selectedElement!, _resizeHandle, pos);
        setState(() {});
        return;
      }
      if (_selectedElement != null && _isDragging) {
        final delta = pos - _selectionStart!;
        // Move all points for freehand, move topLeft for shapes
        if (_selectedElement!.type == DrawElementType.freehand) {
          for (int i = 0; i < _selectedElement!.points.length; i++) {
            _selectedElement!.points[i] = _selectedElement!.points[i] + delta;
          }
        } else {
          _selectedElement!.topLeft = _selectedElement!.topLeft + delta;
        }
        _selectionStart = pos;
        setState(() {});
        return;
      }
      // Rect select (marquee)
      if (_selectedElement == null) {
        setState(() => _selectionRect = Rect.fromPoints(_selectionStart!, pos));
        return;
      }
      return;
    }

    if (_currentTool == DrawTool.eraser) {
      _elements.removeWhere((e) => e.containsPoint(pos, 12));
      setState(() {});
      _saveCombined();
      return;
    }

    if (_currentElement == null) return;

    if (_currentTool == DrawTool.pen || _currentTool == DrawTool.marker) {
      setState(() => _currentElement!.points.add(pos));
    } else {
      // Shape drawing - handle negative sizes correctly
      final start = _currentElement!.topLeft;
      final end = pos;
      final newTL = Offset(math.min(start.dx, end.dx), math.min(start.dy, end.dy));
      final newSize = Size((end.dx - start.dx).abs(), (end.dy - start.dy).abs());
      setState(() {
        _currentElement!.topLeft = newTL;
        _currentElement!.size = newSize;
      });
    }
  }

  void _onDrawEnd(DragEndDetails details) {
    _panStart = null;

    // Handle rect select - select all elements intersecting the marquee
    if (_selectionRect != null && _selectedElement == null) {
      final rect = _selectionRect!;
      final selected = <DrawElement>[];
      for (final e in _elements.reversed) {
        if (e.intersectsRect(rect)) selected.add(e);
      }
      setState(() {
        _selectedElements = selected;
        _selectedElement = selected.isNotEmpty ? selected.first : null;
        _selectionRect = null;
        _selectionStart = null;
        _isDragging = false;
      });
      return;
    }
    _selectionRect = null;
    _isDragging = false;
    _resizeHandle = -1;
    _selectionStart = null;

    // Persist changes from select tool (move/resize operations)
    if (_currentTool == DrawTool.select && _selectedElement != null) {
      _saveCombined();
    }

    if (_currentElement != null && _currentTool != DrawTool.pen) {
      if (_currentElement!.size.width.abs() < 2 && _currentElement!.size.height.abs() < 2) {
        _currentElement = null;
        setState(() {});
        if (_undoStack.isNotEmpty) _undoStack.removeLast();
        return;
      }
    }
    if (_currentElement != null) {
      setState(() {
        _elements.add(_currentElement!);
        _currentElement = null;
      });
      _saveCombined();
    }
  }

  DrawElement? _hitTest(Offset pos) {
    for (int i = _elements.length - 1; i >= 0; i--) {
      if (_elements[i].hitTest(pos)) return _elements[i];
    }
    return null;
  }

  void _resizeElement(DrawElement elem, int handle, Offset pos) {
    final minSize = 4.0;
    if (elem.type == DrawElementType.freehand) {
      final bounds = elem.boundingRect;
      final oldW = bounds.width == 0 ? 1.0 : bounds.width;
      final oldH = bounds.height == 0 ? 1.0 : bounds.height;
      Rect newBounds = bounds;
      switch (handle) {
        case 0: // TL
          newBounds = Rect.fromLTRB(
            math.min(pos.dx, bounds.right - minSize),
            math.min(pos.dy, bounds.bottom - minSize),
            bounds.right, bounds.bottom);
          break;
        case 1: // TR
          newBounds = Rect.fromLTRB(
            bounds.left,
            math.min(pos.dy, bounds.bottom - minSize),
            math.max(pos.dx, bounds.left + minSize),
            bounds.bottom);
          break;
        case 2: // BR
          newBounds = Rect.fromLTRB(
            bounds.left, bounds.top,
            math.max(pos.dx, bounds.left + minSize),
            math.max(pos.dy, bounds.top + minSize));
          break;
        case 3: // BL
          newBounds = Rect.fromLTRB(
            math.min(pos.dx, bounds.right - minSize),
            bounds.top,
            bounds.right,
            math.max(pos.dy, bounds.top + minSize));
          break;
      }
      final scaleX = newBounds.width / oldW;
      final scaleY = newBounds.height / oldH;
      for (int i = 0; i < elem.points.length; i++) {
        elem.points[i] = Offset(
          newBounds.left + (elem.points[i].dx - bounds.left) * scaleX,
          newBounds.top + (elem.points[i].dy - bounds.top) * scaleY,
        );
      }
      return;
    }
    final isLine = elem.type == DrawElementType.line;
    if (isLine) {
      // Line resize: only 2 handles
      if (handle == 0) {
        elem.topLeft = pos;
      } else {
        elem.size = Size(pos.dx - elem.topLeft.dx, pos.dy - elem.topLeft.dy);
      }
      return;
    }
    switch (handle) {
      case 0: // TL
        final br = elem.topLeft + Offset(elem.size.width, elem.size.height);
        final newTL = Offset(pos.dx.clamp(double.negativeInfinity, br.dx - minSize),
                             pos.dy.clamp(double.negativeInfinity, br.dy - minSize));
        elem.topLeft = newTL;
        elem.size = Size((br.dx - newTL.dx).clamp(minSize, double.infinity),
                         (br.dy - newTL.dy).clamp(minSize, double.infinity));
        break;
      case 1: // TR
        elem.size = Size((pos.dx - elem.topLeft.dx).clamp(minSize, double.infinity),
                         (pos.dy - (elem.topLeft.dy + elem.size.height)).abs().clamp(minSize, double.infinity));
        elem.topLeft = Offset(elem.topLeft.dx, pos.dy.clamp(double.negativeInfinity, elem.topLeft.dy + elem.size.height - minSize));
        break;
      case 2: // BR
        elem.size = Size((pos.dx - elem.topLeft.dx).clamp(minSize, double.infinity),
                         (pos.dy - elem.topLeft.dy).clamp(minSize, double.infinity));
        break;
      case 3: // BL
        elem.size = Size(((elem.topLeft.dx + elem.size.width) - pos.dx).clamp(minSize, double.infinity),
                         (pos.dy - elem.topLeft.dy).clamp(minSize, double.infinity));
        elem.topLeft = Offset(pos.dx.clamp(double.negativeInfinity, elem.topLeft.dx + elem.size.width - minSize), elem.topLeft.dy);
        break;
    }
  }

  void _showThicknessPicker() {
    showModalBottomSheet(
      context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Pen Thickness', style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 16),
          StatefulBuilder(builder: (ctx, setLocal) => Slider(
            value: _penThickness, min: 0.5, max: 8.0, activeColor: AppTheme.notesColor,
            onChanged: (v) => setLocal(() => _penThickness = v), onChangeEnd: (_) => setState(() {}),
          )),
          Text('${_penThickness.toStringAsFixed(1)} px', style: TextStyle(color: AppTheme.textSec(context))),
        ]),
      ),
    );
  }

  void _showColorPicker() {
    final colors = [Colors.white, Colors.black, AppTheme.tasksColor, AppTheme.calendarColor,
      AppTheme.dictionaryColor, AppTheme.notesColor, AppTheme.searchColor, Colors.orange];
    showModalBottomSheet(
      context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Pen Color', style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          Wrap(spacing: 12, runSpacing: 12,
            children: colors.map((c) => GestureDetector(
              onTap: () { setState(() => _penColor = c); Navigator.pop(ctx); },
              child: Container(width: 36, height: 36,
                decoration: BoxDecoration(color: c, shape: BoxShape.circle,
                    border: _penColor == c ? Border.all(color: Colors.white, width: 2.5) : Border.all(color: AppTheme.border(context), width: 0.5))),
            )).toList(),
          ),
        ]),
      ),
    );
  }

  void _showTextInputDialog() {
    final ctrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Text'),
        content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Text')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () {
            if (ctrl.text.trim().isNotEmpty) {
              _pushUndo();
              final textEl = DrawElement(
                type: DrawElementType.text,
                color: _penColor,
                thickness: _penThickness,
                topLeft: _textPos ?? Offset.zero,
                textContent: ctrl.text.trim(),
              );
              _elements.add(textEl);
              setState(() { _textPos = null; });
              _saveCombined();
              Navigator.pop(ctx);
            }
          }, child: const Text('Add')),
        ],
      ),
    );
  }

  void _showEditorFolderPicker() {
    final state = context.read<AppState>();
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Move to Folder', style: AppFonts.headingStyle(fontSize: 16,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          Flexible(
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                ListTile(
                  leading: Icon(Icons.folder_open_rounded, color: AppTheme.notesAccent(context)),
                  title: Text('No Folder', style: TextStyle(fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
                  trailing: widget.note.folderId == null ? Icon(Icons.check_rounded, color: AppTheme.notesAccent(context)) : null,
                  onTap: () {
                    final updated = Note(
                      id: widget.note.id, createdAt: widget.note.createdAt, modifiedAt: DateTime.now(),
                      title: widget.note.title, noteType: widget.note.noteType, content: widget.note.content,
                      parentNoteId: widget.note.parentNoteId, folderId: null, connections: widget.note.connections,
                      filePath: widget.note.filePath, filePathSource: widget.note.filePathSource,
                      isPinned: widget.note.isPinned, symbol: widget.note.symbol, colorValue: widget.note.colorValue,
                    );
                    state.updateNote(updated);
                    Navigator.pop(ctx);
                  },
                ),
                ..._buildEditorFolderTree(state, null, 0, ctx),
                const Divider(),
                ListTile(
                  leading: Icon(Icons.create_new_folder_rounded, color: AppTheme.notesAccent(context)),
                  title: Text('New Folder', style: TextStyle(color: AppTheme.notesAccent(context))),
                  onTap: () {
                    Navigator.pop(ctx);
                    final nameCtrl = TextEditingController();
                    showDialog(
                      context: context,
                      builder: (dCtx) => AlertDialog(
                        title: Text('New Note Folder', style: TextStyle(color: AppTheme.notesAccent(context))),
                        content: TextField(controller: nameCtrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
                        actions: [
                          TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Cancel')),
                          TextButton(onPressed: () {
                            if (nameCtrl.text.trim().isNotEmpty) {
                              final newFolder = NoteFolder(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), name: nameCtrl.text.trim());
                              state.addNoteFolder(newFolder);
                              final updated = Note(
                                id: widget.note.id, createdAt: widget.note.createdAt, modifiedAt: DateTime.now(),
                                title: widget.note.title, noteType: widget.note.noteType, content: widget.note.content,
                                parentNoteId: widget.note.parentNoteId, folderId: newFolder.id, connections: widget.note.connections,
                                filePath: widget.note.filePath, filePathSource: widget.note.filePathSource,
                              );
                              state.updateNote(updated);
                              Navigator.pop(dCtx);
                            }
                          }, child: const Text('Create & Assign')),
                        ],
                      ),
                    );
                  },
                ),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _buildEditorFolderTree(AppState state, String? parentId, int depth, BuildContext sheetCtx) {
    final subfolders = state.getNoteSubfolders(parentId);
    final widgets = <Widget>[];
    for (final f in subfolders) {
      widgets.add(ListTile(
        contentPadding: EdgeInsets.only(left: 16.0 + depth * 20.0),
        leading: Icon(Icons.folder_outlined, size: 20, color: AppTheme.notesAccent(context).withAlpha(180)),
        title: Text(f.name, style: TextStyle(fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
        trailing: widget.note.folderId == f.id ? Icon(Icons.check_rounded, color: AppTheme.notesAccent(context)) : null,
        onTap: () {
          final updated = Note(
            id: widget.note.id, createdAt: widget.note.createdAt, modifiedAt: DateTime.now(),
            title: widget.note.title, noteType: widget.note.noteType, content: widget.note.content,
            parentNoteId: widget.note.parentNoteId, folderId: f.id, connections: widget.note.connections,
            filePath: widget.note.filePath, filePathSource: widget.note.filePathSource,
            isPinned: widget.note.isPinned, symbol: widget.note.symbol, colorValue: widget.note.colorValue,
          );
          state.updateNote(updated);
          Navigator.pop(sheetCtx);
        },
      ));
      widgets.addAll(_buildEditorFolderTree(state, f.id, depth + 1, sheetCtx));
    }
    return widgets;
  }

  void _deleteNote() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Note'),
        content: Text('Move "${widget.note.title}" to recycle bin?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(
            onPressed: () { context.read<AppState>().deleteNote(widget.note.id); Navigator.pop(ctx); widget.onBack(); },
            child: const Text('Delete', style: TextStyle(color: AppTheme.tasksColor)),
          ),
        ],
      ),
    );
  }

  Widget _toolBtn({required IconData icon, required String tooltip, required VoidCallback onTap, Color? color}) {
    return IconButton(icon: Icon(icon, size: 20, color: color ?? AppTheme.textSec(context)),
        onPressed: onTap, tooltip: tooltip, padding: const EdgeInsets.all(6),
        constraints: const BoxConstraints(minWidth: 36, minHeight: 36));
  }
}

// --- Drawing Element Model ---
enum DrawElementType { freehand, rect, circle, line, text }

class DrawElement {
  DrawElementType type;
  Color color;
  double thickness;
  List<Offset> points;
  Offset offset;
  double rotation;
  double scale;
  Offset topLeft;
  Size size;
  String? textContent; // Text content for text elements
  bool blending; // Whether to use blend mode (for marker/highlighter)

  DrawElement({
    required this.type,
    required this.color,
    required this.thickness,
    this.points = const [],
    Offset? topLeft,
    Size? size,
    this.offset = Offset.zero,
    this.rotation = 0.0,
    this.scale = 1.0,
    this.textContent,
    this.blending = false,
  }) : topLeft = topLeft ?? Offset.zero, size = size ?? Size.zero;

  Rect get boundingRect {
    if (type == DrawElementType.freehand) {
      if (points.isEmpty) return Rect.zero;
      double minX = points.first.dx, minY = points.first.dy, maxX = points.first.dx, maxY = points.first.dy;
      for (final p in points) {
        if (p.dx < minX) minX = p.dx;
        if (p.dy < minY) minY = p.dy;
        if (p.dx > maxX) maxX = p.dx;
        if (p.dy > maxY) maxY = p.dy;
      }
      return Rect.fromLTRB(minX, minY, maxX, maxY);
    }
    return Rect.fromLTWH(topLeft.dx, topLeft.dy, size.width, size.height);
  }

  bool hitTest(Offset pos) {
    if (type == DrawElementType.freehand) {
      return points.any((p) => (p - pos).distance < thickness + 8);
    }      if (type == DrawElementType.line) {
        final start = topLeft;
        final end = topLeft + Offset(size.width, size.height);
        final d = _distToSegment(pos, start, end);
        return d < thickness + 14;
      }
      if (type == DrawElementType.text) {
        final r = Rect.fromLTWH(topLeft.dx, topLeft.dy, size.width.isInfinite ? 100 : size.width, 24);
        return r.inflate(8).contains(pos);
      }
      final rect = Rect.fromLTWH(topLeft.dx, topLeft.dy, size.width, size.height);
    // Normalize for negative sizes
    final nr = Rect.fromLTRB(
      math.min(rect.left, rect.right), math.min(rect.top, rect.bottom),
      math.max(rect.left, rect.right), math.max(rect.top, rect.bottom),
    );
    return nr.inflate(8).contains(pos);
  }

  static double _distToSegment(Offset p, Offset a, Offset b) {
    final ab = b - a;
    final ap = p - a;
    final len2 = ab.distanceSquared;
    if (len2 == 0) return ap.distance;
    var t = (ap.dx * ab.dx + ap.dy * ab.dy) / len2;
    t = t.clamp(0.0, 1.0);
    final proj = a + ab * t;
    return (p - proj).distance;
  }

  bool intersectsRect(Rect rect) {
    return boundingRect.overlaps(rect);
  }

  int hitTestResize(Offset pos) {
    final handleSize = type == DrawElementType.line ? 8.0 : 12.0;
    List<Offset> corners;
    if (type == DrawElementType.line) {
      corners = [
        topLeft,
        topLeft + Offset(size.width, size.height),
      ];
    } else if (type == DrawElementType.freehand) {
      final b = boundingRect;
      corners = [b.topLeft, b.topRight, b.bottomRight, b.bottomLeft];
    } else {
      corners = [
        topLeft,
        Offset(topLeft.dx + size.width, topLeft.dy),
        Offset(topLeft.dx + size.width, topLeft.dy + size.height),
        Offset(topLeft.dx, topLeft.dy + size.height),
      ];
    }
    for (int i = 0; i < corners.length; i++) {
      if ((pos - corners[i]).distance < handleSize) return i;
    }
    return -1;
  }

  bool containsPoint(Offset pos, double radius) {
    if (type == DrawElementType.freehand) {
      return points.any((p) => (p - pos).distance < radius + thickness);
    }
    final rect = Rect.fromLTWH(topLeft.dx, topLeft.dy, size.width, size.height);
    final nr = Rect.fromLTRB(
      math.min(rect.left, rect.right), math.min(rect.top, rect.bottom),
      math.max(rect.left, rect.right), math.max(rect.top, rect.bottom),
    );
    return nr.inflate(radius).contains(pos);
  }

  DrawElement clone() {
    return DrawElement(
      type: type, color: color, thickness: thickness,
      points: List<Offset>.from(points), topLeft: topLeft, size: size,
      offset: offset, rotation: rotation, scale: scale,
      textContent: textContent, blending: blending,
    );
  }

  @override
  String toString() {
    final colorHex = color.toARGB32().toRadixString(16).padLeft(8, '0');
    final tlStr = '${topLeft.dx.toStringAsFixed(1)},${topLeft.dy.toStringAsFixed(1)}';
    final szStr = '${size.width.toStringAsFixed(1)},${size.height.toStringAsFixed(1)}';
    final pointsStr = points.map((p) => '${p.dx.toStringAsFixed(1)},${p.dy.toStringAsFixed(1)}').join(';');
    final offStr = '${offset.dx.toStringAsFixed(1)},${offset.dy.toStringAsFixed(1)}';
    return '${type.name}|$colorHex|${thickness.toStringAsFixed(1)}|$tlStr|$szStr|$pointsStr|$offStr|${rotation.toStringAsFixed(4)}|${scale.toStringAsFixed(2)}|${textContent ?? ''}|${blending ? '1' : '0'}';
  }

  static DrawElement? fromString(String data) {
    try {
      final parts = data.split('|');
      if (parts.length < 9) return null;
      final type = DrawElementType.values.firstWhere((e) => e.name == parts[0]);
      final color = Color(int.parse(parts[1], radix: 16));
      final thickness = double.parse(parts[2]);
      final tlXY = parts[3].split(',');
      final topLeft = Offset(double.parse(tlXY[0]), double.parse(tlXY[1]));
      final szXY = parts[4].split(',');
      final size = Size(double.parse(szXY[0]), double.parse(szXY[1]));
      final points = parts[5].split(';').where((ps) => ps.isNotEmpty).map((ps) {
        final xy = ps.split(','); return Offset(double.parse(xy[0]), double.parse(xy[1]));
      }).toList();
      final offXY = parts[6].split(',');
      final offset = Offset(double.parse(offXY[0]), double.parse(offXY[1]));
      final rotation = double.parse(parts[7]);
      final scale = double.parse(parts[8]);
      final textContent = parts.length >= 10 ? (parts[9].isEmpty ? null : parts[9]) : null;
      final blending = parts.length >= 11 && parts[10] == '1';
      return DrawElement(type: type, color: color, thickness: thickness, points: points, topLeft: topLeft, size: size, offset: offset, rotation: rotation, scale: scale, textContent: textContent, blending: blending);
    } catch (_) { return null; }
  }
}

// --- Drawing Painter ---
class _DrawingPainter extends CustomPainter {
  final List<DrawElement> elements;
  final DrawElement? currentElement;
  final DrawElement? selectedElement;
  final List<DrawElement> selectedElements;
  final Rect? selectionRect;
  final Offset canvasOffset;
  final Color backgroundColor;

  _DrawingPainter({required this.elements, this.currentElement, this.selectedElement, this.selectionRect, required this.canvasOffset, required this.backgroundColor, this.selectedElements = const <DrawElement>[], this.zoomLevel = 1.0});
  final double zoomLevel;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Rect.fromLTWH(0, 0, size.width, size.height), Paint()..color = backgroundColor);
    canvas.save();
    canvas.translate(canvasOffset.dx, canvasOffset.dy);
    canvas.scale(zoomLevel);

    _drawGrid(canvas, size);

    for (final element in elements) {
      _paintElement(canvas, element, selectedElements.contains(element));
    }
    if (currentElement != null) {
      _paintElement(canvas, currentElement!, false);
    }
    if (selectedElement != null) {
      _drawSelectionHandles(canvas, selectedElement!);
    }
    // Draw selection outlines for all multi-selected elements
    for (final elem in selectedElements) {
      if (elem != selectedElement) {
        _drawSelectionOutline(canvas, elem);
      }
    }
    if (selectionRect != null) {
      canvas.drawRect(selectionRect!, Paint()..color = AppTheme.calendarColor.withAlpha(40)..style = PaintingStyle.fill);
      canvas.drawRect(selectionRect!, Paint()..color = AppTheme.calendarColor..style = PaintingStyle.stroke..strokeWidth = 1.5);
    }
    canvas.restore();
  }

  void _drawGrid(Canvas canvas, Size size) {
    final gridPaint = Paint()
      ..color = backgroundColor.computeLuminance() > 0.5
          ? Colors.black.withAlpha(8)
          : Colors.white.withAlpha(10)
      ..strokeWidth = 0.5;
    final gridSize = 40.0;
    // Calculate visible area in canvas coordinates
    final visibleLeft = -canvasOffset.dx;
    final visibleTop = -canvasOffset.dy;
    final visibleRight = visibleLeft + size.width;
    final visibleBottom = visibleTop + size.height;

    // Draw vertical lines
    double x = (visibleLeft / gridSize).floor() * gridSize;
    while (x <= visibleRight + gridSize) {
      canvas.drawLine(Offset(x, visibleTop - gridSize), Offset(x, visibleBottom + gridSize), gridPaint);
      x += gridSize;
    }
    // Draw horizontal lines
    double y = (visibleTop / gridSize).floor() * gridSize;
    while (y <= visibleBottom + gridSize) {
      canvas.drawLine(Offset(visibleLeft - gridSize, y), Offset(visibleRight + gridSize, y), gridPaint);
      y += gridSize;
    }

    // Draw origin crosshair
    final originPaint = Paint()
      ..color = backgroundColor.computeLuminance() > 0.5
          ? Colors.black.withAlpha(20)
          : Colors.white.withAlpha(25)
      ..strokeWidth = 1.5;
    canvas.drawLine(const Offset(-8, 0), const Offset(8, 0), originPaint);
    canvas.drawLine(const Offset(0, -8), const Offset(0, 8), originPaint);
  }

  void _paintElement(Canvas canvas, DrawElement elem, bool isSelected) {
    canvas.save();
    canvas.translate(elem.offset.dx, elem.offset.dy);
    final basePaint = Paint()
      ..color = isSelected ? elem.color.withAlpha(180) : elem.color
      ..strokeWidth = elem.thickness * (isSelected ? 1.3 : 1.0)
      ..style = PaintingStyle.stroke;

    switch (elem.type) {
      case DrawElementType.freehand:
        basePaint.strokeCap = StrokeCap.round;
        basePaint.strokeJoin = StrokeJoin.round;
        if (elem.blending) {
          basePaint.blendMode = BlendMode.multiply;
        }
        if (elem.points.isEmpty) break;
        final path = Path();
        path.moveTo(elem.points.first.dx, elem.points.first.dy);
        for (int i = 1; i < elem.points.length; i++) {
          path.lineTo(elem.points[i].dx, elem.points[i].dy);
        }
        canvas.drawPath(path, basePaint);
        break;
      case DrawElementType.rect:
        basePaint.strokeCap = StrokeCap.square;
        basePaint.strokeJoin = StrokeJoin.miter;
        final r = Rect.fromLTWH(elem.topLeft.dx, elem.topLeft.dy, elem.size.width, elem.size.height);
        canvas.drawRect(r, basePaint);
        break;
      case DrawElementType.circle:
        basePaint.strokeCap = StrokeCap.square;
        basePaint.strokeJoin = StrokeJoin.round;
        final r = Rect.fromLTWH(elem.topLeft.dx, elem.topLeft.dy, elem.size.width, elem.size.height);
        canvas.drawOval(r, basePaint);
        break;
      case DrawElementType.line:
        basePaint.strokeCap = StrokeCap.square;
        canvas.drawLine(elem.topLeft, elem.topLeft + Offset(elem.size.width, elem.size.height), basePaint);
        break;
      case DrawElementType.text:
        final displayText = elem.textContent ?? (elem.points.isNotEmpty ? elem.toString().split('|').length > 5 ? elem.toString().split('|')[5] : 'Text' : null);
        if (displayText != null) {
          final tp = TextPainter(
            text: TextSpan(text: displayText, style: AppFonts.bodyStyle(fontSize: 16, color: elem.color, fontWeight: FontWeight.w600)),
            textDirection: TextDirection.ltr,
          )..layout();
          tp.paint(canvas, elem.topLeft);
        }
        break;
    }
    canvas.restore();
  }

  void _drawSelectionHandles(Canvas canvas, DrawElement elem) {
    final paint = Paint()..color = AppTheme.calendarColor..style = PaintingStyle.fill;
    final borderPaint = Paint()..color = Colors.white..style = PaintingStyle.stroke..strokeWidth = 1.5;
    final hs = 5.0;
    final isLine = elem.type == DrawElementType.line;
    final isFreehand = elem.type == DrawElementType.freehand;
    List<Offset> corners;
    if (isLine) {
      corners = [
        elem.topLeft,
        Offset(elem.topLeft.dx + elem.size.width, elem.topLeft.dy + elem.size.height),
      ];
    } else if (isFreehand) {
      final b = elem.boundingRect;
      corners = [b.topLeft, b.topRight, b.bottomRight, b.bottomLeft];
    } else {
      corners = [
        elem.topLeft,
        Offset(elem.topLeft.dx + elem.size.width, elem.topLeft.dy),
        Offset(elem.topLeft.dx + elem.size.width, elem.topLeft.dy + elem.size.height),
        Offset(elem.topLeft.dx, elem.topLeft.dy + elem.size.height),
      ];
    }
    // Draw selection border
    if (isLine) {
      final start = corners[0];
      final end = corners[1];
      // Draw bounding rectangle around the line
      final lr = Rect.fromLTRB(
        math.min(start.dx, end.dx),
        math.min(start.dy, end.dy),
        math.max(start.dx, end.dx),
        math.max(start.dy, end.dy),
      ).inflate(6);
      canvas.drawRect(lr, Paint()..color = AppTheme.calendarColor..style = PaintingStyle.stroke..strokeWidth = 1.5..strokeCap = StrokeCap.square);
    } else if (isFreehand) {
      canvas.drawRect(elem.boundingRect, Paint()..color = AppTheme.calendarColor..style = PaintingStyle.stroke..strokeWidth = 1.5..strokeCap = StrokeCap.square);
    } else {
      final borderRect = Rect.fromLTRB(
        elem.topLeft.dx, elem.topLeft.dy,
        elem.topLeft.dx + elem.size.width, elem.topLeft.dy + elem.size.height,
      );
      canvas.drawRect(borderRect, Paint()..color = AppTheme.calendarColor..style = PaintingStyle.stroke..strokeWidth = 1.5..strokeCap = StrokeCap.square);
    }
    for (final c in corners) {
      canvas.drawRect(Rect.fromCenter(center: c, width: hs * 2, height: hs * 2), paint);
      canvas.drawRect(Rect.fromCenter(center: c, width: hs * 2, height: hs * 2), borderPaint);
    }
  }

  void _drawSelectionOutline(Canvas canvas, DrawElement elem) {
    if (elem.type == DrawElementType.line) {
      canvas.drawLine(elem.topLeft, elem.topLeft + Offset(elem.size.width, elem.size.height),
          Paint()..color = AppTheme.calendarColor.withAlpha(120)..style = PaintingStyle.stroke..strokeWidth = 1.0..strokeCap = StrokeCap.round);
    } else {
      final rect = elem.type == DrawElementType.freehand
          ? elem.boundingRect
          : Rect.fromLTRB(
              elem.topLeft.dx, elem.topLeft.dy,
              elem.topLeft.dx + elem.size.width, elem.topLeft.dy + elem.size.height,
            );
      canvas.drawRect(
        rect,
        Paint()..color = AppTheme.calendarColor.withAlpha(120)..style = PaintingStyle.stroke..strokeWidth = 1.0..strokeCap = StrokeCap.square,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _DrawingPainter old) => true;
}

// --- Thumbnail painter for note cards ---
class _ThumbnailPainter extends CustomPainter {
  final List<DrawElement> elements;
  final Color bgColor;
  _ThumbnailPainter({required this.elements, required this.bgColor});

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Rect.fromLTWH(0, 0, size.width, size.height), Paint()..color = bgColor);
    if (elements.isEmpty) return;
    double minX = double.infinity, minY = double.infinity, maxX = double.negativeInfinity, maxY = double.negativeInfinity;
    for (final e in elements) {
      if (e.type == DrawElementType.text) continue;
      final r = e.boundingRect;
      if (r.left < minX) minX = r.left;
      if (r.top < minY) minY = r.top;
      if (r.right > maxX) maxX = r.right;
      if (r.bottom > maxY) maxY = r.bottom;
    }
    final sw = maxX - minX, sh = maxY - minY;
    if (sw <= 0 || sh <= 0) return;
    final s = math.min((size.width - 4) / sw, (size.height - 4) / sh);
    canvas.translate(2 - minX * s, 2 - minY * s);
    canvas.scale(s);
    for (final e in elements) {
      if (e.type == DrawElementType.text) continue;
      final paint = Paint()
        ..color = e.color..strokeWidth = e.thickness * 1.5..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round..style = PaintingStyle.stroke;
      if (e.type == DrawElementType.freehand && e.points.isNotEmpty) {
        final path = Path(); path.moveTo(e.points.first.dx, e.points.first.dy);
        for (int i = 1; i < e.points.length; i++) {
          path.lineTo(e.points[i].dx, e.points[i].dy);
        }
        canvas.drawPath(path, paint);
      } else if (e.type == DrawElementType.rect) {
        canvas.drawRect(Rect.fromLTWH(e.topLeft.dx, e.topLeft.dy, e.size.width, e.size.height), paint);
      } else if (e.type == DrawElementType.circle) {
        canvas.drawOval(Rect.fromLTWH(e.topLeft.dx, e.topLeft.dy, e.size.width, e.size.height), paint);
      } else if (e.type == DrawElementType.line) {
        canvas.drawLine(e.topLeft, e.topLeft + Offset(e.size.width, e.size.height), paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _ThumbnailPainter old) => true;
}

/// Extract text content from combined note content
String _extractTextContent(String content) {
  final m = RegExp(r'\[yuga-text\]\n(.*?)\n\[/yuga-text\]', dotAll: true).firstMatch(content);
  if (m != null) return m.group(1) ?? '';
  if (!content.contains('[yuga-')) return content;
  return '';
}

/// Extract drawing content from combined note content
String _extractDrawingContent(String content) {
  final m = RegExp(r'\[yuga-drawing\]\n(.*?)\n\[/yuga-drawing\]', dotAll: true).firstMatch(content);
  return m?.group(1) ?? '';
}

/// Parse elements for thumbnail preview only (lightweight)
List<DrawElement> _parseElementsForPreview(String drawingData) {
  try {
    return drawingData.split('\n').where((l) => l.isNotEmpty).map((l) => DrawElement.fromString(l)).where((e) => e != null).cast<DrawElement>().toList();
  } catch (_) { return []; }
}

enum NoteSortMode { nameAsc, nameDesc, recent }
