import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart' show DateFormat;
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/appointment.dart';
import '../models/priority_calendar.dart';
import '../models/time_item.dart';
import '../widgets/connection_chips.dart';
import '../widgets/connection_picker.dart';

/// Calendar page with day, 3-day, week, and month views.
class CalendarPage extends StatefulWidget {
  const CalendarPage({super.key});

  @override
  State<CalendarPage> createState() => _CalendarPageState();
}

class _CalendarPageState extends State<CalendarPage> {
  CalendarView _currentView = CalendarView.month;
  DateTime _focusedDate = DateTime.now();
  String? _selectedApptId;
  String? _selectedCalendarId;
  bool _showTimeFilter = false;

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        // Handle navigation from search
        if (state.navTargetTab == 3 && state.navTargetId != null) {
          final targetId = state.navTargetId!;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) {
              setState(() => _selectedApptId = targetId);
              state.clearNavigation();
            }
          });
        }

        if (_selectedApptId != null) {
          final appt = state.appointments.cast<Appointment?>().firstWhere(
                (a) => a!.id == _selectedApptId && a.deletedAt == null,
                orElse: () => null,
              );
          if (appt != null) {
            return _AppointmentDetailView(
              appointment: appt,
              onBack: () => setState(() => _selectedApptId = null),
            );
          }
        }

        return Column(
          children: [
            _buildHeader(state),
            Expanded(child: GestureDetector(
        onHorizontalDragEnd: (details) {
          if (details.primaryVelocity == null) return;
          if (details.primaryVelocity! < -100) {
            _navigateForward();
          } else if (details.primaryVelocity! > 100) {
            _navigateBack();
          }
        },
        child: _buildCalendarView(state),
      )),
          ],
        );
      },
    );
  }

  Widget _buildHeader(AppState state) {
    final selId = _selectedCalendarId ?? state.defaultCalendarId;
    final cal = selId != null ? state.getCalendar(selId) : null;
    final df = DateFormat('MMMM yyyy');
    final title = _currentView == CalendarView.month
        ? df.format(_focusedDate)
        : DateFormat('MMM d, yyyy').format(_focusedDate);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5)),
      ),
      child: Row(children: [
        const Icon(Icons.calendar_today, size: 18, color: AppTheme.calendarColor),
        const SizedBox(width: 8),
        // Calendar switcher (like dictionary)
        GestureDetector(
          onTap: () => _showCalendarSwitcher(state),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: AppTheme.calendarColor.withAlpha(20),
              borderRadius: BorderRadius.circular(5),
              border: Border.all(color: AppTheme.calendarColor.withAlpha(80), width: 0.5),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Text(cal?.name ?? 'All Calendars',
                  style: AppFonts.headingStyle(fontSize: 14,
                      fontWeight: FontWeight.w600, color: AppTheme.calendarColor)),
              const SizedBox(width: 4),
              const Icon(Icons.arrow_drop_down_rounded, size: 18, color: AppTheme.calendarColor),
            ]),
          ),
        ),
        const SizedBox(width: 8),
        Text(title, style: AppFonts.headingStyle(fontSize: 15,
            fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
        const Spacer(),
        IconButton(icon: Icon(Icons.chevron_left_rounded, size: 20),
            onPressed: _navigateBack, padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
            color: AppTheme.textSec(context)),
        GestureDetector(
          onTap: () => setState(() => _focusedDate = DateTime.now()),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              border: Border.all(color: AppTheme.border(context), width: 0.5),
              borderRadius: BorderRadius.circular(4)),
            child: Text('Today', style: AppFonts.bodyStyle(fontSize: 13, color: AppTheme.calendarColor)),
          ),
        ),
        IconButton(icon: Icon(Icons.chevron_right_rounded, size: 20),
            onPressed: _navigateForward, padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
            color: AppTheme.textSec(context)),
        const SizedBox(width: 4),
        _viewButton('D', CalendarView.day),
        _viewButton('3D', CalendarView.threeDay),
        _viewButton('W', CalendarView.week),
        _viewButton('M', CalendarView.month),
        const SizedBox(width: 8),
        // New appointment button
        GestureDetector(
          onTap: () => _showNewAppointmentDialog(state),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: AppTheme.calendarColor.withAlpha(30),
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: AppTheme.calendarColor.withAlpha(120), width: 0.5),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.add_rounded, size: 14, color: AppTheme.calendarColor),
              const SizedBox(width: 4),
              Text('New', style: AppFonts.headingStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.calendarColor)),
            ]),
          ),
        ),
        const SizedBox(width: 4),
        // Time filter toggle button (rounded)
        GestureDetector(
          onTap: () => setState(() => _showTimeFilter = !_showTimeFilter),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: _showTimeFilter ? AppTheme.timeColor.withAlpha(30) : AppTheme.surface(context),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: _showTimeFilter ? AppTheme.timeColor.withAlpha(150) : AppTheme.border(context), width: 0.5),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.timer_rounded, size: 14, color: _showTimeFilter ? AppTheme.timeColor : AppTheme.timeColor.withAlpha(150)),
              const SizedBox(width: 4),
              Text('Time', style: AppFonts.headingStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _showTimeFilter ? AppTheme.timeColor : AppTheme.timeColor.withAlpha(150))),
            ]),
          ),
        ),
        if (_currentView == CalendarView.month) ...[
          const SizedBox(width: 6),
          GestureDetector(
            onTap: () => _showMonthYearPicker(),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
              decoration: BoxDecoration(color: AppTheme.surface(context), borderRadius: BorderRadius.circular(4)),
              child: Icon(Icons.arrow_drop_down_rounded, size: 16, color: AppTheme.textSec(context)),
            ),
          ),
        ],
      ]),
    );
  }

  Widget _viewButton(String label, CalendarView view) {
    final isActive = _currentView == view;
    return GestureDetector(
      onTap: () => setState(() => _currentView = view),
      child: Container(
        margin: const EdgeInsets.only(left: 2),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: isActive ? AppTheme.calendarColor.withAlpha(30) : null,
          borderRadius: BorderRadius.circular(4)),
        child: Text(label, style: AppFonts.headingStyle(fontSize: 13,
            fontWeight: isActive ? FontWeight.w700 : FontWeight.w400,
            color: isActive ? AppTheme.calendarColor : AppTheme.textSec(context))),
      ),
    );
  }

  void _showCalendarSwitcher(AppState state) {
    final activeCals = state.calendars.where((c) => c.deletedAt == null).toList();
    showModalBottomSheet(
      context: context,
      backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Calendars', style: AppFonts.headingStyle(fontSize: 16,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          ListTile(
            leading: const Icon(Icons.calendar_today, color: AppTheme.calendarColor),
            title: Text('All Calendars', style: AppFonts.headingStyle(fontWeight: FontWeight.w600)),
            trailing: _selectedCalendarId == null ? const Icon(Icons.check_rounded, color: AppTheme.calendarColor) : null,
            onTap: () { setState(() => _selectedCalendarId = null); Navigator.pop(ctx); },
          ),
          ...activeCals.map((c) => ListTile(
            leading: Container(width: 12, height: 12,
                decoration: BoxDecoration(color: Color(c.colorValue), shape: BoxShape.circle)),
            title: Text(c.name, style: AppFonts.headingStyle(fontWeight: FontWeight.w600)),
            subtitle: Text('${state.getAppointmentsForCalendar(c.id).length} appointments',
                style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              if (_selectedCalendarId == c.id)
                const Icon(Icons.check_rounded, color: AppTheme.calendarColor),
              IconButton(icon: const Icon(Icons.edit_rounded, size: 16, color: AppTheme.textSecondary),
                  onPressed: () { Navigator.pop(ctx); _editCalendar(state, c); }),
              IconButton(icon: const Icon(Icons.delete_outline_rounded, size: 16, color: AppTheme.tasksColor),
                  onPressed: () { Navigator.pop(ctx); state.deleteCalendar(c.id); }),
            ]),
            onTap: () { setState(() => _selectedCalendarId = c.id); Navigator.pop(ctx); },
          )),
          const Divider(),
          ListTile(
            leading: const Icon(Icons.add_rounded, color: AppTheme.calendarColor),
            title: const Text('New Calendar', style: TextStyle(color: AppTheme.calendarColor)),
            onTap: () { Navigator.pop(ctx); _createCalendar(state); },
          ),
        ]),
      ),
    );
  }

  void _createCalendar(AppState state) {
    final ctrl = TextEditingController();
    final tzCtrl = TextEditingController(text: state.defaultTimeZone);
    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: const Text('New Calendar'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
        const SizedBox(height: 12),
        TextField(controller: tzCtrl, decoration: const InputDecoration(labelText: 'Time Zone', hintText: 'e.g. UTC, Europe/Berlin, America/New_York')),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            state.addCalendar(Calendar(id: state.generateId(), createdAt: DateTime.now(),
                modifiedAt: DateTime.now(), name: ctrl.text.trim(), timeZone: tzCtrl.text.trim().isNotEmpty ? tzCtrl.text.trim() : state.defaultTimeZone));
            Navigator.pop(ctx);
          }
        }, child: const Text('Create')),
      ],
    )));
  }

  void _editCalendar(AppState state, Calendar cal) {
    final ctrl = TextEditingController(text: cal.name);
    final tzCtrl = TextEditingController(text: cal.timeZone);
    showDialog(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Edit Calendar'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: ctrl, autofocus: true, decoration: const InputDecoration(labelText: 'Name')),
        const SizedBox(height: 12),
        TextField(controller: tzCtrl, decoration: const InputDecoration(labelText: 'Time Zone', hintText: 'e.g. UTC, Europe/Berlin, America/New_York')),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            state.updateCalendar(Calendar(id: cal.id, createdAt: cal.createdAt,
                modifiedAt: DateTime.now(), name: ctrl.text.trim(), colorValue: cal.colorValue, timeZone: tzCtrl.text.trim().isNotEmpty ? tzCtrl.text.trim() : 'UTC'));
            Navigator.pop(ctx);
          }
        }, child: const Text('Save')),
      ],
    ));
  }



  void _showMonthYearPicker() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _focusedDate,
      firstDate: DateTime(2020),
      lastDate: DateTime(2100),
      initialDatePickerMode: DatePickerMode.year,
      builder: (ctx, child) => Theme(data: Theme.of(ctx).copyWith(
        dialogTheme: const DialogThemeData(backgroundColor: AppTheme.menuBackground)),
        child: child!),
    );
    if (picked != null) setState(() => _focusedDate = DateTime(picked.year, picked.month, 1));
  }

  void _navigateBack() {
    setState(() {
      switch (_currentView) {
        case CalendarView.day: _focusedDate = _focusedDate.subtract(const Duration(days: 1));
        case CalendarView.threeDay: _focusedDate = _focusedDate.subtract(const Duration(days: 1));
        case CalendarView.week: _focusedDate = _focusedDate.subtract(const Duration(days: 7));
        case CalendarView.month: _focusedDate = DateTime(_focusedDate.year, _focusedDate.month - 1, 1);
      }
    });
  }

  void _showNewAppointmentDialog(AppState state) {
    final titleCtrl = TextEditingController();
    final cals = state.calendars.where((c) => c.deletedAt == null).toList();
    final now = DateTime.now();
    DateTime startTime = DateTime(now.year, now.month, now.day, now.hour, 0);
    DateTime endTime = startTime.add(Duration(minutes: state.defaultApptDuration));
    bool isAllDay = false;
    String selectedCalId = _selectedCalendarId ?? state.defaultCalendarId ?? (cals.isNotEmpty ? cals.first.id : '');
    int colorValue = 0xFF0094FF;

    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      title: Text('New Appointment', style: AppFonts.headingStyle(fontWeight: FontWeight.w600, color: AppTheme.calendarColor)),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: 'Title'), autofocus: true),
        const SizedBox(height: 12),
        Row(children: [
          const Text('Date: ', style: TextStyle(fontSize: 14)),
          Text(DateFormat('EEE, MMM d').format(startTime), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
          const Spacer(),
          TextButton(onPressed: () async {
            final picked = await showDatePicker(context: ctx, initialDate: startTime, firstDate: DateTime(2020), lastDate: DateTime(2100));
            if (picked != null) setDlg(() { startTime = DateTime(picked.year, picked.month, picked.day, startTime.hour, startTime.minute); endTime = startTime.add(Duration(minutes: state.defaultApptDuration)); });
          }, child: const Text('Change')),
        ]),
        if (!isAllDay) ...[
          const SizedBox(height: 8),
          Row(children: [
            const Text('Time: ', style: TextStyle(fontSize: 14)),
            InkWell(onTap: () async {
              final t = await showTimePicker(context: ctx, initialTime: TimeOfDay.fromDateTime(startTime));
              if (t != null) setDlg(() { startTime = DateTime(startTime.year, startTime.month, startTime.day, t.hour, t.minute); endTime = startTime.add(Duration(minutes: state.defaultApptDuration)); });
            }, child: Text(DateFormat('HH:mm').format(startTime), style: const TextStyle(fontSize: 14, color: AppTheme.calendarColor))),
          ]),
        ],
        const SizedBox(height: 8),
        Row(children: [const Text('All day', style: TextStyle(fontSize: 14)), const Spacer(), Switch(value: isAllDay, activeThumbColor: AppTheme.calendarColor, onChanged: (v) => setDlg(() => isAllDay = v))]),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          final title = titleCtrl.text.trim().isNotEmpty ? titleCtrl.text.trim() : 'Untitled';
          state.addAppointment(Appointment(id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(), title: title, startTime: startTime, endTime: endTime, isAllDay: isAllDay, colorValue: colorValue, calendarId: selectedCalId, timeZone: state.defaultTimeZone));
          Navigator.pop(ctx);
        }, child: const Text('Create')),
      ],
    )));
  }

  void _navigateForward() {
    setState(() {
      switch (_currentView) {
        case CalendarView.day: _focusedDate = _focusedDate.add(const Duration(days: 1));
        case CalendarView.threeDay: _focusedDate = _focusedDate.add(const Duration(days: 1));
        case CalendarView.week: _focusedDate = _focusedDate.add(const Duration(days: 7));
        case CalendarView.month: _focusedDate = DateTime(_focusedDate.year, _focusedDate.month + 1, 1);
      }
    });
  }

  Widget _buildCalendarView(AppState state) {
    final filter = _selectedCalendarId;
    switch (_currentView) {
      case CalendarView.day:
        return _DayView(focusedDate: _focusedDate,
            onTapAppt: (id) => setState(() => _selectedApptId = id), calendarFilter: filter, showTimeFilter: _showTimeFilter);
      case CalendarView.threeDay:
        return _ThreeDayView(focusedDate: _focusedDate,
            onTapAppt: (id) => setState(() => _selectedApptId = id), calendarFilter: filter, showTimeFilter: _showTimeFilter);
      case CalendarView.week:
        return _WeekView(focusedDate: _focusedDate,
            onTapAppt: (id) => setState(() => _selectedApptId = id), calendarFilter: filter, showTimeFilter: _showTimeFilter);
      case CalendarView.month:
        return _MonthView(focusedDate: _focusedDate,
            onDateSelected: (date) => setState(() { _focusedDate = date; _currentView = CalendarView.day; }),
            calendarFilter: filter, showTimeFilter: _showTimeFilter);
    }
  }
}

// --- Day View ---
class _DayView extends StatelessWidget {
  final DateTime focusedDate;
  final void Function(String) onTapAppt;
  final String? calendarFilter;
  final bool showTimeFilter;
  const _DayView({required this.focusedDate, required this.onTapAppt, this.calendarFilter, this.showTimeFilter = false});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    var appts = state.getAppointmentsForDay(focusedDate);
    if (calendarFilter != null) appts = appts.where((a) => a.calendarId == calendarFilter).toList();
    final isToday = _isSameDay(focusedDate, DateTime.now());

    // Time elements
    final dayAlarms = showTimeFilter
        ? state.alarmClocks.where((a) => a.deletedAt == null && _isSameDay(a.alarmTime, focusedDate)).toList()
        : <AlarmClockItem>[];
    final activeTimers = showTimeFilter
        ? state.timers.where((t) => t.deletedAt == null && t.isActive).toList()
        : <TimerItem>[];
    final activeStopwatches = showTimeFilter
        ? state.stopwatches.where((s) => s.deletedAt == null && s.isActive).toList()
        : <StopwatchItem>[];

    return Column(children: [
      Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 16),
        decoration: BoxDecoration(
          color: isToday ? AppTheme.calendarColor.withAlpha(20) : null,
          border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5))),
        child: Text(DateFormat('EEEE, MMMM d').format(focusedDate), textAlign: TextAlign.center,
            style: AppFonts.headingStyle(fontSize: 16, fontWeight: FontWeight.w600,
                color: isToday ? AppTheme.calendarColor : AppTheme.textPri(context))),
      ),
      Expanded(
        child: GestureDetector(
          onSecondaryTapUp: (details) => _showVoidContextMenu(context, state, details.globalPosition),
          child: appts.isEmpty && dayAlarms.isEmpty && activeTimers.isEmpty && activeStopwatches.isEmpty
              ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.calendar_today, size: 48, color: AppTheme.calendarColor.withAlpha(80)),
                  const SizedBox(height: 12),
                  Text('No appointments', style: TextStyle(color: AppTheme.textSec(context))),
                  const SizedBox(height: 4),
                  Text('Right-click to create one', style: TextStyle(fontSize: 11, color: AppTheme.textHin(context))),
                ]))
              : ListView(
                  padding: const EdgeInsets.all(8),
                  children: [
                  // Active timers/stopwatches
                  if (showTimeFilter && (activeTimers.isNotEmpty || activeStopwatches.isNotEmpty)) ...[
                    if (activeTimers.isNotEmpty) ...activeTimers.map((t) => _TimeElementCard(
                      icon: Icons.timer_rounded, title: t.title, subtitle: t.formattedDuration, color: AppTheme.timeColor)),
                    if (activeStopwatches.isNotEmpty) ...activeStopwatches.map((s) => _TimeElementCard(
                      icon: Icons.stop_circle_rounded, title: s.title, subtitle: s.formattedElapsed, color: AppTheme.timeColor)),
                    const Divider(height: 20),
                  ],
                  // Alarms for this day
                  if (dayAlarms.isNotEmpty) ...[
                    for (final a in dayAlarms)
                      _TimeElementCard(
                        icon: a.isEnabled ? Icons.alarm_rounded : Icons.alarm_off_rounded,
                        title: a.title,
                        subtitle: DateFormat('HH:mm').format(a.alarmTime),
                        color: a.isEnabled ? AppTheme.timeColor : AppTheme.textHin(context)),
                    const Divider(height: 20),
                  ],
                  // Appointments
                  ...appts.map((a) => _AppointmentCard(appointment: a, onTap: () => onTapAppt(a.id))),
                ],
              ),
      ),
    ),
    ]);
  }

  void _showVoidContextMenu(BuildContext context, AppState state, Offset position) {
    final cals = state.calendars.where((c) => c.deletedAt == null).toList();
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
      items: [
        PopupMenuItem<String>(
          value: 'appointment',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.add_rounded, size: 15, color: AppTheme.calendarColor),
            const SizedBox(width: 10),
            Text('New Appointment', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context))),
          ]),
          onTap: () {
            state.addAppointment(Appointment(
              id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
              title: 'Untitled', startTime: DateTime(focusedDate.year, focusedDate.month, focusedDate.day, focusedDate.hour, 0),
              endTime: DateTime(focusedDate.year, focusedDate.month, focusedDate.day, focusedDate.hour, 0).add(Duration(minutes: state.defaultApptDuration)),
              isAllDay: false, colorValue: 0xFF0094FF,
              calendarId: cals.isNotEmpty ? cals.first.id : '', timeZone: state.defaultTimeZone,
            ));
          },
        ),
        PopupMenuItem<String>(
          value: 'calendar',
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Icon(Icons.create_new_folder_rounded, size: 15, color: AppTheme.calendarColor),
            const SizedBox(width: 10),
            Text('New Calendar', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.calendarColor)),
          ]),
          onTap: () {
            state.addCalendar(Calendar(
              id: state.generateId(), createdAt: DateTime.now(), modifiedAt: DateTime.now(),
              name: 'New Calendar', timeZone: state.defaultTimeZone,
            ));
          },
        ),
      ],
    );
  }
}

// --- 3-Day View ---
class _ThreeDayView extends StatelessWidget {
  final DateTime focusedDate;
  final void Function(String) onTapAppt;
  final String? calendarFilter;
  final bool showTimeFilter;
  const _ThreeDayView({required this.focusedDate, required this.onTapAppt, this.calendarFilter, this.showTimeFilter = false});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final days = [focusedDate.subtract(const Duration(days: 1)), focusedDate, focusedDate.add(const Duration(days: 1))];
    return Row(children: days.map((day) {
      var appts = state.getAppointmentsForDay(day);
      if (calendarFilter != null) appts = appts.where((a) => a.calendarId == calendarFilter).toList();
      final isToday = _isSameDay(day, DateTime.now());
      final dayAlarms = showTimeFilter
          ? state.alarmClocks.where((a) => a.deletedAt == null && _isSameDay(a.alarmTime, day)).toList()
          : <AlarmClockItem>[];
      return Expanded(child: Column(children: [
        Container(width: double.infinity, padding: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(color: isToday ? AppTheme.calendarColor.withAlpha(20) : null,
              border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5))),
          child: Text(DateFormat('EEE d').format(day), textAlign: TextAlign.center,
              style: AppFonts.headingStyle(fontSize: 13, fontWeight: FontWeight.w600,
                  color: isToday ? AppTheme.calendarColor : AppTheme.textPri(context)))),
        Expanded(child: ListView(padding: const EdgeInsets.all(4),
            children: [
              ...dayAlarms.map((a) => Container(
                margin: const EdgeInsets.only(bottom: 2), padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
                decoration: BoxDecoration(color: AppTheme.timeColor.withAlpha(20), borderRadius: BorderRadius.circular(3),
                    border: Border(left: BorderSide(color: AppTheme.timeColor, width: 2))),
                child: Row(children: [
                  Icon(Icons.alarm_rounded, size: 10, color: AppTheme.timeColor),
                  const SizedBox(width: 4),
                  Expanded(child: Text(a.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: AppFonts.bodyStyle(fontSize: 11, color: AppTheme.timeColor))),
                  Text(DateFormat('HH:mm').format(a.alarmTime), style: TextStyle(fontSize: 9, color: AppTheme.timeColor.withAlpha(180))),
                ]),
              )),
              ...appts.map((a) => _CompactAppointmentCard(appointment: a, onTap: () => onTapAppt(a.id))),
            ])),
      ]));
    }).toList());
  }
}

// --- Week View ---
class _WeekView extends StatelessWidget {
  final DateTime focusedDate;
  final void Function(String) onTapAppt;
  final String? calendarFilter;
  final bool showTimeFilter;
  const _WeekView({required this.focusedDate, required this.onTapAppt, this.calendarFilter, this.showTimeFilter = false});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final monday = focusedDate.subtract(Duration(days: focusedDate.weekday - 1));
    final days = List.generate(7, (i) => monday.add(Duration(days: i)));
    return Row(children: days.map((day) {
      var appts = state.getAppointmentsForDay(day);
      if (calendarFilter != null) appts = appts.where((a) => a.calendarId == calendarFilter).toList();
      final isToday = _isSameDay(day, DateTime.now());
      final dayAlarms = showTimeFilter
          ? state.alarmClocks.where((a) => a.deletedAt == null && _isSameDay(a.alarmTime, day)).toList()
          : <AlarmClockItem>[];
      return Expanded(child: Column(children: [
        Container(width: double.infinity, padding: const EdgeInsets.symmetric(vertical: 4),
          decoration: BoxDecoration(color: isToday ? AppTheme.calendarColor.withAlpha(20) : null,
              border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5))),
          child: Text(DateFormat('E d').format(day), textAlign: TextAlign.center,
              style: AppFonts.headingStyle(fontSize: 13, fontWeight: FontWeight.w600,
                  color: isToday ? AppTheme.calendarColor : AppTheme.textPri(context)))),
        Expanded(child: ListView(padding: const EdgeInsets.all(2),
            children: [
              ...dayAlarms.map((a) => Container(
                margin: const EdgeInsets.only(bottom: 2), padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 2),
                decoration: BoxDecoration(color: AppTheme.timeColor.withAlpha(20), borderRadius: BorderRadius.circular(2),
                    border: Border(left: BorderSide(color: AppTheme.timeColor, width: 2))),
                child: Text(a.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: AppFonts.bodyStyle(fontSize: 10, color: AppTheme.timeColor)),
              )),
              ...appts.map((a) => _CompactAppointmentCard(appointment: a, onTap: () => onTapAppt(a.id))),
            ])),
      ]));
    }).toList());
  }
}

// --- Month View ---
class _MonthView extends StatelessWidget {
  final DateTime focusedDate;
  final void Function(DateTime) onDateSelected;
  final String? calendarFilter;
  final bool showTimeFilter;
  const _MonthView({required this.focusedDate, required this.onDateSelected, this.calendarFilter, this.showTimeFilter = false});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final firstDay = DateTime(focusedDate.year, focusedDate.month, 1);
    final lastDay = DateTime(focusedDate.year, focusedDate.month + 1, 0);
    final startOffset = (firstDay.weekday - 1) % 7;
    final totalDays = startOffset + lastDay.day;
    final weeks = (totalDays / 7).ceil();

    final weekWidgets = <Widget>[];
    for (int w = 0; w < weeks; w++) {
      final dayWidgets = <Widget>[];
      for (int d = 0; d < 7; d++) {
        final dayNum = w * 7 + d - startOffset + 1;
        if (dayNum < 1 || dayNum > lastDay.day) {
          dayWidgets.add(const Expanded(child: SizedBox()));
        } else {
          final date = DateTime(focusedDate.year, focusedDate.month, dayNum);
          var appts = state.getAppointmentsForDay(date);
          if (calendarFilter != null) appts = appts.where((a) => a.calendarId == calendarFilter).toList();
          final isToday = _isSameDay(date, DateTime.now());
          final hasAlarms = showTimeFilter && state.alarmClocks.any((a) => a.deletedAt == null && _isSameDay(a.alarmTime, date));
          dayWidgets.add(Expanded(child: GestureDetector(
            onTap: () => onDateSelected(date),
            child: Container(
              decoration: BoxDecoration(
                color: isToday ? AppTheme.calendarColor.withAlpha(20) : null,
                border: Border(
                  right: BorderSide(color: AppTheme.border(context), width: 0.3),
                  bottom: BorderSide(color: AppTheme.border(context), width: 0.3))),
              padding: const EdgeInsets.all(2),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Text('$dayNum', style: AppFonts.bodyStyle(fontSize: 12,
                      fontWeight: isToday ? FontWeight.w700 : FontWeight.w400,
                      color: isToday ? AppTheme.calendarColor : AppTheme.textPri(context))),
                  if (hasAlarms) ...[const SizedBox(width: 3),
                    Container(width: 6, height: 6, decoration: BoxDecoration(color: AppTheme.timeColor, shape: BoxShape.circle))],
                ]),
                ...appts.take(3).map((a) => Container(
                    margin: const EdgeInsets.only(top: 1),
                    padding: const EdgeInsets.symmetric(horizontal: 2),
                    decoration: BoxDecoration(color: Color(a.colorValue).withAlpha(60), borderRadius: BorderRadius.circular(2)),
                    child: Text(a.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: AppFonts.bodyStyle(fontSize: 11, color: Color(a.colorValue))))),
              ])),
          )));
        }
      }
      weekWidgets.add(Expanded(child: Row(children: dayWidgets)));
    }

    return Column(children: [
      Container(
        padding: const EdgeInsets.symmetric(vertical: 4),
        decoration: BoxDecoration(border: Border(bottom: BorderSide(color: AppTheme.border(context), width: 0.5))),
        child: const Row(children: [
          _DayHeaderCell('Mon'), _DayHeaderCell('Tue'), _DayHeaderCell('Wed'),
          _DayHeaderCell('Thu'), _DayHeaderCell('Fri'), _DayHeaderCell('Sat'), _DayHeaderCell('Sun'),
        ])),
      Expanded(child: Column(children: weekWidgets)),
    ]);
  }
}

class _DayHeaderCell extends StatelessWidget {
  final String label;
  const _DayHeaderCell(this.label);
  @override
  Widget build(BuildContext context) {
    return Expanded(child: Center(child: Text(label,
        style: AppFonts.headingStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.textSec(context)))));
  }
}

// --- Appointment Cards ---
class _AppointmentCard extends StatelessWidget {
  final Appointment appointment;
  final VoidCallback onTap;
  const _AppointmentCard({required this.appointment, required this.onTap});

  void _showContextMenu(BuildContext context, Offset position) {
    final state = context.read<AppState>();
    final appt = appointment;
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
          value: 'view', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          onTap: onTap,
          child: Row(children: [Icon(Icons.open_in_full_rounded, size: 15, color: AppTheme.textPrimary), SizedBox(width: 10), Text('View Details', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPrimary))]),
        ),
        PopupMenuItem<String>(
          value: 'edit', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.edit_rounded, size: 15, color: AppTheme.textSecondary), SizedBox(width: 10), Text('Edit Title', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPrimary))]),
          onTap: () {
            Future.microtask(() {
              if (!context.mounted) return;
              final ctrl = TextEditingController(text: appt.title);
              showDialog(context: context, builder: (ctx) => AlertDialog(
                title: const Text('Edit Title'),
                content: TextField(controller: ctrl, autofocus: true),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
                  TextButton(onPressed: () {
                    if (ctrl.text.trim().isNotEmpty) {
                      state.updateAppointment(Appointment(id: appt.id, createdAt: appt.createdAt, modifiedAt: DateTime.now(),
                          title: ctrl.text.trim(), startTime: appt.startTime, endTime: appt.endTime,
                          isAllDay: appt.isAllDay, colorValue: appt.colorValue, calendarId: appt.calendarId,
                          timeZone: appt.timeZone, recurrence: appt.recurrence, connections: appt.connections));
                      Navigator.pop(ctx);
                    }
                  }, child: const Text('Save')),
                ],
              ));
            });
          },
        ),
        PopupMenuItem<String>(
          value: 'color', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.palette_rounded, size: 15, color: AppTheme.calendarColor), SizedBox(width: 10), Text('Change Color', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.calendarColor))]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            _CompactAppointmentCard._quickColorPicker(context, appt);
          }),
        ),
        PopupMenuItem<String>(
          value: 'connect', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.link_rounded, size: 15, color: AppTheme.searchColor), SizedBox(width: 10), Text('Connect', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.searchColor))]),
          onTap: () => Future.microtask(() {
            if (!context.mounted) return;
            showConnectionPicker(context, appt);
          }),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem<String>(
          value: 'delete', height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor), SizedBox(width: 10), Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor))]),
          onTap: () => state.deleteAppointment(appointment.id),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final df = DateFormat('HH:mm');
    return GestureDetector(
      onTap: onTap,
      onSecondaryTapUp: (details) => _showContextMenu(context, details.globalPosition),
      child: Container(
        width: double.infinity,
        margin: const EdgeInsets.symmetric(horizontal: 0, vertical: 2),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: AppTheme.surface(context),
          border: Border(left: BorderSide(color: Color(appointment.colorValue), width: 4)),
        ),
        child: Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(appointment.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 14, color: AppTheme.textPri(context))),
            const SizedBox(height: 2),
            Text(appointment.isAllDay ? 'All day' : '${df.format(appointment.startTime)} - ${df.format(appointment.endTime)}',
                style: TextStyle(fontSize: 12, color: AppTheme.textSec(context))),
            if (appointment.connections.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 4), child: ConnectionChips(connections: appointment.connections, source: appointment)),
          ])),
        ]),
      ),
    );
  }
}

class _CompactAppointmentCard extends StatelessWidget {
  final Appointment appointment;
  final VoidCallback onTap;
  const _CompactAppointmentCard({required this.appointment, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(onTap: onTap, onSecondaryTapUp: (details) {
      _showContextMenu(context, details.globalPosition);
    }, child: Container(
      margin: const EdgeInsets.only(bottom: 2), padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
      decoration: BoxDecoration(color: Color(appointment.colorValue).withAlpha(40), borderRadius: BorderRadius.circular(3),
          border: Border(left: BorderSide(color: Color(appointment.colorValue), width: 2))),
      child: Text(appointment.title, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: AppFonts.bodyStyle(fontSize: 12, color: Color(appointment.colorValue))),
    ));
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
      items: [
        PopupMenuItem(
          height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          onTap: onTap,
          child: Row(children: [Icon(Icons.open_in_new_rounded, size: 15, color: AppTheme.textPri(context)), SizedBox(width: 10), Text('View Details', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.textPri(context)))]),
        ),
        const PopupMenuDivider(height: 1),
        PopupMenuItem(
          height: 38, padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [Icon(Icons.delete_outline_rounded, size: 15, color: AppTheme.tasksColor), SizedBox(width: 10), Text('Delete', style: AppFonts.bodyStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppTheme.tasksColor))]),
          onTap: () => state.deleteAppointment(appointment.id),
        ),
      ],
    );
  }

  static void _quickColorPicker(BuildContext context, Appointment appt) {
    final state = context.read<AppState>();
    final colors = [0xFF0094FF, 0xFF00B512, 0xFFFFD800, 0xFFFF3030, 0xFF9B59B6, 0xFFFF9800, 0xFF00BCD4, 0xFFE91E63, 0xFF607D8B];
    showModalBottomSheet(context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Pick Color', style: AppFonts.headingStyle(fontSize: 15,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          Wrap(spacing: 10, runSpacing: 10, children: colors.map((c) => GestureDetector(
            onTap: () {
              final fresh = state.appointments.firstWhere((a) => a.id == appt.id);
              state.updateAppointment(Appointment(id: fresh.id, createdAt: fresh.createdAt, modifiedAt: DateTime.now(),
                  title: fresh.title, startTime: fresh.startTime, endTime: fresh.endTime, isAllDay: fresh.isAllDay,
                  colorValue: c, calendarId: fresh.calendarId, timeZone: fresh.timeZone, connections: fresh.connections));
              Navigator.pop(ctx);
            },
            child: Container(width: 36, height: 36,
              decoration: BoxDecoration(color: Color(c), shape: BoxShape.circle,
                  border: appt.colorValue == c ? Border.all(color: Colors.white, width: 2) : null)),
          )).toList()),
        ])));
  }

}

// --- Appointment Detail View ---
class _AppointmentDetailView extends StatefulWidget {
  final Appointment appointment;
  final VoidCallback onBack;
  const _AppointmentDetailView({required this.appointment, required this.onBack});
  @override
  State<_AppointmentDetailView> createState() => _AppointmentDetailViewState();
}

class _AppointmentDetailViewState extends State<_AppointmentDetailView> {
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final appointment = state.appointments.firstWhere((a) => a.id == widget.appointment.id);
    final df = DateFormat('EEEE, MMMM d, yyyy');
    final tf = DateFormat('HH:mm');
    final cal = state.getCalendar(appointment.calendarId);

    return Column(children: [
      Container(padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: AppTheme.menuBg(context),
            border: Border(bottom: BorderSide(color: AppTheme.border(context)))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            GestureDetector(onTap: widget.onBack, child: Icon(Icons.arrow_back_rounded, color: AppTheme.textPri(context), size: 22)),
            const SizedBox(width: 12),
            Expanded(child: Text(appointment.title, style: AppFonts.headingStyle(fontWeight: FontWeight.w700,
                fontSize: 18, color: AppTheme.textPri(context)))),
            GestureDetector(onTap: () => _pickColor(appointment),
                child: Container(width: 14, height: 14, decoration: BoxDecoration(color: Color(appointment.colorValue), shape: BoxShape.circle))),
            const SizedBox(width: 8),
            GestureDetector(
              onTap: () => context.read<AppState>().toggleAppointmentPin(appointment.id),
              child: Icon(appointment.isPinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
                  size: 20, color: appointment.isPinned ? AppTheme.calendarColor : AppTheme.textSec(context)),
            ),
          ]),
          const SizedBox(height: 8),
          Text(df.format(appointment.startTime), style: TextStyle(fontSize: 13, color: AppTheme.textSec(context))),
          if (!appointment.isAllDay)
            GestureDetector(onTap: () => _pickTime(appointment),
                child: Text('${tf.format(appointment.startTime)} - ${tf.format(appointment.endTime)}',
                    style: const TextStyle(fontSize: 13, color: AppTheme.calendarColor))),
          if (appointment.isAllDay) Text('All day', style: TextStyle(fontSize: 13, color: AppTheme.textSec(context))),
          if (cal != null) Padding(padding: const EdgeInsets.only(top: 4),
            child: Container(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: Color(cal.colorValue).withAlpha(20), borderRadius: BorderRadius.circular(4)),
                child: Text(cal.name, style: TextStyle(fontSize: 11, color: Color(cal.colorValue))))),
          if (appointment.recurrence != null) Padding(padding: const EdgeInsets.only(top: 4),
            child: Row(children: [
              const Icon(Icons.repeat_rounded, size: 14, color: AppTheme.textSecondary),
              const SizedBox(width: 4),
              Text(_recurrenceLabel(appointment.recurrence!), style: const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
            ])),
        ])),
      Expanded(child: ListView(padding: const EdgeInsets.all(16), children: [
        _buildActionButtons(appointment),
        const SizedBox(height: 12),
        Text('Connections', style: TextStyle(fontSize: 12, color: AppTheme.textSec(context), fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        ConnectionChips(connections: appointment.connections, source: appointment),
      ])),
    ]);
  }

  Widget _buildActionButtons(Appointment appointment) {
    return Wrap(spacing: 8, runSpacing: 8, children: [
      _actionChip(Icons.access_time_rounded, 'Time', AppTheme.calendarColor, () => _pickTime(appointment)),
      _actionChip(Icons.palette_rounded, 'Color', AppTheme.calendarColor, () => _pickColor(appointment)),
      _actionChip(Icons.repeat_rounded, 'Repeat', AppTheme.calendarColor, () => _pickRecurrence(appointment)),
      _actionChip(Icons.link_rounded, 'Connect', AppTheme.searchColor, () => showConnectionPicker(context, appointment)),
      _actionChip(Icons.edit_rounded, 'Edit Title', AppTheme.textSecondary, () => _editTitle(appointment)),
      _actionChip(Icons.delete_outline_rounded, 'Delete', AppTheme.tasksColor, () {
        context.read<AppState>().deleteAppointment(appointment.id);
        widget.onBack();
      }),
    ]);
  }

  Widget _actionChip(IconData icon, String label, Color color, VoidCallback onTap) {
    return GestureDetector(onTap: onTap, child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: color.withAlpha(25), borderRadius: BorderRadius.circular(6),
          border: Border.all(color: color.withAlpha(80), width: 0.5)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 14, color: color), const SizedBox(width: 6),
        Text(label, style: AppFonts.bodyStyle(fontSize: 11, color: color)),
      ]),
    ));
  }

  void _pickTime(Appointment appointment) async {
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(appointment.startTime),
        builder: (ctx, child) => Theme(data: Theme.of(ctx).copyWith(
            dialogTheme: DialogThemeData(backgroundColor: AppTheme.menuBg(context))), child: child!));
    if (time != null) {
      if (!mounted) return;
      final state = context.read<AppState>();
      final newStart = DateTime(appointment.startTime.year, appointment.startTime.month,
          appointment.startTime.day, time.hour, time.minute);
      final duration = appointment.endTime.difference(appointment.startTime);
      state.updateAppointment(Appointment(id: appointment.id, createdAt: appointment.createdAt, modifiedAt: DateTime.now(),
          title: appointment.title, startTime: newStart, endTime: newStart.add(duration), isAllDay: false,
          colorValue: appointment.colorValue, calendarId: appointment.calendarId, connections: appointment.connections));
    }
  }

  void _pickColor(Appointment appointment) {
    final colors = [0xFF0094FF, 0xFF00B512, 0xFFFFD800, 0xFFFF3030, 0xFF9B59B6, 0xFFFF9800, 0xFF00BCD4, 0xFFE91E63, 0xFF607D8B];
    final state = context.read<AppState>();
    showModalBottomSheet(context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Pick Color', style: AppFonts.headingStyle(fontSize: 15,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          Wrap(spacing: 10, runSpacing: 10, children: colors.map((c) => GestureDetector(
            onTap: () {
              final fresh = state.appointments.firstWhere((a) => a.id == widget.appointment.id);
              state.updateAppointment(Appointment(id: fresh.id, createdAt: fresh.createdAt, modifiedAt: DateTime.now(),
                  title: fresh.title, startTime: fresh.startTime, endTime: fresh.endTime, isAllDay: fresh.isAllDay,
                  colorValue: c, calendarId: fresh.calendarId, connections: fresh.connections));
              Navigator.pop(ctx);
            },
            child: Container(width: 36, height: 36,
              decoration: BoxDecoration(color: Color(c), shape: BoxShape.circle,
                  border: appointment.colorValue == c ? Border.all(color: Colors.white, width: 2) : null)),
          )).toList()),
        ])));
  }

  void _pickRecurrence(Appointment appointment) {
    final state = context.read<AppState>();
    showModalBottomSheet(context: context, backgroundColor: AppTheme.menuBg(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => Padding(padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Repeat', style: AppFonts.headingStyle(fontSize: 15,
              fontWeight: FontWeight.w600, color: AppTheme.textPri(context))),
          const SizedBox(height: 12),
          ListTile(leading: const Icon(Icons.today_rounded, color: AppTheme.calendarColor), title: const Text('Daily'),
              onTap: () { _setRecurrence(appointment, RecurrenceFrequency.daily); Navigator.pop(ctx); }),
          ListTile(leading: const Icon(Icons.date_range_rounded, color: AppTheme.calendarColor), title: const Text('Weekly'),
              onTap: () { _setRecurrence(appointment, RecurrenceFrequency.weekly); Navigator.pop(ctx); }),
          ListTile(leading: const Icon(Icons.calendar_month_rounded, color: AppTheme.calendarColor), title: const Text('Monthly'),
              onTap: () { _setRecurrence(appointment, RecurrenceFrequency.monthly); Navigator.pop(ctx); }),
          ListTile(leading: const Icon(Icons.calendar_today, color: AppTheme.calendarColor), title: const Text('Yearly'),
              onTap: () { _setRecurrence(appointment, RecurrenceFrequency.yearly); Navigator.pop(ctx); }),
          ListTile(leading: const Icon(Icons.clear_rounded, color: AppTheme.textSecondary), title: const Text('No Repeat'),
              onTap: () {
                state.updateAppointment(Appointment(id: appointment.id, createdAt: appointment.createdAt, modifiedAt: DateTime.now(),
                    title: appointment.title, startTime: appointment.startTime, endTime: appointment.endTime,
                    isAllDay: appointment.isAllDay, colorValue: appointment.colorValue, calendarId: appointment.calendarId,
                    recurrence: null, connections: appointment.connections));
                Navigator.pop(ctx);
              }),
        ])));
  }

  void _setRecurrence(Appointment appointment, RecurrenceFrequency freq) async {
    final state = context.read<AppState>();
    final until = await showDatePicker(context: context, initialDate: appointment.endTime.add(const Duration(days: 30)),
        firstDate: appointment.endTime, lastDate: DateTime(2100),
        builder: (ctx, child) => Theme(data: Theme.of(ctx).copyWith(
            dialogTheme: DialogThemeData(backgroundColor: AppTheme.menuBg(context))), child: child!));
    if (until != null) {
      state.updateAppointment(Appointment(id: appointment.id, createdAt: appointment.createdAt, modifiedAt: DateTime.now(),
          title: appointment.title, startTime: appointment.startTime, endTime: appointment.endTime,
          isAllDay: appointment.isAllDay, colorValue: appointment.colorValue, calendarId: appointment.calendarId,
          recurrence: RecurrenceRule(frequency: freq, until: until), connections: appointment.connections));
    }
  }

  void _editTitle(Appointment appointment) {
    final ctrl = TextEditingController(text: appointment.title);
    showDialog(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Edit Title'),
      content: TextField(controller: ctrl, autofocus: true),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        TextButton(onPressed: () {
          if (ctrl.text.trim().isNotEmpty) {
            final state = context.read<AppState>();
            state.updateAppointment(Appointment(id: appointment.id, createdAt: appointment.createdAt, modifiedAt: DateTime.now(),
                title: ctrl.text.trim(), startTime: appointment.startTime, endTime: appointment.endTime,
                isAllDay: appointment.isAllDay, colorValue: appointment.colorValue, calendarId: appointment.calendarId,
                recurrence: appointment.recurrence, connections: appointment.connections));
            Navigator.pop(ctx);
          }
        }, child: const Text('Save')),
      ],
    ));
  }

  String _recurrenceLabel(RecurrenceRule rule) {
    final freq = rule.frequency.name[0].toUpperCase() + rule.frequency.name.substring(1);
    final until = rule.until != null ? ' until ${DateFormat('MMM d, yyyy').format(rule.until!)}' : '';
    return '$freq$until';
  }
}

bool _isSameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;

/// Simple card for showing a time element in calendar views.
class _TimeElementCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color color;
  const _TimeElementCard({required this.icon, required this.title, required this.subtitle, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.symmetric(horizontal: 0, vertical: 2),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: AppTheme.surface(context),
        border: Border(left: BorderSide(color: color, width: 3)),
      ),
      child: Row(children: [
        Icon(icon, size: 16, color: color),
        const SizedBox(width: 8),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: AppFonts.headingStyle(fontWeight: FontWeight.w600, fontSize: 13, color: AppTheme.textPri(context))),
          const SizedBox(height: 1),
          Text(subtitle, style: TextStyle(fontSize: 11, color: AppTheme.textSec(context))),
        ])),
      ]),
    );
  }
}

enum CalendarView { day, threeDay, week, month }
