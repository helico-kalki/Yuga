# Maha

Maha is a modern interval timer app for Windows and Web, styled after Yuga's charcoal surfaces and purple time accent. Create multiple independent timers, each with named intervals, rounds, breaks, pause/resume, phase skipping, sounds, and quick-start presets. Each timer has a default sound, every interval can play its own sound when it ends, and the break between rounds can have a sound of its own. Import and manage MP3, WAV, OGG, M4A, AAC, FLAC, AIFF, Opus, and WMA audio in the sound library. The fullscreen view mirrors the timer card — same status wording, phase, sound and countdown readouts — with a heavier countdown ring. Add a timer with the plus button in the bottom right.

## Settings

Open the settings menu from the top bar to shape the app for the current session:

- **Appearance** — theme mode (system, dark or light), the accent colour used by buttons and highlights, and the body and heading fonts.
- **New timer defaults** — the timer name, first interval name and duration, rounds, break length, and the sound a new timer starts from.
- **Presets** — the quick-start presets shown in the side panel and the timer editor; add your own or remove the ones you do not need.

Timers, imported sounds and settings live in memory: Maha does not persist state between launches.

## Run

```sh
flutter pub get
flutter run -d chrome
```

On Windows, double-click [`start.bat`](start.bat). It refreshes dependencies, rebuilds the release app, then launches it so you always start the latest code. Flutter must be on `PATH`, and the Visual Studio C++ desktop workload is required to build. If Windows blocks symlink creation, the launcher offers an Administrator-permission retry; if that still fails, enable Windows Developer Mode and run it again.

## Build

```sh
flutter build web
flutter build windows
```

Each timer runs independently. When a browser tab is in the background, browsers may throttle visual refreshes; timer deadlines are based on wall-clock time to reduce drift when the tab becomes active again.
