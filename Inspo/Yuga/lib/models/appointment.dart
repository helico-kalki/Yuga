import 'yuga_object.dart';

class RecurrenceRule {
  final RecurrenceFrequency frequency;
  final DateTime? until;
  final int interval;

  const RecurrenceRule({
    required this.frequency,
    this.until,
    this.interval = 1,
  });

  Map<String, dynamic> toJson() => {
        'frequency': frequency.name,
        'until': until?.toIso8601String(),
        'interval': interval,
      };

  factory RecurrenceRule.fromJson(Map<String, dynamic> json) => RecurrenceRule(
        frequency: RecurrenceFrequency.values.firstWhere(
          (e) => e.name == json['frequency'],
        ),
        until: json['until'] != null
            ? DateTime.parse(json['until'] as String)
            : null,
        interval: json['interval'] as int? ?? 1,
      );
}

enum RecurrenceFrequency { daily, weekly, monthly, yearly }

class Appointment extends YugaObject {
  DateTime startTime;
  DateTime endTime;
  bool isAllDay;
  int colorValue; // stored as ARGB int
  bool notificationsEnabled;
  String calendarId;
  RecurrenceRule? recurrence;
  String? location;
  String timeZone; // IANA timezone name like 'America/New_York'
  String? symbol; // Material Symbols icon name
  bool isPinned;

  Appointment({
    required super.id,
    required super.createdAt,
    required super.modifiedAt,
    required super.title,
    super.connections,
    super.deletedAt,
    required this.startTime,
    required this.endTime,
    this.isAllDay = false,
    this.colorValue = 0xFF0094FF,
    this.notificationsEnabled = false,
    required this.calendarId,
    this.recurrence,
    this.location,
    this.timeZone = 'UTC',
    this.symbol,
    this.isPinned = false,
  });

  @override
  YugaObjectType get type => YugaObjectType.appointment;

  @override
  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'startTime': startTime.toIso8601String(),
        'endTime': endTime.toIso8601String(),
        'isAllDay': isAllDay,
        'colorValue': colorValue,
        'notificationsEnabled': notificationsEnabled,
        'calendarId': calendarId,
        'recurrence': recurrence?.toJson(),
        'location': location,
        'timeZone': timeZone,
        'symbol': symbol,
        'isPinned': isPinned,
        'connections': connections.map((c) => c.toJson()).toList(),
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory Appointment.fromJson(Map<String, dynamic> json) => Appointment(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        startTime: DateTime.parse(json['startTime'] as String),
        endTime: DateTime.parse(json['endTime'] as String),
        isAllDay: json['isAllDay'] as bool? ?? false,
        colorValue: json['colorValue'] as int? ?? 0xFF0094FF,
        notificationsEnabled: json['notificationsEnabled'] as bool? ?? false,
        calendarId: json['calendarId'] as String,
        recurrence: json['recurrence'] != null
            ? RecurrenceRule.fromJson(
                json['recurrence'] as Map<String, dynamic>)
            : null,
        location: json['location'] as String?,
        timeZone: json['timeZone'] as String? ?? 'UTC',
        symbol: json['symbol'] as String?,
        isPinned: json['isPinned'] as bool? ?? false,
        connections: json['connections'] != null
            ? (json['connections'] as List)
                .map((c) => Connection.fromJson(c as Map<String, dynamic>))
                .toList()
            : [],
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
      );
}
