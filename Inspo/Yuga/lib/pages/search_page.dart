import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/yuga_object.dart';
import '../widgets/connection_picker.dart';

/// Global search page with fuzzy matching across all menus.
/// Shows all objects when search is empty, with type filter chips.
class SearchPage extends StatefulWidget {
  const SearchPage({super.key});

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  SearchSortMode _sortMode = SearchSortMode.recent;
  final TextEditingController _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    final state = context.read<AppState>();
    _searchCtrl.addListener(() {
      state.performSearch(_searchCtrl.text);
    });
    // Show all objects on initial load
    WidgetsBinding.instance.addPostFrameCallback((_) {
      state.clearSearchFilters();
      state.performSearch('');
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        return Column(
          children: [
            // Search bar with filters
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppTheme.menuBg(context),
                border: Border(
                    bottom: BorderSide(
                        color: AppTheme.border(context), width: 0.5)),
              ),
              child: Column(children: [
                TextField(
                  controller: _searchCtrl,
                  autofocus: true,
                  decoration: InputDecoration(
                    hintText: 'Search across all menus...',
                    prefixIcon: const Icon(Icons.search_rounded,
                        color: AppTheme.searchColor, size: 20),
                    suffixIcon: _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.clear_rounded, size: 18),
                            onPressed: () {
                              _searchCtrl.clear();
                              state.clearSearch();
                              state.performSearch('');
                            },
                          )
                        : null,
                    hintStyle: TextStyle(color: AppTheme.textHin(context)),
                  ),
                  style: AppFonts.bodyStyle(fontSize: 15,
                      color: AppTheme.textPri(context)),
                ),
                const SizedBox(height: 8),
                // Filter chips
                Row(children: [
                  Expanded(
                    child: SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(children: [
                        _filterChip('All', null, state),
                        _filterChip('Dictionary', YugaObjectType.dictionaryEntry, state),
                        _filterChip('Calendar', YugaObjectType.appointment, state),
                        _filterChip('Tasks', YugaObjectType.task, state),
                        _filterChip('Notes', YugaObjectType.note, state),
                        const SizedBox(width: 8),
                        _recycleBinChip(state),
                      ]),
                    ),
                  ),
                  const SizedBox(width: 8),
                  _sortBtn('A-Z', SearchSortMode.nameAsc),
                  _sortBtn('Recent', SearchSortMode.recent),
                ]),
              ]),
            ),
            Expanded(
              child: state.searchResults.isEmpty
                  ? _buildEmptyState(state)
                  : _buildResultList(state),
            ),
          ],
        );
      },
    );
  }

  Widget _recycleBinChip(AppState state) {
    final isActive = state.includeDeleted;
    return GestureDetector(
      onTap: () {
        state.toggleIncludeDeleted();
        setState(() {});
      },
      child: Container(
        margin: const EdgeInsets.only(right: 6),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: isActive ? AppTheme.tasksColor.withAlpha(30) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isActive ? AppTheme.tasksColor.withAlpha(150) : AppTheme.border(context),
            width: 0.5,
          ),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.delete_outline_rounded, size: 14,
              color: isActive ? AppTheme.tasksColor : AppTheme.textSec(context)),
          const SizedBox(width: 4),
          Text('Bin', style: AppFonts.bodyStyle(fontSize: 12,
            color: isActive ? AppTheme.tasksColor : AppTheme.textSec(context),
            fontWeight: isActive ? FontWeight.w600 : FontWeight.w400,
          )),
        ]),
      ),
    );
  }

  Widget _filterChip(String label, YugaObjectType? type, AppState state) {
    final isActive = type == null
        ? state.searchFilters.isEmpty
        : state.searchFilters.contains(type);
    final color = type != null
        ? AppTheme.colorForMenu(type.name)
        : AppTheme.searchColor;

    return GestureDetector(
      onTap: () {
        if (type == null) {
          state.clearSearchFilters();
        } else {
          state.toggleSearchFilter(type);
        }
        setState(() {});
      },
      child: Container(
        margin: const EdgeInsets.only(right: 6),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: isActive ? color.withAlpha(30) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isActive ? color.withAlpha(150) : AppTheme.border(context),
            width: 0.5,
          ),
        ),
        child: Text(label,
            style: AppFonts.bodyStyle(fontSize: 12,
              color: isActive ? color : AppTheme.textSec(context),
              fontWeight: isActive ? FontWeight.w600 : FontWeight.w400,
            )),
      ),
    );
  }

  Widget _buildEmptyState(AppState state) {
    return Center(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.search_rounded,
            size: 48, color: AppTheme.searchColor.withAlpha(80)),
        const SizedBox(height: 12),
        Text(
          _searchCtrl.text.isEmpty
              ? 'All objects loaded'
              : 'No results for "${_searchCtrl.text}"',
          style: TextStyle(color: AppTheme.textSec(context)),
        ),
        if (_searchCtrl.text.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text('Use filters above or type to search',
                style: TextStyle(fontSize: 11, color: AppTheme.textHin(context))),
          ),
      ]),
    );
  }

  Widget _buildResultList(AppState state) {
    var results = List<SearchResult>.from(state.searchResults);
    _sortResults(results);
    return Column(children: [
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        child: Text('${results.length} result${results.length != 1 ? 's' : ''}',
            style: TextStyle(
                fontSize: 11, color: AppTheme.textSec(context))),
      ),
      Expanded(
        child: ListView.builder(
          padding: const EdgeInsets.symmetric(vertical: 4),
          itemCount: results.length,
          itemBuilder: (ctx, i) =>
              _SearchResultCard(result: results[i], query: _searchCtrl.text),
        ),
      ),
    ]);
  }

  Widget _sortBtn(String label, SearchSortMode mode) {
    final isActive = _sortMode == mode;
    return GestureDetector(
      onTap: () => setState(() => _sortMode = mode),
      child: Container(
        margin: const EdgeInsets.only(left: 4),
        padding:
            const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: isActive ? AppTheme.surface(context) : Colors.transparent,
          borderRadius: BorderRadius.circular(4),
        ),
        child: Text(label,
            style: AppFonts.bodyStyle(fontSize: 13,
                color: isActive
                    ? AppTheme.searchColor
                    : AppTheme.textSec(context))),
      ),
    );
  }

  void _sortResults(List<SearchResult> results) {
    switch (_sortMode) {
      case SearchSortMode.nameAsc:
        results.sort((a, b) => a.title.compareTo(b.title));
        break;
      case SearchSortMode.recent:
        break;
    }
  }
}

class _SearchResultCard extends StatelessWidget {
  final SearchResult result;
  final String query;

  const _SearchResultCard({required this.result, required this.query});

  void _showContextMenu(BuildContext context, Offset position) {
    final obj = result.object;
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
          value: 'view',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            const Icon(Icons.open_in_new_rounded, size: 15, color: AppTheme.textPrimary),
            const SizedBox(width: 10),
            Text('Open', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPrimary)),
          ]),
          onTap: () => _navigateToResult(context),
        ),
        PopupMenuItem<String>(
          value: 'connect',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            const Icon(Icons.link_rounded, size: 15, color: AppTheme.searchColor),
            const SizedBox(width: 10),
            Text('Connect From...', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.searchColor)),
          ]),
          onTap: () {
            Future.microtask(() {
              if (!context.mounted) return;
              showConnectionPicker(context, obj);
            });
          },
        ),
        PopupMenuItem<String>(
          value: 'delete',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            const Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 10),
            Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor)),
          ]),
          onTap: () => _deleteObject(context),
        ),
      ],
    );
  }

  void _deleteObject(BuildContext context) {
    final state = context.read<AppState>();
    switch (result.object.type) {
      case YugaObjectType.note:
        state.deleteNote(result.id);
        break;
      case YugaObjectType.task:
        state.deleteTask(result.id);
        break;
      case YugaObjectType.appointment:
        state.deleteAppointment(result.id);
        break;
      case YugaObjectType.dictionaryEntry:
        state.deleteDictionaryEntry(result.id);
        break;
      case YugaObjectType.contact:
        state.deleteContact(result.id);
        break;
      default:
        break;
    }
    // Re-run search to reflect deletion
    state.performSearch(state.searchQuery);

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('${result.title} moved to recycle bin',
            style: AppFonts.bodyStyle(fontSize: 13)),
        duration: const Duration(seconds: 1),
        backgroundColor: AppTheme.menuBg(context),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.colorForMenu(result.menuLabel.toLowerCase());
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      child: InkWell(
        onTap: () => _navigateToResult(context),
        onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
        borderRadius: BorderRadius.circular(8),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                  color: color.withAlpha(30),
                  borderRadius: BorderRadius.circular(8)),
              child:
                  Icon(_iconForType(result.type), size: 18, color: color),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _highlightedText(result.title, query),
                    if (result.subtitle.isNotEmpty)
                      Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Text(result.subtitle,
                              style: TextStyle(
                                  fontSize: 11,
                                  color: AppTheme.textSec(context)))),
                  ]),
            ),
            Container(
              padding:
                  const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                  color: color.withAlpha(20),
                  borderRadius: BorderRadius.circular(4)),
              child: Text(result.menuLabel,
                  style: AppFonts.headingStyle(fontSize: 10,
                      fontWeight: FontWeight.w600,
                      color: color)),
            ),
          ]),
        ),
      ),
    );
  }

  void _navigateToResult(BuildContext context) {
    int tabIndex;
    switch (result.menuLabel) {
      case 'Dictionary':
        tabIndex = 4;
        break;
      case 'Calendar':
        tabIndex = 3;
        break;
      case 'Tasks':
        tabIndex = 2;
        break;
      case 'Notes':
        tabIndex = 1;
        break;
      default:
        tabIndex = 0;
    }
    context.read<AppState>().requestNavigation(tabIndex, result.id);
  }

  Widget _highlightedText(String text, String query) {
    if (query.isEmpty) {
      return Text(text,
          style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
              fontSize: 14));
    }
    final lowerText = text.toLowerCase();
    final tokens = query
        .toLowerCase()
        .split(RegExp(r'\s+'))
        .where((t) => t.isNotEmpty)
        .toList();
    final spans = <TextSpan>[];
    int lastEnd = 0;
    final matches = <_Match>[];
    for (final token in tokens) {
      int start = 0;
      while (true) {
        final idx = lowerText.indexOf(token, start);
        if (idx == -1) break;
        matches.add(_Match(idx, idx + token.length));
        start = idx + 1;
      }
    }
    matches.sort((a, b) => a.start.compareTo(b.start));
    final merged = <_Match>[];
    for (final m in matches) {
      if (merged.isEmpty) {
        merged.add(m);
      } else {
        final last = merged.last;
        if (m.start <= last.end) {
          last.end = last.end > m.end ? last.end : m.end;
        } else {
          merged.add(m);
        }
      }
    }
    for (final m in merged) {
      if (lastEnd < m.start) {
        spans.add(TextSpan(
            text: text.substring(lastEnd, m.start),
            style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
                fontSize: 14,
                color: AppTheme.textPrimary)));
      }
      spans.add(TextSpan(
          text: text.substring(m.start, m.end),
          style: AppFonts.headingStyle(fontWeight: FontWeight.w700,
              fontSize: 14,
              color: AppTheme.textPrimary)));
      lastEnd = m.end;
    }
    if (lastEnd < text.length) {
      spans.add(TextSpan(
          text: text.substring(lastEnd),
          style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
              fontSize: 14,
              color: AppTheme.textPrimary)));
    }
    return RichText(
        text: TextSpan(children: spans),
        maxLines: 2,
        overflow: TextOverflow.ellipsis);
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
        return Icons.search_rounded;
    }
  }
}

class _Match {
  int start;
  int end;
  _Match(this.start, this.end);
}

enum SearchSortMode { nameAsc, recent }
