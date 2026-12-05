// Time-related model classes for Timer, Stopwatch, World Clock, and Alarm Clock.

class TimerInterval {
  String id;
  int durationSeconds; // total seconds
  String sound; // sound asset name or 'none'
  int repeatCount; // how many times to repeat, 1 = once

  TimerInterval({
    required this.id,
    this.durationSeconds = 60,
    this.sound = 'none',
    this.repeatCount = 1,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'durationSeconds': durationSeconds,
        'sound': sound,
        'repeatCount': repeatCount,
      };

  factory TimerInterval.fromJson(Map<String, dynamic> json) => TimerInterval(
        id: json['id'] as String,
        durationSeconds: json['durationSeconds'] as int? ?? 60,
        sound: json['sound'] as String? ?? 'none',
        repeatCount: json['repeatCount'] as int? ?? 1,
      );

  TimerInterval clone() => TimerInterval(
        id: id,
        durationSeconds: durationSeconds,
        sound: sound,
        repeatCount: repeatCount,
      );
}

class TimerItem {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String title;
  List<TimerInterval> intervals;
  String finishSound;
  bool isActive; // whether currently running in PIP
  int? remainingSeconds; // null = not running, >0 = actively counting
  int? currentIntervalIndex;
  int? currentRepeatCount;
  int loopCount; // 0 = no loop, >0 = loop all intervals x times
  int? currentLoopIndex; // which loop iteration we're on
  DateTime? deletedAt;
  String? folderId; // TimeElementFolder ID
  bool isPinned;

  TimerItem({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.title,
    List<TimerInterval>? intervals,
    this.finishSound = 'none',
    this.isActive = false,
    this.remainingSeconds,
    this.currentIntervalIndex,
    this.currentRepeatCount,
    this.loopCount = 0,
    this.currentLoopIndex,
    this.deletedAt,
    this.folderId,
    this.isPinned = false,
  }) : intervals = intervals ?? [];

  int get totalDurationSeconds =>
      intervals.fold(0, (sum, i) => sum + i.durationSeconds * i.repeatCount);

  String get formattedDuration {
    final total = totalDurationSeconds;
    if (total >= 3600) {
      final h = total ~/ 3600;
      final m = (total % 3600) ~/ 60;
      final s = total % 60;
      return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
    }
    final m = total ~/ 60;
    final s = total % 60;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'intervals': intervals.map((i) => i.toJson()).toList(),
        'finishSound': finishSound,
        'isActive': isActive,
        'remainingSeconds': remainingSeconds,
        'currentIntervalIndex': currentIntervalIndex,
        'currentRepeatCount': currentRepeatCount,
        'loopCount': loopCount,
        'currentLoopIndex': currentLoopIndex,
        'deletedAt': deletedAt?.toIso8601String(),
        'folderId': folderId,
        'isPinned': isPinned,
      };

  factory TimerItem.fromJson(Map<String, dynamic> json) => TimerItem(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        intervals: json['intervals'] != null
            ? (json['intervals'] as List)
                .map((i) => TimerInterval.fromJson(i as Map<String, dynamic>))
                .toList()
            : [],
        finishSound: json['finishSound'] as String? ?? 'none',
        isActive: json['isActive'] as bool? ?? false,
        remainingSeconds: json['remainingSeconds'] as int?,
        currentIntervalIndex: json['currentIntervalIndex'] as int?,
        currentRepeatCount: json['currentRepeatCount'] as int?,
        loopCount: json['loopCount'] as int? ?? 0,
        currentLoopIndex: json['currentLoopIndex'] as int?,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
        folderId: json['folderId'] as String?,
        isPinned: json['isPinned'] as bool? ?? false,
      );
}

class StopwatchItem {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String title;
  List<int> lapTimesMs; // list of lap times in milliseconds
  bool isRunning;
  int elapsedMs; // current elapsed milliseconds when running
  String finishSound;
  bool isActive;
  DateTime? deletedAt;
  String? folderId;
  bool isPinned;

  StopwatchItem({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.title,
    List<int>? lapTimesMs,
    this.isRunning = false,
    this.elapsedMs = 0,
    this.finishSound = 'none',
    this.isActive = false,
    this.deletedAt,
    this.folderId,
    this.isPinned = false,
  }) : lapTimesMs = lapTimesMs ?? [];

  String get formattedElapsed {
    final ms = elapsedMs;
    final h = ms ~/ 3600000;
    final m = (ms % 3600000) ~/ 60000;
    final s = (ms % 60000) ~/ 1000;
    final cs = (ms % 1000) ~/ 10;
    if (h > 0) {
      return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}.${cs.toString().padLeft(2, '0')}';
    }
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}.${cs.toString().padLeft(2, '0')}';
  }

  String formatLapMs(int ms) {
    final m = ms ~/ 60000;
    final s = (ms % 60000) ~/ 1000;
    final cs = (ms % 1000) ~/ 10;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}.${cs.toString().padLeft(2, '0')}';
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'lapTimesMs': lapTimesMs,
        'isRunning': isRunning,
        'elapsedMs': elapsedMs,
        'finishSound': finishSound,
        'isActive': isActive,
        'deletedAt': deletedAt?.toIso8601String(),
        'folderId': folderId,
        'isPinned': isPinned,
      };

  factory StopwatchItem.fromJson(Map<String, dynamic> json) => StopwatchItem(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        lapTimesMs: json['lapTimesMs'] != null
            ? List<int>.from(json['lapTimesMs'] as List)
            : [],
        isRunning: json['isRunning'] as bool? ?? false,
        elapsedMs: json['elapsedMs'] as int? ?? 0,
        finishSound: json['finishSound'] as String? ?? 'none',
        isActive: json['isActive'] as bool? ?? false,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
        folderId: json['folderId'] as String?,
        isPinned: json['isPinned'] as bool? ?? false,
      );
}

class WorldClockItem {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String title;
  String timezone; // IANA timezone e.g. 'America/New_York'
  bool isActive;
  DateTime? deletedAt;
  String? folderId;
  bool isPinned;

  WorldClockItem({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.title,
    required this.timezone,
    this.isActive = true,
    this.deletedAt,
    this.folderId,
    this.isPinned = false,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'timezone': timezone,
        'isActive': isActive,
        'deletedAt': deletedAt?.toIso8601String(),
        'folderId': folderId,
        'isPinned': isPinned,
      };

  factory WorldClockItem.fromJson(Map<String, dynamic> json) => WorldClockItem(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        timezone: json['timezone'] as String? ?? 'UTC',
        isActive: json['isActive'] as bool? ?? true,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
        folderId: json['folderId'] as String?,
        isPinned: json['isPinned'] as bool? ?? false,
      );
}

class AlarmClockItem {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String title;
  DateTime alarmTime;
  String timezone;
  String sound;
  String? connectedAppointmentId;
  bool isEnabled;
  bool isActive;
  DateTime? deletedAt;
  String? folderId;
  bool isPinned;

  AlarmClockItem({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.title,
    required this.alarmTime,
    this.timezone = 'UTC',
    this.sound = 'alarm',
    this.connectedAppointmentId,
    this.isEnabled = true,
    this.isActive = true,
    this.deletedAt,
    this.folderId,
    this.isPinned = false,
  });

  Duration get countdown => alarmTime.difference(DateTime.now());
  bool get isPast => alarmTime.isBefore(DateTime.now());

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'alarmTime': alarmTime.toIso8601String(),
        'timezone': timezone,
        'sound': sound,
        'connectedAppointmentId': connectedAppointmentId,
        'isEnabled': isEnabled,
        'isActive': isActive,
        'deletedAt': deletedAt?.toIso8601String(),
        'folderId': folderId,
        'isPinned': isPinned,
      };

  factory AlarmClockItem.fromJson(Map<String, dynamic> json) => AlarmClockItem(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        alarmTime: DateTime.parse(json['alarmTime'] as String),
        timezone: json['timezone'] as String? ?? 'UTC',
        sound: json['sound'] as String? ?? 'alarm',
        connectedAppointmentId: json['connectedAppointmentId'] as String?,
        isEnabled: json['isEnabled'] as bool? ?? true,
        isActive: json['isActive'] as bool? ?? true,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
        folderId: json['folderId'] as String?,
        isPinned: json['isPinned'] as bool? ?? false,
      );
}
