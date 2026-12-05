import 'dart:js_interop';

/// Web stubs: desktop notifications and idle detection are not available.
Future<void> initDesktopServices() async {}

void showDesktopNotification(String title, String body) {}

Duration? timeSinceLastInput() => null;

// Document Picture-in-Picture lives in web/index.html as `window.mahaPip`.
@JS('mahaPip.supported')
external bool _jsPipSupported();

@JS('mahaPip.open')
external bool _jsPipOpen();

@JS('mahaPip.isOpen')
external bool _jsPipIsOpen();

@JS('mahaPip.update')
external void _jsPipUpdate(String json);

@JS('mahaPip.close')
external void _jsPipClose();

@JS('mahaPip.takeCommand')
external String _jsPipTakeCommand();

/// Whether the browser offers Document Picture-in-Picture.
bool pipSupported() => _jsPipSupported();

/// Opens the picture-in-picture window. Returns false when unsupported.
bool pipEnter() => _jsPipOpen();

bool pipIsOpen() => _jsPipIsOpen();

/// Sends the current timer state as JSON to the picture-in-picture window.
void pipUpdate(String json) => _jsPipUpdate(json);

void pipExit() => _jsPipClose();

/// The browser window is moved by its own chrome, so there is no drag hook.
void pipStartDrag() {}

/// Returns the next command from the picture-in-picture window, or null.
String? pipTakeCommand() {
  final command = _jsPipTakeCommand();
  return command.isEmpty ? null : command;
}

/// Browsers do not list installed fonts without a permission prompt, so the
/// web build offers only the Google fonts and any name typed by the user.
List<String> installedFontFamilies() => const [];
