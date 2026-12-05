import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:maha/main.dart';
import 'package:maha/settings.dart';

void main() {
  testWidgets(
    'dashboard opens in an empty state and creates independent timers',
    (tester) async {
      tester.view.physicalSize = const Size(1280, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(const IntervalTimerApp());
      expect(find.byKey(const ValueKey('emptyCreateTimer')), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('emptyCreateTimer')));
      await tester.pumpAndSettle();
      final firstCreateButton = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, 'Create timer'),
      );
      await tester.tap(firstCreateButton);
      await tester.pumpAndSettle();

      expect(find.byKey(const ValueKey('timerGrid')), findsOneWidget);
      expect(find.text('My timer'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('addTimerFab')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'Second timer');
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, 'Create timer'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('My timer'), findsOneWidget);
      expect(find.text('Second timer'), findsOneWidget);
      expect(find.text('READY'), findsNWidgets(2));
      // Each card names the sound of the phase it is showing.
      expect(find.text('System alert'), findsNWidgets(2));

      await tester.tap(find.byType(PopupMenuButton<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Edit timer'));
      await tester.pumpAndSettle();
      expect(find.text('Edit timer'), findsOneWidget);
      expect(find.text('Save changes'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'Edited timer');
      await tester.tap(find.text('Save changes'));
      await tester.pumpAndSettle();
      expect(find.text('Edited timer'), findsOneWidget);

      final editedTimerCard = find.ancestor(
        of: find.text('Edited timer'),
        matching: find.byType(Card),
      );
      await tester.tap(
        find.descendant(
          of: editedTimerCard,
          matching: find.widgetWithText(FilledButton, 'Start'),
        ),
      );
      await tester.pump(const Duration(milliseconds: 200));
      expect(
        find.descendant(of: editedTimerCard, matching: find.text('RUNNING')),
        findsOneWidget,
      );

      // The countdown ring refreshes with the display, so it moves between two
      // nearby frames instead of stepping once per coarse tick.
      double ringValueOf(Finder card) => tester
          .widget<CircularProgressIndicator>(
            find.descendant(
              of: card,
              matching: find.byType(CircularProgressIndicator),
            ),
          )
          .value!;
      final beforeFrame = ringValueOf(editedTimerCard);
      await tester.pump(const Duration(milliseconds: 16));
      expect(ringValueOf(editedTimerCard), lessThan(beforeFrame));
      await tester.tap(
        find.descendant(
          of: editedTimerCard,
          matching: find.byType(PopupMenuButton<String>),
        ),
      );
      await tester.pump(const Duration(milliseconds: 250));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Edit timer').last);
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Saving changes restarts this timer from the first interval.',
        ),
        findsOneWidget,
      );
      await tester.enterText(find.byType(TextField).first, 'Live edited timer');
      await tester.tap(find.text('Save changes'));
      await tester.pump(const Duration(milliseconds: 300));
      final liveEditedCard = find.ancestor(
        of: find.text('Live edited timer'),
        matching: find.byType(Card),
      );
      expect(
        find.descendant(of: liveEditedCard, matching: find.text('RUNNING')),
        findsOneWidget,
      );
      await tester.tap(
        find.descendant(
          of: liveEditedCard,
          matching: find.widgetWithText(FilledButton, 'Pause'),
        ),
      );
      await tester.pump(const Duration(milliseconds: 200));

      await tester.tap(
        find.descendant(
          of: liveEditedCard,
          matching: find.byTooltip('Open fullscreen'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Round 1 of 1'), findsNWidgets(3));
      expect(find.byTooltip('Close fullscreen'), findsOneWidget);

      // The fullscreen reads like the card: same status wording, same ring
      // direction, and a heavier ring for the bigger view.
      final fullscreenRing = find.descendant(
        of: find.byType(Dialog),
        matching: find.byType(CircularProgressIndicator),
      );
      final cardRing = find.descendant(
        of: liveEditedCard,
        matching: find.byType(CircularProgressIndicator),
      );
      final ring = tester.widget<CircularProgressIndicator>(fullscreenRing);
      final card = tester.widget<CircularProgressIndicator>(cardRing);
      expect(
        find.descendant(of: find.byType(Dialog), matching: find.text('PAUSED')),
        findsOneWidget,
      );
      expect(ring.value, closeTo(card.value!, 0.01));
      expect(ring.strokeWidth!, greaterThan(card.strokeWidth!));

      await tester.tap(find.byTooltip('Close fullscreen'));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const ValueKey('addTimerFab')));
      await tester.pumpAndSettle();
      final hiitPreset = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(ActionChip, 'HIIT'),
      );
      await tester.ensureVisible(hiitPreset);
      await tester.tap(hiitPreset);
      await tester.pumpAndSettle();
      expect(find.text('HIIT'), findsNWidgets(3));
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, 'Create timer'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Round 1 of 20'), findsOneWidget);
    },
  );

  testWidgets('timer editor previews and saves an imported sound', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    String? previewedSound;
    TimerDraft? submittedDraft;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () async {
                  submittedDraft = await showDialog<TimerDraft>(
                    context: context,
                    builder: (_) => TimerEditorDialog(
                      sounds: const {
                        'system-alert': SoundChoice(
                          id: 'system-alert',
                          name: 'System alert',
                          builtin: true,
                        ),
                        'none': SoundChoice(
                          id: 'none',
                          name: 'No sound',
                          builtin: true,
                        ),
                        'custom-chime': SoundChoice(
                          id: 'custom-chime',
                          name: 'Chime.wav',
                        ),
                      },
                      onPreviewSound: (id) async {
                        previewedSound = id;
                      },
                    ),
                  );
                },
                child: const Text('Open editor'),
              ),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open editor'));
    await tester.pumpAndSettle();
    expect(
      tester.getSize(find.byKey(const ValueKey('timerEditorContent'))).width,
      greaterThan(470),
    );
    Future<void> chooseSound(Key picker) async {
      await tester.ensureVisible(find.byKey(picker));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(picker));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Chime.wav').last);
      await tester.pumpAndSettle();
    }

    await chooseSound(const ValueKey('beginningSoundPicker'));
    await tester.tap(find.byTooltip('Preview beginning sound'));
    expect(previewedSound, 'custom-chime');

    // An interval picks its own sound...
    await chooseSound(const ValueKey('intervalSound_0'));
    // ...and so does the finish.
    await chooseSound(const ValueKey('finishSoundPicker'));

    await tester.tap(find.widgetWithText(FilledButton, 'Create timer'));
    await tester.pumpAndSettle();
    expect(submittedDraft?.beginningSoundId, 'custom-chime');
    expect(submittedDraft?.segments.single.soundId, 'custom-chime');
    expect(submittedDraft?.finishSoundId, 'custom-chime');
  });

  testWidgets('top bar buttons work when zoomed out', (tester) async {
    SharedPreferences.setMockInitialValues({'maha.settings': '{"zoom":0.8}'});
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const IntervalTimerApp());
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Manage sounds'));
    await tester.pumpAndSettle();
    expect(find.text('Sound library'), findsOneWidget);
  });

  testWidgets('top bar buttons open their dialogs', (tester) async {
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const IntervalTimerApp());
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Manage sounds'));
    await tester.pumpAndSettle();
    expect(find.text('Sound library'), findsOneWidget);
    expect(find.text('Finished chime'), findsOneWidget);
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Switch to light theme'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<MaterialApp>(find.byType(MaterialApp)).themeMode,
      ThemeMode.light,
    );
  });

  testWidgets('settings menu customises appearance, defaults and presets', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const IntervalTimerApp());
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Settings'));
    await tester.pumpAndSettle();
    expect(find.text('Settings'), findsOneWidget);

    // Light theme.
    await tester.tap(find.text('Light'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<MaterialApp>(find.byType(MaterialApp)).themeMode,
      ThemeMode.light,
    );

    // Accent colour reaches the theme and the add button.
    await tester.tap(find.byKey(const ValueKey('accentSwatch_2')));
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<FloatingActionButton>(
            find.byKey(const ValueKey('addTimerFab')),
          )
          .backgroundColor,
      kAccentPalette[2],
    );

    // Body font choice reaches the theme.
    await tester.ensureVisible(find.byKey(const ValueKey('bodyFontPicker')));
    await tester.pumpAndSettle();
    // Focusing the field lists every font, not just ones matching the current name.
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('bodyFontPicker')),
        matching: find.byType(TextField),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ListTile, 'Abel'), findsOneWidget);
    await tester.enterText(
      find.descendant(
        of: find.byKey(const ValueKey('bodyFontPicker')),
        matching: find.byType(TextField),
      ),
      'Lora',
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lora').last);
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<MaterialApp>(find.byType(MaterialApp))
          .theme!
          .textTheme
          .bodyMedium!
          .fontFamily,
      startsWith('Lora'),
    );

    // New timer defaults.
    await tester.enterText(
      find.byKey(const ValueKey('defaultTimerName')),
      'Deep work',
    );
    await tester.enterText(
      find.byKey(const ValueKey('defaultIntervalSeconds')),
      '45',
    );
    await tester.enterText(find.byKey(const ValueKey('defaultRounds')), '3');
    await tester.pumpAndSettle();

    // A custom preset joins the quick start list.
    await tester.ensureVisible(find.byKey(const ValueKey('addPresetButton')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('addPresetButton')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('presetName')), 'Sprints');
    await tester.enterText(
      find.byKey(const ValueKey('presetIntervalName_0')),
      'Sprint',
    );
    await tester.enterText(
      find.byKey(const ValueKey('presetIntervalSeconds_0')),
      '15',
    );
    await tester.tap(find.byKey(const ValueKey('savePreset')));
    await tester.pumpAndSettle();
    // Once in the settings list, once in the side panel behind the dialog.
    expect(find.text('Sprints'), findsNWidgets(2));

    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();

    // The editor now opens with the configured defaults.
    await tester.tap(find.byKey(const ValueKey('addTimerFab')));
    await tester.pumpAndSettle();
    expect(find.text('Deep work'), findsOneWidget);
    await tester.tap(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, 'Create timer'),
      ),
    );
    await tester.pumpAndSettle();

    final card = find.ancestor(
      of: find.text('Deep work'),
      matching: find.byType(Card),
    );
    expect(
      find.descendant(of: card, matching: find.text('02:15 total')),
      findsOneWidget,
    );
    expect(
      find.descendant(of: card, matching: find.text('Round 1 of 3')),
      findsOneWidget,
    );

    // The quick toggle in the top bar follows the effective brightness, even
    // when the theme mode follows the system.
    await tester.tap(find.byTooltip('Settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('System'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<MaterialApp>(find.byType(MaterialApp)).themeMode,
      ThemeMode.system,
    );
    await tester.tap(find.byTooltip('Switch to dark theme'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<MaterialApp>(find.byType(MaterialApp)).themeMode,
      ThemeMode.dark,
    );
  });

  testWidgets('removing an interval keeps the remaining sound selections', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () => showDialog<TimerDraft>(
                  context: context,
                  builder: (_) => TimerEditorDialog(
                    initialDraft: TimerDraft(
                      name: 'Two intervals',
                      segments: [
                        TimerSegment(
                          name: 'First',
                          seconds: 30,
                          color: Colors.orange,
                        ),
                        TimerSegment(
                          name: 'Second',
                          seconds: 20,
                          color: Colors.blue,
                        ),
                      ],
                      repetitions: 1,
                      restSeconds: 0,
                    ),
                    sounds: const {
                      'system-alert': SoundChoice(
                        id: 'system-alert',
                        name: 'System alert',
                        builtin: true,
                      ),
                      'none': SoundChoice(
                        id: 'none',
                        name: 'No sound',
                        builtin: true,
                      ),
                      'custom-chime': SoundChoice(
                        id: 'custom-chime',
                        name: 'Chime.wav',
                      ),
                    },
                    onPreviewSound: (id) async {},
                  ),
                ),
                child: const Text('Open editor'),
              ),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open editor'));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.byKey(const ValueKey('intervalSound_0')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('intervalSound_0')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Chime.wav').last);
    await tester.pumpAndSettle();
    expect(find.text('Chime.wav'), findsOneWidget);

    // Removing the first interval must not carry its sound onto the second.
    await tester.tap(find.byTooltip('Remove interval').first);
    await tester.pumpAndSettle();
    expect(find.text('Chime.wav'), findsNothing);
    // No inherit entries any more: the remaining interval and the beginning
    // sound show silence, the finish sound keeps the default.
    expect(find.text('Default - System alert'), findsNothing);
    expect(find.text('No sound'), findsNWidgets(2));
    expect(find.text('System alert'), findsOneWidget);
  });

  test('interval sounds resolve per interval and breaks stay silent', () {
    final started = DateTime.now();
    final sounding = TimerSession(
      id: 4,
      name: 'Sounding',
      segments: [
        TimerSegment(
          name: 'Work',
          seconds: 2,
          color: Colors.orange,
          soundId: 'work-bell',
        ),
        TimerSegment(name: 'Recovery', seconds: 2, color: Colors.blue),
      ],
      repetitions: 2,
      restSeconds: 2,
      beginningSoundId: 'start-bell',
      finishSoundId: 'finish-bell',
    );

    expect(sounding.phaseSoundId, 'work-bell');

    sounding.start();
    sounding.tick(started.add(const Duration(seconds: 3)));
    expect(sounding.phaseName, 'Recovery');
    // This interval picked no sound, so it stays silent.
    expect(sounding.phaseSoundId, 'none');

    sounding.tick(started.add(const Duration(seconds: 5)));
    expect(sounding.inRest, isTrue);
    // Breaks are silent.
    expect(sounding.phaseSoundId, 'none');

    sounding.tick(started.add(const Duration(seconds: 7)));
    expect(sounding.inRest, isFalse);
    expect(sounding.phaseSoundId, 'work-bell');

    // The other two slots are kept, not resolved against the intervals.
    expect(sounding.beginningSoundId, 'start-bell');
    expect(sounding.finishSoundId, 'finish-bell');

    final plain = TimerSession(
      id: 5,
      name: 'Plain',
      segments: [TimerSegment(name: 'Work', seconds: 1, color: Colors.teal)],
      repetitions: 2,
      restSeconds: 1,
    );
    plain.start();
    plain.tick(started.add(const Duration(milliseconds: 1500)));
    expect(plain.inRest, isTrue);
    expect(plain.phaseSoundId, 'none');
  });

  test('timer sessions advance and pause independently', () {
    final hiit = TimerSession(
      id: 3,
      name: 'HIIT',
      segments: [TimerSegment(name: 'Work', seconds: 40, color: Colors.pink)],
      repetitions: 20,
      restSeconds: 20,
    );
    expect(hiit.name, 'HIIT');
    expect(hiit.repetitions, 20);

    final first = TimerSession(
      id: 1,
      name: 'First',
      segments: [TimerSegment(name: 'Work', seconds: 2, color: Colors.purple)],
      repetitions: 1,
      restSeconds: 0,
    );
    final second = TimerSession(
      id: 2,
      name: 'Second',
      segments: [TimerSegment(name: 'Work', seconds: 4, color: Colors.blue)],
      repetitions: 1,
      restSeconds: 0,
    );

    first.start();
    second.start();
    first.pause();
    expect(first.isPaused, isTrue);
    expect(second.isRunning, isTrue);

    final fiveSecondsFromNow = DateTime.now().add(const Duration(seconds: 5));
    expect(first.tick(fiveSecondsFromNow), isFalse);
    expect(second.tick(fiveSecondsFromNow), isTrue);
    expect(first.isPaused, isTrue);
    expect(first.isComplete, isFalse);
    expect(second.isRunning, isFalse);
    expect(second.isComplete, isTrue);
  });
}
