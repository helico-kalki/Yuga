import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';

/// Top bar with time/date, history button, and settings access.
class RamaTopBar extends StatelessWidget implements PreferredSizeWidget {
  final VoidCallback onHistoryTap;
  final VoidCallback onSettingsTap;

  const RamaTopBar({
    super.key,
    required this.onHistoryTap,
    required this.onSettingsTap,
  });

  @override
  Size get preferredSize => const Size.fromHeight(48);

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final dateStr = DateFormat('EEE, MMM d').format(now);
    final timeStr = DateFormat('HH:mm').format(now);

    return Container(
      decoration: BoxDecoration(
        color: AppTheme.menuBg(context),
        border: Border(
          bottom: BorderSide(color: AppTheme.border(context), width: 0.5),
        ),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SafeArea(
        bottom: false,
        child: Row(
          children: [
            // Time and date
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  timeStr,
                  style: const TextStyle(
                    fontFamily: 'SpaceGrotesk',
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textPrimary,
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  dateStr,
                  style: const TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                  ),
                ),
              ],
            ),
            const Spacer(),
            // History button
            IconButton(
              icon: Icon(
                Icons.history_rounded,
                size: 20,
                color: AppTheme.textSec(context),
              ),
              onPressed: onHistoryTap,
              tooltip: 'History',
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
            ),
            // Settings
            IconButton(
              icon: Icon(
                Icons.settings_rounded,
                size: 20,
                color: AppTheme.textSec(context),
              ),
              onPressed: onSettingsTap,
              tooltip: 'Settings',
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
            ),
          ],
        ),
      ),
    );
  }
}
