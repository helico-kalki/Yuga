import 'package:flutter/material.dart';

import '../state/editor.dart';
import 'controls.dart';
import 'style.dart';

class TopBar extends StatelessWidget {
  const TopBar({
    super.key,
    required this.controller,
    required this.onPresent,
    required this.onExportPdf,
    this.onDefaults,
    this.showPanelToggle = false,
    this.panelOpen = false,
    this.onTogglePanel,
  });

  final EditorController controller;
  final VoidCallback onPresent;
  final VoidCallback onExportPdf;

  /// Opens the element defaults dialog.
  final VoidCallback? onDefaults;

  /// Narrow and medium layouts hide the docked inspector; the toggle
  /// reopens it as an overlay.
  final bool showPanelToggle;
  final bool panelOpen;
  final VoidCallback? onTogglePanel;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        return LayoutBuilder(
          builder: (context, box) {
            final compact = box.maxWidth < 640;
            final tiny = box.maxWidth < 460;
            return Container(
              height: 56,
              padding: EdgeInsets.fromLTRB(
                compact ? 12 : 16,
                0,
                compact ? 10 : 16,
                0,
              ),
              decoration: const BoxDecoration(
                color: T.panel,
                border: Border(bottom: BorderSide(color: T.line)),
              ),
              child: Row(
                children: [
                  if (tiny) const _MarkIcon() else const _Wordmark(),
                  if (!tiny) ...[
                    const SizedBox(width: 18),
                    Container(width: 1, height: 18, color: T.line),
                    const SizedBox(width: 16),
                  ] else
                    const SizedBox(width: 12),
                  Flexible(child: _DeckTitle(controller: controller)),
                  const Spacer(),
                  if (controller.savedAt != null && !compact) ...[
                    const Icon(Icons.check_rounded, size: 12, color: T.muted),
                    const SizedBox(width: 4),
                    Text('Saved', style: T.ui(10, color: T.muted, mono: true)),
                    const SizedBox(width: 16),
                  ],
                  if (!compact) ...[
                    Text(
                      '${(controller.slideIndex + 1).toString().padLeft(2, '0')}'
                      ' / ${controller.deck.slides.length.toString().padLeft(2, '0')}',
                      style: T.ui(10, color: T.muted, mono: true),
                    ),
                    const SizedBox(width: 16),
                  ],
                  IconAction(
                    icon: Icons.undo_rounded,
                    tooltip: 'Undo (⌘Z)',
                    enabled: controller.canUndo,
                    onTap: controller.undo,
                  ),
                  IconAction(
                    icon: Icons.redo_rounded,
                    tooltip: 'Redo (⇧⌘Z)',
                    enabled: controller.canRedo,
                    onTap: controller.redo,
                  ),
                  const SizedBox(width: 6),
                  Container(width: 1, height: 18, color: T.line),
                  const SizedBox(width: 12),
                  if (!tiny)
                    IconAction(
                      icon: Icons.picture_as_pdf,
                      tooltip: 'Export PDF',
                      onTap: onExportPdf,
                    ),
                  if (!tiny && onDefaults != null)
                    IconAction(
                      icon: Icons.settings_outlined,
                      tooltip: 'Element defaults',
                      onTap: onDefaults!,
                    ),
                  if (compact)
                    IconAction(
                      icon: Icons.play_arrow_rounded,
                      tooltip: 'Present (⌘↵)',
                      onTap: onPresent,
                    )
                  else
                    TextAction(
                      label: 'Present',
                      icon: Icons.play_arrow_rounded,
                      primary: true,
                      onTap: onPresent,
                    ),
                  if (showPanelToggle) ...[
                    const SizedBox(width: 6),
                    _PanelToggle(open: panelOpen, onTap: onTogglePanel),
                  ],
                ],
              ),
            );
          },
        );
      },
    );
  }
}

/// The inspector toggle, with an active state while the overlay is open.
class _PanelToggle extends StatelessWidget {
  const _PanelToggle({required this.open, required this.onTap});

  final bool open;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: open ? 'Hide panel' : 'Show panel',
      child: Hover(
        cursor: SystemMouseCursors.click,
        builder: (context, hover) => GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            width: 30,
            height: 30,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: open
                  ? T.fg
                  : hover
                  ? T.hover
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(7),
            ),
            child: Icon(
              Icons.tune_rounded,
              size: 15,
              color: open
                  ? T.panel
                  : hover
                  ? T.fg
                  : T.dim,
            ),
          ),
        ),
      ),
    );
  }
}

class _MarkIcon extends StatelessWidget {
  const _MarkIcon();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 17,
      height: 17,
      decoration: BoxDecoration(
        border: Border.all(color: T.fg, width: 1.4),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Center(
        child: Container(
          width: 5,
          height: 5,
          decoration: const BoxDecoration(color: T.fg, shape: BoxShape.circle),
        ),
      ),
    );
  }
}

class _Wordmark extends StatelessWidget {
  const _Wordmark();

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const _MarkIcon(),
        const SizedBox(width: 9),
        Text('Stage', style: T.ui(13.5, weight: 600, letterSpacing: -0.02)),
      ],
    );
  }
}

class _DeckTitle extends StatefulWidget {
  const _DeckTitle({required this.controller});

  final EditorController controller;

  @override
  State<_DeckTitle> createState() => _DeckTitleState();
}

class _DeckTitleState extends State<_DeckTitle> {
  late final TextEditingController _text;
  late final FocusNode _focus;

  @override
  void initState() {
    super.initState();
    _text = TextEditingController(text: widget.controller.deck.title);
    _focus = FocusNode(debugLabel: 'deck-title');
    _focus.addListener(() => setState(() {}));
  }

  @override
  void didUpdateWidget(covariant _DeckTitle oldWidget) {
    super.didUpdateWidget(oldWidget);
    final title = widget.controller.deck.title;
    if (!_focus.hasFocus && _text.text != title) _text.text = title;
  }

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Hover(
      cursor: SystemMouseCursors.text,
      builder: (context, hover) => Container(
        constraints: const BoxConstraints(maxWidth: 260),
        height: 30,
        alignment: Alignment.centerLeft,
        padding: const EdgeInsets.symmetric(horizontal: 8),
        decoration: BoxDecoration(
          color: _focus.hasFocus
              ? T.field
              : hover
              ? T.hover
              : Colors.transparent,
          borderRadius: BorderRadius.circular(6),
        ),
        child: TextField(
          controller: _text,
          focusNode: _focus,
          style: T.ui(12.5, color: T.fg),
          cursorColor: T.fg,
          maxLines: 1,
          onChanged: widget.controller.setTitle,
          decoration: InputDecoration(
            isDense: true,
            contentPadding: EdgeInsets.zero,
            border: InputBorder.none,
            hintText: 'Untitled deck',
            hintStyle: T.ui(12.5, color: T.muted),
          ),
        ),
      ),
    );
  }
}
