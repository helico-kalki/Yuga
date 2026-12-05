import 'yuga_object.dart';

enum NoteType { markdown, drawing }

class Note extends YugaObject {
  NoteType noteType;
  String content;
  String? parentNoteId;
  String? filePath; // path to original .md file if imported
  String filePathSource; // original file path for cloud support
  String? folderId; // ID of the NoteFolder this note belongs to
  String? symbol; // Material Symbols icon name
  int? colorValue; // ARGB int
  bool isPinned;

  Note({
    required super.id,
    required super.createdAt,
    required super.modifiedAt,
    required super.title,
    super.connections,
    super.deletedAt,
    this.noteType = NoteType.markdown,
    this.content = '',
    this.parentNoteId,
    this.filePath,
    this.filePathSource = '',
    this.folderId,
    this.symbol,
    this.colorValue,
    this.isPinned = false,
  });

  @override
  YugaObjectType get type => YugaObjectType.note;

  @override
  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'noteType': noteType.name,
        'content': content,
        'parentNoteId': parentNoteId,
        'folderId': folderId,
        'filePath': filePath,
        'filePathSource': filePathSource,
        'symbol': symbol,
        'colorValue': colorValue,
        'isPinned': isPinned,
        'connections': connections.map((c) => c.toJson()).toList(),
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory Note.fromJson(Map<String, dynamic> json) => Note(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String,
        noteType: NoteType.values.firstWhere(
          (e) => e.name == (json['noteType'] as String? ?? 'markdown'),
        ),
        content: json['content'] as String? ?? '',
        parentNoteId: json['parentNoteId'] as String?,
        folderId: json['folderId'] as String?,
        filePath: json['filePath'] as String?,
        filePathSource: json['filePathSource'] as String? ?? '',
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
