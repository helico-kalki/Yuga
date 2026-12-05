import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';
import 'package:intl/intl.dart';

import 'app_fonts.dart';
import 'i18n.dart';
import '../models/yuga_object.dart';
import '../models/contact.dart';
import '../models/appointment.dart';
import '../models/task.dart';
import '../models/note.dart';
import '../models/dictionary.dart';
import '../models/priority_calendar.dart';
import '../models/note_folder.dart';
import '../models/task_folder.dart';
import '../models/time_folder.dart';
import '../models/time_item.dart';

/// Represents an active time notification (timer finish, alarm firing, etc.)
class TimeNotification {
  final String id;
  final String title;
  final String body;
  final String type; // 'timer', 'alarm', 'stopwatch'
  final String? sound; // sound name or 'none'
  final DateTime createdAt;

  const TimeNotification({
    required this.id,
    required this.title,
    required this.body,
    this.type = 'timer',
    this.sound,
    required this.createdAt,
  });
}

enum AppThemeMode { dark, light, system }

/// Central state management for the entire Yuga application.
/// Handles persistence to/from JSON file and provides all data operations.
class AppState extends ChangeNotifier {
  // Data collections
  List<Contact> contacts = [];
  List<Appointment> appointments = [];
  List<Task> tasks = [];
  List<Note> notes = [];
  List<Dictionary> dictionaries = [];
  List<DictionaryEntry> dictionaryEntries = [];
  List<Calendar> calendars = [];
  List<NoteFolder> noteFolders = [];
  List<TaskFolder> taskFolders = [];
  List<TimeElementFolder> timeElementFolders = [];
  List<TimerItem> timers = [];
  List<StopwatchItem> stopwatches = [];
  List<WorldClockItem> worldClocks = [];
  List<AlarmClockItem> alarmClocks = [];

  String? _selectedNoteFolderId;
  String? get selectedNoteFolderId => _selectedNoteFolderId;

  void setSelectedNoteFolder(String? folderId) {
    _selectedNoteFolderId = folderId;
    notifyListeners();
  }

  String? _selectedTaskFolderId;
  String? get selectedTaskFolderId => _selectedTaskFolderId;

  void setSelectedTaskFolder(String? folderId) {
    _selectedTaskFolderId = folderId;
    notifyListeners();
  }

  String? _selectedTimeFolderId;
  String? get selectedTimeFolderId => _selectedTimeFolderId;

  void setSelectedTimeFolder(String? folderId) {
    _selectedTimeFolderId = folderId;
    notifyListeners();
  }

  String? _currentFilePath;
  bool _isDirty = false;
  final Uuid _uuid = const Uuid();

  // Search state
  String _searchQuery = '';
  List<SearchResult> _searchResults = [];

  // Active time notifications
  final List<TimeNotification> _activeNotifications = [];
  List<TimeNotification> get activeNotifications => List.unmodifiable(_activeNotifications);

  void addNotification(TimeNotification notification) {
    _activeNotifications.add(notification);
    notifyListeners();
    // Auto-dismiss after 8 seconds
    Future.delayed(const Duration(seconds: 8), () {
      dismissNotification(notification.id);
    });
  }

  void dismissNotification(String id) {
    _activeNotifications.removeWhere((n) => n.id == id);
    notifyListeners();
  }

  // Dictionary selection state
  String? _selectedDictionaryId;
  String? get selectedDictionaryId => _selectedDictionaryId;

  void setSelectedDictionary(String? dictId) {
    _selectedDictionaryId = dictId;
    notifyListeners();
  }

  String get searchQuery => _searchQuery;
  List<SearchResult> get searchResults => _searchResults;

  // --- File Operations ---

  Future<void> loadFromFile(String filePath) async {
    _currentFilePath = filePath;
    try {
      final file = File(filePath);
      if (await file.exists()) {
        final contents = await file.readAsString();
        final json = jsonDecode(contents) as Map<String, dynamic>;
        _parseJson(json);
      } else {
        _initializeDefaults();
        await saveToFile();
      }
      notifyListeners();
    } catch (e) {
      debugPrint('Error loading file: $e');
      _initializeDefaults();
    }
  }

  Future<void> saveToFile() async {
    if (_currentFilePath == null) return;
    _isDirty = false;
    try {
      final file = File(_currentFilePath!);
      final json = toJson();
      await file.writeAsString(const JsonEncoder.withIndent('  ').convert(json));
    } catch (e) {
      debugPrint('Error saving file: $e');
    }
  }

  void _initializeDefaults() {
    // Create a default calendar
    final defaultCal = Calendar(
      id: _uuid.v4(),
      createdAt: DateTime.now(),
      modifiedAt: DateTime.now(),
      name: 'Default',
    );
    calendars = [defaultCal];

    // Create a default dictionary
    final defaultDict = Dictionary(
      id: _uuid.v4(),
      createdAt: DateTime.now(),
      modifiedAt: DateTime.now(),
      name: 'Default',
    );
    dictionaries = [defaultDict];
  }

  void _parseJson(Map<String, dynamic> json) {
    contacts = (json['contacts'] as List? ?? [])
        .map((c) => Contact.fromJson(c as Map<String, dynamic>))
        .toList();
    appointments = (json['appointments'] as List? ?? [])
        .map((a) => Appointment.fromJson(a as Map<String, dynamic>))
        .toList();
    tasks = (json['tasks'] as List? ?? [])
        .map((t) => Task.fromJson(t as Map<String, dynamic>))
        .toList();
    notes = (json['notes'] as List? ?? [])
        .map((n) => Note.fromJson(n as Map<String, dynamic>))
        .toList();
    dictionaries = (json['dictionaries'] as List? ?? [])
        .map((d) => Dictionary.fromJson(d as Map<String, dynamic>))
        .toList();
    dictionaryEntries = (json['dictionaryEntries'] as List? ?? [])
        .map((e) => DictionaryEntry.fromJson(e as Map<String, dynamic>))
        .toList();
    calendars = (json['calendars'] as List? ?? [])
        .map((c) => Calendar.fromJson(c as Map<String, dynamic>))
        .toList();
    noteFolders = (json['noteFolders'] as List? ?? [])
        .map((f) => NoteFolder.fromJson(f as Map<String, dynamic>))
        .toList();
    taskFolders = (json['taskFolders'] as List? ?? [])
        .map((f) => TaskFolder.fromJson(f as Map<String, dynamic>))
        .toList();
    timeElementFolders = (json['timeElementFolders'] as List? ?? [])
        .map((f) => TimeElementFolder.fromJson(f as Map<String, dynamic>))
        .toList();
    timers = (json['timers'] as List? ?? [])
        .map((t) => TimerItem.fromJson(t as Map<String, dynamic>))
        .toList();
    stopwatches = (json['stopwatches'] as List? ?? [])
        .map((s) => StopwatchItem.fromJson(s as Map<String, dynamic>))
        .toList();
    worldClocks = (json['worldClocks'] as List? ?? [])
        .map((w) => WorldClockItem.fromJson(w as Map<String, dynamic>))
        .toList();
    alarmClocks = (json['alarmClocks'] as List? ?? [])
        .map((a) => AlarmClockItem.fromJson(a as Map<String, dynamic>))
        .toList();
    // Parse settings
    final s = json['settings'] as Map<String, dynamic>?;
    if (s != null) {
      _appFontScale = (s['fontScale'] as num?)?.toDouble() ?? 1.0;
      _themeMode = AppThemeMode.values.firstWhere(
        (e) => e.name == (s['themeMode'] as String?),
        orElse: () => AppThemeMode.dark,
      );
      _defaultCalendarId = s['defaultCalendarId'] as String?;
      _defaultDictionaryId = s['defaultDictionaryId'] as String?;
      _defaultApptDuration = (s['defaultApptDuration'] as int?) ?? 60;
      _defaultTimeZone = (s['defaultTimeZone'] as String?) ?? DateTime.now().timeZoneName;
      _defaultFieldDefs =
          (s['defaultFieldDefs'] as String?) ?? 'Name, Phone, Email, Address';
      _dateFormat = (s['dateFormat'] as String?) ?? 'EEE, MMM d';
      _showTooltips = s['showTooltips'] as bool? ?? true;
      _headingFont = (s['headingFont'] as String?) ?? 'Space Grotesk';
      _bodyFont = (s['bodyFont'] as String?) ?? 'Inter';
      _language = (s['language'] as String?) ?? 'en';
      _timeElementNames = {
        ...defaultTimeElementNames,
        ...((s['timeElementNames'] as Map?)?.cast<String, String>() ?? {}),
      };
      AppFonts.heading = _headingFont;
      AppFonts.body = _bodyFont;
      AppLanguage.code = _language;
      _shortcutJson = (s['shortcuts'] as String?) ?? '{}';
    }
  }

  Map<String, dynamic> toJson() => {
        'contacts': contacts.map((c) => c.toJson()).toList(),
        'appointments': appointments.map((a) => a.toJson()).toList(),
        'tasks': tasks.map((t) => t.toJson()).toList(),
        'notes': notes.map((n) => n.toJson()).toList(),
        'dictionaries': dictionaries.map((d) => d.toJson()).toList(),
        'dictionaryEntries':
            dictionaryEntries.map((e) => e.toJson()).toList(),
        'calendars': calendars.map((c) => c.toJson()).toList(),
        'noteFolders': noteFolders.map((f) => f.toJson()).toList(),
        'taskFolders': taskFolders.map((f) => f.toJson()).toList(),
        'timeElementFolders': timeElementFolders.map((f) => f.toJson()).toList(),
        'timers': timers.map((t) => t.toJson()).toList(),
        'stopwatches': stopwatches.map((s) => s.toJson()).toList(),
        'worldClocks': worldClocks.map((w) => w.toJson()).toList(),
        'alarmClocks': alarmClocks.map((a) => a.toJson()).toList(),
        'settings': {
          'fontScale': _appFontScale,
          'themeMode': _themeMode.name,
          'defaultCalendarId': _defaultCalendarId,
          'defaultDictionaryId': _defaultDictionaryId,
          'defaultApptDuration': _defaultApptDuration,
          'defaultTimeZone': _defaultTimeZone,
          'defaultFieldDefs': _defaultFieldDefs,
          'dateFormat': _dateFormat,
          'showTooltips': _showTooltips,
          'headingFont': _headingFont,
          'bodyFont': _bodyFont,
          'language': _language,
          'timeElementNames': _timeElementNames,
          'shortcuts': _shortcutJson,
        },
      };

  Future<void> createNewFile(String filePath) async {
    _currentFilePath = filePath;
    _initializeDefaults();
    contacts = [];
    appointments = [];
    tasks = [];
    notes = [];
    dictionaryEntries = [];
    noteFolders = [];
    taskFolders = [];
    timeElementFolders = [];
    await saveToFile();
    notifyListeners();
  }

  // --- CRUD Helpers ---

  /// Mark for auto-save on next change
  void _markDirty() {
    _isDirty = true;
    // Auto-save after a short delay
    Future.delayed(const Duration(seconds: 1), () {
      if (_isDirty) saveToFile();
    });
    notifyListeners();
  }

  String generateId() => _uuid.v4();

  // --- Contact Operations ---
  void addContact(Contact contact) {
    contacts.add(contact);
    _markDirty();
  }

  void updateContact(Contact contact) {
    final index = contacts.indexWhere((c) => c.id == contact.id);
    if (index >= 0) {
      contact.modifiedAt = DateTime.now();
      contacts[index] = contact;
      _markDirty();
    }
  }

  void deleteContact(String id) {
    final contact = contacts.firstWhere((c) => c.id == id);
    contact.deletedAt = DateTime.now();
    _markDirty();
  }

  void restoreContact(String id) {
    final contact = contacts.firstWhere((c) => c.id == id);
    contact.deletedAt = null;
    _markDirty();
  }

  void permanentlyDeleteContact(String id) {
    contacts.removeWhere((c) => c.id == id);
    _markDirty();
  }

  // --- Appointment Operations ---
  void addAppointment(Appointment appointment) {
    appointments.add(appointment);
    _markDirty();
  }

  void updateAppointment(Appointment appointment) {
    final index = appointments.indexWhere((a) => a.id == appointment.id);
    if (index >= 0) {
      appointment.modifiedAt = DateTime.now();
      appointments[index] = appointment;
      _markDirty();
    }
  }

  void deleteAppointment(String id) {
    final appt = appointments.firstWhere((a) => a.id == id);
    appt.deletedAt = DateTime.now();
    _markDirty();
  }

  void restoreAppointment(String id) {
    final appt = appointments.firstWhere((a) => a.id == id);
    appt.deletedAt = null;
    _markDirty();
  }

  void permanentlyDeleteAppointment(String id) {
    appointments.removeWhere((a) => a.id == id);
    _markDirty();
  }

  // --- Task Operations ---
  void addTask(Task task) {
    tasks.add(task);
    _markDirty();
  }

  void updateTask(Task task) {
    final index = tasks.indexWhere((t) => t.id == task.id);
    if (index >= 0) {
      task.modifiedAt = DateTime.now();
      tasks[index] = task;
      _markDirty();
    }
  }

  void deleteTask(String id) {
    final task = tasks.firstWhere((t) => t.id == id);
    task.deletedAt = DateTime.now();
    _markDirty();
  }

  void restoreTask(String id) {
    final task = tasks.firstWhere((t) => t.id == id);
    task.deletedAt = null;
    _markDirty();
  }

  void permanentlyDeleteTask(String id) {
    tasks.removeWhere((t) => t.id == id);
    _markDirty();
  }

  void toggleTaskComplete(String id) {
    final task = tasks.firstWhere((t) => t.id == id);
    task.isCompleted = !task.isCompleted;
    task.modifiedAt = DateTime.now();
    _markDirty();
  }

  void toggleAppointmentPin(String id) {
    final appt = appointments.firstWhere((a) => a.id == id);
    appt.isPinned = !appt.isPinned;
    appt.modifiedAt = DateTime.now();
    _markDirty();
  }

  void toggleTaskPin(String id) {
    final task = tasks.firstWhere((t) => t.id == id);
    task.isPinned = !task.isPinned;
    task.modifiedAt = DateTime.now();
    _markDirty();
  }

  // --- Note Operations ---
  void addNote(Note note) {
    notes.add(note);
    _markDirty();
  }

  void updateNote(Note note) {
    final index = notes.indexWhere((n) => n.id == note.id);
    if (index >= 0) {
      note.modifiedAt = DateTime.now();
      notes[index] = note;
      _markDirty();
    }
  }

  void deleteNote(String id) {
    final note = notes.firstWhere((n) => n.id == id);
    note.deletedAt = DateTime.now();
    _markDirty();
  }

  void restoreNote(String id) {
    final note = notes.firstWhere((n) => n.id == id);
    note.deletedAt = null;
    _markDirty();
  }

  void toggleNotePin(String id) {
    final note = notes.firstWhere((n) => n.id == id);
    note.isPinned = !note.isPinned;
    note.modifiedAt = DateTime.now();
    _markDirty();
  }

  void permanentlyDeleteNote(String id) {
    notes.removeWhere((n) => n.id == id);
    _markDirty();
  }

  // --- Dictionary Operations ---
  void addDictionary(Dictionary dict) {
    dictionaries.add(dict);
    _markDirty();
  }

  void deleteDictionary(String id) {
    final dict = dictionaries.firstWhere((d) => d.id == id);
    dict.deletedAt = DateTime.now();
    _markDirty();
  }

  void updateDictionary(Dictionary dict) {
    final index = dictionaries.indexWhere((d) => d.id == dict.id);
    if (index >= 0) {
      dict.modifiedAt = DateTime.now();
      dictionaries[index] = dict;
      _markDirty();
    }
  }

  void restoreDictionary(String id) {
    final dict = dictionaries.firstWhere((d) => d.id == id);
    dict.deletedAt = null;
    _markDirty();
  }

  void permanentlyDeleteDictionary(String id) {
    dictionaries.removeWhere((d) => d.id == id);
    _markDirty();
  }

  // --- Dictionary Entry Operations ---
  void addDictionaryEntry(DictionaryEntry entry) {
    dictionaryEntries.add(entry);
    _markDirty();
  }

  void updateDictionaryEntry(DictionaryEntry entry) {
    final index = dictionaryEntries.indexWhere((e) => e.id == entry.id);
    if (index >= 0) {
      entry.modifiedAt = DateTime.now();
      dictionaryEntries[index] = entry;
      _markDirty();
    }
  }

  void deleteDictionaryEntry(String id) {
    final entry = dictionaryEntries.firstWhere((e) => e.id == id);
    entry.deletedAt = DateTime.now();
    _markDirty();
  }

  void restoreDictionaryEntry(String id) {
    final entry = dictionaryEntries.firstWhere((e) => e.id == id);
    entry.deletedAt = null;
    _markDirty();
  }

  void toggleDictionaryEntryPin(String id) {
    final entry = dictionaryEntries.firstWhere((e) => e.id == id);
    entry.isPinned = !entry.isPinned;
    entry.modifiedAt = DateTime.now();
    _markDirty();
  }

  void permanentlyDeleteDictionaryEntry(String id) {
    dictionaryEntries.removeWhere((e) => e.id == id);
    _markDirty();
  }

  // --- Calendar Operations ---
  void addCalendar(Calendar cal) {
    calendars.add(cal);
    _markDirty();
  }

  void deleteCalendar(String id) {
    final cal = calendars.firstWhere((c) => c.id == id);
    cal.deletedAt = DateTime.now();
    _markDirty();
  }

  void updateCalendar(Calendar cal) {
    final index = calendars.indexWhere((c) => c.id == cal.id);
    if (index >= 0) {
      cal.modifiedAt = DateTime.now();
      calendars[index] = cal;
      _markDirty();
    }
  }

  void restoreCalendar(String id) {
    final cal = calendars.firstWhere((c) => c.id == id);
    cal.deletedAt = null;
    _markDirty();
  }

  void permanentlyDeleteCalendar(String id) {
    calendars.removeWhere((c) => c.id == id);
    _markDirty();
  }

  // --- NoteFolder Operations ---
  void addNoteFolder(NoteFolder folder) {
    noteFolders.add(folder);
    _markDirty();
  }

  void deleteNoteFolder(String id) {
    final folder = noteFolders.firstWhere((f) => f.id == id);
    folder.deletedAt = DateTime.now();
    _markDirty();
  }

  void updateNoteFolder(NoteFolder folder) {
    final index = noteFolders.indexWhere((f) => f.id == folder.id);
    if (index >= 0) {
      folder.modifiedAt = DateTime.now();
      noteFolders[index] = folder;
      _markDirty();
    }
  }

  void restoreNoteFolder(String id) {
    final folder = noteFolders.firstWhere((f) => f.id == id);
    folder.deletedAt = null;
    _markDirty();
  }

  void permanentlyDeleteNoteFolder(String id) {
    noteFolders.removeWhere((f) => f.id == id);
    _markDirty();
  }

  NoteFolder? getNoteFolder(String id) {
    try {
      return noteFolders.firstWhere((f) => f.id == id);
    } catch (_) {
      return null;
    }
  }

  List<Note> getNotesForFolder(String folderId) {
    return notes.where((n) {
      if (n.deletedAt != null) return false;
      return n.folderId == folderId;
    }).toList();
  }

  // --- TaskFolder Operations ---
  void addTaskFolder(TaskFolder folder) {
    taskFolders.add(folder);
    _markDirty();
  }

  void deleteTaskFolder(String id) {
    final folder = taskFolders.firstWhere((f) => f.id == id);
    folder.deletedAt = DateTime.now();
    _markDirty();
  }

  void updateTaskFolder(TaskFolder folder) {
    final index = taskFolders.indexWhere((f) => f.id == folder.id);
    if (index >= 0) {
      folder.modifiedAt = DateTime.now();
      taskFolders[index] = folder;
      _markDirty();
    }
  }

  TaskFolder? getTaskFolder(String id) {
    try {
      return taskFolders.firstWhere((f) => f.id == id);
    } catch (_) {
      return null;
    }
  }

  List<Task> getTasksForFolder(String folderId) {
    return tasks.where((t) {
      if (t.deletedAt != null) return false;
      return t.folderId == folderId;
    }).toList();
  }

  /// Get subfolders of a parent folder (or root-level if parentId is null)
  List<NoteFolder> getNoteSubfolders(String? parentId) {
    return noteFolders.where((f) {
      if (f.deletedAt != null) return false;
      return f.parentFolderId == parentId;
    }).toList();
  }

  /// Get subfolders of a parent task folder
  List<TaskFolder> getTaskSubfolders(String? parentId) {
    return taskFolders.where((f) {
      if (f.deletedAt != null) return false;
      return f.parentFolderId == parentId;
    }).toList();
  }

  // --- TimeElementFolder Operations ---
  void addTimeElementFolder(TimeElementFolder folder) {
    timeElementFolders.add(folder);
    _markDirty();
  }

  void deleteTimeElementFolder(String id) {
    final folder = timeElementFolders.firstWhere((f) => f.id == id);
    folder.deletedAt = DateTime.now();
    _markDirty();
  }

  void updateTimeElementFolder(TimeElementFolder folder) {
    final index = timeElementFolders.indexWhere((f) => f.id == folder.id);
    if (index >= 0) {
      folder.modifiedAt = DateTime.now();
      timeElementFolders[index] = folder;
      _markDirty();
    }
  }

  TimeElementFolder? getTimeElementFolder(String id) {
    try {
      return timeElementFolders.firstWhere((f) => f.id == id);
    } catch (_) {
      return null;
    }
  }

  List<TimeElementFolder> getTimeElementSubfolders(String? parentId) {
    return timeElementFolders.where((f) {
      if (f.deletedAt != null) return false;
      return f.parentFolderId == parentId;
    }).toList();
  }

  List<TimerItem> getTimersForFolder(String folderId) {
    return timers.where((t) => t.deletedAt == null && t.folderId == folderId).toList();
  }

  List<StopwatchItem> getStopwatchesForFolder(String folderId) {
    return stopwatches.where((s) => s.deletedAt == null && s.folderId == folderId).toList();
  }

  List<WorldClockItem> getWorldClocksForFolder(String folderId) {
    return worldClocks.where((w) => w.deletedAt == null && w.folderId == folderId).toList();
  }

  List<AlarmClockItem> getAlarmClocksForFolder(String folderId) {
    return alarmClocks.where((a) => a.deletedAt == null && a.folderId == folderId).toList();
  }

  /// Get sub-dictionaries
  List<Dictionary> getSubdictionaries(String? parentId) {
    return dictionaries.where((d) {
      if (d.deletedAt != null) return false;
      return d.parentDictionaryId == parentId;
    }).toList();
  }

  // --- Connection Operations ---
  void addConnection(YugaObject source, YugaObject target) {
    // Don't add duplicate connections
    if (source.connections.any((c) => c.targetId == target.id && c.targetType == target.type)) return;
    final conn = Connection(
      targetId: target.id,
      targetType: target.type,
      targetTitle: target.title,
    );
    source.connections.add(conn);
    source.modifiedAt = DateTime.now();
    // Add reverse connection
    target.connections.add(Connection(
      targetId: source.id,
      targetType: source.type,
      targetTitle: source.title,
    ));
    _markDirty();
  }

  void removeConnection(YugaObject source, String targetId) {
    final conn = source.connections.firstWhere((c) => c.targetId == targetId);
    // Remove reverse connection too
    final target = getConnectedObject(conn);
    if (target != null) {
      target.connections.removeWhere((c) => c.targetId == source.id);
    }
    source.connections.removeWhere((c) => c.targetId == targetId);
    source.modifiedAt = DateTime.now();
    _markDirty();
  }

  /// Get the target object of a connection
  YugaObject? getConnectedObject(Connection conn) {
    switch (conn.targetType) {
      case YugaObjectType.contact:
        return contacts.cast<YugaObject?>().firstWhere(
              (c) => c!.id == conn.targetId,
              orElse: () => null,
            );
      case YugaObjectType.appointment:
        return appointments.cast<YugaObject?>().firstWhere(
              (a) => a!.id == conn.targetId,
              orElse: () => null,
            );
      case YugaObjectType.task:
        return tasks.cast<YugaObject?>().firstWhere(
              (t) => t!.id == conn.targetId,
              orElse: () => null,
            );
      case YugaObjectType.note:
        return notes.cast<YugaObject?>().firstWhere(
              (n) => n!.id == conn.targetId,
              orElse: () => null,
            );
      case YugaObjectType.dictionaryEntry:
        return dictionaryEntries.cast<YugaObject?>().firstWhere(
              (e) => e!.id == conn.targetId,
              orElse: () => null,
            );
      default:
        return null;
    }
  }

  // --- Search ---
  /// Active type filters. Empty means show all types.
  Set<YugaObjectType> _searchFilters = {};
  Set<YugaObjectType> get searchFilters => _searchFilters;

  bool _includeDeleted = false;
  bool get includeDeleted => _includeDeleted;
  void toggleIncludeDeleted() {
    _includeDeleted = !_includeDeleted;
    performSearch(_searchQuery);
  }

  void toggleSearchFilter(YugaObjectType type) {
    if (_searchFilters.contains(type)) {
      _searchFilters.remove(type);
    } else {
      _searchFilters.add(type);
    }
    performSearch(_searchQuery);
  }

  void clearSearchFilters() {
    _searchFilters = {};
    performSearch(_searchQuery);
  }

  void performSearch(String query) {
    _searchQuery = query;
    _searchResults = [];

    // Split query into tokens for word-order-independent search
    final lowerQuery = query.toLowerCase();
    final tokens = lowerQuery
        .split(RegExp(r'\s+'))
        .where((t) => t.isNotEmpty)
        .toList();

    bool matches(String text) {
      if (tokens.isEmpty) return true;
      final lowerText = text.toLowerCase();
      return tokens.every((token) => lowerText.contains(token));
    }

    void searchCollection<T extends YugaObject>(
      List<T> items,
      String menuLabel,
      String Function(T) getSubtitle,
    ) {
      for (final item in items) {
        if (item.deletedAt != null && !_includeDeleted) continue;
        // Apply type filter
        if (_searchFilters.isNotEmpty &&
            !_searchFilters.contains(item.type)) {
          continue;
        }
        if (matches(item.title) || matches(getSubtitle(item))) {
          _searchResults.add(SearchResult(
            id: item.id,
            title: item.title,
            subtitle: getSubtitle(item),
            menuLabel: menuLabel,
            type: item.type,
            object: item,
          ));
        }
      }
    }

    searchCollection(appointments, 'Calendar', (a) {
      final df = DateFormat('MMM d, y HH:mm');
      return df.format(a.startTime);
    });
    searchCollection(tasks, 'Tasks', (t) {
      // Find compartment/dict entry connections
      for (final c in t.connections) {
        if (c.targetType == YugaObjectType.dictionaryEntry) return c.targetTitle;
      }
      return '';
    });
    searchCollection(notes, 'Notes', (n) => 'Note');
    searchCollection(dictionaryEntries, 'Dictionary', (e) {
      final dict = getDictionary(e.dictionaryId);
      return dict != null ? 'Dictionary: ${dict.name}' : '';
    });

    // Sort: pinned items appear first when no filters active ("All" view)
    if (_searchFilters.isEmpty) {
      _searchResults.sort((a, b) {
        final aPinned = _isObjectPinned(a.object);
        final bPinned = _isObjectPinned(b.object);
        if (aPinned && !bPinned) return -1;
        if (!aPinned && bPinned) return 1;
        return 0;
      });
    }

    notifyListeners();
  }

  bool _isObjectPinned(YugaObject obj) {
    switch (obj.type) {
      case YugaObjectType.note:
        return (obj as dynamic).isPinned == true;
      case YugaObjectType.task:
        return (obj as dynamic).isPinned == true;
      case YugaObjectType.appointment:
        return (obj as dynamic).isPinned == true;
      case YugaObjectType.dictionaryEntry:
        return (obj as dynamic).isPinned == true;
      default:
        return false;
    }
  }

  void clearSearch() {
    _searchQuery = '';
    _searchResults = [];
    _searchFilters = {};
    notifyListeners();
  }

  // --- Helpers ---
  Dictionary? getDictionary(String id) {
    try {
      return dictionaries.firstWhere((d) => d.id == id);
    } catch (_) {
      return null;
    }
  }

  Calendar? getCalendar(String id) {
    try {
      return calendars.firstWhere((c) => c.id == id);
    } catch (_) {
      return null;
    }
  }

  List<Appointment> getAppointmentsForDay(DateTime day) {
    return appointments.where((a) {
      if (a.deletedAt != null) return false;
      return a.startTime.year == day.year &&
          a.startTime.month == day.month &&
          a.startTime.day == day.day;
    }).toList()
      ..sort((a, b) => a.startTime.compareTo(b.startTime));
  }

  List<Appointment> getAppointmentsForCalendar(String calendarId) {
    return appointments.where((a) {
      if (a.deletedAt != null) return false;
      return a.calendarId == calendarId;
    }).toList();
  }

  List<Task> getSubtasks(String parentTaskId) {
    return tasks.where((t) {
      if (t.deletedAt != null) return false;
      return t.parentTaskId == parentTaskId;
    }).toList();
  }

  List<Note> getSubnotes(String parentNoteId) {
    return notes.where((n) {
      if (n.deletedAt != null) return false;
      return n.parentNoteId == parentNoteId;
    }).toList();
  }

  List<DictionaryEntry> getEntriesForDictionary(String dictionaryId) {
    return dictionaryEntries.where((e) {
      if (e.deletedAt != null) return false;
      return e.dictionaryId == dictionaryId;
    }).toList();
  }

  // --- Recycle Bin ---
  List<YugaObject> get deletedItems {
    final items = <YugaObject>[];
    items.addAll(contacts.where((c) => c.deletedAt != null));
    items.addAll(appointments.where((a) => a.deletedAt != null));
    items.addAll(tasks.where((t) => t.deletedAt != null));
    items.addAll(notes.where((n) => n.deletedAt != null));
    items.addAll(dictionaryEntries.where((e) => e.deletedAt != null));
    items.sort((a, b) => b.deletedAt!.compareTo(a.deletedAt!));
    return items;
  }

  void restoreItem(YugaObject item) {
    switch (item.type) {
      case YugaObjectType.contact:
        restoreContact(item.id);
        break;
      case YugaObjectType.appointment:
        restoreAppointment(item.id);
        break;
      case YugaObjectType.task:
        restoreTask(item.id);
        break;
      case YugaObjectType.note:
        restoreNote(item.id);
        break;
      case YugaObjectType.dictionaryEntry:
        restoreDictionaryEntry(item.id);
        break;
      default:
        break;
    }
  }

  void permanentlyDeleteItem(YugaObject item) {
    switch (item.type) {
      case YugaObjectType.contact:
        permanentlyDeleteContact(item.id);
        break;
      case YugaObjectType.appointment:
        permanentlyDeleteAppointment(item.id);
        break;
      case YugaObjectType.task:
        permanentlyDeleteTask(item.id);
        break;
      case YugaObjectType.note:
        permanentlyDeleteNote(item.id);
        break;
      case YugaObjectType.dictionaryEntry:
        permanentlyDeleteDictionaryEntry(item.id);
        break;
      default:
        break;
    }
  }

  // --- Timer Operations ---
  void addTimer(TimerItem t) { timers.add(t); _markDirty(); }
  void updateTimer(TimerItem t) {
    final idx = timers.indexWhere((x) => x.id == t.id);
    if (idx >= 0) { timers[idx] = t; _markDirty(); }
  }
  void deleteTimer(String id) {
    final t = timers.firstWhere((x) => x.id == id);
    t.deletedAt = DateTime.now(); _markDirty();
  }
  void toggleTimerPin(String id) {
    final t = timers.firstWhere((x) => x.id == id);
    t.isPinned = !t.isPinned;
    t.modifiedAt = DateTime.now();
    _markDirty();
  }

  // --- Stopwatch Operations ---
  void addStopwatch(StopwatchItem s) { stopwatches.add(s); _markDirty(); }
  void updateStopwatch(StopwatchItem s) {
    final idx = stopwatches.indexWhere((x) => x.id == s.id);
    if (idx >= 0) { stopwatches[idx] = s; _markDirty(); }
  }
  void deleteStopwatch(String id) {
    final s = stopwatches.firstWhere((x) => x.id == id);
    s.deletedAt = DateTime.now(); _markDirty();
  }
  void toggleStopwatchPin(String id) {
    final s = stopwatches.firstWhere((x) => x.id == id);
    s.isPinned = !s.isPinned;
    s.modifiedAt = DateTime.now();
    _markDirty();
  }

  // --- WorldClock Operations ---
  void addWorldClock(WorldClockItem w) { worldClocks.add(w); _markDirty(); }
  void updateWorldClock(WorldClockItem w) {
    final idx = worldClocks.indexWhere((x) => x.id == w.id);
    if (idx >= 0) { worldClocks[idx] = w; _markDirty(); }
  }
  void deleteWorldClock(String id) {
    final w = worldClocks.firstWhere((x) => x.id == id);
    w.deletedAt = DateTime.now(); _markDirty();
  }
  void toggleWorldClockPin(String id) {
    final w = worldClocks.firstWhere((x) => x.id == id);
    w.isPinned = !w.isPinned;
    w.modifiedAt = DateTime.now();
    _markDirty();
  }

  // --- AlarmClock Operations ---
  void addAlarmClock(AlarmClockItem a) { alarmClocks.add(a); _markDirty(); }
  void updateAlarmClock(AlarmClockItem a) {
    final idx = alarmClocks.indexWhere((x) => x.id == a.id);
    if (idx >= 0) { alarmClocks[idx] = a; _markDirty(); }
  }
  void deleteAlarmClock(String id) {
    final a = alarmClocks.firstWhere((x) => x.id == id);
    a.deletedAt = DateTime.now(); _markDirty();
  }
  void toggleAlarmClockPin(String id) {
    final a = alarmClocks.firstWhere((x) => x.id == id);
    a.isPinned = !a.isPinned;
    a.modifiedAt = DateTime.now();
    _markDirty();
  }

  // --- Yuga File Path ---
  String? get currentFilePath => _currentFilePath;

  // --- Settings ---
  double _appFontScale = 1.0;
  double get appFontScale => _appFontScale;
  void setFontScale(double v) { _appFontScale = v; _markDirty(); }

  AppThemeMode _themeMode = AppThemeMode.dark;
  AppThemeMode get themeMode => _themeMode;
  void setThemeMode(AppThemeMode m) { _themeMode = m; _markDirty(); }

  String? _defaultCalendarId;
  String? get defaultCalendarId => _defaultCalendarId;
  void setDefaultCalendar(String id) { _defaultCalendarId = id; _markDirty(); }

  String? _defaultDictionaryId;
  String? get defaultDictionaryId => _defaultDictionaryId;
  void setDefaultDictionary(String id) { _defaultDictionaryId = id; _markDirty(); }

  int _defaultApptDuration = 60;
  int get defaultApptDuration => _defaultApptDuration;
  void setDefaultApptDuration(int v) { _defaultApptDuration = v; _markDirty(); }

  String _defaultTimeZone = DateTime.now().timeZoneName;
  String get defaultTimeZone => _defaultTimeZone;
  void setDefaultTimeZone(String v) { _defaultTimeZone = v; _markDirty(); }

  // Default field definitions for new dictionaries
  String _defaultFieldDefs = 'Name, Phone, Email, Address';
  String get defaultFieldDefs => _defaultFieldDefs;
  void setDefaultFieldDefs(String v) { _defaultFieldDefs = v; _markDirty(); }

  List<String> get defaultFieldDefsList =>
      _defaultFieldDefs.split(',').map((f) => f.trim()).where((f) => f.isNotEmpty).toList();

  // Date format
  String _dateFormat = 'EEE, MMM d';
  String get dateFormat => _dateFormat;
  void setDateFormat(String v) { _dateFormat = v; _markDirty(); }

  /// Default volume for time element sounds (0.0 - 1.0)
  double get defaultSoundVolume {
    try {
      if (_shortcutJson.contains('defaultSoundVolume')) {
        final m = jsonDecode(_shortcutJson) as Map;
        return (m['defaultSoundVolume'] as num?)?.toDouble() ?? 0.7;
      }
    } catch (_) {}
    return 0.7;
  }

  // Tooltips toggle
  bool _showTooltips = true;
  bool get showTooltips => _showTooltips;
  void setShowTooltips(bool v) { _showTooltips = v; _markDirty(); }

  // Fonts for headings and body text
  String _headingFont = 'Space Grotesk';
  String get headingFont => _headingFont;
  void setHeadingFont(String v) {
    _headingFont = v;
    AppFonts.heading = v;
    _markDirty();
    notifyListeners();
  }

  String _bodyFont = 'Inter';
  String get bodyFont => _bodyFont;
  void setBodyFont(String v) {
    _bodyFont = v;
    AppFonts.body = v;
    _markDirty();
    notifyListeners();
  }

  // Language code: 'en' or 'de'
  String _language = 'en';
  String get language => _language;
  void setLanguage(String v) {
    _language = v;
    AppLanguage.code = v;
    _markDirty();
    notifyListeners();
  }

  // Display names of the time element types
  static const Map<String, String> defaultTimeElementNames = {
    'timer': 'Timer',
    'stopwatch': 'Stopwatch',
    'worldClock': 'World Clock',
    'alarm': 'Alarm',
  };
  Map<String, String> _timeElementNames = {...defaultTimeElementNames};
  Map<String, String> get timeElementNames => _timeElementNames;
  String timeElementName(String key) => _timeElementNames[key] ?? defaultTimeElementNames[key] ?? key;
  void setTimeElementName(String key, String name) {
    _timeElementNames = {..._timeElementNames, key: name.trim().isEmpty ? defaultTimeElementNames[key]! : name.trim()};
    _markDirty();
    notifyListeners();
  }

  // Keyboard shortcuts (JSON string of shortcut definitions)
  String _shortcutJson = '{}';
  String get shortcutJson => _shortcutJson;
  void setShortcutJson(String v) { _shortcutJson = v; _markDirty(); }
  Map<String, Map<String, String>> get shortcutsMap {
    try {
      final decoded = jsonDecode(_shortcutJson) as Map<String, dynamic>;
      return decoded.map((k, v) => MapEntry(k, Map<String, String>.from(v as Map)));
    } catch (_) { return {}; }
  }

  // --- Navigation state (for search result navigation) ---
  int? _navTargetTab;
  String? _navTargetId;

  int? get navTargetTab => _navTargetTab;
  String? get navTargetId => _navTargetId;

  void requestNavigation(int tabIndex, String objectId) {
    _navTargetTab = tabIndex;
    _navTargetId = objectId;
    notifyListeners();
  }

  /// Navigate to an object from graph view by mapping type to tab index.
  void setNavigation(YugaObjectType type, String objectId) {
    int tab;
    switch (type) {
      case YugaObjectType.note: tab = 1; break;
      case YugaObjectType.task: tab = 2; break;
      case YugaObjectType.appointment: tab = 3; break;
      case YugaObjectType.dictionaryEntry: tab = 4; break;
      case YugaObjectType.timer:
      case YugaObjectType.stopwatch:
      case YugaObjectType.worldClock:
      case YugaObjectType.alarmClock: tab = 5; break;
      default: tab = 0;
    }
    requestNavigation(tab, objectId);
  }

  void clearNavigation() {
    if (_navTargetTab != null || _navTargetId != null) {
      _navTargetTab = null;
      _navTargetId = null;
      notifyListeners();
    }
  }
}

/// Search result for the global search.
class SearchResult {
  final String id;
  final String title;
  final String subtitle;
  final String menuLabel;
  final YugaObjectType type;
  final YugaObject object;

  const SearchResult({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.menuLabel,
    required this.type,
    required this.object,
  });
}
