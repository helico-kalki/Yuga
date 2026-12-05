import 'dart:ffi';
import 'dart:io';

import 'package:ffi/ffi.dart';
import 'package:win32/win32.dart';

bool get _isWindows => Platform.isWindows;

/// Font families installed on this Windows machine, read from the registry.
/// Empty on other platforms.
List<String> installedFontFamilies() {
  if (!_isWindows) return const [];
  const errorSuccess = 0;
  const keyRead = 131097; // KEY_READ
  const maxNameChars = 512;
  final subKey = r'SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'
      .toNativeUtf16();
  final openedKey = calloc<IntPtr>();
  final names = <String>{};
  try {
    if (RegOpenKeyEx(HKEY_LOCAL_MACHINE, subKey, 0, keyRead, openedKey) !=
        errorSuccess) {
      return const [];
    }
    final handle = openedKey.value;
    final nameBuffer = calloc<Uint16>(maxNameChars).cast<Utf16>();
    final nameLength = calloc<Uint32>();
    try {
      for (var index = 0;; index++) {
        nameLength.value = maxNameChars;
        final result = RegEnumValue(
          handle,
          index,
          nameBuffer,
          nameLength,
          nullptr,
          nullptr,
          nullptr,
          nullptr,
        );
        if (result != errorSuccess) break;
        names.add(
          _familyFromFontValue(nameBuffer.toDartString(length: nameLength.value)),
        );
      }
    } finally {
      calloc.free(nameBuffer);
      calloc.free(nameLength);
      RegCloseKey(handle);
    }
  } finally {
    malloc.free(subKey);
    calloc.free(openedKey);
  }
  names.remove('');
  return names.toList()..sort();
}

/// Registry values look like `Arial (TrueType)` or `Cambria & Cambria Math
/// (TrueType)`. Keeps the first family name only.
String _familyFromFontValue(String value) {
  final withoutKind = value.replaceAll(
    RegExp(r'\s*\((TrueType|OpenType)\)\s*$'),
    '',
  );
  return withoutKind.split(' & ').first.trim();
}
