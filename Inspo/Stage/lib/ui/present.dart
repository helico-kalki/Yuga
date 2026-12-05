import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../model/deck.dart';
import 'slide_view.dart';

/// Full-bleed presentation. Nothing on screen but the slide: arrows, space
/// and click move, Esc leaves. Elements carrying a build step wait their
/// turn — the first shows as the slide arrives, each press reveals the next.
class PresentPage extends StatefulWidget {
  const PresentPage({super.key, required this.deck, this.startIndex = 0});

  final StageDeck deck;
  final int startIndex;

  @override
  State<PresentPage> createState() => _PresentPageState();
}

class _PresentPageState extends State<PresentPage>
    with SingleTickerProviderStateMixin {
  late int _index = widget.deck.slides.length <= 1
      ? 0
      : widget.startIndex.clamp(0, widget.deck.slides.length - 1);
  final FocusNode _focus = FocusNode(debugLabel: 'present');

  /// Build-step values present on the slide, in order.
  late List<int> _steps = _stepsFor(widget.deck.slides[_index]);

  /// Index into [_steps] of the step currently on screen; -1 when the slide
  /// has no steps at all.
  late int _stepAt = _steps.isEmpty ? -1 : 0;

  /// Fades in the step that was just revealed.
  late final AnimationController _reveal = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 360),
  )..forward();
  Timer? _idleTimer;
  bool _idle = false;

  @override
  void initState() {
    super.initState();
    _armIdleTimer();
  }

  @override
  void dispose() {
    _idleTimer?.cancel();
    _reveal.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _armIdleTimer() {
    _idleTimer?.cancel();
    _idleTimer = Timer(const Duration(milliseconds: 2500), () {
      if (mounted) setState(() => _idle = true);
    });
  }

  void _activity() {
    _armIdleTimer();
    if (_idle && mounted) setState(() => _idle = false);
  }

  static List<int> _stepsFor(StageSlide slide) {
    return <int>{
      for (final e in slide.elements)
        if (e.appear > 0) e.appear,
    }.toList()..sort();
  }

  /// Lands on a slide. Arriving forwards starts its first build step; going
  /// back arrives with every step already shown.
  void _show(int index, {bool fullyRevealed = false}) {
    if (index < 0 || index >= widget.deck.slides.length) return;
    setState(() {
      _index = index;
      _steps = _stepsFor(widget.deck.slides[_index]);
      _stepAt = _steps.isEmpty
          ? -1
          : fullyRevealed
          ? _steps.length - 1
          : 0;
    });
    if (fullyRevealed || _steps.isEmpty) {
      _reveal.value = 1;
    } else {
      _reveal.forward(from: 0);
    }
  }

  /// Next build step, then the next slide once the sequence is through.
  void _next() {
    if (_stepAt >= 0 && _stepAt < _steps.length - 1) {
      setState(() => _stepAt++);
      _reveal.forward(from: 0);
      return;
    }
    if (_index >= widget.deck.slides.length - 1) return;
    _show(_index + 1);
  }

  void _prev() {
    if (_stepAt > 0) {
      setState(() => _stepAt--);
      _reveal.value = 1;
      return;
    }
    if (_index <= 0) return;
    _show(_index - 1, fullyRevealed: true);
  }

  KeyEventResult _onKey(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final key = event.logicalKey;
    if (key == LogicalKeyboardKey.escape) {
      Navigator.of(context).maybePop();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowRight ||
        key == LogicalKeyboardKey.space ||
        key == LogicalKeyboardKey.pageDown ||
        key == LogicalKeyboardKey.enter) {
      _next();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowLeft ||
        key == LogicalKeyboardKey.pageUp ||
        key == LogicalKeyboardKey.backspace) {
      _prev();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.home) {
      _show(0);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.end) {
      _show(widget.deck.slides.length - 1, fullyRevealed: true);
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  /// Build-step reveal: everything up to the current step is on screen, the
  /// step itself fades in, the rest waits.
  double _revealFor(SlideElement e) {
    if (e.appear <= 0 || _stepAt < 0) return 1;
    final revealed = _steps[_stepAt];
    if (e.appear > revealed) return 0;
    if (e.appear < revealed) return 1;
    return Curves.easeOut.transform(_reveal.value);
  }

  @override
  Widget build(BuildContext context) {
    final total = widget.deck.slides.length;
    final slide = widget.deck.slides[_index];
    return Scaffold(
      backgroundColor: const Color(0xFF000000),
      body: Focus(
        focusNode: _focus,
        autofocus: true,
        onKeyEvent: _onKey,
        child: MouseRegion(
          cursor: _idle ? SystemMouseCursors.none : MouseCursor.defer,
          onHover: (_) => _activity(),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTapUp: (details) {
              _activity();
              final width = MediaQuery.sizeOf(context).width;
              if (details.localPosition.dx < width * 0.28) {
                _prev();
              } else {
                _next();
              }
            },
            child: Stack(
              children: [
                Positioned.fill(
                  child: Padding(
                    padding: const EdgeInsets.all(28),
                    child: Center(
                      child: AnimatedSwitcher(
                        duration: const Duration(milliseconds: 200),
                        switchInCurve: Curves.easeOut,
                        switchOutCurve: Curves.easeIn,
                        transitionBuilder: (child, animation) =>
                            FadeTransition(opacity: animation, child: child),
                        child: FittedBox(
                          key: ValueKey(_index),
                          fit: BoxFit.contain,
                          child: AnimatedBuilder(
                            animation: _reveal,
                            builder: (context, _) => SlideView(
                              slide: slide,
                              deck: widget.deck,
                              reveal: _revealFor,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                if (total > 1)
                  Positioned(
                    bottom: 0,
                    left: 0,
                    right: 0,
                    child: IgnorePointer(
                      child: FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: (_index + 1) / total,
                        child: Container(
                          height: 2,
                          color: const Color(0x24FFFFFF),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
