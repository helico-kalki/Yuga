import 'dart:async';
import 'dart:ffi';
import 'dart:io';

import 'package:ffi/ffi.dart';
import 'package:local_notifier/local_notifier.dart';
import 'package:win32/win32.dart';

bool get _isWindows => Platform.isWindows;

/// Prepares native notifications. Must be awaited before the first call to
/// [showDesktopNotification].
Future<void> initDesktopServices() async {
  if (!_isWindows) return;
  await localNotifier.setup(
    appName: 'Maha',
    shortcutPolicy: ShortcutPolicy.requireCreate,
  );
}

/// Shows a native notification. Does nothing on other platforms.
void showDesktopNotification(String title, String body) {
  if (!_isWindows) return;
  unawaited(LocalNotification(title: title, body: body).show());
}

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

/// Time since the last keyboard or mouse input, or null when unavailable.
Duration? timeSinceLastInput() {
  if (!_isWindows) return null;
  final info = calloc<LASTINPUTINFO>();
  try {
    info.ref.cbSize = sizeOf<LASTINPUTINFO>();
    if (GetLastInputInfo(info) == 0) return null;
    // Both values are 32-bit tick counts that wrap, so mask the difference.
    final idleMs = (GetTickCount() - info.ref.dwTime) & 0xFFFFFFFF;
    return Duration(milliseconds: idleMs);
  } finally {
    calloc.free(info);
  }
}

/// Whether picture-in-picture is offered on this platform.
bool pipSupported() => _isWindows;

const _mainWindowTitle = 'Maha';
const _pipWidth = 340;
const _pipHeight = 200;
const _normalX = 10;
const _normalY = 10;
const _normalWidth = 1280;
const _normalHeight = 720;

bool _nativePipOn = false;

int _findMainWindow() {
  final title = _mainWindowTitle.toNativeUtf16();
  try {
    return FindWindow(nullptr, title);
  } finally {
    malloc.free(title);
  }
}

/// Adds or removes the title bar, leaving the window otherwise intact.
void _setCaption(int hwnd, bool visible) {
  final style = GetWindowLongPtr(hwnd, GWL_STYLE);
  SetWindowLongPtr(
    hwnd,
    GWL_STYLE,
    visible ? style | WS_CAPTION : style & ~WS_CAPTION,
  );
}

/// Makes the app window a small borderless topmost mini window in the
/// bottom-right corner. Returns false when the window cannot be found.
bool pipEnter() {
  if (!_isWindows) return false;
  final hwnd = _findMainWindow();
  if (hwnd == 0) return false;
  _setCaption(hwnd, false);
  final screenWidth = GetSystemMetrics(SM_CXSCREEN);
  final screenHeight = GetSystemMetrics(SM_CYSCREEN);
  SetWindowPos(
    hwnd,
    HWND_TOPMOST,
    screenWidth - _pipWidth - 24,
    screenHeight - _pipHeight - 64,
    _pipWidth,
    _pipHeight,
    SWP_SHOWWINDOW | SWP_FRAMECHANGED,
  );
  _nativePipOn = true;
  return true;
}

/// Whether the native mini window is currently shown.
bool pipIsOpen() => _nativePipOn;

/// Restores the normal window size and stacking order.
void pipExit() {
  if (!_nativePipOn) return;
  _nativePipOn = false;
  final hwnd = _findMainWindow();
  if (hwnd == 0) return;
  _setCaption(hwnd, true);
  SetWindowPos(
    hwnd,
    HWND_NOTOPMOST,
    _normalX,
    _normalY,
    _normalWidth,
    _normalHeight,
    SWP_SHOWWINDOW | SWP_FRAMECHANGED,
  );
}

/// Moves the borderless mini window while the user drags its body.
void pipStartDrag() {
  if (!_nativePipOn) return;
  final hwnd = _findMainWindow();
  if (hwnd == 0) return;
  ReleaseCapture();
  SendMessage(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0);
}

/// The mini window is drawn by the app itself, so there is nothing to push.
void pipUpdate(String json) {}

/// The mini window's buttons call the app directly, so no commands arrive.
String? pipTakeCommand() => null;
