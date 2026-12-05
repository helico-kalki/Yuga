import 'dart:math' as math;
import '../services/app_fonts.dart';
import 'package:flutter/material.dart';
import 'package:flutter/gestures.dart';
import 'package:provider/provider.dart';
import '../theme/app_theme.dart';
import '../services/app_state.dart';
import '../models/yuga_object.dart';

/// Interactive graph view showing all Yuga objects, their connections,
/// and folder structures — similar to Obsidian's graph view.
class GraphPage extends StatefulWidget {
  const GraphPage({super.key});

  @override
  State<GraphPage> createState() => _GraphPageState();
}

class _GraphPageState extends State<GraphPage> {
  Offset _pan = Offset.zero;
  double _zoom = 1.0;
  double _lastScale = 1.0;
  int? _draggingNode;
  Map<String, Offset> _positions = {};
  String? _hoveredNode;

  // Node types to show/hide
  final Set<YugaObjectType> _visibleTypes = YugaObjectType.values.toSet();
  bool _showFolders = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _layoutNodes());
  }

  void _layoutNodes() {
    final state = context.read<AppState>();
    _positions = {};
    final nodes = _getAllNodes(state);
    if (nodes.isEmpty) return;
    final edges = _getAllEdges(state);

    final rng = math.Random(42);
    final center = const Offset(500, 400);

    // Initialize positions in a circle with some randomness
    final radius = math.max(nodes.length * 25.0, 100.0);
    for (int i = 0; i < nodes.length; i++) {
      final angle = (2 * math.pi * i / nodes.length) - math.pi / 2;
      _positions[nodes[i].id] = Offset(
        center.dx + radius * math.cos(angle) + (rng.nextDouble() - 0.5) * 60,
        center.dy + radius * math.sin(angle) + (rng.nextDouble() - 0.5) * 60,
      );
    }

    // Simple force-directed layout: repulsion between all nodes, attraction along edges
    final nodeIds = nodes.map((n) => n.id).toList();
    const iterations = 80;
    const area = 800.0 * 800.0;
    final k = math.sqrt(area / nodes.length); // optimal distance

    for (int iter = 0; iter < iterations; iter++) {
      final temp = 10.0 * (1 - iter / iterations); // cooling
      final displacements = <String, Offset>{};
      for (final id in nodeIds) {
        displacements[id] = Offset.zero;
      }

      // Repulsive forces between all pairs
      for (int i = 0; i < nodeIds.length; i++) {
        for (int j = i + 1; j < nodeIds.length; j++) {
          final pi = _positions[nodeIds[i]]!;
          final pj = _positions[nodeIds[j]]!;
          var delta = pi - pj;
          var dist = delta.distance;
          if (dist < 1) {
            delta = Offset(rng.nextDouble() - 0.5, rng.nextDouble() - 0.5);
            dist = 1;
          }
          final repulsion = k * k / dist;
          displacements[nodeIds[i]] = displacements[nodeIds[i]]! + delta / dist * repulsion;
          displacements[nodeIds[j]] = displacements[nodeIds[j]]! - delta / dist * repulsion;
        }
      }

      // Attractive forces along edges
      for (final edge in edges) {
        final pi = _positions[edge.source];
        final pj = _positions[edge.target];
        if (pi == null || pj == null) continue;
        var delta = pj - pi;
        var dist = delta.distance;
        if (dist < 1) { dist = 1; delta = const Offset(1, 0); }
        final attraction = (dist * dist) / k;
        displacements[edge.source] = displacements[edge.source]! + delta / dist * attraction;
        displacements[edge.target] = displacements[edge.target]! - delta / dist * attraction;
      }

      // Apply displacements with temperature
      for (final id in nodeIds) {
        final disp = displacements[id]!;
        final len = disp.distance;
        if (len < 1) continue;
        _positions[id] = _positions[id]! + disp / len * math.min(len, temp);
      }
    }

    // Center the graph
    if (nodes.isNotEmpty) {
      double sumX = 0, sumY = 0;
      for (final n in nodes) {
        final p = _positions[n.id]!;
        sumX += p.dx;
        sumY += p.dy;
      }
      final graphCenter = Offset(sumX / nodes.length, sumY / nodes.length);
      for (final n in nodes) {
        _positions[n.id] = _positions[n.id]! - graphCenter + center;
      }
    }
  }

  List<_GraphNode> _getAllNodes(AppState state) {
    final nodes = <_GraphNode>[];
    if (_visibleTypes.contains(YugaObjectType.note)) {
      nodes.addAll(state.notes.where((n) => n.deletedAt == null).map((n) => _GraphNode(
        id: n.id, type: YugaObjectType.note, title: n.title,
        color: AppTheme.notesColor, isFolder: false,
        subtitle: n.folderId != null ? state.getNoteFolder(n.folderId!)?.name : null,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.task)) {
      nodes.addAll(state.tasks.where((t) => t.deletedAt == null).map((t) => _GraphNode(
        id: t.id, type: YugaObjectType.task, title: t.title,
        color: AppTheme.tasksColor, isFolder: false,
        subtitle: t.folderId != null ? state.getTaskFolder(t.folderId!)?.name : null,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.appointment)) {
      nodes.addAll(state.appointments.where((a) => a.deletedAt == null).map((a) => _GraphNode(
        id: a.id, type: YugaObjectType.appointment, title: a.title,
        color: AppTheme.calendarColor, isFolder: false,
        subtitle: a.calendarId.isNotEmpty
            ? state.getCalendar(a.calendarId)?.name : null,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.dictionaryEntry)) {
      nodes.addAll(state.dictionaryEntries.where((e) => e.deletedAt == null).map((e) => _GraphNode(
        id: e.id, type: YugaObjectType.dictionaryEntry, title: e.title,
        color: AppTheme.dictionaryColor, isFolder: false,
        subtitle: e.dictionaryId.isNotEmpty
            ? state.getDictionary(e.dictionaryId)?.name : null,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.timer)) {
      nodes.addAll(state.timers.where((t) => t.deletedAt == null).map((t) => _GraphNode(
        id: t.id, type: YugaObjectType.timer, title: t.title,
        color: AppTheme.timeColor, isFolder: false,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.stopwatch)) {
      nodes.addAll(state.stopwatches.where((s) => s.deletedAt == null).map((s) => _GraphNode(
        id: s.id, type: YugaObjectType.stopwatch, title: s.title,
        color: AppTheme.timeColor, isFolder: false,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.worldClock)) {
      nodes.addAll(state.worldClocks.where((w) => w.deletedAt == null).map((w) => _GraphNode(
        id: w.id, type: YugaObjectType.worldClock, title: w.title,
        color: AppTheme.timeColor, isFolder: false,
      )));
    }
    if (_visibleTypes.contains(YugaObjectType.alarmClock)) {
      nodes.addAll(state.alarmClocks.where((a) => a.deletedAt == null).map((a) => _GraphNode(
        id: a.id, type: YugaObjectType.alarmClock, title: a.title,
        color: AppTheme.timeColor, isFolder: false,
      )));
    }

    // Folder nodes
    if (_showFolders) {
      // Note folders
      for (final f in state.noteFolders.where((f) => f.deletedAt == null)) {
        nodes.add(_GraphNode(
          id: 'note_folder_${f.id}', type: YugaObjectType.note, title: f.name,
          color: AppTheme.notesColor.withAlpha(160), isFolder: true,
          subtitle: '${state.getNotesForFolder(f.id).length} notes',
        ));
      }
      // Task folders
      for (final f in state.taskFolders.where((f) => f.deletedAt == null)) {
        nodes.add(_GraphNode(
          id: 'task_folder_${f.id}', type: YugaObjectType.task, title: f.name,
          color: AppTheme.tasksColor.withAlpha(160), isFolder: true,
          subtitle: '${state.getTasksForFolder(f.id).length} tasks',
        ));
      }
      // Time folders
      for (final f in state.timeElementFolders.where((f) => f.deletedAt == null)) {
        nodes.add(_GraphNode(
          id: 'time_folder_${f.id}', type: YugaObjectType.timer, title: f.name,
          color: AppTheme.timeColor.withAlpha(160), isFolder: true,
        ));
      }
      // Calendars as folder-like nodes
      for (final c in state.calendars.where((c) => c.deletedAt == null)) {
        nodes.add(_GraphNode(
          id: 'calendar_${c.id}', type: YugaObjectType.calendar, title: c.name,
          color: AppTheme.calendarColor.withAlpha(160), isFolder: true,
          subtitle: '${state.getAppointmentsForCalendar(c.id).length} appointments',
        ));
      }
      // Dictionaries as folder-like nodes
      for (final d in state.dictionaries.where((d) => d.deletedAt == null)) {
        nodes.add(_GraphNode(
          id: 'dictionary_${d.id}', type: YugaObjectType.dictionary, title: d.name,
          color: AppTheme.dictionaryColor.withAlpha(160), isFolder: true,
          subtitle: '${state.getEntriesForDictionary(d.id).length} entries',
        ));
      }
    }
    return nodes;
  }

  List<_GraphEdge> _getAllEdges(AppState state) {
    final edges = <_GraphEdge>[];

    // User-created connections between objects
    void addConnections(String sourceId, List<Connection> connections) {
      for (final c in connections) {
        if (_positions.containsKey(c.targetId)) {
          edges.add(_GraphEdge(source: sourceId, target: c.targetId, isFolderEdge: false));
        }
      }
    }
    for (final n in state.notes.where((n) => n.deletedAt == null)) {
      addConnections(n.id, n.connections);
    }
    for (final t in state.tasks.where((t) => t.deletedAt == null)) {
      addConnections(t.id, t.connections);
    }
    for (final a in state.appointments.where((a) => a.deletedAt == null)) {
      addConnections(a.id, a.connections);
    }
    for (final e in state.dictionaryEntries.where((e) => e.deletedAt == null)) {
      addConnections(e.id, e.connections);
    }

    // Folder structure edges (dashed)
    if (_showFolders) {
      // Note folders: parent→child
      for (final f in state.noteFolders.where((f) => f.deletedAt == null)) {
        final folderId = 'note_folder_${f.id}';
        if (f.parentFolderId != null) {
          final parentId = 'note_folder_${f.parentFolderId}';
          if (_positions.containsKey(parentId) && _positions.containsKey(folderId)) {
            edges.add(_GraphEdge(source: parentId, target: folderId, isFolderEdge: true));
          }
        }
        // Notes belonging to this folder
        for (final n in state.notes.where((n) => n.deletedAt == null && n.folderId == f.id)) {
          if (_positions.containsKey(n.id)) {
            edges.add(_GraphEdge(source: folderId, target: n.id, isFolderEdge: true));
          }
        }
      }

      // Task folders: parent→child and task→folder
      for (final f in state.taskFolders.where((f) => f.deletedAt == null)) {
        final folderId = 'task_folder_${f.id}';
        if (f.parentFolderId != null) {
          final parentId = 'task_folder_${f.parentFolderId}';
          if (_positions.containsKey(parentId) && _positions.containsKey(folderId)) {
            edges.add(_GraphEdge(source: parentId, target: folderId, isFolderEdge: true));
          }
        }
        for (final t in state.tasks.where((t) => t.deletedAt == null && t.folderId == f.id)) {
          if (_positions.containsKey(t.id)) {
            edges.add(_GraphEdge(source: folderId, target: t.id, isFolderEdge: true));
          }
        }
      }

      // Time folders: parent→child and time item→folder
      for (final f in state.timeElementFolders.where((f) => f.deletedAt == null)) {
        final folderId = 'time_folder_${f.id}';
        if (f.parentFolderId != null) {
          final parentId = 'time_folder_${f.parentFolderId}';
          if (_positions.containsKey(parentId) && _positions.containsKey(folderId)) {
            edges.add(_GraphEdge(source: parentId, target: folderId, isFolderEdge: true));
          }
        }
        for (final t in state.timers.where((t) => t.deletedAt == null && t.folderId == f.id)) {
          if (_positions.containsKey(t.id)) {
            edges.add(_GraphEdge(source: folderId, target: t.id, isFolderEdge: true));
          }
        }
        for (final s in state.stopwatches.where((s) => s.deletedAt == null && s.folderId == f.id)) {
          if (_positions.containsKey(s.id)) {
            edges.add(_GraphEdge(source: folderId, target: s.id, isFolderEdge: true));
          }
        }
        for (final w in state.worldClocks.where((w) => w.deletedAt == null && w.folderId == f.id)) {
          if (_positions.containsKey(w.id)) {
            edges.add(_GraphEdge(source: folderId, target: w.id, isFolderEdge: true));
          }
        }
        for (final a in state.alarmClocks.where((a) => a.deletedAt == null && a.folderId == f.id)) {
          if (_positions.containsKey(a.id)) {
            edges.add(_GraphEdge(source: folderId, target: a.id, isFolderEdge: true));
          }
        }
      }

      // Calendar → appointment edges
      for (final c in state.calendars.where((c) => c.deletedAt == null)) {
        final calId = 'calendar_${c.id}';
        for (final a in state.appointments.where((a) => a.deletedAt == null && a.calendarId == c.id)) {
          if (_positions.containsKey(a.id)) {
            edges.add(_GraphEdge(source: calId, target: a.id, isFolderEdge: true));
          }
        }
      }

      // Dictionary → entry edges
      for (final d in state.dictionaries.where((d) => d.deletedAt == null)) {
        final dictId = 'dictionary_${d.id}';
        for (final e in state.dictionaryEntries.where((e) => e.deletedAt == null && e.dictionaryId == d.id)) {
          if (_positions.containsKey(e.id)) {
            edges.add(_GraphEdge(source: dictId, target: e.id, isFolderEdge: true));
          }
        }
      }
    }

    return edges;
  }

  void _navigateToNode(String nodeId, _GraphNode node) {
    final state = context.read<AppState>();
    if (node.isFolder) {
      if (nodeId.startsWith('note_folder_')) {
        final folderId = nodeId.replaceFirst('note_folder_', '');
        state.setSelectedNoteFolder(folderId);
        state.requestNavigation(1, '');
      } else if (nodeId.startsWith('task_folder_')) {
        final folderId = nodeId.replaceFirst('task_folder_', '');
        state.setSelectedTaskFolder(folderId);
        state.requestNavigation(2, '');
      } else if (nodeId.startsWith('time_folder_')) {
        final folderId = nodeId.replaceFirst('time_folder_', '');
        state.setSelectedTimeFolder(folderId);
        state.requestNavigation(5, '');
      } else if (nodeId.startsWith('calendar_')) {
        state.requestNavigation(3, '');
      } else if (nodeId.startsWith('dictionary_')) {
        state.requestNavigation(4, '');
      }
    } else {
      state.setNavigation(node.type, nodeId);
    }
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, _) {
        final nodes = _getAllNodes(state);
        final edges = _getAllEdges(state);

        if (_positions.isEmpty && nodes.isNotEmpty) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) { _layoutNodes(); setState(() {}); }
          });
        }

        return Scaffold(
          backgroundColor: AppTheme.contentBg(context),
          appBar: AppBar(
            backgroundColor: AppTheme.menuBg(context),
            title: Text('Graph View',
                style: AppFonts.headingStyle(fontWeight: FontWeight.w600,
                    color: AppTheme.textPri(context))),
            leading: IconButton(
              icon: Icon(Icons.arrow_back_rounded, color: AppTheme.textPri(context)),
              onPressed: () => Navigator.pop(context),
            ),
            actions: [
              // Node count
              Center(
                child: Text('${nodes.length} nodes  ${edges.length} edges',
                    style: TextStyle(fontSize: 11, color: AppTheme.textHin(context))),
              ),
              const SizedBox(width: 8),
              IconButton(
                icon: const Icon(Icons.refresh_rounded),
                tooltip: 'Re-layout (force-directed)',
                onPressed: () => setState(_layoutNodes),
              ),
              // Show folders toggle
              IconButton(
                icon: Icon(
                  _showFolders ? Icons.folder_rounded : Icons.folder_open_rounded,
                  color: _showFolders ? AppTheme.calendarColor : AppTheme.textHin(context),
                ),
                tooltip: _showFolders ? 'Hide Folders' : 'Show Folders',
                onPressed: () => setState(() {
                  _showFolders = !_showFolders;
                  _positions = {};
                }),
              ),
              PopupMenuButton<String>(
                icon: Icon(Icons.filter_list_rounded, color: AppTheme.textSec(context)),
                color: AppTheme.menuBg(context),
                onSelected: (action) {
                  final type = YugaObjectType.values.firstWhere((t) => t.name == action);
                  setState(() {
                    if (_visibleTypes.contains(type)) {
                      _visibleTypes.remove(type);
                    } else {
                      _visibleTypes.add(type);
                    }
                    _positions = {};
                  });
                },
                itemBuilder: (_) => [
                  for (final t in YugaObjectType.values)
                    PopupMenuItem(
                      value: t.name, height: 32,
                      child: Row(children: [
                        Container(width: 8, height: 8,
                            decoration: BoxDecoration(
                                color: _colorForType(t), shape: BoxShape.circle)),
                        const SizedBox(width: 8),
                        Text(_labelForType(t), style: const TextStyle(fontSize: 13)),
                        const Spacer(),
                        if (_visibleTypes.contains(t))
                          Icon(Icons.check_rounded, size: 16, color: _colorForType(t)),
                      ]),
                    ),
                ],
              ),
              const SizedBox(width: 4),
            ],
          ),
          body: GestureDetector(
            onScaleStart: (details) {
              _lastScale = 1.0;
              final pos = (details.localFocalPoint - _pan) / _zoom;
              for (final node in nodes) {
                final nodePos = _positions[node.id];
                if (nodePos != null && (pos - nodePos).distance < 35) {
                  _draggingNode = nodes.indexOf(node);
                  return;
                }
              }
              _draggingNode = null;
            },
            onScaleUpdate: (details) {
              if (_draggingNode != null && _draggingNode! < nodes.length) {
                setState(() {
                  _positions[nodes[_draggingNode!].id] =
                      (details.localFocalPoint - _pan) / _zoom;
                });
              } else {
                setState(() {
                  _pan += details.focalPointDelta;
                  final scaleRatio = details.scale / _lastScale;
                  _lastScale = details.scale;
                  _zoom = (_zoom * scaleRatio).clamp(0.15, 4.0);
                });
              }
            },
            onScaleEnd: (_) {
              _lastScale = 1.0;
              _draggingNode = null;
            },
            child: Listener(
              onPointerSignal: (event) {
                if (event is PointerScrollEvent) {
                  setState(() {
                    final oldZoom = _zoom;
                    _zoom = (_zoom - event.scrollDelta.dy / 200).clamp(0.15, 4.0);
                    final factor = _zoom / oldZoom;
                    _pan = event.localPosition -
                        (event.localPosition - _pan) * factor;
                  });
                }
              },
              child: CustomPaint(
                painter: _GraphPainter(
                  nodes: nodes,
                  edges: edges,
                  positions: _positions,
                  pan: _pan,
                  zoom: _zoom,
                  hoveredNode: _hoveredNode,
                  context: context,
                ),
                size: Size.infinite,
                child: _buildNodeHitAreas(nodes),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildNodeHitAreas(List<_GraphNode> nodes) {
    return Stack(
      children: nodes.map((node) {
        final pos = _positions[node.id];
        if (pos == null) return const SizedBox.shrink();
        final screenPos = pos * _zoom + _pan;
        final hitSize = node.isFolder ? 50.0 : 40.0;
        return Positioned(
          left: screenPos.dx - hitSize / 2,
          top: screenPos.dy - hitSize / 2,
          child: GestureDetector(
            onTap: () => _navigateToNode(node.id, node),
            child: MouseRegion(
              onEnter: (_) => setState(() => _hoveredNode = node.id),
              onExit: (_) => setState(() => _hoveredNode = null),
              child: SizedBox(width: hitSize, height: hitSize),
            ),
          ),
        );
      }).toList(),
    );
  }

  Color _colorForType(YugaObjectType t) {
    switch (t) {
      case YugaObjectType.note: return AppTheme.notesColor;
      case YugaObjectType.task: return AppTheme.tasksColor;
      case YugaObjectType.appointment: return AppTheme.calendarColor;
      case YugaObjectType.dictionaryEntry:
      case YugaObjectType.dictionary: return AppTheme.dictionaryColor;
      case YugaObjectType.calendar: return AppTheme.calendarColor;
      case YugaObjectType.timer:
      case YugaObjectType.stopwatch:
      case YugaObjectType.worldClock:
      case YugaObjectType.alarmClock: return AppTheme.timeColor;
      case YugaObjectType.contact: return AppTheme.dictionaryColor;
    }
  }

  String _labelForType(YugaObjectType t) {
    switch (t) {
      case YugaObjectType.note: return 'Notes';
      case YugaObjectType.task: return 'Tasks';
      case YugaObjectType.appointment: return 'Appointments';
      case YugaObjectType.dictionaryEntry: return 'Dict. Entries';
      case YugaObjectType.timer: return 'Timers';
      case YugaObjectType.stopwatch: return 'Stopwatches';
      case YugaObjectType.worldClock: return 'World Clocks';
      case YugaObjectType.alarmClock: return 'Alarms';
      case YugaObjectType.contact: return 'Contacts';
      case YugaObjectType.dictionary: return 'Dictionaries';
      case YugaObjectType.calendar: return 'Calendars';
    }
  }
}

class _GraphNode {
  final String id;
  final YugaObjectType type;
  final String title;
  final Color color;
  final bool isFolder;
  final String? subtitle;

  const _GraphNode({
    required this.id,
    required this.type,
    required this.title,
    required this.color,
    this.isFolder = false,
    this.subtitle,
  });
}

class _GraphEdge {
  final String source;
  final String target;
  final bool isFolderEdge;

  const _GraphEdge({
    required this.source,
    required this.target,
    this.isFolderEdge = false,
  });
}

class _GraphPainter extends CustomPainter {
  final List<_GraphNode> nodes;
  final List<_GraphEdge> edges;
  final Map<String, Offset> positions;
  final Offset pan;
  final double zoom;
  final String? hoveredNode;
  final BuildContext context;

  _GraphPainter({
    required this.nodes,
    required this.edges,
    required this.positions,
    required this.pan,
    required this.zoom,
    this.hoveredNode,
    required this.context,
  });

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.translate(pan.dx, pan.dy);
    canvas.scale(zoom);

    // Draw edges
    for (final edge in edges) {
      final from = positions[edge.source];
      final to = positions[edge.target];
      if (from == null || to == null) continue;

      if (edge.isFolderEdge) {
        // Dashed line for folder edges
        _drawDashedLine(canvas, from, to,
            Paint()
              ..color = AppTheme.searchColor.withAlpha(35)
              ..strokeWidth = 0.8,
            6.0, 4.0);
      } else {
        // Solid line for user connections
        canvas.drawLine(from, to,
            Paint()
              ..color = AppTheme.searchColor.withAlpha(60)
              ..strokeWidth = 1.2);
      }
    }

    // Draw nodes
    for (final node in nodes) {
      final pos = positions[node.id];
      if (pos == null) continue;
      final isHovered = hoveredNode == node.id;

      if (node.isFolder) {
        _drawFolderNode(canvas, pos, node, isHovered);
      } else {
        _drawItemNode(canvas, pos, node, isHovered);
      }
    }

    canvas.restore();
  }

  void _drawItemNode(Canvas canvas, Offset pos, _GraphNode node, bool isHovered) {
    final radius = isHovered ? 16.0 : 12.0;

    // Shadow
    canvas.drawCircle(
        pos + const Offset(1, 2), radius,
        Paint()
          ..color = Colors.black.withAlpha(30)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.5));

    // Node circle with subtle gradient
    final baseColor = node.color;
    canvas.drawCircle(pos, radius, Paint()..color = baseColor);

    // Inner lighter circle
    canvas.drawCircle(pos, radius * 0.6,
        Paint()..color = baseColor.withAlpha(180));

    // White ring on hover
    if (isHovered) {
      canvas.drawCircle(pos, radius,
          Paint()
            ..color = Colors.white
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2.5);
    }

    // Title label - font size relative to zoom
    final fontSize = (8.0 / zoom).clamp(7.0, 18.0);
    final displayTitle = node.title.length > 18
        ? '${node.title.substring(0, 17)}...'
        : node.title;
    final tp = TextPainter(
      text: TextSpan(
          text: displayTitle,
          style: AppFonts.bodyStyle(fontSize: fontSize,
              color: AppTheme.textPri(context),
              fontWeight: FontWeight.w600)),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: 120 / zoom);
    tp.paint(canvas, Offset(pos.dx - tp.width / 2, pos.dy + radius + 4 / zoom));

    // Subtitle (folder name for items)
    if (node.subtitle != null) {
      final subFontSize = (7.0 / zoom).clamp(5.0, 14.0);
      final stp = TextPainter(
        text: TextSpan(
            text: node.subtitle,
            style: AppFonts.bodyStyle(fontSize: subFontSize,
                color: AppTheme.textHin(context))),
        textDirection: TextDirection.ltr,
      )..layout(maxWidth: 120 / zoom);
      stp.paint(canvas, Offset(pos.dx - stp.width / 2, pos.dy + radius + 16 / zoom));
    }
  }

  void _drawFolderNode(Canvas canvas, Offset pos, _GraphNode node, bool isHovered) {
    final baseW = 64.0 / zoom.clamp(0.5, 2.0);
    final baseH = 26.0 / zoom.clamp(0.5, 2.0);
    final w = isHovered ? baseW * 1.25 : baseW;
    final h = isHovered ? baseH * 1.25 : baseH;
    final r = 6.0 / zoom.clamp(0.5, 2.0);

    final rect = RRect.fromLTRBR(
      pos.dx - w / 2, pos.dy - h / 2,
      pos.dx + w / 2, pos.dy + h / 2,
      const Radius.circular(6),
    );

    // Shadow
    final shadowRect = RRect.fromLTRBR(
      pos.dx - w / 2 + 1, pos.dy - h / 2 + 2,
      pos.dx + w / 2 + 1, pos.dy + h / 2 + 2,
      const Radius.circular(6),
    );
    canvas.drawRRect(shadowRect,
        Paint()
          ..color = Colors.black.withAlpha(25)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.5));

    // Folder body
    canvas.drawRRect(rect, Paint()..color = node.color.withAlpha(180));

    // Folder tab (top left)
    final tabPath = Path()
      ..moveTo(pos.dx - w / 2, pos.dy - h / 2 + r)
      ..lineTo(pos.dx - w / 2, pos.dy - h / 2)
      ..lineTo(pos.dx - w / 2 + 18, pos.dy - h / 2)
      ..lineTo(pos.dx - w / 2 + 18, pos.dy - h / 2 + r);
    canvas.drawPath(tabPath, Paint()..color = node.color);

    // Border on hover
    if (isHovered) {
      canvas.drawRRect(rect,
          Paint()
            ..color = Colors.white
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2);
    }

    final folderFontSize = (8.0 / zoom).clamp(6.0, 16.0);
    final displayTitle = node.title.length > 12
        ? '${node.title.substring(0, 11)}...'
        : node.title;
    final tp = TextPainter(
      text: TextSpan(
          text: displayTitle,
          style: AppFonts.headingStyle(fontSize: folderFontSize,
              color: Colors.white,
              fontWeight: FontWeight.w700)),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: w - 8);
    tp.paint(canvas, Offset(pos.dx - tp.width / 2, pos.dy - tp.height / 2));

    // Subtitle below folder
    if (node.subtitle != null) {
      final stp = TextPainter(
        text: TextSpan(
            text: node.subtitle!,
            style: AppFonts.bodyStyle(fontSize: 8,
                color: node.color)),
        textDirection: TextDirection.ltr,
      )..layout(maxWidth: 120);
      stp.paint(canvas, Offset(pos.dx - stp.width / 2, pos.dy + h / 2 + 3));
    }
  }

  void _drawDashedLine(Canvas canvas, Offset from, Offset to, Paint paint,
      double dashLength, double gapLength) {
    final delta = to - from;
    final length = delta.distance;
    if (length < 1) return;
    final dir = delta / length;

    double drawn = 0;
    bool draw = true;
    while (drawn < length) {
      final segLen = draw ? dashLength : gapLength;
      final end = math.min(drawn + segLen, length);
      if (draw) {
        canvas.drawLine(from + dir * drawn, from + dir * end, paint);
      }
      drawn += segLen;
      draw = !draw;
    }
  }

  @override
  bool shouldRepaint(covariant _GraphPainter old) => true;
}
