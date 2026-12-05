import 'package:flutter/material.dart';

import '../model/deck.dart';
import '../state/editor.dart';
import 'controls.dart';
import 'slide_view.dart';
import 'style.dart';

/// A horizontal slide stack for narrow windows: same live tiles, same
/// drag-to-reorder, laid out as a filmstrip under the canvas.
class SlideFilmstrip extends StatelessWidget {
  const SlideFilmstrip({super.key, required this.controller});

  final EditorController controller;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        final slides = controller.deck.slides;
        return Container(
          height: 132,
          decoration: const BoxDecoration(
            color: T.panel,
            border: Border(top: BorderSide(color: T.line)),
          ),
          child: Row(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 0, 4, 0),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      slides.length.toString().padLeft(2, '0'),
                      style: T.ui(9.5, color: T.muted, mono: true),
                    ),
                    const SizedBox(height: 2),
                    IconAction(
                      icon: Icons.add_rounded,
                      tooltip: 'New slide',
                      onTap: controller.addSlide,
                    ),
                  ],
                ),
              ),
              Expanded(
                child: ReorderableListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(8, 12, 12, 12),
                  buildDefaultDragHandles: false,
                  itemCount: slides.length,
                  onReorderItem: controller.reorderSlide,
                  proxyDecorator: (child, index, animation) =>
                      Material(color: Colors.transparent, child: child),
                  itemBuilder: (context, i) => ReorderableDragStartListener(
                    key: ValueKey(slides[i].id),
                    index: i,
                    child: SizedBox(
                      width: 184,
                      child: _Thumb(
                        slide: slides[i],
                        deck: controller.deck,
                        index: i,
                        selected: i == controller.slideIndex,
                        horizontal: true,
                        onTap: () => controller.goToSlide(i),
                        onDuplicate: () => controller.duplicateSlide(i),
                        onDelete: slides.length > 1
                            ? () => controller.deleteSlide(i)
                            : null,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// The slide stack on the left. Tiles are live renders, not screenshots.
class SlideRail extends StatelessWidget {
  const SlideRail({super.key, required this.controller, this.docked = true});

  final EditorController controller;

  /// Docked rails carry a right divider; floating ones are drawn as a card.
  final bool docked;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        final slides = controller.deck.slides;
        return Container(
          width: 184,
          decoration: BoxDecoration(
            color: T.panel,
            border: docked
                ? const Border(right: BorderSide(color: T.line))
                : null,
          ),
          child: Column(
            children: [
              Container(
                height: 50,
                padding: const EdgeInsets.fromLTRB(14, 0, 6, 0),
                decoration: const BoxDecoration(
                  border: Border(bottom: BorderSide(color: T.line)),
                ),
                child: Row(
                  children: [
                    Text('SLIDES', style: T.label),
                    const Spacer(),
                    Text(
                      slides.length.toString().padLeft(2, '0'),
                      style: T.ui(9.5, color: T.muted, mono: true),
                    ),
                    IconAction(
                      icon: Icons.add_rounded,
                      tooltip: 'New slide',
                      onTap: controller.addSlide,
                    ),
                  ],
                ),
              ),
              Expanded(
                child: ReorderableListView.builder(
                  padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                  buildDefaultDragHandles: false,
                  itemCount: slides.length,
                  onReorderItem: controller.reorderSlide,
                  proxyDecorator: (child, index, animation) =>
                      Material(color: Colors.transparent, child: child),
                  itemBuilder: (context, i) => ReorderableDragStartListener(
                    key: ValueKey(slides[i].id),
                    index: i,
                    child: _Thumb(
                      slide: slides[i],
                      deck: controller.deck,
                      index: i,
                      selected: i == controller.slideIndex,
                      onTap: () => controller.goToSlide(i),
                      onDuplicate: () => controller.duplicateSlide(i),
                      onDelete: slides.length > 1
                          ? () => controller.deleteSlide(i)
                          : null,
                    ),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 12, 14),
                child: SizedBox(
                  width: double.infinity,
                  child: TextAction(
                    label: 'New slide',
                    icon: Icons.add_rounded,
                    expand: false,
                    onTap: controller.addSlide,
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _Thumb extends StatelessWidget {
  const _Thumb({
    required this.slide,
    required this.deck,
    required this.index,
    required this.selected,
    required this.onTap,
    required this.onDuplicate,
    required this.onDelete,
    this.horizontal = false,
  });

  final StageSlide slide;
  final StageDeck deck;
  final int index;
  final bool selected;
  final VoidCallback onTap;
  final VoidCallback onDuplicate;
  final VoidCallback? onDelete;
  final bool horizontal;

  @override
  Widget build(BuildContext context) {
    return Hover(
      cursor: SystemMouseCursors.click,
      builder: (context, hover) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Padding(
          padding: horizontal
              ? const EdgeInsets.only(right: 12)
              : const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  SizedBox(
                    width: 18,
                    child: Text(
                      (index + 1).toString().padLeft(2, '0'),
                      style: T.ui(
                        9.5,
                        color: selected ? T.fg : T.muted,
                        mono: true,
                        weight: selected ? 600 : 400,
                      ),
                    ),
                  ),
                  const Spacer(),
                  if (hover) ...[
                    IconAction(
                      icon: Icons.content_copy_rounded,
                      tooltip: 'Duplicate slide',
                      size: 12,
                      padding: 3,
                      onTap: onDuplicate,
                    ),
                    IconAction(
                      icon: Icons.delete_outline_rounded,
                      tooltip: 'Delete slide',
                      size: 12,
                      padding: 3,
                      enabled: onDelete != null,
                      onTap: onDelete,
                    ),
                  ] else if (slide.background != null)
                    Container(
                      width: 5,
                      height: 5,
                      decoration: BoxDecoration(
                        color: Color(slide.background!),
                        shape: BoxShape.circle,
                        border: Border.all(color: T.lineStrong),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 4),
              _tile(),
            ],
          ),
        ),
      ),
    );
  }

  /// Slide preview. In the horizontal filmstrip it flexes, so chunky number
  /// text can never push it past the fixed strip height.
  Widget _tile() {
    final tile = AspectRatio(
      aspectRatio: 16 / 9,
      child: Container(
        decoration: BoxDecoration(
          border: Border.all(
            color: selected ? T.fg : T.lineStrong,
            width: selected ? 1.5 : 1,
          ),
          borderRadius: BorderRadius.circular(4),
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(3),
          child: FittedBox(
            fit: BoxFit.contain,
            child: SlideView(slide: slide, deck: deck),
          ),
        ),
      ),
    );
    return horizontal ? Flexible(child: tile) : tile;
  }
}
