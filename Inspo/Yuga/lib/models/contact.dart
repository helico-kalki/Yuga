import 'yuga_object.dart';

class Contact extends YugaObject {
  String firstName;
  String lastName;
  String phone;
  String email;
  String address;
  String? profileImagePath;
  Map<String, String> customFields;

  Contact({
    required super.id,
    required super.createdAt,
    required super.modifiedAt,
    required super.title,
    super.connections,
    super.deletedAt,
    this.firstName = '',
    this.lastName = '',
    this.phone = '',
    this.email = '',
    this.address = '',
    this.profileImagePath,
    Map<String, String>? customFields,
  })  : customFields = customFields ?? {};

  @override
  YugaObjectType get type => YugaObjectType.contact;

  String get fullName {
    if (firstName.isNotEmpty && lastName.isNotEmpty) {
      return '$firstName $lastName';
    }
    return title;
  }

  @override
  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt.toIso8601String(),
        'modifiedAt': modifiedAt.toIso8601String(),
        'title': title,
        'firstName': firstName,
        'lastName': lastName,
        'phone': phone,
        'email': email,
        'address': address,
        'profileImagePath': profileImagePath,
        'customFields': customFields,
        'connections': connections.map((c) => c.toJson()).toList(),
        'deletedAt': deletedAt?.toIso8601String(),
      };

  factory Contact.fromJson(Map<String, dynamic> json) => Contact(
        id: json['id'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
        modifiedAt: DateTime.parse(json['modifiedAt'] as String),
        title: json['title'] as String? ?? '',
        firstName: json['firstName'] as String? ?? '',
        lastName: json['lastName'] as String? ?? '',
        phone: json['phone'] as String? ?? '',
        email: json['email'] as String? ?? '',
        address: json['address'] as String? ?? '',
        profileImagePath: json['profileImagePath'] as String?,
        customFields: json['customFields'] != null
            ? Map<String, String>.from(json['customFields'] as Map)
            : {},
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
