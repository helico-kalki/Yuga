import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';

/// Spreadsheet page with rows/columns, Excel-like functions, drag-to-copy.
class TablePage extends StatefulWidget {
  const TablePage({super.key});

  @override
  State<TablePage> createState() => TablePageState();
}

class TablePageState extends State<TablePage> {
  int _rows = 5;
  int _cols = 5;
  List<List<String>> _data = [];
  List<List<String>> _displayData = [];
  int? _selectedRow;
  int? _selectedCol;

  // In-place cell editing
  int? _editingRow;
  int? _editingCol;
  final TextEditingController _editCtrl = TextEditingController();
  final FocusNode _editFocus = FocusNode();

  // Drag-to-copy state
  bool _isDragging = false;
  int? _dragStartRow;
  int? _dragStartCol;
  int? _dragCurrentRow;
  int? _dragCurrentCol;

  @override
  void initState() {
    super.initState();
    _initGrid();
    _editCtrl.addListener(() {
      if (_editingRow != null) setState(() {});
    });
  }

  @override
  void dispose() {
    _editCtrl.dispose();
    _editFocus.dispose();
    super.dispose();
  }

  void _initGrid() {
    _data = List.generate(_rows, (_) => List.filled(_cols, ''));
    _displayData = List.generate(_rows, (_) => List.filled(_cols, ''));
  }

  void addRow() {
    _addRow();
  }

  void _addRow() {
    setState(() {
      _rows++;
      _data.add(List.filled(_cols, ''));
      _displayData.add(List.filled(_cols, ''));
    });
  }

  void _addCol() {
    setState(() {
      _cols++;
      for (var row in _data) {
        row.add('');
      }
      for (var row in _displayData) {
        row.add('');
      }
    });
  }

  void _removeRow() {
    if (_rows <= 1) return;
    setState(() {
      _rows--;
      _data.removeLast();
      _displayData.removeLast();
    });
  }

  void _removeCol() {
    if (_cols <= 1) return;
    setState(() {
      _cols--;
      for (var row in _data) {
        row.removeLast();
      }
      for (var row in _displayData) {
        row.removeLast();
      }
    });
  }

  String _columnLetter(int index) {
    String result = '';
    int n = index;
    while (n >= 0) {
      result = String.fromCharCode(65 + (n % 26)) + result;
      n = n ~/ 26 - 1;
    }
    return result;
  }

  String _evaluateCell(String expr) {
    if (expr.isEmpty) return '';
    if (expr.startsWith('=')) {
      return _evaluateFormula(expr.substring(1));
    }
    return expr;
  }

  String _evaluateFormula(String formula) {
    try {
      formula = formula.trim();
      final upper = formula.toUpperCase();

      // Check each function
      if (upper.startsWith('SUM(')) return _handleSum(_extractArg(formula, 4)).toString();
      if (upper.startsWith('AVERAGE(')) return _handleAverage(_extractArg(formula, 8));
      if (upper.startsWith('COUNT(')) return _handleCount(_extractArg(formula, 6)).toString();
      if (upper.startsWith('COUNTA(')) return _handleCountA(_extractArg(formula, 7)).toString();
      if (upper.startsWith('COUNTIF(')) return _handleCountIf(_extractArg(formula, 8)).toString();
      if (upper.startsWith('MAX(')) return _handleMax(_extractArg(formula, 4)).toString();
      if (upper.startsWith('MIN(')) return _handleMin(_extractArg(formula, 4)).toString();
      if (upper.startsWith('MEDIAN(')) return _handleMedian(_extractArg(formula, 7)).toString();
      if (upper.startsWith('MODE(')) return _handleMode(_extractArg(formula, 5)).toString();
      if (upper.startsWith('STDEV(')) return _handleStdev(_extractArg(formula, 6)).toString();
      if (upper.startsWith('IF(')) return _handleIf(_extractArg(formula, 3));
      if (upper.startsWith('CONCATENATE(')) return _handleConcatenate(_extractArg(formula, 12));
      if (upper.startsWith('CONCAT(')) return _handleConcatenate(_extractArg(formula, 7));
      if (upper.startsWith('UPPER(')) return _handleUpper(_extractArg(formula, 6));
      if (upper.startsWith('LOWER(')) return _handleLower(_extractArg(formula, 6));
      if (upper.startsWith('TRIM(')) return _handleTrim(_extractArg(formula, 5));
      if (upper.startsWith('LEN(')) return _handleLen(_extractArg(formula, 4)).toString();
      if (upper.startsWith('ABS(')) return _handleAbs(_extractArg(formula, 4)).toString();
      if (upper.startsWith('ROUND(')) return _handleRound(_extractArg(formula, 6));
      if (upper.startsWith('SQRT(')) return _handleSqrt(_extractArg(formula, 5)).toString();
      if (upper.startsWith('POWER(')) return _handlePower(_extractArg(formula, 6)).toString();
      if (upper.startsWith('PI(')) return math.pi.toString();
      if (upper.startsWith('VLOOKUP(')) return _handleVlookup(_extractArg(formula, 8));
      if (upper.startsWith('HLOOKUP(')) return _handleHlookup(_extractArg(formula, 8));
      if (upper.startsWith('INDEX(')) return _handleIndex(_extractArg(formula, 6));
      if (upper.startsWith('MATCH(')) return _handleMatch(_extractArg(formula, 6));
      if (upper.startsWith('DATE(')) return _handleDate(_extractArg(formula, 5));
      if (upper.startsWith('TODAY(')) return _handleToday();
      if (upper.startsWith('NOW(')) return _handleNow();
      if (upper.startsWith('RAND(')) return _handleRand();
      if (upper.startsWith('RANDBETWEEN(')) return _handleRandBetween(_extractArg(formula, 12));

      return _evalArithmetic(_resolveCellRefs(formula)).toString();
    } catch (e) {
      return '#ERROR';
    }
  }

  String _extractArg(String formula, int prefixLen) {
    String arg = formula.substring(prefixLen).trim();
    if (arg.endsWith(')')) arg = arg.substring(0, arg.length - 1);
    return arg;
  }

  double _handleSum(String range) {
    final cells = _getRangeCells(range);
    return cells.fold<double>(0, (s, c) => s + (double.tryParse(c) ?? 0));
  }

  String _handleAverage(String range) {
    final cells = _getRangeCells(range);
    final nums = cells.map((c) => double.tryParse(c)).where((v) => v != null).toList();
    if (nums.isEmpty) return '0';
    return (nums.fold<double>(0, (a, b) => a + b!) / nums.length).toStringAsFixed(2);
  }

  int _handleCount(String range) {
    return _getRangeCells(range).where((c) => double.tryParse(c) != null).length;
  }

  int _handleCountA(String range) {
    return _getRangeCells(range).where((c) => c.isNotEmpty).length;
  }

  int _handleCountIf(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 2) return 0;
    final cells = _getRangeCells(parts[0]);
    final criteria = parts[1].replaceAll('"', '');
    return cells.where((c) {
      if (double.tryParse(criteria) != null) {
        return (double.tryParse(c) ?? 0) == double.parse(criteria);
      }
      return c == criteria;
    }).length;
  }

  double _handleMax(String range) {
    final nums = _getRangeCells(range).map((c) => double.tryParse(c) ?? double.negativeInfinity);
    return nums.reduce((a, b) => a > b ? a : b);
  }

  double _handleMin(String range) {
    final nums = _getRangeCells(range).map((c) => double.tryParse(c) ?? double.infinity);
    return nums.reduce((a, b) => a < b ? a : b);
  }

  double _handleMedian(String range) {
    final nums = _getRangeCells(range)
        .map((c) => double.tryParse(c))
        .where((v) => v != null)
        .map((v) => v!)
        .toList();
    if (nums.isEmpty) return 0;
    nums.sort();
    final mid = nums.length ~/ 2;
    return nums.length.isOdd ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  }

  double _handleMode(String range) {
    final nums = _getRangeCells(range)
        .map((c) => double.tryParse(c))
        .where((v) => v != null)
        .map((v) => v!)
        .toList();
    if (nums.isEmpty) return 0;
    final freq = <double, int>{};
    for (final n in nums) {
      freq[n] = (freq[n] ?? 0) + 1;
    }
    return freq.entries.reduce((a, b) => a.value >= b.value ? a : b).key;
  }

  double _handleStdev(String range) {
    final nums = _getRangeCells(range)
        .map((c) => double.tryParse(c))
        .where((v) => v != null)
        .map((v) => v!)
        .toList();
    if (nums.length < 2) return 0;
    final mean = nums.fold<double>(0, (a, b) => a + b) / nums.length;
    final variance =
        nums.fold<double>(0, (a, b) => a + (b - mean) * (b - mean)) /
            (nums.length - 1);
    return math.sqrt(variance);
  }

  String _handleIf(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 2) return '#ERROR';
    return _evalCondition(parts[0])
        ? (parts.length > 1 ? parts[1] : '')
        : (parts.length > 2 ? parts[2] : '');
  }

  bool _evalCondition(String condition) {
    condition = condition.trim();
    for (final op in ['>=', '<=', '!=', '=', '>', '<']) {
      if (condition.contains(op)) {
        final parts = condition.split(op);
        final left = double.tryParse(_resolveCellRefs(parts[0].trim()));
        final right = double.tryParse(_resolveCellRefs(parts[1].trim()));
        if (left != null && right != null) {
          switch (op) {
            case '>': return left > right;
            case '<': return left < right;
            case '>=': return left >= right;
            case '<=': return left <= right;
            case '=': return left == right;
            case '!=': return left != right;
          }
        }
        final sLeft = _resolveCellRefs(parts[0].trim());
        final sRight = _resolveCellRefs(parts[1].trim());
        switch (op) {
          case '=': return sLeft == sRight;
          case '!=': return sLeft != sRight;
          default: return false;
        }
      }
    }
    return false;
  }

  String _handleConcatenate(String args) {
    final parts = _splitFormulaArgs(args);
    return parts.map((p) => _resolveCellRefs(p.trim()).replaceAll('"', '')).join();
  }

  String _handleUpper(String arg) {
    return _resolveCellRefs(arg.trim()).toUpperCase().replaceAll('"', '');
  }

  String _handleLower(String arg) {
    return _resolveCellRefs(arg.trim()).toLowerCase().replaceAll('"', '');
  }

  String _handleTrim(String arg) {
    return _resolveCellRefs(arg.trim()).trim().replaceAll(RegExp(r'\s+'), ' ').replaceAll('"', '');
  }

  int _handleLen(String arg) {
    return _resolveCellRefs(arg.trim()).replaceAll('"', '').length;
  }

  double _handleAbs(String arg) {
    return (double.tryParse(_resolveCellRefs(arg.trim())) ?? 0).abs();
  }

  String _handleRound(String args) {
    final parts = _splitFormulaArgs(args);
    final val = double.tryParse(_resolveCellRefs(parts[0].trim())) ?? 0;
    final places = parts.length > 1 ? (int.tryParse(parts[1].trim()) ?? 0) : 0;
    return val.toStringAsFixed(places);
  }

  double _handleSqrt(String arg) {
    final val = double.tryParse(_resolveCellRefs(arg.trim())) ?? 0;
    return val >= 0 ? math.sqrt(val) : double.nan;
  }

  double _handlePower(String args) {
    final parts = _splitFormulaArgs(args);
    final base = double.tryParse(_resolveCellRefs(parts[0].trim())) ?? 0;
    final exp = parts.length > 1 ? (double.tryParse(_resolveCellRefs(parts[1].trim())) ?? 1) : 1;
    return math.pow(base, exp).toDouble();
  }

  /// VLOOKUP(lookup_value, table_range, col_index, [exact_match])
  String _handleVlookup(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 3) return '#ERROR';
    final lookup = _resolveCellRefs(parts[0].trim()).replaceAll('"', '');
    final range = parts[1].trim();
    final colIdx = (int.tryParse(parts[2].trim()) ?? 1) - 1; // 0-indexed
    final exact = parts.length > 3 ? parts[3].trim().toUpperCase() != 'FALSE' : true;

    final cells = _getRangeCells2D(range);
    for (final row in cells) {
      if (row.isEmpty) continue;
      final match = exact ? row[0] == lookup : row[0].toLowerCase().contains(lookup.toLowerCase());
      if (match) {
        return colIdx < row.length ? row[colIdx] : '#REF!';
      }
    }
    return '#N/A';
  }

  /// HLOOKUP(lookup_value, table_range, row_index, [exact_match])
  String _handleHlookup(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 3) return '#ERROR';
    final lookup = _resolveCellRefs(parts[0].trim()).replaceAll('"', '');
    final range = parts[1].trim();
    final rowIdx = (int.tryParse(parts[2].trim()) ?? 1) - 1;
    final exact = parts.length > 3 ? parts[3].trim().toUpperCase() != 'FALSE' : true;

    final cells = _getRangeCells2D(range);
    if (cells.isEmpty) return '#N/A';
    final headerRow = cells[0];
    for (int c = 0; c < headerRow.length; c++) {
      final match = exact ? headerRow[c] == lookup : headerRow[c].toLowerCase().contains(lookup.toLowerCase());
      if (match) {
        return rowIdx < cells.length ? (c < cells[rowIdx].length ? cells[rowIdx][c] : '#REF!') : '#REF!';
      }
    }
    return '#N/A';
  }

  /// INDEX(range, row, [col])
  String _handleIndex(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 2) return '#ERROR';
    final range = parts[0].trim();
    final row = (int.tryParse(parts[1].trim()) ?? 1) - 1;
    final col = parts.length > 2 ? (int.tryParse(parts[2].trim()) ?? 1) - 1 : 0;

    // Try 2D range first
    if (range.contains(':')) {
      final cells = _getRangeCells2D(range);
      if (row < cells.length && col < (cells.isNotEmpty ? cells[row].length : 0)) {
        return cells[row][col];
      }
      return '#REF!';
    }
    // Single cell or comma list
    final cells = _getRangeCells(range);
    final idx = row;
    return idx < cells.length ? cells[idx] : '#REF!';
  }

  /// MATCH(lookup_value, range, [match_type]) — returns 1-based index
  String _handleMatch(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 2) return '#ERROR';
    final lookup = _resolveCellRefs(parts[0].trim()).replaceAll('"', '');
    final range = parts[1].trim();
    final matchType = parts.length > 2 ? (int.tryParse(parts[2].trim()) ?? 1) : 1;

    final cells = _getRangeCells(range);
    for (int i = 0; i < cells.length; i++) {
      final cell = cells[i];
      bool match;
      final cellNum = double.tryParse(cell);
      final lookupNum = double.tryParse(lookup);
      switch (matchType) {
        case 0:
          match = cell == lookup;
          break;
        case -1:
          match = cellNum != null && lookupNum != null && cellNum >= lookupNum;
          break;
        default:
          match = cellNum != null && lookupNum != null && cellNum <= lookupNum;
          break;
      }
      if (match) return (i + 1).toString();
    }
    return '#N/A';
  }

  /// DATE(year, month, day) — returns date string
  String _handleDate(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 3) return '#ERROR';
    final y = int.tryParse(_resolveCellRefs(parts[0].trim())) ?? 2000;
    final m = int.tryParse(_resolveCellRefs(parts[1].trim())) ?? 1;
    final d = int.tryParse(_resolveCellRefs(parts[2].trim())) ?? 1;
    try {
      final dt = DateTime(y, m.clamp(1, 12), d.clamp(1, 31));
      return '${dt.year}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';
    } catch (_) {
      return '#VALUE!';
    }
  }

  /// TODAY() — returns current date
  String _handleToday() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  }

  /// NOW() — returns current date and time
  String _handleNow() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')} ${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';
  }

  /// RAND() — returns random number 0–1
  String _handleRand() {
    return math.Random().nextDouble().toStringAsFixed(6);
  }

  /// RANDBETWEEN(min, max) — returns random integer
  String _handleRandBetween(String args) {
    final parts = _splitFormulaArgs(args);
    if (parts.length < 2) return '#ERROR';
    final min = int.tryParse(_resolveCellRefs(parts[0].trim())) ?? 0;
    final max = int.tryParse(_resolveCellRefs(parts[1].trim())) ?? 1;
    if (min > max) return '#VALUE!';
    return (min + math.Random().nextInt(max - min + 1)).toString();
  }

  /// Get cells as 2D array (for VLOOKUP/HLOOKUP)
  List<List<String>> _getRangeCells2D(String range) {
    range = range.trim();
    if (!range.contains(':')) {
      final pos = _parseCellRef(range);
      return [[_data[pos['row']!][pos['col']!]]];
    }
    final parts = range.split(':');
    final start = _parseCellRef(parts[0]);
    final end = _parseCellRef(parts[1]);
    final result = <List<String>>[];
    for (int r = start['row']!; r <= end['row']! && r < _rows; r++) {
      final row = <String>[];
      for (int c = start['col']!; c <= end['col']! && c < _cols; c++) {
        row.add(_displayData.length > r && _displayData[r].length > c
            ? _displayData[r][c]
            : _data.length > r && _data[r].length > c
                ? _data[r][c]
                : '');
      }
      result.add(row);
    }
    return result;
  }

  List<String> _splitFormulaArgs(String args) {
    final result = <String>[];
    int depth = 0;
    String current = '';
    for (int i = 0; i < args.length; i++) {
      if (args[i] == '(') depth++;
      if (args[i] == ')') depth--;
      if (args[i] == ',' && depth == 0) {
        result.add(current.trim());
        current = '';
      } else {
        current += args[i];
      }
    }
    if (current.isNotEmpty) result.add(current.trim());
    return result;
  }

  List<String> _getRangeCells(String range) {
    range = range.trim();
    if (range.contains(':')) {
      final parts = range.split(':');
      final start = _parseCellRef(parts[0]);
      final end = _parseCellRef(parts[1]);
      final cells = <String>[];
      for (int r = start['row']!; r <= end['row']! && r < _rows; r++) {
        for (int c = start['col']!; c <= end['col']! && c < _cols; c++) {
          cells.add(_displayData.length > r && _displayData[r].length > c
              ? _displayData[r][c]
              : _data.length > r && _data[r].length > c
                  ? _data[r][c]
                  : '');
        }
      }
      return cells;
    }
    if (range.contains(',')) {
      return range.split(',').map((ref) {
        final pos = _parseCellRef(ref.trim());
        return _data[pos['row']!][pos['col']!];
      }).toList();
    }
    final pos = _parseCellRef(range);
    return [_data[pos['row']!][pos['col']!]];
  }

  Map<String, int> _parseCellRef(String ref) {
    ref = ref.toUpperCase().trim();
    int col = 0;
    int i = 0;
    while (i < ref.length && ref[i].codeUnitAt(0) >= 65 && ref[i].codeUnitAt(0) <= 90) {
      col = col * 26 + (ref[i].codeUnitAt(0) - 65 + 1);
      i++;
    }
    col -= 1;
    final row = int.tryParse(ref.substring(i)) ?? 1;
    return {'row': (row - 1).clamp(0, _rows - 1), 'col': col.clamp(0, _cols - 1)};
  }

  String _resolveCellRefs(String expr) {
    final regex = RegExp(r'[A-Z]+[0-9]+');
    return expr.replaceAllMapped(regex, (match) {
      try {
        final pos = _parseCellRef(match.group(0)!);
        final val = _evaluateCell(_data[pos['row']!][pos['col']!]);
        return val.isEmpty ? '0' : val;
      } catch (_) {
        return '0';
      }
    });
  }

  double _evalArithmetic(String expr) {
    expr = expr.replaceAll(' ', '');
    if (expr.isEmpty) return 0;
    final tokens = <String>[];
    String current = '';
    for (int i = 0; i < expr.length; i++) {
      if ((expr[i] == '+' || expr[i] == '-' || expr[i] == '*' || expr[i] == '/') && current.isNotEmpty) {
        tokens.add(current);
        tokens.add(expr[i]);
        current = '';
      } else {
        current += expr[i];
      }
    }
    if (current.isNotEmpty) tokens.add(current);
    if (tokens.length == 1) return double.tryParse(tokens[0]) ?? 0;
    int i = 0;
    while (i < tokens.length) {
      if (tokens[i] == '*') {
        final left = double.tryParse(tokens[i - 1]) ?? 0;
        final right = double.tryParse(tokens[i + 1]) ?? 0;
        tokens[i - 1] = (left * right).toString();
        tokens.removeAt(i);
        tokens.removeAt(i);
      } else if (tokens[i] == '/') {
        final left = double.tryParse(tokens[i - 1]) ?? 0;
        final right = double.tryParse(tokens[i + 1]) ?? 1;
        tokens[i - 1] = right != 0 ? (left / right).toString() : '0';
        tokens.removeAt(i);
        tokens.removeAt(i);
      } else {
        i++;
      }
    }
    double result = double.tryParse(tokens[0]) ?? 0;
    for (int j = 1; j < tokens.length; j += 2) {
      final val = double.tryParse(tokens[j + 1]) ?? 0;
      if (tokens[j] == '+') result += val;
      if (tokens[j] == '-') result -= val;
    }
    return result;
  }

  /// Shift cell references by (dr, dc)
  String _shiftCellRefs(String formula, int dr, int dc) {
    if (!formula.startsWith('=')) return formula;
    final regex = RegExp(r'[A-Z]+[0-9]+');
    return formula.replaceAllMapped(regex, (match) {
      final ref = match.group(0)!;
      final pos = _parseCellRef(ref);
      final newRow = pos['row']! + dr + 1;
      final newCol = pos['col']! + dc;
      return '${_columnLetter(newCol.clamp(0, 25))}${newRow.clamp(1, 999)}';
    });
  }

  void _recalculate() {
    setState(() {
      _displayData = List.generate(_rows, (r) => List.generate(_cols, (c) {
            return _evaluateCell(_data[r][c]);
          }));
    });
  }

  /// Starts editing a cell in place: the text is shown directly in the cell
  /// and in the formula bar, with no dialog.
  void _editCell(int row, int col) {
    setState(() {
      _selectedRow = row;
      _selectedCol = col;
      _editingRow = row;
      _editingCol = col;
      _editCtrl.text = _data[row][col];
      _editCtrl.selection =
          TextSelection.collapsed(offset: _editCtrl.text.length);
    });
    _editFocus.requestFocus();
  }

  /// Writes the in-place editor's text into the cell and recalculates.
  void _commitEdit() {
    if (_editingRow == null || _editingCol == null) return;
    final r = _editingRow!;
    final c = _editingCol!;
    setState(() {
      _data[r][c] = _editCtrl.text;
      _editingRow = null;
      _editingCol = null;
    });
    _recalculate();
  }

  /// Start drag-to-copy from the selected cell's drag handle
  void _onDragStart(int row, int col) {
    setState(() {
      _isDragging = true;
      _dragStartRow = row;
      _dragStartCol = col;
      _dragCurrentRow = row;
      _dragCurrentCol = col;
    });
  }

  void _onDragUpdate(int row, int col) {
    if (!_isDragging) return;
    setState(() {
      _dragCurrentRow = row;
      _dragCurrentCol = col;
    });
  }

  void _onDragEnd() {
    if (!_isDragging || _dragStartRow == null || _dragStartCol == null) return;
    final sr = _dragStartRow!;
    final sc = _dragStartCol!;
    final er = _dragCurrentRow ?? sr;
    final ec = _dragCurrentCol ?? sc;
    final sourceFormula = _data[sr][sc];

    // Determine drag direction and fill
    final drStart = er > sr ? sr + 1 : er;
    final drEnd = er > sr ? er : sr - 1;
    final dcStart = ec > sc ? sc + 1 : ec;
    final dcEnd = ec > sc ? ec : sc - 1;

    setState(() {
      for (int r = drStart; (er > sr ? r <= drEnd : r >= drEnd);
          r += (er > sr ? 1 : -1)) {
        if (r < 0 || r >= _rows) continue;
        for (int c = dcStart; (ec > sc ? c <= dcEnd : c >= dcEnd);
            c += (ec > sc ? 1 : -1)) {
          if (c < 0 || c >= _cols) continue;
          // Copy with relative references
          if (r == sr && c == sc) continue;
          _data[r][c] = _shiftCellRefs(sourceFormula, r - sr, c - sc);
        }
      }
      _isDragging = false;
      _dragStartRow = null;
      _dragStartCol = null;
      _recalculate();
    });
  }

  @override
  Widget build(BuildContext context) {
    final color = AppTheme.tableColor;
    final textColor = AppTheme.textPri(context);
    final borderColor = AppTheme.border(context);

    return Column(
      children: [
        // Formula bar (Excel-style: cell address box + formula input)
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context),
            border: Border(bottom: BorderSide(color: borderColor, width: 0.5)),
          ),
          child: Row(
            children: [
              Container(
                width: 64,
                height: 26,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppTheme.contentBg(context),
                  border: Border.all(color: borderColor, width: 0.5),
                ),
                child: Text(
                  _selectedRow != null && _selectedCol != null
                      ? '${_columnLetter(_selectedCol!)}${_selectedRow! + 1}'
                      : '',
                  style: TextStyle(
                      fontFamily: 'SpaceGrotesk',
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: textColor),
                ),
              ),
              const SizedBox(width: 6),
              Text('fx',
                  style: TextStyle(
                      fontFamily: 'SpaceGrotesk',
                      fontSize: 12,
                      fontStyle: FontStyle.italic,
                      color: AppTheme.textHin(context))),
              const SizedBox(width: 6),
              Expanded(
                child: Container(
                  height: 26,
                  alignment: Alignment.centerLeft,
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  decoration: BoxDecoration(
                    color: AppTheme.contentBg(context),
                    border: Border.all(color: borderColor, width: 0.5),
                  ),                    child: TextField(
                    controller: _editCtrl,
                    onTap: () {
                      if (_editingRow == null && _selectedRow != null) {
                        setState(() {
                          _editingRow = _selectedRow;
                          _editingCol = _selectedCol;
                        });
                      }
                    },
                    onChanged: (_) {
                      if (_editingRow == null && _selectedRow != null) {
                        setState(() {
                          _editingRow = _selectedRow;
                          _editingCol = _selectedCol;
                        });
                      }
                    },
                    onSubmitted: (_) => _commitEdit(),
                    onTapOutside: (_) => _commitEdit(),
                    style: const TextStyle(fontFamily: 'Inter', fontSize: 12),
                    decoration: const InputDecoration(
                      isDense: true,
                      border: InputBorder.none,
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        // Toolbar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context),
            border: Border(bottom: BorderSide(color: borderColor, width: 0.5)),
          ),
          child: Row(
            children: [
              Text('Spreadsheet',
                  style: GoogleFonts.spaceGrotesk(
                      fontSize: 14, fontWeight: FontWeight.w700, color: color)),
              const Spacer(),
              _controlBtn(Icons.add_rounded, _addRow, 'Add row', color),
              const SizedBox(width: 4),
              _controlBtn(Icons.remove_rounded, _removeRow, 'Remove row', color),
              const SizedBox(width: 4),
              _controlBtn(Icons.view_column_rounded, _addCol, 'Add column', color),
              const SizedBox(width: 4),
              _controlBtn(Icons.horizontal_distribute_rounded, _removeCol, 'Remove column', color),
              const SizedBox(width: 8),
              _controlBtn(Icons.refresh_rounded, _recalculate, 'Recalculate', color),
            ],
          ),
        ),
        // Grid
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SingleChildScrollView(
              child: Column(
                children: [
                  // Column headers
                  Row(
                    children: [
                      Container(
                        width: 44, height: 24,
                        color: AppTheme.menuBg(context),
                        child: const Center(
                            child: Text('#',
                                style: TextStyle(
                                    fontSize: 11,
                                    color: AppTheme.textHint))),
                      ),
                      ...List.generate(_cols, (c) {
                        return Container(
                          width: 100, height: 24,
                          decoration: BoxDecoration(
                            color: AppTheme.menuBg(context),
                            border: Border.all(
                                color: borderColor, width: 0.5),
                          ),
                          child: Center(
                            child: Text(_columnLetter(c),
                                style: TextStyle(
                                    fontFamily: 'SpaceGrotesk',
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: AppTheme.textSec(context))),
                          ),
                        );
                      }),
                    ],
                  ),
                  // Rows
                  ...List.generate(_rows, (r) {
                    return Row(
                      children: [
                        // Row header
                        Container(
                          width: 44, height: 24,
                          decoration: BoxDecoration(
                            color: AppTheme.menuBg(context),
                            border: Border.all(
                                color: borderColor, width: 0.5),
                          ),
                          child: Center(
                            child: Text('${r + 1}',
                                style: const TextStyle(
                                    fontFamily: 'SpaceGrotesk',
                                    fontSize: 11,
                                    color: AppTheme.textHint)),
                          ),
                        ),
                        // Cells
                        ...List.generate(_cols, (c) {
                          final isEditing =
                              _editingRow == r && _editingCol == c;
                          final isSelected =
                              _selectedRow == r && _selectedCol == c;
                          final isDragTarget = _isDragging &&
                              _dragStartRow != null &&
                              _dragStartCol != null &&
                              _dragCurrentRow != null &&
                              _dragCurrentCol != null &&
                              r >= (_dragStartRow! < _dragCurrentRow!
                                  ? _dragStartRow!
                                  : _dragCurrentRow!) &&
                              r <= (_dragStartRow! > _dragCurrentRow!
                                  ? _dragStartRow!
                                  : _dragCurrentRow!) &&
                              c >= (_dragStartCol! < _dragCurrentCol!
                                  ? _dragStartCol!
                                  : _dragCurrentCol!) &&
                              c <= (_dragStartCol! > _dragCurrentCol!
                                  ? _dragStartCol!
                                  : _dragCurrentCol!);

                          final display = _displayData.length > r &&
                                  _displayData[r].length > c
                              ? _displayData[r][c]
                              : '';
                          final raw = _data.length > r && _data[r].length > c
                              ? _data[r][c]
                              : '';

                          return GestureDetector(
                            onTap: () {
                              setState(() {
                                _selectedRow = r;
                                _selectedCol = c;
                                _editingRow = null;
                                _editingCol = null;
                                _editCtrl.text = _data[r][c];
                              });
                            },
                            onDoubleTap: () => _editCell(r, c),
                            child: Container(
                              width: 100, height: 24,
                              decoration: BoxDecoration(
                                color: isDragTarget
                                    ? color.withAlpha(15)
                                    : isSelected
                                        ? color.withAlpha(20)
                                        : AppTheme.contentBg(context),
                                border: Border.all(
                                  color: isDragTarget
                                      ? color.withAlpha(180)
                                      : isSelected
                                          ? color.withAlpha(100)
                                          : borderColor,
                                  width: isDragTarget ? 1.5 : 0.5,
                                ),
                              ),
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 4),
                              alignment: Alignment.centerLeft,
                              child: isEditing
                                  ? TextField(
                                      controller: _editCtrl,
                                      focusNode: _editFocus,
                                      autofocus: true,
                                      style: const TextStyle(
                                          fontFamily: 'Inter', fontSize: 12),
                                      decoration: const InputDecoration(
                                        isDense: true,
                                        border: InputBorder.none,
                                        contentPadding: EdgeInsets.zero,
                                      ),
                                      onSubmitted: (_) => _commitEdit(),
                                      onTapOutside: (_) => _commitEdit(),
                                    )
                                  : Stack(
                                children: [
                                  Text(
                                    display,
                                    style: TextStyle(
                                      fontFamily: 'Inter',
                                      fontSize: 12,
                                      color: raw.startsWith('=')
                                          ? AppTheme.equationColor
                                          : textColor,
                                    ),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  // Drag handle on selected cell
                                  if (isSelected)
                                    Positioned(
                                      right: 0,
                                      bottom: 0,
                                      child: GestureDetector(
                                        onPanStart: (_) =>
                                            _onDragStart(r, c),
                                        onPanUpdate: (details) {
                                          // Estimate target cell from pixel delta
                                          final targetCol =
                                              (c + details.delta.dx / 90)
                                                  .round()
                                                  .clamp(0, _cols - 1);
                                          final targetRow =
                                              (r + details.delta.dy / 32)
                                                  .round()
                                                  .clamp(0, _rows - 1);
                                          _onDragUpdate(
                                              targetRow, targetCol);
                                        },
                                        onPanEnd: (_) => _onDragEnd(),
                                        child: Container(
                                          width: 10, height: 10,
                                          decoration: BoxDecoration(
                                            color: color,
                                            borderRadius:
                                                const BorderRadius.only(
                                              topLeft: Radius.circular(2),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          );
                        }),
                      ],
                    );
                  }),
                ],
              ),
            ),
          ),
        ),
        // Status bar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: AppTheme.menuBg(context),
            border: Border(
                top: BorderSide(color: borderColor, width: 0.5)),
          ),
          child: Row(
            children: [
              if (_selectedRow != null && _selectedCol != null) ...[
                Text(
                  '${_columnLetter(_selectedCol!)}${_selectedRow! + 1}',
                  style: TextStyle(
                      fontFamily: 'SpaceGrotesk',
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: color),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _data[_selectedRow!][_selectedCol!],
                    style:
                        const TextStyle(fontFamily: 'Inter', fontSize: 12),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ] else ...[
                Expanded(
                  child: Text(
                    'Click cell • Double-click edit • Drag corner to copy',
                    style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 11,
                        color: AppTheme.textHin(context)),
                  ),
                ),
              ],
              Text(
                '${_rows}R × ${_cols}C',
                style: TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 11,
                    color: AppTheme.textHin(context)),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _controlBtn(
      IconData icon, VoidCallback onTap, String tooltip, Color color) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: AppTheme.surface(context),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: AppTheme.border(context), width: 0.5),
        ),
        child: Icon(icon, size: 16, color: AppTheme.textSec(context)),
      ),
    );
  }
}
