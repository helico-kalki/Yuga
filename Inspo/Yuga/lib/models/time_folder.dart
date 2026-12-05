class TimeElementFolder {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String name;
  String? parentFolderId;
  DateTime? deletedAt;

  TimeElementFolder({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.name,
    this.parentFolderId,
    this.deletedAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'name': name,
        'parentFolderId': parentFolderId,
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory TimeElementFolder.fromJson(Map<String, dynamic> json) =>
      TimeElementFolder(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        name: json['name'] as String,
        parentFolderId: json['parentFolderId'] as String?,
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
      );
}
