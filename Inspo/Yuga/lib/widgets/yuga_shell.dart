import 'dart:async';
import '../services/app_fonts.dart';
import '../services/i18n.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:file_picker/file_picker.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../pages/dictionary_page.dart';
import '../pages/calendar_page.dart';
import '../pages/tasks_page.dart';
import '../pages/notes_page.dart';
import '../pages/recycle_bin_page.dart';
import '../pages/settings_page.dart';
import '../models/dictionary.dart';
import '../models/appointment.dart';
import '../models/task.dart';
import '../models/note.dart';
import '../models/note_folder.dart';
import '../models/task_folder.dart';
import '../models/priority_calendar.dart';
import 'bottom_nav.dart';
import 'top_bar.dart';
import 'symbol_picker.dart';
import '../pages/time_page.dart';
import '../pages/graph_page.dart';
import '../models/time_item.dart';
import '../models/time_folder.dart';
import '../models/yuga_object.dart';
import '../services/sound_service.dart';

/// Main shell widget that provides the navigation scaffold
/// with new-item button above bottom nav bar, top bar, and content area.
class YugaShell extends StatefulWidget {
  const YugaShell({super.key});

  @override
  State<YugaShell> createState() => _YugaShellState();
}

const _timeZones = [
  'UTC',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Toronto', 'America/Mexico_City', 'America/Sao_Paulo',
  'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Europe/Moscow',
  'Europe/Istanbul', 'Europe/Amsterdam', 'Europe/Zurich',
  'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Singapore', 'Asia/Kolkata',
  'Asia/Dubai', 'Asia/Seoul', 'Asia/Hong_Kong',
  'Australia/Sydney', 'Australia/Melbourne',
  'Pacific/Auckland', 'Pacific/Honolulu',
  'Africa/Cairo', 'Africa/Johannesburg',
];

class _YugaShellState extends State<YugaShell> {
  int _currentIndex = 0; // Notes is first tab
  int _pipTick = 0;
  Timer? _pipTimer;
  Timer? _alarmChecker;
  final Set<String> _firedAlarmIds = {};
  
  // Search state
  bool _searchOpen = false;
  final TextEditingController _searchCtrl = TextEditingController();
  final FocusNode _searchFocus = FocusNode();

  static final List<Widget> _pages = const [
    NotesPage(),        // 0 - Notes
    TasksPage(),        // 1 - Tasks
    CalendarPage(),     // 2 - Calendar
    DictionaryPage(),   // 3 - Dictionary
    TimePage(),         // 4 - Time
  ];

  @override
  void initState() {
    super.initState();
    _pipTimer = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (mounted) setState(() => _pipTick++);
    });
    _alarmChecker = Timer.periodic(const Duration(seconds: 5), (_) {
      if (mounted) _checkAlarms();
    });
    _searchCtrl.addListener(() {
      context.read<AppState>().performSearch(_searchCtrl.text);
    });
    // Show initial file setup after first frame
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _showInitialSetup();
    });
  }

  @override
  void dispose() {
    _pipTimer?.cancel();
    _alarmChecker?.cancel();
    _searchCtrl.dispose();
    _searchFocus.dispose();
    super.dispose();
  }

  void _showInitialSetup() {
    final state = context.read<AppState>();
    if (state.currentFilePath != null) return;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => _InitialSetupDialog(),
    );
  }

  void _onTabSelected(int index) {
    setState(() => _currentIndex = index);
  }

  void _nextTab() {
    setState(() => _currentIndex = (_currentIndex + 1) % _pages.length);
  }

  void _prevTab() {
    setState(() => _currentIndex = (_currentIndex - 1 + _pages.length) % _pages.length);
  }

  void _navigateToRecycleBin() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const RecycleBinPage()),
    );
  }

  void _navigateToSettings() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const SettingsPage()),
    );
  }

  void _navigateToGraph() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const GraphPage()),
    );
  }

  /// Multiple PIP overlays for active timers/stopwatches in bottom left corner
  Widget _buildGlobalPip(AppState state) {
    // ignore: unused_local_variable
    final pipTickVal = _pipTick;
    final now = DateTime.now();
    
    final activeTimers = state.timers.where((t) => t.isActive && t.remainingSeconds != null && t.deletedAt == null).toList();
    final activeSws = state.stopwatches.where((s) => s.isActive && s.isRunning && s.deletedAt == null).toList();

    if (activeTimers.isEmpty && activeSws.isEmpty) return const SizedBox.shrink();

    final pips = <Widget>[];
    for (final t in activeTimers) {
      final elapsedSinceUpdate = now.difference(t.modifiedAt).inSeconds;
      final liveRemaining = (t.remainingSeconds! - elapsedSinceUpdate).clamp(0, 86400);
      pips.add(Container(
        margin: const EdgeInsets.only(bottom: 4),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: AppTheme.timeColor.withAlpha(200),
          borderRadius: BorderRadius.circular(8),
          boxShadow: [BoxShadow(color: AppTheme.timeColor.withAlpha(60), blurRadius: 6)],
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.timer_rounded, size: 12, color: Colors.white),
          const SizedBox(width: 6),
          Text(t.title, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Colors.white)),
          const SizedBox(width: 6),
          Text(_fmtSeconds(liveRemaining), style: AppFonts.headingStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white)),
          const SizedBox(width: 4),
          GestureDetector(
            onTap: () {
              state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title, intervals: t.intervals, finishSound: t.finishSound, isActive: false, remainingSeconds: null, deletedAt: t.deletedAt));
            },
            child: Icon(Icons.close_rounded, size: 14, color: Colors.white70),
          ),
        ]),
      ));
    }
    for (final s in activeSws) {
      final elapsedSinceUpdate = now.difference(s.modifiedAt).inMilliseconds;
      final liveElapsed = s.elapsedMs + elapsedSinceUpdate;
      pips.add(Container(
        margin: const EdgeInsets.only(bottom: 4),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: AppTheme.timeColor.withAlpha(200),
          borderRadius: BorderRadius.circular(8),
          boxShadow: [BoxShadow(color: AppTheme.timeColor.withAlpha(60), blurRadius: 6)],
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.stop_circle_rounded, size: 12, color: Colors.white),
          const SizedBox(width: 6),
          Text(s.title, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Colors.white)),
          const SizedBox(width: 6),
          Text(_fmtMs(liveElapsed), style: AppFonts.headingStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white)),
          const SizedBox(width: 4),
          GestureDetector(
            onTap: () {
              state.updateStopwatch(StopwatchItem(id: s.id, createdAt: s.createdAt, modifiedAt: DateTime.now(), title: s.title, lapTimesMs: s.lapTimesMs, isRunning: false, elapsedMs: s.elapsedMs, finishSound: s.finishSound, isActive: false, deletedAt: s.deletedAt));
            },
            child: Icon(Icons.close_rounded, size: 14, color: Colors.white70),
          ),
        ]),
      ));
    }

    return Positioned(
      left: 12, bottom: 12,
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: pips),
    );
  }

  String _fmtSeconds(int seconds) {
    final h = seconds ~/ 3600;
    final m = (seconds % 3600) ~/ 60;
    final s = seconds % 60;
    if (h > 0) return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  String _fmtMs(int ms) {
    final m = ms ~/ 60000;
    final s = (ms % 60000) ~/ 1000;
    final cs = (ms % 1000) ~/ 10;
    final h = ms ~/ 3600000;
    if (h > 0) return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}.${cs.toString().padLeft(2, '0')}';
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}.${cs.toString().padLeft(2, '0')}';
  }

  /// Shows active time notifications as dismissable banners.
  /// Auto-dismiss is handled by AppState.addNotification().
  Widget _buildNotificationOverlay(AppState state) {
    final notifications = state.activeNotifications;
    if (notifications.isEmpty) return const SizedBox.shrink();

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: notifications.map((n) {
        final isAlarm = n.type == 'alarm';
        final color = isAlarm ? AppTheme.tasksColor : AppTheme.timeColor;
        return Dismissible(
          key: ValueKey(n.id),
          direction: DismissDirection.up,
          onDismissed: (_) => state.dismissNotification(n.id),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [color.withAlpha(40), color.withAlpha(15)],
                begin: Alignment.topCenter, end: Alignment.bottomCenter,
              ),
              border: Border(bottom: BorderSide(color: color.withAlpha(80))),
            ),
            child: Row(children: [
              Container(
                width: 36, height: 36,
                decoration: BoxDecoration(
                  color: color.withAlpha(30),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  isAlarm ? Icons.alarm_rounded : Icons.timer_off_rounded,
                  size: 20, color: color,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(n.title,
                    style: AppFonts.headingStyle(fontSize: 13,
                        fontWeight: FontWeight.w700, color: color),
                  ),
                  const SizedBox(height: 1),
                  Text(n.body,
                    style: TextStyle(fontSize: 11, color: AppTheme.textSec(context)),
                  ),
                ],
              )),
              GestureDetector(
                onTap: () => state.dismissNotification(n.id),
                child: Icon(Icons.close_rounded, size: 18, color: AppTheme.textHin(context)),
              ),
            ]),
          ),
        );
      }).toList(),
    );
  }

  /// Periodically checks if any enabled alarms should fire.
  void _checkAlarms() {
    final state = context.read<AppState>();
    final now = DateTime.now();
    // Early return if no active alarms exist
    final hasAlarms = state.alarmClocks.any((a) => a.deletedAt == null && a.isEnabled && a.isActive);
    if (!hasAlarms) return;

    // Clear fired IDs on a new day
    final todayKey = '${now.year}_${now.month}_${now.day}';
    if (!_firedAlarmIds.any((k) => k.contains(todayKey))) {
      _firedAlarmIds.clear();
    }

    for (final alarm in state.alarmClocks) {
      if (alarm.deletedAt != null || !alarm.isEnabled || !alarm.isActive) continue;
      // Check if alarm time is within the last 30 seconds and not already fired today
      final diff = now.difference(alarm.alarmTime);
      final alarmKey = '${alarm.id}_${alarm.alarmTime.year}_${alarm.alarmTime.month}_${alarm.alarmTime.day}';
      if (diff.inSeconds >= 0 && diff.inSeconds < 30 && !_firedAlarmIds.contains(alarmKey)) {
        _firedAlarmIds.add(alarmKey);
        HapticFeedback.heavyImpact();
        if (alarm.sound != 'none') {
          SoundService().play(alarm.sound, volume: state.defaultSoundVolume);
        }
        state.addNotification(TimeNotification(
          id: state.generateId(),
          title: alarm.title,
          body: 'Alarm • ${DateFormat('HH:mm').format(alarm.alarmTime)}${alarm.sound != 'none' ? ' • ${alarm.sound}' : ''}',
          type: 'alarm',
          sound: alarm.sound,
          createdAt: DateTime.now(),
        ));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();

    // Handle navigation requests from search
    if (state.navTargetTab != null && state.navTargetTab != _currentIndex + 1) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) setState(() => _currentIndex = (state.navTargetTab! - 1).clamp(0, 4));
      });
    }

    return CallbackShortcuts(
      bindings: _buildShortcutBindings(state),
      child: Focus(autofocus: true, child: Scaffold(
        backgroundColor: AppTheme.contentBg(context),
        appBar: YugaTopBar(
          onRecycleBinTap: _navigateToRecycleBin,
          onSettingsTap: _navigateToSettings,
          onGraphTap: _navigateToGraph,
          onSearchTap: () => setState(() => _searchOpen = !_searchOpen),
          isSearchOpen: _searchOpen,
          searchCtrl: _searchCtrl,
          searchFocus: _searchFocus,
        ),
        body: Stack(children: [
          Column(children: [
            // Notification overlay for time alerts
            _buildNotificationOverlay(state),
            // Search bar overlay when open
            if (_searchOpen) _buildSearchOverlay(state),
            Expanded(
              child: IndexedStack(
                index: _currentIndex,
                children: _pages,
              ),
            ),
          ]),
          // PIP overlays for active timers/stopwatches in bottom left
          _buildGlobalPip(state),
        ]),
        bottomNavigationBar: YugaBottomNav(
          currentIndex: _currentIndex,
          onTap: _onTabSelected,
        ),
        floatingActionButton: _buildFabs(),
        floatingActionButtonLocation: FloatingActionButtonLocation.endFloat,
      )),
    );
  }

  Widget _buildSearchOverlay(AppState state) {
    return Container(
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5)),
      ),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: TextField(
            controller: _searchCtrl,
            focusNode: _searchFocus,
            autofocus: true,
            decoration: InputDecoration(
              hintText: 'Search across all menus...',
              prefixIcon: const Icon(Icons.search_rounded, color: AppTheme.searchColor, size: 20),
              suffixIcon: Row(mainAxisSize: MainAxisSize.min, children: [
                if (_searchCtrl.text.isNotEmpty)
                  IconButton(icon: const Icon(Icons.clear_rounded, size: 18), onPressed: () { _searchCtrl.clear(); state.clearSearch(); }),
                IconButton(icon: Icon(Icons.close_rounded, size: 18, color: AppTheme.textSec(context)), onPressed: () => setState(() { _searchOpen = false; _searchCtrl.clear(); state.clearSearch(); })),
              ]),
              hintStyle: TextStyle(color: AppTheme.textHin(context)),
              isDense: true,
              filled: true,
              fillColor: AppTheme.surface(context),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide.none),
            ),
            style: AppFonts.bodyStyle(fontSize: 14, color: AppTheme.textPri(context)),
          ),
        ),
        if (_searchCtrl.text.isNotEmpty || state.searchResults.isNotEmpty || state.searchFilters.isNotEmpty)
          Container(
            constraints: const BoxConstraints(maxHeight: 300),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              // Filter chips
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                child: Row(children: [
                  _quickFilterChip('All', null, state),
                  _quickFilterChip('Dict', YugaObjectType.dictionaryEntry, state),
                  _quickFilterChip('Calendar', YugaObjectType.appointment, state),
                  _quickFilterChip('Tasks', YugaObjectType.task, state),
                  _quickFilterChip('Notes', YugaObjectType.note, state),
                ]),
              ),
              // Results
              if (state.searchResults.isNotEmpty)
                Flexible(
                  child: ListView.builder(
                    shrinkWrap: true,
                    itemCount: state.searchResults.length.clamp(0, 8),
                    itemBuilder: (ctx, i) {
                      final r = state.searchResults[i];
                      final color = AppTheme.colorForMenu(r.type.name);
                      return ListTile(
                        dense: true,
                        leading: Container(width: 28, height: 28,
                          decoration: BoxDecoration(color: color.withAlpha(30), borderRadius: BorderRadius.circular(6)),
                          child: Icon(_iconForSearchType(r.type), size: 14, color: color)),
                        title: Text(r.title, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                        subtitle: Text(r.subtitle, style: TextStyle(fontSize: 10, color: AppTheme.textHin(context))),
                        trailing: Text(r.menuLabel, style: TextStyle(fontSize: 10, color: color)),
                        onTap: () {
                          _searchOpen = false;
                          _searchCtrl.clear();
                          int tabIndex;
                          switch (r.menuLabel) {
                            case 'Dictionary': tabIndex = 3; break;
                            case 'Calendar': tabIndex = 2; break;
                            case 'Tasks': tabIndex = 1; break;
                            case 'Notes': tabIndex = 0; break;
                            default: tabIndex = 0;
                          }
                          state.requestNavigation(tabIndex + 1, r.id);
                          setState(() {});
                        },
                      );
                    },
                  ),
                ),
            ]),
          ),
      ]),
    );
  }

  Widget _quickFilterChip(String label, YugaObjectType? type, AppState state) {
    final isActive = type == null ? state.searchFilters.isEmpty : state.searchFilters.contains(type);
    final color = type != null ? AppTheme.colorForMenu(type.name) : AppTheme.searchColor;
    return GestureDetector(
      onTap: () {
        if (HardwareKeyboard.instance.isShiftPressed) {
          if (type == null) { state.clearSearchFilters(); }
          else { state.toggleSearchFilter(type); }
        } else {
          state.clearSearchFilters();
          if (type != null) state.toggleSearchFilter(type);
        }
      },
      child: Container(
        margin: const EdgeInsets.only(right: 4),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: isActive ? color.withAlpha(30) : AppTheme.surface(context),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isActive ? color.withAlpha(150) : AppTheme.border(context), width: 0.5),
        ),
        child: Text(label, style: TextStyle(fontSize: 11, color: isActive ? color : AppTheme.textSec(context), fontWeight: isActive ? FontWeight.w600 : FontWeight.w400)),
      ),
    );
  }

  IconData _iconForSearchType(YugaObjectType t) {
    switch (t) {
      case YugaObjectType.dictionaryEntry: return Icons.book_rounded;
      case YugaObjectType.appointment: return Icons.calendar_today;
      case YugaObjectType.task: return Icons.task_alt;
      case YugaObjectType.note: return Icons.sticky_note_2_outlined;
      default: return Icons.search_rounded;
    }
  }

  Widget _buildFabs() {
    Color color;
    switch (_currentIndex) {
      case 0: color = AppTheme.notesAccent(context); break;
      case 1: color = AppTheme.tasksColor; break;
      case 2: color = AppTheme.calendarColor; break;
      case 3: color = AppTheme.dictionaryColor; break;
      case 4: color = AppTheme.timeColor; break;
      default: color = AppTheme.calendarColor;
    }

    // Menu-specific new-item icon and label
    IconData newIcon;
    String newItemLabel;
    String newFolderLabel;
    switch (_currentIndex) {
      case 0: newIcon = Icons.note_add_rounded; newItemLabel = 'New Note (Ctrl+N)'; newFolderLabel = 'New Folder'; break;
      case 1: newIcon = Icons.add_task_rounded; newItemLabel = 'New Task (Ctrl+N)'; newFolderLabel = 'New Folder'; break;
      case 2: newIcon = Icons.add_circle_outline_rounded; newItemLabel = 'New Appointment (Ctrl+N)'; newFolderLabel = 'New Calendar'; break;
      case 3: newIcon = Icons.menu_book_rounded; newItemLabel = 'New Entry (Ctrl+N)'; newFolderLabel = 'New Dictionary'; break;
      case 4: newIcon = Icons.add_rounded; newItemLabel = 'New Time Item'; newFolderLabel = 'New Folder'; break;
      default: newIcon = Icons.add_rounded; newItemLabel = 'New Item (Ctrl+N)'; newFolderLabel = 'New Folder';
    }

    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          // New folder button (smaller, left of new-button)
          AppTheme.maybeTooltip(context, newFolderLabel,
            GestureDetector(
              onTap: () => _createNewFolder(),
              child: Container(
                width: 38, height: 38,
                margin: const EdgeInsets.only(right: 8),
                decoration: BoxDecoration(
                  color: color.withAlpha(140),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(Icons.create_new_folder_rounded, color: Colors.white, size: 20),
              ),
            ),
          ),
          // New file/item button
          AppTheme.maybeTooltip(context, newItemLabel,
            GestureDetector(
              onTap: () => _createNewItem(),
              child: Container(
                width: 48, height: 48,
                decoration: BoxDecoration(
                  color: color.withAlpha(220),
                  borderRadius: BorderRadius.circular(14),
                  boxShadow: [BoxShadow(color: color.withAlpha(80), blurRadius: 8, offset: const Offset(0, 3))],
                ),
                child: Icon(newIcon, color: Colors.white, size: 28),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _createNewFolder() {
    final state = context.read<AppState>();
    switch (_currentIndex) {
      case 0:
        _showFolderCreationDialog(state, 'note');
        break;
      case 1:
        _showFolderCreationDialog(state, 'task');
        break;
      case 2:
        _showFolderCreationDialog(state, 'calendar');
        break;
      case 3:
        _showFolderCreationDialog(state, 'dictionary');
        break;
      case 4:
        // Time tab - create folder
        _showFolderCreationDialog(state, 'time');
        break;
    }
  }

  void _showFolderCreationDialog(AppState state, String type) {
    final nameCtrl = TextEditingController();
    final labels = {'note': 'Note Folder', 'task': 'Task Folder', 'calendar': 'Calendar', 'dictionary': 'Dictionary', 'time': 'Time Folder'};
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('New ${labels[type] ?? 'Folder'}',
            style: AppFonts.headingStyle(fontWeight: FontWeight.w600)),
        content: TextField(
          controller: nameCtrl,
          decoration: const InputDecoration(labelText: 'Name'),
          autofocus: true,
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () {
            if (nameCtrl.text.trim().isNotEmpty) {
              switch (type) {
                case 'note':
                  state.addNoteFolder(NoteFolder(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(),
                  ));
                  break;
                case 'task':
                  state.addTaskFolder(TaskFolder(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(),
                  ));
                  break;
                case 'calendar':
                  state.addCalendar(Calendar(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(),
                  ));
                  break;
                case 'dictionary':
                  state.addDictionary(Dictionary(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(),
                  ));
                  break;
                case 'time':
                  state.addTimeElementFolder(TimeElementFolder(
                    id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
                    name: nameCtrl.text.trim(),
                  ));
                  break;
              }
              Navigator.pop(ctx);
            }
          }, child: const Text('Create')),
        ],
      ),
    );
  }

  void _createNewItem() {
    final state = context.read<AppState>();

    switch (_currentIndex) {
      case 0: // Notes
        _createNote(state);
        break;
      case 1: // Tasks
        _createTask(state);
        break;
      case 2: // Calendar
        _createAppointmentFull(state);
        break;
      case 3: // Dictionary
        _createDictionaryEntry(state);
        break;
      case 4: // Time - show create options
        _showTimeCreateOptions(state);
        break;
    }
  }

  void _showTimeCreateOptions(AppState state) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(tr('New Time Element'), style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          const SizedBox(height: 12),
          ListTile(
            leading: Icon(Icons.timer_rounded, color: AppTheme.timeColor),
            title: Text(state.timeElementName('timer')),
            onTap: () { Navigator.pop(ctx); state.addTimer(TimerItem(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), title: '${state.timeElementName('timer')} ${state.timers.length + 1}', intervals: [TimerInterval(id: state.generateId(), durationSeconds: 60)], folderId: state.selectedTimeFolderId)); },
          ),
          ListTile(
            leading: Icon(Icons.stop_circle_rounded, color: AppTheme.timeColor),
            title: Text(state.timeElementName('stopwatch')),
            onTap: () { Navigator.pop(ctx); state.addStopwatch(StopwatchItem(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), title: '${state.timeElementName('stopwatch')} ${state.stopwatches.length + 1}', folderId: state.selectedTimeFolderId)); },
          ),
          ListTile(
            leading: Icon(Icons.public_rounded, color: AppTheme.timeColor),
            title: Text(state.timeElementName('worldClock')),
            onTap: () { Navigator.pop(ctx); _showQuickWorldClockDialog(state); },
          ),
          ListTile(
            leading: Icon(Icons.alarm_rounded, color: AppTheme.timeColor),
            title: Text(state.timeElementName('alarm')),
            onTap: () { Navigator.pop(ctx); _showQuickAlarmDialog(state); },
          ),
        ]),
      ),
    );
  }

  void _showQuickWorldClockDialog(AppState state) {
    String tz = state.defaultTimeZone;
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('New ${state.timeElementName('worldClock')}', style: TextStyle(color: AppTheme.timeColor, fontWeight: FontWeight.w600)),
      content: DropdownButtonFormField<String>( style: AppFonts.menuStyle(),
        initialValue: tz,
        decoration: const InputDecoration(labelText: 'Time Zone'),
        items: _timeZones.map((t) => DropdownMenuItem(value: t, child: Text(t, style: const TextStyle(fontSize: 12)))).toList(),
        onChanged: (v) => setDlg(() => tz = v ?? tz),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final count = state.worldClocks.where((w) => w.deletedAt == null).length;
          state.addWorldClock(WorldClockItem(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
              title: '${state.timeElementName('worldClock')} ${count + 1}', timezone: tz, folderId: state.selectedTimeFolderId));
          Navigator.pop(ctx);
        }, child: const Text('Create')),
      ],
    )));
  }

  void _showQuickAlarmDialog(AppState state) {
    final now = DateTime.now();
    DateTime alarmTime = DateTime(now.year, now.month, now.day, now.hour, now.minute).add(const Duration(hours: 1));
    String sound = 'alarm';
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('New Alarm', style: TextStyle(color: AppTheme.timeColor, fontWeight: FontWeight.w600)),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          const Text('Time: ', style: TextStyle(fontSize: 14)),
          Text(DateFormat('HH:mm').format(alarmTime), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
          const Spacer(),
          TextButton(onPressed: () async {
            final t = await showTimePicker(context: ctx, initialTime: TimeOfDay.fromDateTime(alarmTime));
            if (t != null) setDlg(() => alarmTime = DateTime(alarmTime.year, alarmTime.month, alarmTime.day, t.hour, t.minute));
          }, child: const Text('Change')),
        ]),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>( style: AppFonts.menuStyle(),initialValue: sound, decoration: const InputDecoration(labelText: 'Sound', isDense: true),
          items: const [DropdownMenuItem(value: 'alarm', child: Text('alarm')), DropdownMenuItem(value: 'bell', child: Text('bell')), DropdownMenuItem(value: 'chime', child: Text('chime')), DropdownMenuItem(value: 'beep', child: Text('beep')), DropdownMenuItem(value: 'digital', child: Text('digital')), DropdownMenuItem(value: 'none', child: Text('none'))],
          onChanged: (v) => setDlg(() => sound = v ?? sound)),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final count = state.alarmClocks.where((a) => a.deletedAt == null).length;
          state.addAlarmClock(AlarmClockItem(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
              title: 'Alarm ${count + 1}', alarmTime: alarmTime, timezone: state.defaultTimeZone, sound: sound, folderId: state.selectedTimeFolderId));
          Navigator.pop(ctx);
        }, child: const Text('Create')),
      ],
    )));
  }

  Map<ShortcutActivator, VoidCallback> _buildShortcutBindings(AppState state) {
    // Default hardcoded shortcuts
    final bindings = <ShortcutActivator, VoidCallback>{
      const SingleActivator(LogicalKeyboardKey.keyN, control: true): () => _createNewItem(),
      const SingleActivator(LogicalKeyboardKey.keyN, control: true, shift: true): () => _createNewFolder(),
      const SingleActivator(LogicalKeyboardKey.keyF, control: true): () => setState(() { _searchOpen = !_searchOpen; if (_searchOpen) _searchFocus.requestFocus(); }),
      const SingleActivator(LogicalKeyboardKey.keyF, control: true, shift: true): () => setState(() { _searchOpen = !_searchOpen; if (_searchOpen) _searchFocus.requestFocus(); }),
      const SingleActivator(LogicalKeyboardKey.digit1, control: true): () => _onTabSelected(0),
      const SingleActivator(LogicalKeyboardKey.digit2, control: true): () => _onTabSelected(1),
      const SingleActivator(LogicalKeyboardKey.digit3, control: true): () => _onTabSelected(2),
      const SingleActivator(LogicalKeyboardKey.digit4, control: true): () => _onTabSelected(3),
      const SingleActivator(LogicalKeyboardKey.digit5, control: true): () => _onTabSelected(4),
      // Tab navigation
      const SingleActivator(LogicalKeyboardKey.tab, control: true): () => _nextTab(),
      const SingleActivator(LogicalKeyboardKey.tab, control: true, shift: true): () => _prevTab(),
    };
    // Overlay customizable shortcuts from settings
    try {
      final customMap = state.shortcutsMap;
      for (final entry in customMap.entries) {
        final action = entry.key;
        final keys = entry.value;
        final keyName = keys['key'];
        if (keyName == null) continue;
        final ctrl = keys['control'] == 'true';
        final shift = keys['shift'] == 'true';
        final alt = keys['alt'] == 'true';
        LogicalKeyboardKey? logicalKey;
        try {
          logicalKey = LogicalKeyboardKey(int.tryParse(keyName) ?? 0);
        } catch (_) {
          // Try named key lookup
          for (final k in LogicalKeyboardKey.knownLogicalKeys) {
            if (k.keyLabel == keyName || k.debugName == keyName) {
              logicalKey = k;
              break;
            }
          }
        }
        if (logicalKey == null) continue;
        VoidCallback? callback;
        switch (action) {
          case 'newItem': callback = () => _createNewItem(); break;
          case 'newFolder': callback = () => _createNewFolder(); break;
          case 'search': callback = () => _onTabSelected(0); break;
          case 'notes': callback = () => _onTabSelected(1); break;
          case 'tasks': callback = () => _onTabSelected(2); break;
          case 'calendar': callback = () => _onTabSelected(3); break;
          case 'dictionary': callback = () => _onTabSelected(4); break;
        }
        if (callback != null) {
          bindings[SingleActivator(logicalKey, control: ctrl, shift: shift, alt: alt)] = callback;
        }
      }
    } catch (_) {}
    return bindings;
  }

  void _createNote(AppState state) {
    final titleCtrl = TextEditingController();
    String? symbol;
    int? colorValue;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('New Note', style: AppFonts.headingStyle(
              fontWeight: FontWeight.w600, color: AppTheme.notesAccent(context))),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(labelText: 'Title'),
                autofocus: true,
              ),
              const SizedBox(height: 12),
              SymbolPickerChip(
                selectedSymbol: symbol,
                selectedColor: colorValue,
                onSymbolChanged: (v) => setDlg(() => symbol = v),
                onColorChanged: (v) => setDlg(() => colorValue = v),
              ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            TextButton(onPressed: () {
              if (titleCtrl.text.trim().isNotEmpty) {
                state.addNote(Note(
                  id: state.generateId(), createdAt: DateTime.now(),
                  modifiedAt: DateTime.now(), title: titleCtrl.text.trim(),
                  folderId: state.selectedNoteFolderId,
                  symbol: symbol, colorValue: colorValue,
                ));
                Navigator.pop(ctx);
              }
            }, child: const Text('Create')),
          ],
        ),
      ),
    );
  }

  void _createTask(AppState state) {
    final titleCtrl = TextEditingController();
    String? symbol;
    int? colorValue;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('New Task', style: AppFonts.headingStyle(
              fontWeight: FontWeight.w600, color: AppTheme.tasksColor)),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(labelText: 'Title'),
                autofocus: true,
              ),
              const SizedBox(height: 12),
              SymbolPickerChip(
                selectedSymbol: symbol,
                selectedColor: colorValue,
                onSymbolChanged: (v) => setDlg(() => symbol = v),
                onColorChanged: (v) => setDlg(() => colorValue = v),
              ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            TextButton(onPressed: () {
              if (titleCtrl.text.trim().isNotEmpty) {
                state.addTask(Task(
                  id: state.generateId(), createdAt: DateTime.now(),
                  modifiedAt: DateTime.now(), title: titleCtrl.text.trim(),
                  folderId: state.selectedTaskFolderId,
                  symbol: symbol, colorValue: colorValue,
                ));
                Navigator.pop(ctx);
              }
            }, child: const Text('Create')),
          ],
        ),
      ),
    );
  }

  void _createDictionaryEntry(AppState state) {
    final titleCtrl = TextEditingController();
    String? symbol;
    int? colorValue;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('New Dictionary Entry', style: AppFonts.headingStyle(
              fontWeight: FontWeight.w600, color: AppTheme.dictionaryColor)),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(labelText: 'Title'),
                autofocus: true,
              ),
              const SizedBox(height: 12),
              SymbolPickerChip(
                selectedSymbol: symbol,
                selectedColor: colorValue,
                onSymbolChanged: (v) => setDlg(() => symbol = v),
                onColorChanged: (v) => setDlg(() => colorValue = v),
              ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            TextButton(onPressed: () {
              if (titleCtrl.text.trim().isNotEmpty) {
                final dictId = state.selectedDictionaryId ??
                    state.defaultDictionaryId ??
                    (state.dictionaries.isNotEmpty ? state.dictionaries.first.id : '');
                state.addDictionaryEntry(DictionaryEntry(
                  id: state.generateId(), createdAt: DateTime.now(),
                  modifiedAt: DateTime.now(), title: titleCtrl.text.trim(),
                  dictionaryId: dictId,
                  symbol: symbol, colorValue: colorValue,
                ));
                Navigator.pop(ctx);
              }
            }, child: const Text('Create')),
          ],
        ),
      ),
    );
  }

  // Full appointment creation dialog with all edit options
  void _createAppointmentFull(AppState state) {
    final titleCtrl = TextEditingController();
    final cals = state.calendars.where((c) => c.deletedAt == null).toList();
    final now = DateTime.now();
    DateTime startTime = DateTime(now.year, now.month, now.day, now.hour, 0);
    DateTime endTime = startTime.add(Duration(minutes: state.defaultApptDuration));
    bool isAllDay = false;
    String selectedCalId = state.defaultCalendarId ?? (cals.isNotEmpty ? cals.first.id : '');
    int colorValue = 0xFF0094FF;
    String timeZone = state.defaultTimeZone;
    String? symbol;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('New Appointment',
              style: AppFonts.headingStyle(
                  fontWeight: FontWeight.w600, color: AppTheme.calendarColor)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'Title'),
                  autofocus: true,
                ),
                const SizedBox(height: 12),
                // Date picker
                Row(children: [
                  const Icon(Icons.calendar_today, size: 16, color: AppTheme.textSecondary),
                  const SizedBox(width: 8),
                  Text(DateFormat('EEE, MMM d, yyyy').format(startTime),
                      style: const TextStyle(fontSize: 14)),
                  const Spacer(),
                  TextButton(
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: startTime,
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
                // Time pickers (if not all day)
                if (!isAllDay) ...[
                  Row(children: [
                    const Icon(Icons.access_time_rounded, size: 16, color: AppTheme.textSecondary),
                    const SizedBox(width: 8),
                    Expanded(
                      child: InkWell(
                        onTap: () async {
                          final time = await showTimePicker(
                            context: ctx,
                            initialTime: TimeOfDay.fromDateTime(startTime),
                          );
                          if (time != null) {
                            setDlg(() {
                              startTime = DateTime(startTime.year, startTime.month, startTime.day, time.hour, time.minute);
                              final dur = endTime.difference(DateTime(endTime.year, endTime.month, endTime.day, startTime.hour, startTime.minute));
                              endTime = startTime.add(dur.isNegative ? Duration(minutes: state.defaultApptDuration) : dur);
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
                            context: ctx,
                            initialTime: TimeOfDay.fromDateTime(endTime),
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
                  const SizedBox(height: 8),
                ],
                // All day toggle
                Row(children: [
                  const Icon(Icons.wb_sunny_rounded, size: 16, color: AppTheme.textSecondary),
                  const SizedBox(width: 8),
                  const Text('All day', style: TextStyle(fontSize: 14)),
                  const Spacer(),
                  Switch(
                    value: isAllDay,
                    activeThumbColor: AppTheme.calendarColor,
                    onChanged: (v) => setDlg(() => isAllDay = v),
                  ),
                ]),
                const SizedBox(height: 8),
                // Calendar picker
                if (cals.isNotEmpty) ...[
                  Row(children: [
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
                  const SizedBox(height: 8),
                ],
                // Color picker
                Row(children: [
                  const Icon(Icons.palette_rounded, size: 16, color: AppTheme.textSecondary),
                  const SizedBox(width: 8),
                  const Text('Color', style: TextStyle(fontSize: 14)),
                  const Spacer(),
                  ...([0xFF0094FF, 0xFF00B512, 0xFFFFD800, 0xFFFF3030, 0xFF9B59B6, 0xFFFF9800, 0xFF00BCD4, 0xFFE91E63]
                      .map((c) => GestureDetector(
                    onTap: () => setDlg(() => colorValue = c),
                    child: Container(
                      width: 22, height: 22, margin: const EdgeInsets.only(left: 4),
                      decoration: BoxDecoration(
                        color: Color(c), shape: BoxShape.circle,
                        border: colorValue == c
                            ? Border.all(color: Colors.white, width: 2)
                            : null,
                      ),
                    ),
                  ))),
                ]),
                const SizedBox(height: 8),
                // Time zone dropdown
                Row(children: [
                  const Icon(Icons.public_rounded, size: 16, color: AppTheme.textSecondary),
                  const SizedBox(width: 8),
                  const Text('Time Zone', style: TextStyle(fontSize: 14)),
                  const Spacer(),
                  DropdownButton<String>( style: AppFonts.menuStyle(color: AppTheme.textPri(context)),
                    value: _timeZones.contains(timeZone) ? timeZone : 'UTC',
                    underline: const SizedBox(),
                    dropdownColor: AppTheme.menuBg(context),
                    items: _timeZones.map((tz) => DropdownMenuItem(value: tz, child: Text(tz, style: const TextStyle(fontSize: 12)))).toList(),
                    onChanged: (v) { if (v != null) timeZone = v; },
                  ),
                ]),
                const SizedBox(height: 12),
                // Symbol picker
                SymbolPickerChip(
                  selectedSymbol: symbol,
                  selectedColor: null,
                  onSymbolChanged: (v) => setDlg(() => symbol = v),
                  onColorChanged: (_) {},
                  symbolsToShow: 10,
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () {
                final title = titleCtrl.text.trim().isNotEmpty
                    ? titleCtrl.text.trim()
                    : 'Untitled';
                state.addAppointment(Appointment(
                  id: state.generateId(),
                  createdAt: DateTime.now(),
                  modifiedAt: DateTime.now(),
                  title: title,
                  startTime: startTime,
                  endTime: endTime,
                  isAllDay: isAllDay,
                  colorValue: colorValue,
                  calendarId: selectedCalId,
                  timeZone: timeZone,
                  symbol: symbol,
                ));
                Navigator.pop(ctx);
              },
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
  }
}

/// Initial setup dialog shown on first launch - Obsidian-inspired design.
class _InitialSetupDialog extends StatefulWidget {
  @override
  State<_InitialSetupDialog> createState() => _InitialSetupDialogState();
}

class _InitialSetupDialogState extends State<_InitialSetupDialog> {
  final _pathCtrl = TextEditingController(text: 'yuga_data.json');

  @override
  void dispose() {
    _pathCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickExistingFile() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['json', 'yuga'],
        allowCompression: true,
      );
      if (result != null && result.files.isNotEmpty && result.files.single.path != null) {
        if (mounted) {
          context.read<AppState>().loadFromFile(result.files.single.path!);
          Navigator.pop(context);
        }
      }
    } catch (_) {}
  }

  Future<void> _createNewFile() async {
    try {
      String? path = await FilePicker.platform.saveFile(
        dialogTitle: 'Create New Yuga File',
        fileName: 'yuga_data.json',
        type: FileType.custom,
        allowedExtensions: ['json'],
      );
      if (path != null && mounted) {
        context.read<AppState>().createNewFile(path);
        Navigator.pop(context);
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Dialog(
      backgroundColor: Colors.transparent,
      child: Container(
        width: 420,
        padding: const EdgeInsets.all(32),
        decoration: BoxDecoration(
          color: AppTheme.menuBg(context),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
          boxShadow: [
            BoxShadow(
              color: isDark ? Colors.black54 : Colors.black12,
              blurRadius: 40,
              offset: const Offset(0, 16),
            ),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Logo / icon
            Center(
              child: Container(
                width: 56, height: 56,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [AppTheme.calendarColor, AppTheme.searchColor],
                    begin: Alignment.topLeft, end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 28),
              ),
            ),
            const SizedBox(height: 20),
            Center(
              child: Text('Welcome to Yuga',
                  style: AppFonts.headingStyle(
                      fontWeight: FontWeight.w700, fontSize: 24,
                      color: AppTheme.textPri(context))),
            ),
            const SizedBox(height: 8),
            Center(
              child: Text(
                'Your interconnected knowledge workspace',
                style: AppFonts.bodyStyle(
                    fontSize: 13, color: AppTheme.textSec(context)),
                textAlign: TextAlign.center,
              ),
            ),
            const SizedBox(height: 28),
            // Action cards
            _actionCard(
              icon: Icons.add_rounded,
              title: 'Create New Vault',
              subtitle: 'Start fresh with a new data file',
              color: AppTheme.dictionaryColor,
              onTap: _createNewFile,
            ),
            const SizedBox(height: 10),
            _actionCard(
              icon: Icons.folder_open_rounded,
              title: 'Open Existing Vault',
              subtitle: 'Browse for an existing Yuga file',
              color: AppTheme.calendarColor,
              onTap: _pickExistingFile,
            ),
            const SizedBox(height: 20),
            // Manual path entry
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppTheme.surface(context),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppTheme.border(context), width: 0.5),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Or enter a path manually:',
                      style: TextStyle(fontSize: 11, color: AppTheme.textHin(context))),
                  const SizedBox(height: 6),
                  Row(children: [
                    Expanded(
                      child: TextField(
                        controller: _pathCtrl,
                        decoration: const InputDecoration(
                          isDense: true,
                          hintText: '/path/to/yuga_data.json',
                        ),
                        style: const TextStyle(fontSize: 13),
                        autofocus: true,
                        onSubmitted: (v) {
                          if (v.trim().isNotEmpty) {
                            context.read<AppState>().createNewFile(v.trim());
                            Navigator.pop(context);
                          }
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton(
                      icon: const Icon(Icons.arrow_forward_rounded, size: 20),
                      color: AppTheme.searchColor,
                      onPressed: () {
                        final path = _pathCtrl.text.trim();
                        if (path.isNotEmpty) {
                          context.read<AppState>().createNewFile(path);
                          Navigator.pop(context);
                        }
                      },
                    ),
                  ]),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _actionCard({
    required IconData icon,
    required String title,
    required String subtitle,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: color.withAlpha(15),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: color.withAlpha(60), width: 0.5),
        ),
        child: Row(children: [
          Container(
            width: 36, height: 36,
            decoration: BoxDecoration(
              color: color.withAlpha(30),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(icon, size: 20, color: color),
          ),
          const SizedBox(width: 14),
          Expanded(child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: AppFonts.headingStyle(
                  fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
              Text(subtitle, style: AppFonts.bodyStyle(
                  fontSize: 12, color: AppTheme.textSec(context))),
            ],
          )),
          Icon(Icons.chevron_right_rounded, color: color.withAlpha(150), size: 20),
        ]),
      ),
    );
  }
}
