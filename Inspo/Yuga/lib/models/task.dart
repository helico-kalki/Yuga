import 'yuga_object.dart';

class Task extends YugaObject {
  bool isCompleted;
  String? parentTaskId;
  String? noteId;
  String? folderId;
  String? symbol; // Material Symbols icon name
  int? colorValue; // ARGB int
  bool isPinned;

  Task({
    required super.id,
    required super.createdAt,
    required super.modifiedAt,
    required super.title,
    super.connections,
    super.deletedAt,
    this.isCompleted = false,
    this.parentTaskId,
    this.noteId,
    this.folderId,
    this.symbol,
    this.colorValue,
    this.isPinned = false,
  });

  @override
  YugaObjectType get type => YugaObjectType.task;

  @override
  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'isCompleted': isCompleted,
        'parentTaskId': parentTaskId,
        'noteId': noteId,
        'folderId': folderId,
        'symbol': symbol,
        'colorValue': colorValue,
        'isPinned': isPinned,
        'connections': connections.map((c) => c.toJson()).toList(),
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory Task.fromJson(Map<String, dynamic> json) {
    final connections = json['connections'] != null
        ? (json['connections'] as List)
            .map((c) => Connection.fromJson(c as Map<String, dynamic>))
            .toList()
        : <Connection>[];

    // Backward compat: migrate old priorityId to a connection
    final priorityId = json['priorityId'] as String?;
    if (priorityId != null && priorityId.isNotEmpty) {
      final alreadyHas = connections.any((c) =>
          c.targetType == YugaObjectType.dictionaryEntry && c.targetId == priorityId);
      if (!alreadyHas) {
        connections.add(Connection(
          targetId: priorityId,
          targetType: YugaObjectType.dictionaryEntry,
          targetTitle: '',
        ));
      }
    }

    return Task(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        isCompleted: json['isCompleted'] as bool? ?? false,
        parentTaskId: json['parentTaskId'] as String?,
        noteId: json['noteId'] as String?,
        folderId: json['folderId'] as String?,
        symbol: json['symbol'] as String?,
        colorValue: json['colorValue'] as int?,
        isPinned: json['isPinned'] as bool? ?? false,
        connections: connections,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
      );
  }
}
