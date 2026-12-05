import 'dart:async';
import '../services/app_fonts.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/time_folder.dart';
import '../models/time_item.dart';
import '../services/sound_service.dart';

const _sounds = ['none', 'bell', 'chime', 'alarm', 'beep', 'ringtone', 'digital'];

/// Time page with gallery list view for Timer, Stopwatch, World Clock, and Alarm Clock.
class TimePage extends StatefulWidget {
  const TimePage({super.key});
  @override
  State<TimePage> createState() => _TimePageState();
}

class _TimePageState extends State<TimePage> {
  Timer? _ticker;
  int _tickCount = 0;
  bool _sidebarExpanded = true;
  final Set<String> _expandedFolderIds = {};

  String? get _currentFolderId => context.read<AppState>().selectedTimeFolderId;

  void _navigateToFolder(String? folderId) {
    context.read<AppState>().setSelectedTimeFolder(folderId);
    if (folderId != null) _expandedFolderIds.add(folderId);
    setState(() {});
  }

  void _navigateUp() {
    final state = context.read<AppState>();
    final current = _currentFolderId;
    if (current == null) return;
    final folder = state.getTimeElementFolder(current);
    _navigateToFolder(folder?.parentFolderId);
  }

  List<TimeElementFolder> _getFolderPath(AppState state) {
    final path = <TimeElementFolder>[];
    String? current = _currentFolderId;
    while (current != null) {
      final f = state.getTimeElementFolder(current);
      if (f != null) { path.insert(0, f); current = f.parentFolderId; }
      else { break; }
    }
    return path;
  }

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(milliseconds: 50), (_) {
      if (mounted) setState(() => _tickCount++);
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }


  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(builder: (context, state, _) {
      var timers = state.timers.where((t) => t.deletedAt == null).toList();
      var stopwatches = state.stopwatches.where((s) => s.deletedAt == null).toList();
      var clocks = state.worldClocks.where((w) => w.deletedAt == null).toList();
      var alarms = state.alarmClocks.where((a) => a.deletedAt == null).toList();
      final selFolderId = _currentFolderId;
      if (selFolderId != null) {
        timers = timers.where((t) => t.folderId == selFolderId).toList();
        stopwatches = stopwatches.where((s) => s.folderId == selFolderId).toList();
        clocks = clocks.where((w) => w.folderId == selFolderId).toList();
        alarms = alarms.where((a) => a.folderId == selFolderId).toList();
      } else {
        timers = timers.where((t) => t.folderId == null).toList();
        stopwatches = stopwatches.where((s) => s.folderId == null).toList();
        clocks = clocks.where((w) => w.folderId == null).toList();
        alarms = alarms.where((a) => a.folderId == null).toList();
      }
      // Sort pinned items to the top within each category
      timers.sort((a, b) { if (a.isPinned && !b.isPinned) return -1; if (!a.isPinned && b.isPinned) return 1; return 0; });
      stopwatches.sort((a, b) { if (a.isPinned && !b.isPinned) return -1; if (!a.isPinned && b.isPinned) return 1; return 0; });
      clocks.sort((a, b) { if (a.isPinned && !b.isPinned) return -1; if (!a.isPinned && b.isPinned) return 1; return 0; });
      alarms.sort((a, b) { if (a.isPinned && !b.isPinned) return -1; if (!a.isPinned && b.isPinned) return 1; return 0; });
      return Column(children: [
        _buildHeader(state),
        Expanded(child: Row(children: [
          _buildFolderSidebar(state),
          Container(width: 0.5, color: AppTheme.border(context)),
          Expanded(child: _buildGallery(state, timers, stopwatches, clocks, alarms)),
        ])),
      ]);
    });
  }

  Widget _buildHeader(AppState state) {
    final path = _getFolderPath(state);
    return Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(color: AppTheme.menuBg(context), border: Border(bottom: BorderSide(color: AppTheme.border(context)))),
      child: Row(children: [
        GestureDetector(
          onTap: _currentFolderId != null ? () => _navigateUp() : null,
          child: Icon(Icons.arrow_back_rounded, size: 20,
              color: _currentFolderId != null ? AppTheme.timeColor : AppTheme.textHin(context)),
        ),
        const SizedBox(width: 6),
        Icon(Icons.timer_rounded, size: 20, color: AppTheme.timeColor),
        const SizedBox(width: 4),
        Expanded(child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
          GestureDetector(onTap: () => _navigateToFolder(null),
            child: Text('Time', style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600,
                color: _currentFolderId == null ? AppTheme.timeColor : AppTheme.textSec(context)), overflow: TextOverflow.ellipsis)),
          for (final f in path) ...[
            Text(' > ', style: TextStyle(color: AppTheme.textHin(context), fontSize: 14)),
            Flexible(child: GestureDetector(onTap: () => _navigateToFolder(f.id),
              child: Text(f.name, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600,
                  color: f.id == _currentFolderId ? AppTheme.timeColor : AppTheme.textSec(context)), overflow: TextOverflow.ellipsis))),
          ],
        ]))),
      ]));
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
    return Container(width: 200,
      decoration: BoxDecoration(color: AppTheme.surface(context),
          border: Border(right: BorderSide(color: AppTheme.border(context), width: 0.5))),
      child: Column(children: [
        Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: BoxDecoration(border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.3))),
          child: Row(children: [
            Icon(Icons.folder_rounded, size: 15, color: AppTheme.timeColor),
            const SizedBox(width: 6),
            Text('Folders', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
            const Spacer(),
            GestureDetector(onTap: () => setState(() => _sidebarExpanded = false),
              child: Icon(Icons.chevron_left_rounded, size: 16, color: AppTheme.textSec(context))),
          ])),
        Expanded(child: ListView(padding: const EdgeInsets.symmetric(vertical: 4), children: [
          Material(color: Colors.transparent, child: ListTile(dense: true, contentPadding: const EdgeInsets.only(left: 8, right: 4),
            leading: Icon(Icons.folder_open_rounded, size: 18,
                color: _currentFolderId == null ? AppTheme.timeColor : AppTheme.textSec(context)),
            title: Text('All Time Items', style: TextStyle(fontSize: 13,
                fontWeight: _currentFolderId == null ? FontWeight.w700 : FontWeight.w500,
                color: _currentFolderId == null ? AppTheme.timeColor : AppTheme.textPri(context))),
            selected: _currentFolderId == null,
            selectedTileColor: AppTheme.timeColor.withAlpha(15),
            onTap: () => _navigateToFolder(null),
          )),
          ..._buildFolderTreeEntries(state, null, 0),
        ])),
      ]));
  }

  List<Widget> _buildFolderTreeEntries(AppState state, String? parentId, int depth) {
    final subfolders = state.getTimeElementSubfolders(parentId);
    final widgets = <Widget>[];
    for (final f in subfolders) {
      final hasChildren = state.getTimeElementSubfolders(f.id).isNotEmpty;
      final isExpanded = _expandedFolderIds.contains(f.id);
      final isSelected = f.id == _currentFolderId;
      widgets.add(ListTile(dense: true, contentPadding: EdgeInsets.only(left: 4.0 + depth * 16.0, right: 4),
        leading: hasChildren
          ? GestureDetector(onTap: () => setState(() {
              if (isExpanded) { _expandedFolderIds.remove(f.id); }
              else { _expandedFolderIds.add(f.id); }
            }),
            child: Icon(isExpanded ? Icons.expand_more_rounded : Icons.chevron_right_rounded, size: 16, color: AppTheme.textHin(context)))
          : const SizedBox(width: 16),
        title: Row(children: [
          Icon(hasChildren && isExpanded ? Icons.folder_open_rounded : Icons.folder_rounded,
              size: 16, color: isSelected ? AppTheme.timeColor : AppTheme.textSec(context)),
          const SizedBox(width: 6),
          Expanded(child: Text(f.name, style: TextStyle(fontSize: 12.5,
              fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
              color: isSelected ? AppTheme.timeColor : AppTheme.textPri(context)), overflow: TextOverflow.ellipsis)),
          PopupMenuButton<String>(padding: EdgeInsets.zero, iconSize: 14,
            icon: Icon(Icons.more_horiz_rounded, size: 14, color: AppTheme.textHin(context)),
            color: AppTheme.menuBg(context),
            onSelected: (action) {
              if (action == 'rename') {
                _renameTimeFolder(state, f);
              } else if (action == 'delete') {
                state.deleteTimeElementFolder(f.id);
              } else if (action == 'newSub') {
                _createTimeFolder(state, parentId: f.id);
              }
            },
            itemBuilder: (_) => [
              PopupMenuItem(value: 'newSub', height: 30, child: Text('New Subfolder', style: TextStyle(fontSize: 12, color: AppTheme.timeColor))),
              PopupMenuItem(value: 'rename', height: 30, child: Text('Rename', style: TextStyle(fontSize: 12, color: AppTheme.textPri(context)))),
              PopupMenuItem(value: 'delete', height: 30, child: Text('Delete', style: TextStyle(fontSize: 12, color: AppTheme.tasksColor))),
            ],
          ),
        ]),
        selected: isSelected, selectedTileColor: AppTheme.timeColor.withAlpha(15),
        onTap: () => _navigateToFolder(f.id),
      ));
      if (isExpanded) widgets.addAll(_buildFolderTreeEntries(state, f.id, depth + 1));
    }
    return widgets;
  }

  void _createTimeFolder(AppState state, {String? parentId}) {
    final ctrl = TextEditingController();
    showDialog(context: context, builder: (ctx) => AlertDialog(
      title: Text('New Time Folder', style: TextStyle(color: AppTheme.timeColor)),
      content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            state.addTimeElementFolder(TimeElementFolder(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), name: ctrl.text.trim(), parentFolderId: parentId));
            Navigator.pop(ctx);
          }
        }, child: const Text('Create')),
      ],
    ));
  }

  void _renameTimeFolder(AppState state, TimeElementFolder folder) {
    final ctrl = TextEditingController(text: folder.name);
    showDialog(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Rename Folder'),
      content: TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            state.updateTimeElementFolder(TimeElementFolder(id: folder.id, createdAt: folder.createdAt, modifiedAt: DateTime.now(), name: ctrl.text.trim()));
            Navigator.pop(ctx);
          }
        }, child: const Text('Save')),
      ],
    ));
  }




  Widget _buildGallery(AppState state, List<TimerItem> timers, List<StopwatchItem> stopwatches, List<WorldClockItem> clocks, List<AlarmClockItem> alarms) {
    final allItems = <Widget>[];
    // Not grouped by type - mixed together
    for (final t in timers) { allItems.add(_TimerGalleryCard(timer: t, tick: _tickCount, dateFormat: state.dateFormat)); }
    for (final s in stopwatches) { allItems.add(_StopwatchGalleryCard(sw: s, tick: _tickCount)); }
    for (final c in clocks) { allItems.add(_WorldClockGalleryCard(clock: c, tick: _tickCount, defaultTz: state.defaultTimeZone, dateFormat: state.dateFormat)); }
    for (final a in alarms) { allItems.add(_AlarmClockGalleryCard(alarm: a, tick: _tickCount, dateFormat: state.dateFormat)); }
    
    if (allItems.isEmpty) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.timer_rounded, size: 48, color: AppTheme.timeColor.withAlpha(80)), const SizedBox(height: 12),
        Text('No time items', style: TextStyle(fontSize: 16, color: AppTheme.textSec(context))), const SizedBox(height: 4),
        Text('Create a timer, stopwatch, world clock, or alarm', style: TextStyle(fontSize: 12, color: AppTheme.textHin(context))),
      ]));
    }
    return LayoutBuilder(builder: (ctx, constraints) {
      final crossAxisCount = (constraints.maxWidth / 280).floor().clamp(1, 4);
      return ListView(padding: const EdgeInsets.all(12), children: _buildGrid(allItems, crossAxisCount));
    });
  }


  List<Widget> _buildGrid(List<Widget> cards, int crossAxisCount) {
    final rows = <Widget>[];
    for (int i = 0; i < cards.length; i += crossAxisCount) {
      final rowChildren = cards.skip(i).take(crossAxisCount).map((c) => Expanded(child: c)).toList();
      while (rowChildren.length < crossAxisCount) { rowChildren.add(const Expanded(child: SizedBox())); }
      rows.add(Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: rowChildren)));
    }
    return rows;
  }
}

// --- Timer Gallery Card ---
class _TimerGalleryCard extends StatefulWidget {
  final TimerItem timer;
  final int tick;
  final String dateFormat;
  const _TimerGalleryCard({required this.timer, required this.tick, this.dateFormat = 'EEE, MMM d'});
  @override
  State<_TimerGalleryCard> createState() => _TimerGalleryCardState();
}

class _TimerGalleryCardState extends State<_TimerGalleryCard> {
  Timer? _countdownTimer;
  int? _remaining;
  int? _currentIntervalIdx;
  int? _currentRepeatCount;
  bool _isRunning = false;

  @override
  void initState() {
    super.initState();
    _remaining = widget.timer.remainingSeconds;
    _currentIntervalIdx = widget.timer.currentIntervalIndex;
    _currentRepeatCount = widget.timer.currentRepeatCount;
    if (widget.timer.remainingSeconds != null && widget.timer.isActive) { _isRunning = true; _startCountdown(); }
  }

  @override
  void didUpdateWidget(_TimerGalleryCard old) {
    super.didUpdateWidget(old);
    if (widget.timer.id != old.timer.id) {
      _countdownTimer?.cancel();
      _remaining = widget.timer.remainingSeconds;
      _currentIntervalIdx = widget.timer.currentIntervalIndex;
      _currentRepeatCount = widget.timer.currentRepeatCount;
      _isRunning = widget.timer.isActive && widget.timer.remainingSeconds != null;
      if (_isRunning) _startCountdown();
    }
  }

  @override
  void dispose() { _countdownTimer?.cancel(); super.dispose(); }

  void _startCountdown() {
    _countdownTimer?.cancel();
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() {
        if (_remaining != null && _remaining! > 0) { _remaining = _remaining! - 1; }
        else { _countdownTimer?.cancel(); _isRunning = false; _advanceInterval(); }
      });
    });
  }

  void _advanceInterval() {
    final intervals = widget.timer.intervals;
    if (intervals.isEmpty) return;
    int idx = (_currentIntervalIdx ?? 0);
    int rep = (_currentRepeatCount ?? 1);
    if (rep < intervals[idx].repeatCount) {
      rep++; _remaining = intervals[idx].durationSeconds; _currentRepeatCount = rep;
      _startCountdown(); _isRunning = true;
    } else {
      idx++;
      if (idx < intervals.length) { _currentIntervalIdx = idx; _currentRepeatCount = 1; _remaining = intervals[idx].durationSeconds;
        _startCountdown(); _isRunning = true; }
      else {
        // Check for loop all intervals
        final t = widget.timer;
        if (t.loopCount > 0) {
          final newLoopIdx = (t.currentLoopIndex ?? 0) + 1;
          if (newLoopIdx < t.loopCount) {
            // Loop again - restart from first interval without calling _syncToState
            _currentIntervalIdx = 0;
            _currentRepeatCount = 1;
            _remaining = intervals.first.durationSeconds;
            _startCountdown();
            _isRunning = true;
            final state = context.read<AppState>();
            state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
                intervals: t.intervals, finishSound: t.finishSound, isActive: true,
                remainingSeconds: _remaining, currentIntervalIndex: 0,
                currentRepeatCount: 1, loopCount: t.loopCount, currentLoopIndex: newLoopIdx,
                isPinned: t.isPinned, deletedAt: t.deletedAt));
            return; // skip the trailing _syncToState call
          }
        }
        // All intervals complete
        _isRunning = false;
        _remaining = null;
        _currentIntervalIdx = null;
        _currentRepeatCount = null;
        _fireTimerFinished();
      }
    }
    _syncToState();
  }

  void _fireTimerFinished() {
    final state = context.read<AppState>();
    HapticFeedback.heavyImpact();
    if (widget.timer.finishSound != 'none') {
      SoundService().play(widget.timer.finishSound, volume: state.defaultSoundVolume);
    }
    state.addNotification(TimeNotification(
      id: state.generateId(),
      title: widget.timer.title,
      body: 'Timer finished${widget.timer.finishSound != 'none' ? ' â€¢ ${widget.timer.finishSound}' : ''}',
      type: 'timer',
      sound: widget.timer.finishSound,
      createdAt: DateTime.now(),
    ));
    // _syncToState() called after this will handle state deactivation
  }

  void _skipInterval() {
    _countdownTimer?.cancel();
    _advanceInterval();
    setState(() {});
  }

  void _syncToState() {
    final state = context.read<AppState>();
    final t = widget.timer;
    state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
        intervals: t.intervals, finishSound: t.finishSound, isActive: _isRunning,
        remainingSeconds: _remaining, currentIntervalIndex: _currentIntervalIdx,
        currentRepeatCount: _currentRepeatCount, loopCount: t.loopCount, currentLoopIndex: t.currentLoopIndex,
        isPinned: t.isPinned, deletedAt: t.deletedAt));
  }

  void _togglePlayPause() {
    if (_isRunning) { _countdownTimer?.cancel(); _isRunning = false; }
    else {
      if (_remaining == null || _remaining! <= 0) {
        final intervals = widget.timer.intervals;
        if (intervals.isNotEmpty) { _currentIntervalIdx = 0; _currentRepeatCount = 1; _remaining = intervals.first.durationSeconds; }
      }
      _isRunning = true; _startCountdown();
    }
    _syncToState(); setState(() {});
  }

  void _stop() {
    _countdownTimer?.cancel(); _remaining = null; _isRunning = false;
    _currentIntervalIdx = null; _currentRepeatCount = null;
    _syncToState(); setState(() {});
  }

  void _adjustDigit(int position, int delta) {
    // position: 0=seconds ones, 1=seconds tens, 2=minutes ones, 3=minutes tens, 4=hours ones
    final current = _remaining ?? widget.timer.totalDurationSeconds;
    final multipliers = [1, 10, 60, 600, 3600];
    final newVal = (current + delta * multipliers[position]).clamp(0, 86399);
    setState(() => _remaining = newVal);
  }

  void _pickFinishSound() {
    String current = widget.timer.finishSound;
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('Finish Sound', style: TextStyle(color: AppTheme.timeColor)),
      content: Column(mainAxisSize: MainAxisSize.min, children: _sounds.map((s) => ListTile(
        title: Text(s), trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          IconButton(icon: Icon(Icons.play_circle_rounded, size: 20, color: AppTheme.timeColor),
              onPressed: () => SoundService().preview(s)),
          if (current == s) const SizedBox(width: 4),
          if (current == s) Icon(Icons.check_rounded, color: AppTheme.timeColor),
        ]),
        onTap: () => setDlg(() => current = s),
      )).toList()),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final state = context.read<AppState>();
          final t = widget.timer;
          state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
              intervals: t.intervals, finishSound: current, isActive: t.isActive,
              remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
              currentRepeatCount: t.currentRepeatCount, isPinned: t.isPinned, deletedAt: t.deletedAt));
          Navigator.pop(ctx);
        }, child: const Text('OK')),
      ],
    )));
  }

  void _moveToBin() {
    final state = context.read<AppState>();
    _countdownTimer?.cancel();
    final t = widget.timer;
    state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
        intervals: t.intervals, finishSound: t.finishSound, isActive: false,
        remainingSeconds: null, currentIntervalIndex: null, currentRepeatCount: null, isPinned: t.isPinned, deletedAt: DateTime.now()));
  }

  @override
  Widget build(BuildContext context) {
    final total = widget.timer.totalDurationSeconds;
    final display = _remaining ?? total;
    final progress = total > 0 ? (total - display) / total : 0.0;
    final intervals = widget.timer.intervals;

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.space): _togglePlayPause,
        const SingleActivator(LogicalKeyboardKey.delete): _moveToBin,
      },
      child: Focus(autofocus: false, child: GestureDetector(
        onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
        child: Container(margin: const EdgeInsets.symmetric(horizontal: 4), padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.timeColor.withAlpha(_isRunning ? 120 : 30))),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        // Title + X + sound indicator
        Row(children: [
          Expanded(child: Text(widget.timer.title, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context)), overflow: TextOverflow.ellipsis)),
          GestureDetector(
            onTap: () => context.read<AppState>().toggleTimerPin(widget.timer.id),
            child: Icon(widget.timer.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 16,
                color: widget.timer.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context)),
          ),
          const SizedBox(width: 4),
          GestureDetector(onTap: _pickFinishSound, child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2), margin: const EdgeInsets.only(right: 6),
            decoration: BoxDecoration(color: AppTheme.timeColor.withAlpha(20), borderRadius: BorderRadius.circular(4)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.music_note_rounded, size: 10, color: AppTheme.timeColor),
              const SizedBox(width: 2),
              Text(widget.timer.finishSound, style: TextStyle(fontSize: 9, color: AppTheme.timeColor)),
            ]))),
          GestureDetector(onTap: _moveToBin, child: Icon(Icons.close_rounded, size: 18, color: AppTheme.tasksColor.withAlpha(180))),
        ]),
        const SizedBox(height: 10),
        // Redesigned: Circle left, numbers right, bigger font, + above / - below
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            // Progress Circle with smooth animation
            SizedBox(width: 100, height: 100, child: Stack(alignment: Alignment.center, children: [
              SizedBox(width: 100, height: 100, child: TweenAnimationBuilder<double>(
                tween: Tween<double>(begin: progress, end: progress),
                duration: const Duration(milliseconds: 500),
                curve: Curves.easeOutCubic,
                builder: (ctx, val, _) => CircularProgressIndicator(
                  value: val, strokeWidth: 6, valueColor: AlwaysStoppedAnimation<Color>(AppTheme.timeColor),
                  backgroundColor: AppTheme.timeColor.withAlpha(30)),
              )),
              // Animated elapsed/remaining ratio text inside circle
              Column(mainAxisSize: MainAxisSize.min, children: [
                AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          switchInCurve: Curves.easeOut,
          switchOutCurve: Curves.easeIn,
          transitionBuilder: (child, anim) => FadeTransition(opacity: anim, child: child),
          child: Text(_fmtDurationShort(display), key: ValueKey('timer_$display'),
                      style: AppFonts.headingStyle(fontSize: 12, fontWeight: FontWeight.w600,
                          color: AppTheme.timeColor, fontFeatures: [const FontFeature.tabularFigures()])),
                ),
                Text('of ${_fmtDurationShort(total)}', style: TextStyle(fontSize: 8, color: AppTheme.textHin(context))),
              ]),
            ])),
            const SizedBox(width: 12),
            // Numbers right of circle with + above / - below per column
            _buildLargeDigitColumn((display ~/ 3600) ~/ 10, (display ~/ 3600) % 10, 'H',
                (d) => _adjustDigit(4, d * 10), (d) => _adjustDigit(4, d)),
            Text(':', style: TextStyle(fontSize: 38, fontWeight: FontWeight.w300, color: AppTheme.timeColor.withAlpha(150))),
            _buildLargeDigitColumn((display % 3600) ~/ 600, ((display % 3600) ~/ 60) % 10, 'M',
                (d) => _adjustDigit(2, d * 10), (d) => _adjustDigit(2, d)),
            Text(':', style: TextStyle(fontSize: 38, fontWeight: FontWeight.w300, color: AppTheme.timeColor.withAlpha(150))),
            _buildLargeDigitColumn(display % 60 ~/ 10, display % 10, 'S',
                (d) => _adjustDigit(0, d * 10), (d) => _adjustDigit(0, d)),
          ],
        ),
        const SizedBox(height: 8),
        // Control buttons
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          if (_isRunning) AppTheme.maybeTooltip(context, 'Stop',
            GestureDetector(onTap: _stop,
              child: Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.tasksColor.withAlpha(40)),
                child: Icon(Icons.stop_rounded, size: 22, color: AppTheme.tasksColor)))),
          const SizedBox(width: 16),
          AppTheme.maybeTooltip(context, _isRunning ? 'Pause' : 'Start',
            GestureDetector(onTap: _togglePlayPause,
              child: Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.timeColor.withAlpha(40)),
                child: Icon(_isRunning ? Icons.pause_rounded : Icons.play_arrow_rounded, size: 28, color: AppTheme.timeColor)))),
          const SizedBox(width: 16),
          if (intervals.length > 1)
            AppTheme.maybeTooltip(context, 'Skip Interval',
              GestureDetector(onTap: _skipInterval,
                child: Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.calendarColor.withAlpha(40)),
                  child: Icon(Icons.skip_next_rounded, size: 18, color: AppTheme.calendarColor)))),
        ]),
        const SizedBox(height: 8),
        // Quick add hour button
        _quickBtn('Add Hour', () { _remaining ??= total; _adjustDigit(4, 1); }),
        // Loop count selector
        const SizedBox(height: 6),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          Text('Loop:', style: TextStyle(fontSize: 10, color: AppTheme.textHin(context))),
          const SizedBox(width: 4),
          GestureDetector(onTap: () {
            final t = widget.timer;
            final newCount = (t.loopCount - 1).clamp(0, 99);
            final state = context.read<AppState>();
            state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
                intervals: t.intervals, finishSound: t.finishSound, isActive: t.isActive,
                remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
                currentRepeatCount: t.currentRepeatCount, loopCount: newCount, currentLoopIndex: t.currentLoopIndex,
                isPinned: t.isPinned, deletedAt: t.deletedAt));
            setState(() {});
          }, child: Icon(Icons.remove_rounded, size: 14, color: AppTheme.textSec(context))),
          Text(' ${widget.timer.loopCount}x ', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: widget.timer.loopCount > 0 ? AppTheme.timeColor : AppTheme.textHin(context))),
          GestureDetector(onTap: () {
            final t = widget.timer;
            final newCount = (t.loopCount + 1).clamp(0, 99);
            final state = context.read<AppState>();
            state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
                intervals: t.intervals, finishSound: t.finishSound, isActive: t.isActive,
                remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
                currentRepeatCount: t.currentRepeatCount, loopCount: newCount, currentLoopIndex: t.currentLoopIndex,
                isPinned: t.isPinned, deletedAt: t.deletedAt));
            setState(() {});
          }, child: Icon(Icons.add_rounded, size: 14, color: AppTheme.textSec(context))),
        ]),
        // Intervals list with drag-drop
        if (intervals.isNotEmpty) ...[
          const SizedBox(height: 8),
          Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(8)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Text('Intervals', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
                const Spacer(),
                GestureDetector(onTap: () => _addInterval(), child: Icon(Icons.add_rounded, size: 16, color: AppTheme.timeColor)),
              ]),
              const SizedBox(height: 4),
              _buildIntervalList(intervals),
            ])          ),
        ],
      ])))));
  }

  void _showContextMenu(BuildContext context, Offset position) {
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
          value: 'edit', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.edit_rounded, size: 15, color: AppTheme.timeColor),
            const SizedBox(width: 10),
            Text('Edit Finish Sound', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
          onTap: () => _pickFinishSound(),
        ),
        PopupMenuItem<String>(
          value: 'pin', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(widget.timer.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 15, color: AppTheme.calendarColor),
            const SizedBox(width: 10),
            Text(widget.timer.isPinned ? 'Unpin' : 'Pin', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.calendarColor)),
          ]),
          onTap: () => context.read<AppState>().toggleTimerPin(widget.timer.id),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(
          value: 'delete', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          onTap: _moveToBin,
          child: Row(children: [
            Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 10),
            Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor)),
          ]),
        ),
      ],
    );
  }

  String _fmtDurationShort(int s) {
    if (s >= 3600) return '${s ~/ 3600}h ${(s % 3600) ~/ 60}m';
    return '${s ~/ 60}m ${s % 60}s';
  }

  Widget _buildLargeDigitColumn(int tens, int ones, String label, void Function(int) onTensAdjust, void Function(int) onOnesAdjust) {
    return Column(mainAxisSize: MainAxisSize.min, children: [
      // + buttons above
      Row(mainAxisSize: MainAxisSize.min, children: [
        GestureDetector(onTap: () => onTensAdjust(1), child: Icon(Icons.keyboard_arrow_up_rounded, size: 14, color: AppTheme.textHin(context))),
        const SizedBox(width: 4),
        GestureDetector(onTap: () => onOnesAdjust(1), child: Icon(Icons.keyboard_arrow_up_rounded, size: 14, color: AppTheme.textHin(context))),
      ]),
      // Big numbers with animated transitions
      Row(mainAxisSize: MainAxisSize.min, children: [
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeIn,
          transitionBuilder: (child, anim) => FadeTransition(opacity: anim, child: ScaleTransition(scale: anim, child: child)),
          child: Text('$tens', key: ValueKey('tens_$tens'),
              style: AppFonts.headingStyle(fontSize: 32, fontWeight: FontWeight.w700,
                  color: AppTheme.timeColor, fontFeatures: [const FontFeature.tabularFigures()])),
        ),
        const SizedBox(width: 2),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeIn,
          transitionBuilder: (child, anim) => FadeTransition(opacity: anim, child: ScaleTransition(scale: anim, child: child)),
          child: Text('$ones', key: ValueKey('ones_$ones'),
              style: AppFonts.headingStyle(fontSize: 32, fontWeight: FontWeight.w700,
                  color: AppTheme.timeColor, fontFeatures: [const FontFeature.tabularFigures()])),
        ),
      ]),
      // - buttons below
      Row(mainAxisSize: MainAxisSize.min, children: [
        GestureDetector(onTap: () => onTensAdjust(-1), child: Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: AppTheme.textHin(context))),
        const SizedBox(width: 4),
        GestureDetector(onTap: () => onOnesAdjust(-1), child: Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: AppTheme.textHin(context))),
      ]),
      const SizedBox(height: 2),
      Text(label, style: TextStyle(fontSize: 9, color: AppTheme.textHin(context), fontWeight: FontWeight.w600)),
    ]);
  }

  Widget _buildIntervalList(List<TimerInterval> intervals) {
    return ReorderableListView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      buildDefaultDragHandles: false,
      itemCount: intervals.length,
      onReorderItem: (oldIndex, newIndex) {
        _moveInterval(oldIndex, newIndex);
      },
      itemBuilder: (ctx, idx) {
        final interval = intervals[idx];
        final isCurrent = _currentIntervalIdx == idx;
        return Container(
          key: ValueKey('int_${interval.id}'),
          margin: const EdgeInsets.only(bottom: 3),
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
          decoration: BoxDecoration(
            color: isCurrent ? AppTheme.timeColor.withAlpha(30) : Colors.transparent,
            borderRadius: BorderRadius.circular(4)),
          child: Row(children: [
            ReorderableDragStartListener(
              index: idx,
              child: Icon(Icons.drag_handle_rounded, size: 14, color: AppTheme.textHin(context)),
            ),
            const SizedBox(width: 4),
            Expanded(child: GestureDetector(
              onTap: () => _editInterval(idx, interval),
              child: Text(_fmtDuration(interval.durationSeconds),
                  style: TextStyle(fontSize: 11, color: isCurrent ? AppTheme.timeColor : AppTheme.textPri(context))),
            )),
            if (interval.repeatCount > 1) Container(
              padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 1),
              decoration: BoxDecoration(color: AppTheme.timeColor.withAlpha(30), borderRadius: BorderRadius.circular(3)),
              child: Text('x${interval.repeatCount}', style: TextStyle(fontSize: 9, color: AppTheme.timeColor))),
            if (interval.sound != 'none') ...[const SizedBox(width: 4),
              Icon(Icons.music_note_rounded, size: 10, color: AppTheme.timeColor.withAlpha(150))],
            const SizedBox(width: 4),
            GestureDetector(
              onTap: () => _removeInterval(idx),
              child: Icon(Icons.close_rounded, size: 14, color: AppTheme.tasksColor.withAlpha(150))),
          ]));
      },
    );
  }

  void _moveInterval(int oldIndex, int newIndex) {
    final state = context.read<AppState>();
    final t = widget.timer;
    final newIntervals = List<TimerInterval>.from(t.intervals);
    final item = newIntervals.removeAt(oldIndex);
    newIntervals.insert(newIndex.clamp(0, newIntervals.length), item);
    state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
        intervals: newIntervals, finishSound: t.finishSound, isActive: t.isActive,
        remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
        currentRepeatCount: t.currentRepeatCount, isPinned: t.isPinned, deletedAt: t.deletedAt));
  }

  void _editInterval(int idx, TimerInterval interval) {
    final durCtrl = TextEditingController(text: '${interval.durationSeconds}');
    final repCtrl = TextEditingController(text: '${interval.repeatCount}');
    String sound = interval.sound;
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: const Text('Edit Interval'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: durCtrl, decoration: const InputDecoration(labelText: 'Duration (seconds)'), keyboardType: TextInputType.number),
        const SizedBox(height: 8),
        TextField(controller: repCtrl, decoration: const InputDecoration(labelText: 'Repeat count'), keyboardType: TextInputType.number),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>( style: AppFonts.menuStyle(),initialValue: sound, decoration: const InputDecoration(labelText: 'Sound', isDense: true),
          items: _sounds.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
          onChanged: (v) => setDlg(() => sound = v ?? sound), dropdownColor: AppTheme.menuBg(context)),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final dur = int.tryParse(durCtrl.text.trim()) ?? 60;
          final rep = int.tryParse(repCtrl.text.trim()) ?? 1;
          _updateInterval(idx, dur.clamp(1, 86400), rep.clamp(1, 999), sound);
          Navigator.pop(ctx);
        }, child: const Text('Save')),
      ],
    )));
  }

  void _updateInterval(int idx, int dur, int rep, String sound) {
    final state = context.read<AppState>();
    final t = widget.timer;
    final newIntervals = List<TimerInterval>.from(t.intervals);
    newIntervals[idx] = TimerInterval(id: newIntervals[idx].id, durationSeconds: dur, sound: sound, repeatCount: rep);
    state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
        intervals: newIntervals, finishSound: t.finishSound, isActive: t.isActive,
        remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
        currentRepeatCount: t.currentRepeatCount, isPinned: t.isPinned, deletedAt: t.deletedAt));
  }

  String _fmtDuration(int s) => s >= 3600 ? '${s ~/ 3600}h ${(s % 3600) ~/ 60}m ${s % 60}s' : s >= 60 ? '${s ~/ 60}m ${s % 60}s' : '${s}s';

  Widget _quickBtn(String label, VoidCallback onTap) {
    return GestureDetector(onTap: onTap, child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: AppTheme.timeColor.withAlpha(20), borderRadius: BorderRadius.circular(4)),
      child: Text(label, style: TextStyle(fontSize: 10, color: AppTheme.timeColor))));
  }

  void _addInterval() {
    final ctrl = TextEditingController(text: '60');
    final repCtrl = TextEditingController(text: '1');
    String sound = 'none';
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('Add Interval', style: TextStyle(color: AppTheme.timeColor)),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: ctrl, decoration: const InputDecoration(labelText: 'Duration (seconds)'), keyboardType: TextInputType.number),
        const SizedBox(height: 8),
        TextField(controller: repCtrl, decoration: const InputDecoration(labelText: 'Repeat count'), keyboardType: TextInputType.number),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>( style: AppFonts.menuStyle(),initialValue: sound, decoration: const InputDecoration(labelText: 'Sound', isDense: true),
          items: _sounds.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
          onChanged: (v) => setDlg(() => sound = v ?? 'none'), dropdownColor: AppTheme.menuBg(context)),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final dur = int.tryParse(ctrl.text.trim()) ?? 60;
          final rep = int.tryParse(repCtrl.text.trim()) ?? 1;
          final state = context.read<AppState>();
          final t = widget.timer;
          final newIntervals = List<TimerInterval>.from(t.intervals)..add(TimerInterval(id: state.generateId(), durationSeconds: dur.clamp(1, 86400), sound: sound, repeatCount: rep.clamp(1, 999)));
          state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
              intervals: newIntervals, finishSound: t.finishSound, isActive: t.isActive,
              remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
              currentRepeatCount: t.currentRepeatCount, isPinned: t.isPinned, deletedAt: t.deletedAt));
          Navigator.pop(ctx);
        }, child: const Text('Add')),
    ])));
  }

  void _removeInterval(int index) {
    final state = context.read<AppState>();
    final t = widget.timer;
    final newIntervals = List<TimerInterval>.from(t.intervals)..removeAt(index);
    state.updateTimer(TimerItem(id: t.id, createdAt: t.createdAt, modifiedAt: DateTime.now(), title: t.title,
        intervals: newIntervals, finishSound: t.finishSound, isActive: t.isActive,
        remainingSeconds: t.remainingSeconds, currentIntervalIndex: t.currentIntervalIndex,
        currentRepeatCount: t.currentRepeatCount, isPinned: t.isPinned, deletedAt: t.deletedAt));
  }
}

// --- Stopwatch Gallery Card ---
class _StopwatchGalleryCard extends StatefulWidget {
  final StopwatchItem sw;
  final int tick;
  const _StopwatchGalleryCard({required this.sw, required this.tick});
  @override
  State<_StopwatchGalleryCard> createState() => _StopwatchGalleryCardState();
}

class _StopwatchGalleryCardState extends State<_StopwatchGalleryCard> {
  Timer? _swTimer;
  int _elapsed = 0;
  bool _running = false;
  Stopwatch? _stopwatch;

  @override
  void initState() {
    super.initState();
    _elapsed = widget.sw.elapsedMs;
    _running = widget.sw.isRunning;
    if (_running) _startStopwatch();
  }

  @override
  void didUpdateWidget(_StopwatchGalleryCard old) {
    super.didUpdateWidget(old);
    if (widget.sw.id != old.sw.id) { _swTimer?.cancel(); _elapsed = widget.sw.elapsedMs; _running = widget.sw.isRunning; if (_running) _startStopwatch(); }
  }

  @override
  void dispose() { _swTimer?.cancel(); super.dispose(); }

  void _startStopwatch() {
    _stopwatch = Stopwatch()..start();
    _swTimer = Timer.periodic(const Duration(milliseconds: 30), (_) {
      if (!mounted) return;
      setState(() => _elapsed = widget.sw.elapsedMs + _stopwatch!.elapsedMilliseconds);
    });
  }

  void _toggleRun() {
    final state = context.read<AppState>();
    final s = widget.sw;
    if (_running) {
      _swTimer?.cancel(); _stopwatch?.stop();
      state.updateStopwatch(StopwatchItem(id: s.id, createdAt: s.createdAt, modifiedAt: DateTime.now(), title: s.title,
          lapTimesMs: s.lapTimesMs, isRunning: false, elapsedMs: _elapsed, finishSound: s.finishSound, isActive: s.isActive, isPinned: s.isPinned, deletedAt: s.deletedAt));
    } else {
      state.updateStopwatch(StopwatchItem(id: s.id, createdAt: s.createdAt, modifiedAt: DateTime.now(), title: s.title,
          lapTimesMs: s.lapTimesMs, isRunning: true, elapsedMs: _elapsed, finishSound: s.finishSound, isActive: true, isPinned: s.isPinned, deletedAt: s.deletedAt));
      _startStopwatch();
    }
    setState(() => _running = !_running);
  }

  void _stopAndLap() {
    final state = context.read<AppState>();
    _swTimer?.cancel(); _stopwatch?.stop();
    if (widget.sw.finishSound != 'none') {
      SoundService().play(widget.sw.finishSound, volume: state.defaultSoundVolume);
    }
    final s = widget.sw;
    final newLaps = List<int>.from(s.lapTimesMs)..add(_elapsed);
    state.updateStopwatch(StopwatchItem(id: s.id, createdAt: s.createdAt, modifiedAt: DateTime.now(), title: s.title,
        lapTimesMs: newLaps, isRunning: false, elapsedMs: 0, finishSound: s.finishSound, isActive: false, isPinned: s.isPinned, deletedAt: s.deletedAt));
    setState(() { _running = false; _elapsed = 0; });
  }

  void _clear() {
    final state = context.read<AppState>();
    _swTimer?.cancel(); _stopwatch?.stop(); _elapsed = 0;
    state.updateStopwatch(StopwatchItem(id: widget.sw.id, createdAt: widget.sw.createdAt, modifiedAt: DateTime.now(), title: widget.sw.title,
        lapTimesMs: [], isRunning: false, elapsedMs: 0, finishSound: widget.sw.finishSound, isActive: false, isPinned: widget.sw.isPinned, deletedAt: widget.sw.deletedAt));
    setState(() => _running = false);
  }

  void _pickSound() {
    String current = widget.sw.finishSound;
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('Finish Sound', style: TextStyle(color: AppTheme.timeColor)),
      content: Column(mainAxisSize: MainAxisSize.min, children: _sounds.map((s) => ListTile(
        title: Text(s), trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          IconButton(icon: Icon(Icons.play_circle_rounded, size: 20, color: AppTheme.timeColor),
              onPressed: () => SoundService().preview(s)),
          if (current == s) const SizedBox(width: 4),
          if (current == s) Icon(Icons.check_rounded, color: AppTheme.timeColor),
        ]),
        onTap: () => setDlg(() => current = s),
      )).toList()),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final state = context.read<AppState>();
          state.updateStopwatch(StopwatchItem(id: widget.sw.id, createdAt: widget.sw.createdAt, modifiedAt: DateTime.now(), title: widget.sw.title,
              lapTimesMs: widget.sw.lapTimesMs, isRunning: widget.sw.isRunning,elapsedMs: widget.sw.elapsedMs, finishSound: current, isActive: widget.sw.isActive, isPinned: widget.sw.isPinned, deletedAt: widget.sw.deletedAt));
          Navigator.pop(ctx);
        }, child: const Text('OK')),
    ])));
  }

  void _moveToBin() {
    final state = context.read<AppState>();
    _swTimer?.cancel();
    state.updateStopwatch(StopwatchItem(id: widget.sw.id, createdAt: widget.sw.createdAt, modifiedAt: DateTime.now(), title: widget.sw.title,
        lapTimesMs: widget.sw.lapTimesMs, isRunning: false, elapsedMs: 0, finishSound: widget.sw.finishSound, isActive: false, isPinned: widget.sw.isPinned, deletedAt: DateTime.now()));
  }

  String _formatMs(int ms) {
    final m = ms ~/ 60000; final s = (ms % 60000) ~/ 1000; final cs = (ms % 1000) ~/ 10;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}.${cs.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final laps = widget.sw.lapTimesMs.reversed.take(8).toList();
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.space): _toggleRun,
        const SingleActivator(LogicalKeyboardKey.delete): _moveToBin,
      },
      child: Focus(autofocus: false, child: GestureDetector(
        onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
        child: Container(margin: const EdgeInsets.symmetric(horizontal: 4), padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(12), border: Border.all(color: AppTheme.timeColor.withAlpha(30))),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Expanded(child: Text(widget.sw.title, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context)), overflow: TextOverflow.ellipsis)),
          GestureDetector(
            onTap: () => context.read<AppState>().toggleStopwatchPin(widget.sw.id),
            child: Icon(widget.sw.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 16,
                color: widget.sw.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context)),
          ),
          const SizedBox(width: 4),
          GestureDetector(onTap: _pickSound, child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2), margin: const EdgeInsets.only(right: 6),
            decoration: BoxDecoration(color: AppTheme.timeColor.withAlpha(20), borderRadius: BorderRadius.circular(4)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.music_note_rounded, size: 10, color: AppTheme.timeColor),
              const SizedBox(width: 2),
              Text(widget.sw.finishSound, style: TextStyle(fontSize: 9, color: AppTheme.timeColor)),
            ]))),
          GestureDetector(onTap: _moveToBin, child: Icon(Icons.close_rounded, size: 18, color: AppTheme.tasksColor.withAlpha(180))),
        ]),
        const SizedBox(height: 10),
        // Simple text display without circle
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 200),
            switchInCurve: Curves.easeOut,
            switchOutCurve: Curves.easeIn,
            transitionBuilder: (child, anim) => FadeTransition(opacity: anim, child: child),
            child: Text(_formatMs(_elapsed), key: ValueKey('sw_${_elapsed ~/ 100}'),
                style: AppFonts.headingStyle(fontSize: 28, fontWeight: FontWeight.w700,
                    color: AppTheme.timeColor, fontFeatures: [const FontFeature.tabularFigures()])),
          ),
        ]),
        const SizedBox(height: 10),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          AppTheme.maybeTooltip(context, 'Reset',
            GestureDetector(onTap: _clear, child: Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.tasksColor.withAlpha(40)),
              child: Icon(Icons.refresh_rounded, size: 20, color: AppTheme.tasksColor)))),
          const SizedBox(width: 16),
          AppTheme.maybeTooltip(context, _running ? 'Pause' : 'Start',
            GestureDetector(onTap: _toggleRun, child: Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.timeColor.withAlpha(40)),
              child: Icon(_running ? Icons.pause_rounded : Icons.play_arrow_rounded, size: 28, color: AppTheme.timeColor)))),
          const SizedBox(width: 16),
          AppTheme.maybeTooltip(context, 'Lap',
            GestureDetector(onTap: _stopAndLap, child: Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.calendarColor.withAlpha(40)),
              child: Icon(Icons.flag_rounded, size: 20, color: AppTheme.calendarColor)))),
        ]),
        if (laps.isNotEmpty) ...[const SizedBox(height: 8),
          Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(8)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Laps', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: AppTheme.textSec(context))),
              const SizedBox(height: 4),
              ...laps.asMap().entries.map((e) => Padding(padding: const EdgeInsets.only(bottom: 2), child: Row(children: [
                Text('#${laps.length - e.key}', style: TextStyle(fontSize: 10, color: AppTheme.textHin(context))),
                const SizedBox(width: 8),
                Text(_formatMs(e.value), style: TextStyle(fontSize: 11, color: AppTheme.textPri(context), fontFeatures: [const FontFeature.tabularFigures()])),
              ]))),
            ])          ),
        ],
      ])))));
  }

  void _showContextMenu(BuildContext context, Offset position) {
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
          value: 'sound', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.music_note_rounded, size: 15, color: AppTheme.timeColor),
            const SizedBox(width: 10),
            Text('Edit Sound', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
          onTap: () => _pickSound(),
        ),
        PopupMenuItem<String>(
          value: 'pin', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(widget.sw.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 15, color: AppTheme.calendarColor),
            const SizedBox(width: 10),
            Text(widget.sw.isPinned ? 'Unpin' : 'Pin', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.calendarColor)),
          ]),
          onTap: () => context.read<AppState>().toggleStopwatchPin(widget.sw.id),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(
          value: 'delete', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          onTap: _moveToBin,
          child: Row(children: [
            Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 10),
            Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor)),
          ]),
        ),
      ],
    );
  }
}

// --- World Clock Gallery Card ---
class _WorldClockGalleryCard extends StatelessWidget {
  final WorldClockItem clock;
  final int tick;
  final String defaultTz;
  final String dateFormat;
  const _WorldClockGalleryCard({required this.clock, required this.tick, required this.defaultTz, this.dateFormat = 'EEE, MMM d'});

  void moveToBin(BuildContext context) {
    final state = context.read<AppState>();
    state.updateWorldClock(WorldClockItem(id: clock.id, createdAt: clock.createdAt, modifiedAt: DateTime.now(),
        title: clock.title, timezone: clock.timezone, isActive: false, isPinned: clock.isPinned, deletedAt: DateTime.now()));
  }

  void editWorldClock(BuildContext context) {
    String tz = clock.timezone;
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('Edit World Clock', style: TextStyle(color: AppTheme.timeColor, fontWeight: FontWeight.w600)),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        const SizedBox(height: 12),
        DropdownButtonFormField<String>( style: AppFonts.menuStyle(),initialValue: tz, decoration: const InputDecoration(labelText: 'Time Zone'),
          items: _timeZones.map((t) => DropdownMenuItem(value: t, child: Text(t, style: const TextStyle(fontSize: 12)))).toList(),
          onChanged: (v) => setDlg(() => tz = v ?? tz), dropdownColor: AppTheme.menuBg(context)),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final state = context.read<AppState>();
          state.updateWorldClock(WorldClockItem(id: clock.id, createdAt: clock.createdAt, modifiedAt: DateTime.now(),
              title: clock.title, timezone: tz, isActive: true, isPinned: clock.isPinned, deletedAt: clock.deletedAt, folderId: clock.folderId));
          Navigator.pop(ctx);
        }, child: const Text('Save')),
      ],
    )));
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now().toUtc();
    // Calculate local time for this clock's timezone
    final clockOffset = _getUtcOffsetMinutes(clock.timezone);
    final clockTime = now.add(Duration(minutes: clockOffset));
    final dfDate = DateFormat(dateFormat);
    final dfTime = DateFormat('HH:mm:ss');
    final abbrev = _abbrevTz(clock.timezone);

    return GestureDetector(
      onSecondaryTapUp: (details) => showWorldClockContextMenu(context, details.globalPosition),
      child: Container(margin: const EdgeInsets.symmetric(horizontal: 4), padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(12), border: Border.all(color: AppTheme.timeColor.withAlpha(30))),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Expanded(child: GestureDetector(
            onTap: () => editWorldClock(context),
            child: Text(clock.title, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context)), overflow: TextOverflow.ellipsis))),
          GestureDetector(
            onTap: () => context.read<AppState>().toggleWorldClockPin(clock.id),
            child: Icon(clock.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 16,
                color: clock.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context)),
          ),
          const SizedBox(width: 4),
          GestureDetector(onTap: () => moveToBin(context), child: Icon(Icons.close_rounded, size: 18, color: AppTheme.tasksColor.withAlpha(180))),
        ]),
        const SizedBox(height: 8),
        Container(width: double.infinity, padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(12)),
          child: Column(children: [
            Text(dfTime.format(clockTime), style: AppFonts.headingStyle(fontSize: 24, fontWeight: FontWeight.w700, color: AppTheme.timeColor)),
            const SizedBox(height: 4),
            Text(dfDate.format(clockTime), style: TextStyle(fontSize: 13, color: AppTheme.textSec(context))),
            const SizedBox(height: 6),
            Text(abbrev, style: TextStyle(fontSize: 11, color: AppTheme.timeColor.withAlpha(200))),
          ])),
      ])));
  }

  void showWorldClockContextMenu(BuildContext context, Offset position) {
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
          value: 'edit', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.edit_rounded, size: 15, color: AppTheme.timeColor),
            const SizedBox(width: 10),
            Text('Edit Time Zone', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
          onTap: () => editWorldClock(context),
        ),
        PopupMenuItem<String>(
          value: 'pin', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(clock.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 15, color: AppTheme.calendarColor),
            const SizedBox(width: 10),
            Text(clock.isPinned ? 'Unpin' : 'Pin', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.calendarColor)),
          ]),
          onTap: () => context.read<AppState>().toggleWorldClockPin(clock.id),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(
          value: 'delete', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 10),
            Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor)),
          ]),
          onTap: () => moveToBin(context),
        ),
      ],
    );
  }
}

// --- Alarm Clock Gallery Card ---
class _AlarmClockGalleryCard extends StatefulWidget {
  final AlarmClockItem alarm;
  final int tick;
  final String dateFormat;
  const _AlarmClockGalleryCard({required this.alarm, required this.tick, this.dateFormat = 'EEE, MMM d'});
  @override
  State<_AlarmClockGalleryCard> createState() => _AlarmClockGalleryCardState();
}

class _AlarmClockGalleryCardState extends State<_AlarmClockGalleryCard> {
  void moveToBin() {
    final state = context.read<AppState>();
    state.updateAlarmClock(AlarmClockItem(id: widget.alarm.id, createdAt: widget.alarm.createdAt, modifiedAt: DateTime.now(),
        title: widget.alarm.title, alarmTime: widget.alarm.alarmTime, timezone: widget.alarm.timezone,
        sound: widget.alarm.sound, connectedAppointmentId: widget.alarm.connectedAppointmentId,
        isEnabled: widget.alarm.isEnabled, isActive: false, isPinned: widget.alarm.isPinned, deletedAt: DateTime.now()));
  }

  @override
  Widget build(BuildContext context) {
    final alarm = widget.alarm;
    final now = DateTime.now();
    final isPast = alarm.alarmTime.isBefore(now);
    final countdown = alarm.alarmTime.difference(now);
    final isToday = alarm.alarmTime.year == now.year && alarm.alarmTime.month == now.month && alarm.alarmTime.day == now.day;
    final totalSecs = 86400.0;
    final remainingSecs = countdown.inSeconds.clamp(0, 86400).toDouble();
    final progress = 1.0 - (remainingSecs / totalSecs);

    return GestureDetector(
      onSecondaryTapUp: (details) => showAlarmContextMenu(context, details.globalPosition),
      child: Container(margin: const EdgeInsets.symmetric(horizontal: 4), padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(12),
          border: Border.all(color: alarm.isEnabled ? AppTheme.timeColor.withAlpha(60) : AppTheme.textHin(context).withAlpha(40))),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Icon(Icons.alarm_rounded, size: 16, color: alarm.isEnabled ? AppTheme.timeColor : AppTheme.textHin(context)), const SizedBox(width: 6),
          Expanded(child: GestureDetector(
            onTap: () => editAlarm(alarm),
            onDoubleTap: () => editAlarm(alarm),
            child: Text(alarm.title, style: AppFonts.headingStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.textPri(context)), overflow: TextOverflow.ellipsis))),
          GestureDetector(
            onTap: () => context.read<AppState>().toggleAlarmClockPin(alarm.id),
            child: Icon(alarm.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 16,
                color: alarm.isPinned ? AppTheme.calendarColor : AppTheme.textHin(context)),
          ),
          const SizedBox(width: 4),
          Switch(value: alarm.isEnabled, activeThumbColor: AppTheme.timeColor, onChanged: (v) {
            final state = context.read<AppState>();
            state.updateAlarmClock(AlarmClockItem(id: alarm.id, createdAt: alarm.createdAt, modifiedAt: DateTime.now(), title: alarm.title,
                alarmTime: alarm.alarmTime, timezone: alarm.timezone, sound: alarm.sound, connectedAppointmentId: alarm.connectedAppointmentId,
                isEnabled: v, isActive: alarm.isActive, isPinned: alarm.isPinned, deletedAt: alarm.deletedAt));
          }),
          GestureDetector(onTap: moveToBin, child: Icon(Icons.close_rounded, size: 18, color: AppTheme.tasksColor.withAlpha(180))),
        ]),
        const SizedBox(height: 10),
        Container(width: double.infinity, padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: AppTheme.menuBg(context), borderRadius: BorderRadius.circular(10)),
          child: Column(children: [
            Text(DateFormat('HH:mm').format(alarm.alarmTime), style: AppFonts.headingStyle(fontSize: 28, fontWeight: FontWeight.w700,
                color: alarm.isEnabled ? AppTheme.timeColor : AppTheme.textHin(context))),
            Text(DateFormat(widget.dateFormat).format(alarm.alarmTime), style: TextStyle(fontSize: 12, color: AppTheme.textSec(context))),
            if (alarm.sound != 'none') ...[const SizedBox(height: 4),
              Text('Sound: ${alarm.sound}', style: TextStyle(fontSize: 10, color: AppTheme.timeColor.withAlpha(180)))],
            if (isToday && alarm.isEnabled) ...[const SizedBox(height: 8),
              Text(isPast ? 'Alarm passed' : 'In ${formatDuration(countdown)}', style: TextStyle(fontSize: 11, color: isPast ? AppTheme.tasksColor : AppTheme.dictionaryColor)),
              const SizedBox(height: 6),
              LinearProgressIndicator(value: progress, minHeight: 4, valueColor: AlwaysStoppedAnimation<Color>(isPast ? AppTheme.tasksColor : AppTheme.timeColor),
                  backgroundColor: AppTheme.timeColor.withAlpha(20))],
            if (alarm.connectedAppointmentId != null) ...[const SizedBox(height: 4),
              Row(mainAxisSize: MainAxisSize.min, children: [Icon(Icons.link_rounded, size: 12, color: AppTheme.calendarColor),
                const SizedBox(width: 4), Text('Connected', style: TextStyle(fontSize: 10, color: AppTheme.calendarColor))])],
          ])),
      ])));
  }

  void showAlarmContextMenu(BuildContext context, Offset position) {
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
          value: 'edit', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.edit_rounded, size: 15, color: AppTheme.timeColor),
            const SizedBox(width: 10),
            Text('Edit Alarm', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
          onTap: () => editAlarm(widget.alarm),
        ),
        PopupMenuItem<String>(
          value: 'pin', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(widget.alarm.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined, size: 15, color: AppTheme.calendarColor),
            const SizedBox(width: 10),
            Text(widget.alarm.isPinned ? 'Unpin' : 'Pin', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.calendarColor)),
          ]),
          onTap: () => context.read<AppState>().toggleAlarmClockPin(widget.alarm.id),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(
          value: 'delete', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          onTap: moveToBin,
          child: Row(children: [
            Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor),
            const SizedBox(width: 10),
            Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor)),
          ]),
        ),
      ],
    );
  }

  String formatDuration(Duration d) {
    if (d.inHours > 0) return '${d.inHours}h ${d.inMinutes % 60}m';
    return '${d.inMinutes}m ${d.inSeconds % 60}s';
  }

  void editAlarm(AlarmClockItem alarm) {
    DateTime alarmTime = alarm.alarmTime;
    String tz = alarm.timezone;
    String sound = alarm.sound;
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('Edit Alarm', style: TextStyle(color: AppTheme.timeColor)),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        timeRowCtx('Time', DateFormat('HH:mm').format(alarmTime), () async {
          final t = await showTimePicker(context: ctx, initialTime: TimeOfDay.fromDateTime(alarmTime));
          if (t != null) setDlg(() => alarmTime = DateTime(alarmTime.year, alarmTime.month, alarmTime.day, t.hour, t.minute));
        }),
        timeRowCtx('Date', DateFormat('MMM d, yyyy').format(alarmTime), () async {
          final d = await showDatePicker(context: ctx, initialDate: alarmTime, firstDate: DateTime(2020), lastDate: DateTime(2100));
          if (d != null) setDlg(() => alarmTime = DateTime(d.year, d.month, d.day, alarmTime.hour, alarmTime.minute));
        }),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>( style: AppFonts.menuStyle(),initialValue: tz, decoration: const InputDecoration(labelText: 'Time Zone', isDense: true),
          items: _timeZones.map((t) => DropdownMenuItem(value: t, child: Text(t, style: const TextStyle(fontSize: 12)))).toList(),
          onChanged: (v) => setDlg(() => tz = v ?? tz), dropdownColor: AppTheme.menuBg(context)),         const SizedBox(height: 8),
        Row(children: [
          Expanded(
            child: DropdownButtonFormField<String>( style: AppFonts.menuStyle(),initialValue: sound, decoration: const InputDecoration(labelText: 'Sound', isDense: true),
              items: _sounds.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
              onChanged: (v) => setDlg(() => sound = v ?? sound), dropdownColor: AppTheme.menuBg(context)),
          ),
          const SizedBox(width: 8),
          IconButton(icon: Icon(Icons.play_circle_rounded, color: AppTheme.timeColor),
              tooltip: 'Preview',
              onPressed: () => SoundService().preview(sound)),
        ]),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final state = context.read<AppState>();
          state.updateAlarmClock(AlarmClockItem(id: alarm.id, createdAt: alarm.createdAt, modifiedAt: DateTime.now(), title: alarm.title,
              alarmTime: alarmTime, timezone: tz, sound: sound, connectedAppointmentId: alarm.connectedAppointmentId,
              isEnabled: alarm.isEnabled, isActive: alarm.isActive, isPinned: alarm.isPinned, deletedAt: alarm.deletedAt));
          Navigator.pop(ctx);
        }, child: const Text('Save')),
      ],
    )));
  }

  Widget timeRowCtx(String label, String value, VoidCallback onTap) {
    return Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: [
      Text('$label: ', style: const TextStyle(fontSize: 14, color: AppTheme.textSecondary)),
      Text(value, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
      const Spacer(),
      TextButton(onPressed: onTap, child: const Text('Change', style: TextStyle(fontSize: 13))),
    ]));
  }
}

const _timeZones = [
  'UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Europe/Moscow',
  'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Singapore', 'Asia/Kolkata', 'Asia/Dubai',
  'Australia/Sydney', 'Pacific/Auckland', 'Pacific/Honolulu',
];

/// Simple UTC offset map in minutes for common IANA timezones.
/// Does not account for DST â€” for full DST support, use the timezone package.
int _getUtcOffsetMinutes(String tz) {
  const offsets = <String, int>{
    'UTC': 0,
    'America/New_York': -300,
    'America/Chicago': -360,
    'America/Denver': -420,
    'America/Los_Angeles': -480,
    'America/Toronto': -300,
    'America/Mexico_City': -360,
    'America/Sao_Paulo': -180,
    'Europe/London': 0,
    'Europe/Berlin': 60,
    'Europe/Paris': 60,
    'Europe/Moscow': 180,
    'Europe/Istanbul': 180,
    'Europe/Amsterdam': 60,
    'Europe/Zurich': 60,
    'Asia/Tokyo': 540,
    'Asia/Shanghai': 480,
    'Asia/Singapore': 480,
    'Asia/Kolkata': 330,
    'Asia/Dubai': 240,
    'Asia/Seoul': 540,
    'Asia/Hong_Kong': 480,
    'Australia/Sydney': 600,
    'Australia/Melbourne': 600,
    'Pacific/Auckland': 720,
    'Pacific/Honolulu': -600,
    'Africa/Cairo': 120,
    'Africa/Johannesburg': 120,
  };
  return offsets[tz] ?? 0;
}

/// Abbreviate a timezone name for display: 'America/New_York' -> 'New York'
String _abbrevTz(String tz) {
  if (tz == 'UTC') return 'UTC';
  final parts = tz.split('/');
  if (parts.length < 2) return tz;
  return parts.last.replaceAll('_', ' ');
}
