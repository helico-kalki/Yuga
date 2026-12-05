import 'yuga_object.dart';

class DictionaryEntry extends YugaObject {
  String dictionaryId;
  Map<String, String> fields; // name is required, rest optional
  String? profileImagePath;
  String? symbol; // Material Symbols icon name
  int? colorValue; // Category color as ARGB int
  bool isPinned;

  DictionaryEntry({
    required super.id,
    required super.createdAt,
    required super.modifiedAt,
    required super.title,
    super.connections,
    super.deletedAt,
    required this.dictionaryId,
    Map<String, String>? fields,
    this.profileImagePath,
    this.symbol,
    this.colorValue,
    this.isPinned = false,
  })  : fields = fields ?? {};

  @override
  YugaObjectType get type => YugaObjectType.dictionaryEntry;

  @override
  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'dictionaryId': dictionaryId,
        'fields': fields,
        'profileImagePath': profileImagePath,
        'symbol': symbol,
        'colorValue': colorValue,
        'isPinned': isPinned,
        'connections': connections.map((c) => c.toJson()).toList(),
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory DictionaryEntry.fromJson(Map<String, dynamic> json) =>
      DictionaryEntry(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        dictionaryId: json['dictionaryId'] as String,
        fields: json['fields'] != null
            ? Map<String, String>.from(json['fields'] as Map)
            : {},
        profileImagePath: json['profileImagePath'] as String?,
        symbol: json['symbol'] as String?,
        colorValue: json['colorValue'] as int?,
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

class Dictionary {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String name;
  String? parentDictionaryId;
  DateTime? deletedAt;

  Dictionary({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.name,
    this.parentDictionaryId,
    this.deletedAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'name': name,
        'parentDictionaryId': parentDictionaryId,
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory Dictionary.fromJson(Map<String, dynamic> json) => Dictionary(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        name: json['name'] as String,
        parentDictionaryId: json['parentDictionaryId'] as String?,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
      );
}
