class Calendar {
  final String id;
  final DateTime createdAt;
  DateTime modifiedAt;
  String name;
  int colorValue;
  String timeZone;
  DateTime? deletedAt;

  Calendar({
    required this.id,
    required this.createdAt,
    required this.modifiedAt,
    required this.name,
    this.colorValue = 0xFF0094FF,
    this.timeZone = 'UTC',
    this.deletedAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'name': name,
        'colorValue': colorValue,
        'timeZone': timeZone,
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory Calendar.fromJson(Map<String, dynamic> json) => Calendar(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        name: json['name'] as String,
        colorValue: json['colorValue'] as int? ?? 0xFF0094FF,
        timeZone: json['timeZone'] as String? ?? 'UTC',
        deletedAt: json['deletedAt'] != null
            ? DateTime.parse(json['deletedAt'] as String)
            : null,
      );
}
