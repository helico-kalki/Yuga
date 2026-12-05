/// Types of Yuga objects used for connections and identification.
enum YugaObjectType {
  contact,
  appointment,
  task,
  note,
  dictionaryEntry,
  dictionary,
  calendar,
  timer,
  stopwatch,
  worldClock,
  alarmClock,
}

/// Represents a connection/link between two Yuga objects.
class Connection {
  final String targetId;
  final YugaObjectType targetType;
  final String targetTitle;

  const Connection({
    required this.targetId,
    required this.targetType,
    required this.targetTitle,
  });

  Map<String, dynamic> toJson() => {
        'targetId': targetId,
        'targetType': targetType.name,
        'targetTitle': targetTitle,
      };

  factory Connection.fromJson(Map<String, dynamic> json) {
    final typeStr = json['targetType'] as String;
    YugaObjectType type;
    try {
      type = YugaObjectType.values.firstWhere((e) => e.name == typeStr);
    } catch (_) {
      // Backward compat: old 'priority' type maps to dictionaryEntry
      type = YugaObjectType.dictionaryEntry;
    }
    return Connection(
      targetId: json['targetId'] as String,
      targetType: type,
      targetTitle: json['targetTitle'] as String,
    );
  }
}

/// Base class for all Yuga objects with common fields.
abstract class YugaObject {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String title;
  final List<Connection> connections;
  DateTime? deletedAt; // null = active, non-null = in recycle bin

  YugaObject({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.title,
    List<Connection>? connections,
    this.deletedAt,
  }) : connections = connections ?? [];

  YugaObjectType get type;

  Map<String, dynamic> toJson();
}
