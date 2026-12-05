import 'package:flutter/material.dart';
import '../services/app_fonts.dart';

/// Lets the user pick a font family from the Google and installed fonts, or
/// type any family name and press Enter.
class FontPicker extends StatelessWidget {
  final String label;
  final String value;
  final ValueChanged<String> onChanged;

  const FontPicker({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
  });

  List<String> get _options {
    final all = <String>{...AppFonts.googleFamilies, ...AppFonts.installedFamilies};
    return all.toList()..sort();
  }

  @override
  Widget build(BuildContext context) {
    final options = _options;
    return Autocomplete<String>(
      initialValue: TextEditingValue(text: value),
      optionsBuilder: (v) {
        final q = v.text.trim().toLowerCase();
        final matches = q.isEmpty
            ? options
            : options.where((f) => f.toLowerCase().contains(q));
        return matches.take(60);
      },
      onSelected: onChanged,
      fieldViewBuilder: (context, controller, focusNode, onFieldSubmitted) {
        return TextField(
          controller: controller,
          focusNode: focusNode,
          decoration: InputDecoration(labelText: label, isDense: true),
          onSubmitted: (text) {
            final name = text.trim();
            if (name.isNotEmpty) onChanged(name);
            onFieldSubmitted();
          },
        );
      },
    );
  }
}
