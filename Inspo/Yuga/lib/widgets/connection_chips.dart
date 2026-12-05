import 'package:flutter/material.dart';
import '../services/app_fonts.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/yuga_object.dart';
import 'connection_picker.dart';

/// Displays connection chips for a Yuga object, colored by source menu.
/// Supports adding new connections and tapping to navigate to connected objects.
class ConnectionChips extends StatelessWidget {
  final List<Connection> connections;
  final YugaObject? source; // needed to add new connections
  final void Function(Connection)? onTap;

  const ConnectionChips({
    super.key,
    required this.connections,
    this.source,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    if (connections.isEmpty && source == null) return const SizedBox.shrink();

    return Wrap(
      spacing: 6,
      runSpacing: 4,
      children: [
        ...connections.map((conn) => _ConnectionChip(
              connection: conn,
              onTap: onTap != null
                  ? () => onTap!(conn)
                  : () => _navigateToConnection(context, conn),
              onRemove: source != null
                  ? () {
                      context.read<AppState>().removeConnection(source!, conn.targetId);
                    }
                  : null,
            )),
        if (source != null)
          GestureDetector(
            onTap: () => showConnectionPicker(context, source!),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                border: Border.all(
                  color: AppTheme.textHint,
                  width: 0.5,
                ),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.add_rounded,
                  size: 14, color: AppTheme.textHint),
            ),
          ),
      ],
    );
  }

  void _navigateToConnection(BuildContext context, Connection conn) {
    final state = context.read<AppState>();
    final target = state.getConnectedObject(conn);
    if (target != null) {
      int tabIndex;
      switch (conn.targetType) {
        case YugaObjectType.note:
          tabIndex = 1;
          break;
        case YugaObjectType.task:
          tabIndex = 2;
          break;
        case YugaObjectType.appointment:
          tabIndex = 3;
          break;
        case YugaObjectType.dictionaryEntry:
        case YugaObjectType.contact:
          tabIndex = 4;
          break;
        default:
          tabIndex = 0;
      }
      state.requestNavigation(tabIndex, target.id);
    }
  }
}

class _ConnectionChip extends StatelessWidget {
  final Connection connection;
  final VoidCallback? onTap;
  final VoidCallback? onRemove;

  const _ConnectionChip({
    required this.connection,
    this.onTap,
    this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.colorForMenu(connection.targetType.name);

    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: color.withAlpha(30),
          border: Border.all(color: color.withAlpha(100), width: 0.5),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              connection.targetTitle,
              style: AppFonts.bodyStyle(
                fontSize: 11,
                color: color,
                fontWeight: FontWeight.w500,
              ),
            ),
            if (onRemove != null) ...[
              const SizedBox(width: 4),
              GestureDetector(
                onTap: onRemove,
                child: Icon(Icons.close_rounded,
                    size: 12, color: color.withAlpha(180)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
