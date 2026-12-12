/** A small spreadsheet evaluator for the math-table widget. */

export type SheetValue = number | string | boolean | null;
export type SheetFormat =
  | 'auto'
  | 'number'
  | 'integer'
  | 'percent'
  | 'currencyEUR'
  | 'currencyUSD'
  | 'date'
  | 'time'
  | 'datetime'
  | 'text';

export const SHEET_FORMATS: { value: SheetFormat; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'number', label: 'Zahl' },
  { value: 'integer', label: 'Ganzzahl' },
  { value: 'percent', label: 'Prozent' },
  { value: 'currencyEUR', label: '€' },
  { value: 'currencyUSD', label: '$' },
  { value: 'date', label: 'Datum' },
  { value: 'time', label: 'Uhrzeit' },
  { value: 'datetime', label: 'Datum + Zeit' },
  { value: 'text', label: 'Text' },
];

const SHEET_FORMAT_VALUES = new Set<string>(SHEET_FORMATS.map((item) => item.value));
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

type Value = SheetValue | RangeValue | Value[];

interface RangeValue {
  range: [string, string];
}

export interface SheetCell {
  raw: string;
  value: SheetValue;
  display: string;
  error?: string;
}

export type SheetFunctionCategory =
  | 'Mathematik'
  | 'Statistik'
  | 'Text'
  | 'Logik'
  | 'Nachschlagen'
  | 'Finanzen'
  | 'Datum'
  | 'Information';

export interface SheetFunctionInfo {
  name: string;
  signature: string;
  category: SheetFunctionCategory;
  description: string;
}

/** Searchable catalog of functions the sheet engine actually implements. */
export const SHEET_FUNCTIONS: SheetFunctionInfo[] = [
  { name: 'SUM', signature: 'SUM(Zahl1; …)', category: 'Mathematik', description: 'Addiert Zahlen und Bereiche.' },
  { name: 'SUMIF', signature: 'SUMIF(Bereich; Kriterium; [Summenbereich])', category: 'Mathematik', description: 'Summiert Werte, die ein Kriterium erfüllen.' },
  { name: 'SUMIFS', signature: 'SUMIFS(Summenbereich; Bereich1; Kriterium1; …)', category: 'Mathematik', description: 'Summiert mit mehreren Kriterien.' },
  { name: 'SUMPRODUCT', signature: 'SUMPRODUCT(Bereich1; Bereich2; …)', category: 'Mathematik', description: 'Summiert die Produkte passender Werte.' },
  { name: 'SUMSQ', signature: 'SUMSQ(Zahl1; …)', category: 'Mathematik', description: 'Summiert die Quadrate der Werte.' },
  { name: 'PRODUCT', signature: 'PRODUCT(Zahl1; …)', category: 'Mathematik', description: 'Multipliziert alle Zahlen.' },
  { name: 'ABS', signature: 'ABS(Zahl)', category: 'Mathematik', description: 'Betrag einer Zahl.' },
  { name: 'SQRT', signature: 'SQRT(Zahl)', category: 'Mathematik', description: 'Quadratwurzel.' },
  { name: 'POWER', signature: 'POWER(Zahl; Exponent)', category: 'Mathematik', description: 'Potenziert eine Zahl.' },
  { name: 'MOD', signature: 'MOD(Zahl; Divisor)', category: 'Mathematik', description: 'Rest einer Division.' },
  { name: 'ROUND', signature: 'ROUND(Zahl; [Stellen])', category: 'Mathematik', description: 'Rundet kaufmännisch.' },
  { name: 'ROUNDUP', signature: 'ROUNDUP(Zahl; [Stellen])', category: 'Mathematik', description: 'Rundet immer auf.' },
  { name: 'ROUNDDOWN', signature: 'ROUNDDOWN(Zahl; [Stellen])', category: 'Mathematik', description: 'Rundet immer ab.' },
  { name: 'INT', signature: 'INT(Zahl)', category: 'Mathematik', description: 'Ganzzahliger Anteil (abgerundet).' },
  { name: 'TRUNC', signature: 'TRUNC(Zahl)', category: 'Mathematik', description: 'Schneidet Nachkommastellen ab.' },
  { name: 'SIGN', signature: 'SIGN(Zahl)', category: 'Mathematik', description: 'Vorzeichen: -1, 0 oder 1.' },
  { name: 'EXP', signature: 'EXP(Zahl)', category: 'Mathematik', description: 'e hoch Zahl.' },
  { name: 'LN', signature: 'LN(Zahl)', category: 'Mathematik', description: 'Natürlicher Logarithmus.' },
  { name: 'LOG', signature: 'LOG(Zahl; [Basis])', category: 'Mathematik', description: 'Logarithmus zu einer Basis.' },
  { name: 'LOG10', signature: 'LOG10(Zahl)', category: 'Mathematik', description: 'Zehnerlogarithmus.' },
  { name: 'CEILING', signature: 'CEILING(Zahl; [Vielfaches])', category: 'Mathematik', description: 'Rundet auf ein Vielfaches auf.' },
  { name: 'FLOOR', signature: 'FLOOR(Zahl; [Vielfaches])', category: 'Mathematik', description: 'Rundet auf ein Vielfaches ab.' },
  { name: 'MROUND', signature: 'MROUND(Zahl; Vielfaches)', category: 'Mathematik', description: 'Rundet auf das nächste Vielfache.' },
  { name: 'RAND', signature: 'RAND()', category: 'Mathematik', description: 'Zufallszahl zwischen 0 und 1.' },
  { name: 'RANDBETWEEN', signature: 'RANDBETWEEN(Min; Max)', category: 'Mathematik', description: 'Ganzzahlige Zufallszahl im Bereich.' },
  { name: 'GCD', signature: 'GCD(Zahl1; …)', category: 'Mathematik', description: 'Größter gemeinsamer Teiler.' },
  { name: 'LCM', signature: 'LCM(Zahl1; …)', category: 'Mathematik', description: 'Kleinstes gemeinsames Vielfaches.' },
  { name: 'FACT', signature: 'FACT(Zahl)', category: 'Mathematik', description: 'Fakultät.' },
  { name: 'COMBIN', signature: 'COMBIN(n; k)', category: 'Mathematik', description: 'Binomialkoeffizient.' },
  { name: 'SIN', signature: 'SIN(Winkel)', category: 'Mathematik', description: 'Sinus im Bogenmaß.' },
  { name: 'COS', signature: 'COS(Winkel)', category: 'Mathematik', description: 'Kosinus im Bogenmaß.' },
  { name: 'TAN', signature: 'TAN(Winkel)', category: 'Mathematik', description: 'Tangens im Bogenmaß.' },
  { name: 'ASIN', signature: 'ASIN(Zahl)', category: 'Mathematik', description: 'Arkussinus im Bogenmaß.' },
  { name: 'ACOS', signature: 'ACOS(Zahl)', category: 'Mathematik', description: 'Arkuskosinus im Bogenmaß.' },
  { name: 'ATAN', signature: 'ATAN(Zahl)', category: 'Mathematik', description: 'Arkustangens im Bogenmaß.' },
  { name: 'DEGREES', signature: 'DEGREES(Bogenmaß)', category: 'Mathematik', description: 'Rechnet Bogenmaß in Grad um.' },
  { name: 'RADIANS', signature: 'RADIANS(Grad)', category: 'Mathematik', description: 'Rechnet Grad in Bogenmaß um.' },
  { name: 'PI', signature: 'PI()', category: 'Mathematik', description: 'Kreiszahl π.' },
  { name: 'AVERAGE', signature: 'AVERAGE(Zahl1; …)', category: 'Statistik', description: 'Arithmetisches Mittel.' },
  { name: 'AVERAGEIF', signature: 'AVERAGEIF(Bereich; Kriterium; [Mittelbereich])', category: 'Statistik', description: 'Mittelwert gefilterter Werte.' },
  { name: 'COUNT', signature: 'COUNT(Wert1; …)', category: 'Statistik', description: 'Zählt Zahlen.' },
  { name: 'COUNTA', signature: 'COUNTA(Wert1; …)', category: 'Statistik', description: 'Zählt nicht leere Werte.' },
  { name: 'COUNTBLANK', signature: 'COUNTBLANK(Bereich)', category: 'Statistik', description: 'Zählt leere Zellen.' },
  { name: 'COUNTIF', signature: 'COUNTIF(Bereich; Kriterium)', category: 'Statistik', description: 'Zählt passende Werte.' },
  { name: 'COUNTIFS', signature: 'COUNTIFS(Bereich1; Kriterium1; …)', category: 'Statistik', description: 'Zählt mit mehreren Kriterien.' },
  { name: 'MIN', signature: 'MIN(Zahl1; …)', category: 'Statistik', description: 'Kleinster Wert.' },
  { name: 'MAX', signature: 'MAX(Zahl1; …)', category: 'Statistik', description: 'Größter Wert.' },
  { name: 'MEDIAN', signature: 'MEDIAN(Zahl1; …)', category: 'Statistik', description: 'Median der Werte.' },
  { name: 'MODE', signature: 'MODE(Wert1; …)', category: 'Statistik', description: 'Häufigster Wert.' },
  { name: 'STDEV', signature: 'STDEV(Wert1; …)', category: 'Statistik', description: 'Standardabweichung der Stichprobe.' },
  { name: 'STDEVP', signature: 'STDEVP(Wert1; …)', category: 'Statistik', description: 'Standardabweichung der Grundgesamtheit.' },
  { name: 'VAR', signature: 'VAR(Wert1; …)', category: 'Statistik', description: 'Varianz der Stichprobe.' },
  { name: 'VARP', signature: 'VARP(Wert1; …)', category: 'Statistik', description: 'Varianz der Grundgesamtheit.' },
  { name: 'LARGE', signature: 'LARGE(Bereich; k)', category: 'Statistik', description: 'k-größter Wert.' },
  { name: 'SMALL', signature: 'SMALL(Bereich; k)', category: 'Statistik', description: 'k-kleinster Wert.' },
  { name: 'RANK', signature: 'RANK(Zahl; Bereich; [Reihenfolge])', category: 'Statistik', description: 'Rang einer Zahl im Bereich.' },
  { name: 'PERCENTILE', signature: 'PERCENTILE(Bereich; Perzentil)', category: 'Statistik', description: 'Perzentil der Werte.' },
  { name: 'QUARTILE', signature: 'QUARTILE(Bereich; Quartil)', category: 'Statistik', description: 'Quartil der Werte (0–4).' },
  { name: 'CONCAT', signature: 'CONCAT(Wert1; …)', category: 'Text', description: 'Verkettet Werte und Bereiche.' },
  { name: 'CONCATENATE', signature: 'CONCATENATE(Text1; …)', category: 'Text', description: 'Verkettet Texte.' },
  { name: 'TEXTJOIN', signature: 'TEXTJOIN(Trennzeichen; Leere ignorieren; …)', category: 'Text', description: 'Verkettet mit Trennzeichen.' },
  { name: 'LEN', signature: 'LEN(Text)', category: 'Text', description: 'Textlänge.' },
  { name: 'LEFT', signature: 'LEFT(Text; [Anzahl])', category: 'Text', description: 'Linke Zeichen.' },
  { name: 'RIGHT', signature: 'RIGHT(Text; [Anzahl])', category: 'Text', description: 'Rechte Zeichen.' },
  { name: 'MID', signature: 'MID(Text; Start; Anzahl)', category: 'Text', description: 'Zeichen aus der Mitte.' },
  { name: 'UPPER', signature: 'UPPER(Text)', category: 'Text', description: 'Großbuchstaben.' },
  { name: 'LOWER', signature: 'LOWER(Text)', category: 'Text', description: 'Kleinbuchstaben.' },
  { name: 'PROPER', signature: 'PROPER(Text)', category: 'Text', description: 'Wortanfänge groß schreiben.' },
  { name: 'TRIM', signature: 'TRIM(Text)', category: 'Text', description: 'Leerzeichen am Rand entfernen.' },
  { name: 'SUBSTITUTE', signature: 'SUBSTITUTE(Text; Alt; Neu; [Vorkommen])', category: 'Text', description: 'Textteile ersetzen.' },
  { name: 'REPLACE', signature: 'REPLACE(Text; Start; Länge; Neu)', category: 'Text', description: 'Zeichenbereich ersetzen.' },
  { name: 'FIND', signature: 'FIND(Suchen; Text; [Start])', category: 'Text', description: 'Position, Groß-/Kleinschreibung beachten.' },
  { name: 'SEARCH', signature: 'SEARCH(Suchen; Text; [Start])', category: 'Text', description: 'Position, ohne Groß-/Kleinschreibung.' },
  { name: 'REPT', signature: 'REPT(Text; Anzahl)', category: 'Text', description: 'Text mehrfach wiederholen.' },
  { name: 'EXACT', signature: 'EXACT(Text1; Text2)', category: 'Text', description: 'Exakter Textvergleich.' },
  { name: 'VALUE', signature: 'VALUE(Text)', category: 'Text', description: 'Text in eine Zahl umwandeln.' },
  { name: 'CHAR', signature: 'CHAR(Code)', category: 'Text', description: 'Zeichen aus einem Zeichencode.' },
  { name: 'CODE', signature: 'CODE(Text)', category: 'Text', description: 'Zeichencode des ersten Zeichens.' },
  { name: 'T', signature: 'T(Wert)', category: 'Text', description: 'Gibt Text zurück, sonst leer.' },
  { name: 'IF', signature: 'IF(Bedingung; Dann; [Sonst])', category: 'Logik', description: 'Bedingte Auswahl.' },
  { name: 'IFERROR', signature: 'IFERROR(Wert; Ersatz)', category: 'Logik', description: 'Ersatzwert bei jedem Fehler.' },
  { name: 'IFNA', signature: 'IFNA(Wert; Ersatz)', category: 'Logik', description: 'Ersatzwert nur bei #N/A.' },
  { name: 'IFS', signature: 'IFS(Bedingung1; Wert1; …)', category: 'Logik', description: 'Mehrere Bedingungen der Reihe nach.' },
  { name: 'AND', signature: 'AND(Bedingung1; …)', category: 'Logik', description: 'Wahr, wenn alle Bedingungen wahr sind.' },
  { name: 'OR', signature: 'OR(Bedingung1; …)', category: 'Logik', description: 'Wahr, wenn eine Bedingung wahr ist.' },
  { name: 'NOT', signature: 'NOT(Bedingung)', category: 'Logik', description: 'Negiert eine Bedingung.' },
  { name: 'XOR', signature: 'XOR(Bedingung1; …)', category: 'Logik', description: 'Wahr bei ungerader Anzahl wahrer Bedingungen.' },
  { name: 'SWITCH', signature: 'SWITCH(Ausdruck; Fall1; Wert1; …; [Standard])', category: 'Logik', description: 'Vergleicht einen Ausdruck mit Fällen.' },
  { name: 'VLOOKUP', signature: 'VLOOKUP(Suchwert; Bereich; Spalte; [Näherung])', category: 'Nachschlagen', description: 'Sucht vertikal in der ersten Spalte.' },
  { name: 'HLOOKUP', signature: 'HLOOKUP(Suchwert; Bereich; Zeile; [Näherung])', category: 'Nachschlagen', description: 'Sucht horizontal in der ersten Zeile.' },
  { name: 'INDEX', signature: 'INDEX(Bereich; Zeile; [Spalte])', category: 'Nachschlagen', description: 'Wert an einer Position im Bereich.' },
  { name: 'MATCH', signature: 'MATCH(Suchwert; Bereich; [Typ])', category: 'Nachschlagen', description: 'Position eines Werts im Bereich.' },
  { name: 'CHOOSE', signature: 'CHOOSE(Index; Wert1; …)', category: 'Nachschlagen', description: 'Wählt einen Wert nach Index.' },
  { name: 'PMT', signature: 'PMT(Zins; Perioden; Barwert; [Endwert]; [Typ])', category: 'Finanzen', description: 'Regelmäßige Zahlung eines Darlehens.' },
  { name: 'FV', signature: 'FV(Zins; Perioden; Zahlung; [Barwert]; [Typ])', category: 'Finanzen', description: 'Endwert einer Investition.' },
  { name: 'PV', signature: 'PV(Zins; Perioden; Zahlung; [Endwert]; [Typ])', category: 'Finanzen', description: 'Barwert einer Investition.' },
  { name: 'QUOTIENT', signature: 'QUOTIENT(Zähler; Nenner)', category: 'Mathematik', description: 'Ganzzahliger Anteil einer Division.' },
  { name: 'EVEN', signature: 'EVEN(Zahl)', category: 'Mathematik', description: 'Rundet auf die nächste gerade Zahl.' },
  { name: 'ODD', signature: 'ODD(Zahl)', category: 'Mathematik', description: 'Rundet auf die nächste ungerade Zahl.' },
  { name: 'GEOMEAN', signature: 'GEOMEAN(Zahl1; …)', category: 'Statistik', description: 'Geometrisches Mittel.' },
  { name: 'HARMEAN', signature: 'HARMEAN(Zahl1; …)', category: 'Statistik', description: 'Harmonisches Mittel.' },
  { name: 'DEVSQ', signature: 'DEVSQ(Zahl1; …)', category: 'Statistik', description: 'Summe der quadrierten Abweichungen.' },
  { name: 'AVEDEV', signature: 'AVEDEV(Zahl1; …)', category: 'Statistik', description: 'Mittlere absolute Abweichung.' },
  { name: 'CORREL', signature: 'CORREL(Bereich1; Bereich2)', category: 'Statistik', description: 'Korrelationskoeffizient zweier Reihen.' },
  { name: 'SLOPE', signature: 'SLOPE(Y-Werte; X-Werte)', category: 'Statistik', description: 'Steigung einer linearen Regression.' },
  { name: 'INTERCEPT', signature: 'INTERCEPT(Y-Werte; X-Werte)', category: 'Statistik', description: 'Achsenabschnitt einer Regression.' },
  { name: 'FORECAST', signature: 'FORECAST(X; Y-Werte; X-Werte)', category: 'Statistik', description: 'Prognostizierter Wert einer Regression.' },
  { name: 'RSQ', signature: 'RSQ(Y-Werte; X-Werte)', category: 'Statistik', description: 'Bestimmtheitsmaß einer Regression.' },
  { name: 'CLEAN', signature: 'CLEAN(Text)', category: 'Text', description: 'Entfernt Steuerzeichen.' },
  { name: 'UNICHAR', signature: 'UNICHAR(Code)', category: 'Text', description: 'Unicode-Zeichen aus einem Codepunkt.' },
  { name: 'UNICODE', signature: 'UNICODE(Text)', category: 'Text', description: 'Unicode-Codepunkt des ersten Zeichens.' },
  { name: 'TEXTBEFORE', signature: 'TEXTBEFORE(Text; Trennzeichen; [Vorkommen])', category: 'Text', description: 'Text vor einem Trennzeichen.' },
  { name: 'TEXTAFTER', signature: 'TEXTAFTER(Text; Trennzeichen; [Vorkommen])', category: 'Text', description: 'Text nach einem Trennzeichen.' },
  { name: 'NUMBERVALUE', signature: 'NUMBERVALUE(Text; [Dezimaltrennzeichen]; [Gruppentrennzeichen])', category: 'Text', description: 'Wandelt lokalisierten Text in eine Zahl um.' },
  { name: 'FIXED', signature: 'FIXED(Zahl; [Stellen]; [Ohne Tausenderpunkte])', category: 'Text', description: 'Formatiert eine Zahl mit festen Nachkommastellen.' },
  { name: 'ISBLANK', signature: 'ISBLANK(Wert)', category: 'Information', description: 'Prüft auf eine leere Zelle.' },
  { name: 'ISNUMBER', signature: 'ISNUMBER(Wert)', category: 'Information', description: 'Prüft auf eine Zahl.' },
  { name: 'ISTEXT', signature: 'ISTEXT(Wert)', category: 'Information', description: 'Prüft auf Text.' },
  { name: 'ISLOGICAL', signature: 'ISLOGICAL(Wert)', category: 'Information', description: 'Prüft auf WAHR/FALSCH.' },
  { name: 'ISEVEN', signature: 'ISEVEN(Zahl)', category: 'Information', description: 'Prüft auf eine gerade Zahl.' },
  { name: 'ISODD', signature: 'ISODD(Zahl)', category: 'Information', description: 'Prüft auf eine ungerade Zahl.' },
  { name: 'NA', signature: 'NA()', category: 'Information', description: 'Erzeugt den Fehler #N/A.' },
  { name: 'XLOOKUP', signature: 'XLOOKUP(Suchwert; Suchbereich; Rückgabe; [Nicht gefunden])', category: 'Nachschlagen', description: 'Sucht flexibel in einem Bereich.' },
  { name: 'XMATCH', signature: 'XMATCH(Suchwert; Bereich; [Modus])', category: 'Nachschlagen', description: 'Position eines Werts, flexibel.' },
  { name: 'LOOKUP', signature: 'LOOKUP(Suchwert; Suchvektor; [Ergebnisvektor])', category: 'Nachschlagen', description: 'Sucht den letzten passenden Wert.' },
  { name: 'COLUMNS', signature: 'COLUMNS(Bereich)', category: 'Nachschlagen', description: 'Anzahl der Spalten.' },
  { name: 'ROWS', signature: 'ROWS(Bereich)', category: 'Nachschlagen', description: 'Anzahl der Zeilen.' },
  { name: 'ADDRESS', signature: 'ADDRESS(Zeile; Spalte; [Bezug])', category: 'Nachschlagen', description: 'Adresse als Text, z. B. $A$1.' },
  { name: 'TODAY', signature: 'TODAY()', category: 'Datum', description: 'Aktuelles Datum als Zahl.' },
  { name: 'NOW', signature: 'NOW()', category: 'Datum', description: 'Aktuelles Datum und Uhrzeit.' },
  { name: 'DATE', signature: 'DATE(Jahr; Monat; Tag)', category: 'Datum', description: 'Erzeugt eine Datumszahl.' },
  { name: 'YEAR', signature: 'YEAR(Datum)', category: 'Datum', description: 'Jahr einer Datumszahl.' },
  { name: 'MONTH', signature: 'MONTH(Datum)', category: 'Datum', description: 'Monat einer Datumszahl.' },
  { name: 'DAY', signature: 'DAY(Datum)', category: 'Datum', description: 'Tag einer Datumszahl.' },
  { name: 'WEEKDAY', signature: 'WEEKDAY(Datum; [Typ])', category: 'Datum', description: 'Wochentag einer Datumszahl.' },
  { name: 'DAYS', signature: 'DAYS(Enddatum; Startdatum)', category: 'Datum', description: 'Anzahl Tage zwischen zwei Daten.' },
  { name: 'EDATE', signature: 'EDATE(Startdatum; Monate)', category: 'Datum', description: 'Datum um Monate verschoben.' },
  { name: 'EOMONTH', signature: 'EOMONTH(Startdatum; Monate)', category: 'Datum', description: 'Letzter Tag eines Monats.' },
  { name: 'NPER', signature: 'NPER(Zins; Zahlung; Barwert; [Endwert]; [Typ])', category: 'Finanzen', description: 'Anzahl der Zahlungsperioden.' },
  { name: 'NPV', signature: 'NPV(Zins; Zahlung1; …)', category: 'Finanzen', description: 'Kapitalwert einer Zahlungsreihe.' },
  { name: 'SLN', signature: 'SLN(Anschaffung; Restwert; Nutzungsdauer)', category: 'Finanzen', description: 'Lineare Abschreibung pro Periode.' },
  { name: 'SYD', signature: 'SYD(Anschaffung; Restwert; Dauer; Periode)', category: 'Finanzen', description: 'Abschreibung nach Sum-of-Years.' },
];

class SheetError extends Error {
  constructor(
    message: string,
    readonly code = '#FEHLER!',
  ) {
    super(message);
  }
}

const numberFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 10 });

const columnIndex = (letters: string) =>
  letters
    .toUpperCase()
    .split('')
    .reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1;

const parseRef = (ref: string) => {
  const match = /^([A-Za-z]{1,3})([1-9][0-9]{0,3})$/.exec(ref);
  if (!match) return null;
  return { col: columnIndex(match[1]), row: Number(match[2]) - 1 };
};

export const sheetColumnName = (index: number) => {
  let value = Math.max(0, Math.floor(index)) + 1;
  let name = '';
  while (value > 0) {
    const digit = (value - 1) % 26;
    name = String.fromCharCode(65 + digit) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
};

const CELL_REF = /(\$?)([A-Za-z]{1,3})(\$?)([1-9][0-9]{0,3})(?![A-Za-z0-9_(])/g;

/** Move relative cell references when a formula is copied or filled. */
export function shiftSheetFormula(raw: string, rowDelta: number, colDelta: number) {
  if (!raw.trim().startsWith('=')) return raw;
  return raw.replace(CELL_REF, (match, colAbs: string, letters: string, rowAbs: string, row: string) => {
    const col = columnIndex(letters) + (colAbs ? 0 : colDelta);
    const nextRow = Number(row) + (rowAbs ? 0 : rowDelta);
    if (col < 0 || nextRow < 1) return '#BEZUG!';
    return `${colAbs}${sheetColumnName(col)}${rowAbs}${nextRow}`;
  });
}

const isRange = (value: Value): value is RangeValue =>
  !!value && typeof value === 'object' && 'range' in value;

const textOf = (value: Value): string => {
  if (value === null) return '';
  if (Array.isArray(value)) throw new SheetError('Bereich nicht erlaubt', '#WERT!');
  if (isRange(value)) throw new SheetError('Bereich nicht erlaubt', '#WERT!');
  if (typeof value === 'boolean') return value ? 'WAHR' : 'FALSCH';
  return String(value);
};

const numberOf = (value: Value): number => {
  if (value === null || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new SheetError('Ungültige Zahl', '#ZAHL!');
    return value;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (Array.isArray(value) || isRange(value)) {
    throw new SheetError('Bereich nicht erlaubt', '#WERT!');
  }
  const number = Number(String(value).replace(',', '.').trim());
  if (!Number.isFinite(number)) throw new SheetError('Text statt Zahl', '#WERT!');
  return number;
};

const boolOf = (value: Value): boolean => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const text = textOf(value).trim().toLowerCase();
  if (text === 'wahr' || text === 'true') return true;
  if (!text || text === 'falsch' || text === 'false') return false;
  return true;
};

const displayValue = (value: SheetValue) => {
  if (value === null) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? numberFormat.format(value) : '#ZAHL!';
  }
  if (typeof value === 'boolean') return value ? 'WAHR' : 'FALSCH';
  return value;
};

const pad2 = (value: number) => String(value).padStart(2, '0');

/** Format a resolved cell value for display without changing the stored value. */
export function formatSheetValue(value: SheetValue, format: SheetFormat = 'auto') {
  if (typeof value !== 'number' || !Number.isFinite(value) || format === 'auto') {
    return displayValue(value);
  }
  if (format === 'text') return String(value);
  if (format === 'integer') {
    return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(value);
  }
  if (format === 'number') {
    return new Intl.NumberFormat('de-DE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }
  if (format === 'percent') {
    return new Intl.NumberFormat('de-DE', {
      style: 'percent',
      maximumFractionDigits: 2,
    }).format(value);
  }
  if (format === 'currencyEUR' || format === 'currencyUSD') {
    return new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: format === 'currencyEUR' ? 'EUR' : 'USD',
    }).format(value);
  }
  const day = Math.floor(value);
  const seconds = Math.round((value - day) * 86_400);
  const date = new Date(EXCEL_EPOCH + day * 86_400_000);
  const datePart = `${pad2(date.getUTCDate())}.${pad2(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
  const timePart = `${pad2(Math.floor(seconds / 3600) % 24)}:${pad2(
    Math.floor(seconds / 60) % 60,
  )}`;
  if (format === 'date') return datePart;
  if (format === 'time') return timePart;
  return `${datePart} ${timePart}`;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'str'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' | 'rparen' | 'comma' | 'colon' };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === '"') {
      let value = '';
      index += 1;
      while (index < source.length) {
        if (source[index] === '"') {
          if (source[index + 1] === '"') {
            value += '"';
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        value += source[index];
        index += 1;
      }
      tokens.push({ type: 'str', value });
      continue;
    }
    if (/[0-9.]/.test(char)) {
      const start = index;
      let dot = false;
      while (index < source.length && /[0-9.]/.test(source[index])) {
        if (source[index] === '.') {
          if (dot) throw new SheetError('Ungültige Zahl', '#ZAHL!');
          dot = true;
        }
        index += 1;
      }
      if (/[eE]/.test(source[index] ?? '')) {
        index += 1;
        if (/[+-]/.test(source[index] ?? '')) index += 1;
        while (/[0-9]/.test(source[index] ?? '')) index += 1;
      }
      const value = Number(source.slice(start, index));
      if (!Number.isFinite(value)) throw new SheetError('Ungültige Zahl', '#ZAHL!');
      tokens.push({ type: 'num', value });
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const start = index;
      while (/[A-Za-z0-9_]/.test(source[index] ?? '')) index += 1;
      tokens.push({ type: 'ident', value: source.slice(start, index) });
      continue;
    }
    if (char === '(') {
      tokens.push({ type: 'lparen' });
      index += 1;
      continue;
    }
    if (char === ')') {
      tokens.push({ type: 'rparen' });
      index += 1;
      continue;
    }
    if (char === ',' || char === ';') {
      tokens.push({ type: 'comma' });
      index += 1;
      continue;
    }
    if (char === ':') {
      tokens.push({ type: 'colon' });
      index += 1;
      continue;
    }
    const two = source.slice(index, index + 2);
    if (['<=', '>=', '<>'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      index += 2;
      continue;
    }
    if ('+-*/^%&=<>'.includes(char)) {
      tokens.push({ type: 'op', value: char });
      index += 1;
      continue;
    }
    throw new SheetError(`Unbekanntes Zeichen „${char}“`);
  }
  return tokens;
}

class FormulaParser {
  private index = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly engine: SheetEngine,
  ) {}

  parse(): Value {
    const value = this.comparison();
    if (this.index < this.tokens.length) throw new SheetError('Formel unvollständig');
    return value;
  }

  private peek(offset = 0) {
    return this.tokens[this.index + offset];
  }

  private eat(type: Token['type']) {
    const token = this.peek();
    if (!token || token.type !== type) throw new SheetError('Unerwartetes Zeichen');
    this.index += 1;
    return token;
  }

  /** After a failed argument, move to its top-level comma or closing paren. */
  private skipToArgumentEnd() {
    let depth = 0;
    while (this.index < this.tokens.length) {
      const token = this.peek();
      if (!token) return;
      if (token.type === 'lparen') depth += 1;
      else if (token.type === 'rparen') {
        if (depth === 0) return;
        depth -= 1;
      } else if (token.type === 'comma' && depth === 0) return;
      this.index += 1;
    }
  }

  /** Skip unevaluated fallback arguments up to the closing parenthesis. */
  private skipToClose() {
    let depth = 0;
    while (this.index < this.tokens.length) {
      const token = this.peek();
      if (!token) return;
      if (token.type === 'lparen') depth += 1;
      else if (token.type === 'rparen') {
        if (depth === 0) return;
        depth -= 1;
      }
      this.index += 1;
    }
  }

  private comparison(): Value {
    let left = this.concat();
    for (;;) {
      const token = this.peek();
      if (token?.type !== 'op' || !['=', '<>', '<', '<=', '>', '>='].includes(token.value)) {
        return left;
      }
      this.index += 1;
      const right = this.concat();
      const a = textOf(left).toLowerCase();
      const b = textOf(right).toLowerCase();
      const na = Number(a);
      const nb = Number(b);
      const compare = Number.isFinite(na) && Number.isFinite(nb) ? na - nb : a.localeCompare(b);
      left =
        token.value === '='
          ? compare === 0
          : token.value === '<>'
            ? compare !== 0
            : token.value === '<'
              ? compare < 0
              : token.value === '<='
                ? compare <= 0
                : token.value === '>'
                  ? compare > 0
                  : compare >= 0;
    }
  }

  private concat(): Value {
    let value = this.additive();
    while (this.peek()?.type === 'op' && (this.peek() as { value: string }).value === '&') {
      this.index += 1;
      value = textOf(value) + textOf(this.additive());
    }
    return value;
  }

  private additive(): Value {
    let value = this.multiplicative();
    for (;;) {
      const token = this.peek();
      if (token?.type !== 'op' || !['+', '-'].includes(token.value)) return value;
      this.index += 1;
      const right = this.multiplicative();
      value = token.value === '+' ? numberOf(value) + numberOf(right) : numberOf(value) - numberOf(right);
    }
  }

  private multiplicative(): Value {
    let value = this.power();
    for (;;) {
      const token = this.peek();
      if (token?.type !== 'op' || !['*', '/'].includes(token.value)) return value;
      this.index += 1;
      const right = this.power();
      if (token.value === '*') value = numberOf(value) * numberOf(right);
      else {
        const divisor = numberOf(right);
        if (divisor === 0) throw new SheetError('Division durch 0', '#DIV/0!');
        value = numberOf(value) / divisor;
      }
    }
  }

  private power(): Value {
    let value = this.unary();
    if (this.peek()?.type === 'op' && (this.peek() as { value: string }).value === '^') {
      this.index += 1;
      value = numberOf(value) ** numberOf(this.unary());
    }
    return value;
  }

  private unary(): Value {
    const token = this.peek();
    if (token?.type === 'op' && (token.value === '+' || token.value === '-')) {
      this.index += 1;
      const value = numberOf(this.unary());
      return token.value === '-' ? -value : value;
    }
    let value = this.primary();
    while (this.peek()?.type === 'op' && (this.peek() as { value: string }).value === '%') {
      this.index += 1;
      value = numberOf(value) / 100;
    }
    return value;
  }

  private primary(): Value {
    const token = this.peek();
    if (!token) throw new SheetError('Ausdruck fehlt');
    if (token.type === 'num' || token.type === 'str') {
      this.index += 1;
      return token.value;
    }
    if (token.type === 'lparen') {
      this.index += 1;
      const value = this.comparison();
      this.eat('rparen');
      return value;
    }
    if (token.type === 'ident') {
      this.index += 1;
      const name = token.value;
      if (this.peek()?.type === 'lparen') {
        this.index += 1;
        const upperName = name.toUpperCase();
        /* IFERROR/IFNA need lazy evaluation: the fallback must not run when
           the first argument succeeds, and must still parse if it fails. */
        if (upperName === 'IFERROR' || upperName === 'IFNA') {
          let first: Value | undefined;
          let failure: unknown = null;
          try {
            first = this.comparison();
          } catch (error) {
            failure = error;
            this.skipToArgumentEnd();
          }
          if (!failure) {
            if (this.peek()?.type !== 'comma') {
              throw new SheetError(`${upperName} benötigt 2 Argumente`, '#WERT!');
            }
            this.index += 1;
            this.skipToClose();
            this.eat('rparen');
            return first ?? null;
          }
          if (this.peek()?.type !== 'comma') {
            throw new SheetError(`${upperName} benötigt 2 Argumente`, '#WERT!');
          }
          this.index += 1;
          const fallback = this.comparison();
          this.eat('rparen');
          if (
            upperName === 'IFNA' &&
            !(failure instanceof SheetError && failure.code === '#N/A')
          ) {
            throw failure;
          }
          return fallback;
        }
        const args: Value[] = [];
        if (this.peek()?.type !== 'rparen') {
          for (;;) {
            args.push(this.comparison());
            if (this.peek()?.type !== 'comma') break;
            this.index += 1;
          }
        }
        this.eat('rparen');
        return this.engine.function(name, args);
      }
      if (parseRef(name)) {
        if (this.peek()?.type === 'colon') {
          this.index += 1;
          const end = this.eat('ident');
          if (end.type !== 'ident' || !parseRef(end.value)) {
            throw new SheetError('Ungültiger Bereich', '#BEZUG!');
          }
          return { range: [name, end.value] };
        }
        return this.engine.reference(name);
      }
      const upper = name.toUpperCase();
      if (upper === 'WAHR' || upper === 'TRUE') return true;
      if (upper === 'FALSCH' || upper === 'FALSE') return false;
      if (upper === 'PI') return Math.PI;
      throw new SheetError(`Unbekannter Name „${name}“`, '#NAME?');
    }
    throw new SheetError('Unerwartetes Zeichen');
  }
}

export class SheetEngine {
  private readonly cache = new Map<string, SheetValue>();
  private readonly visiting = new Set<string>();

  constructor(private readonly cells: string[][]) {}

  reference(ref: string): SheetValue {
    const parsed = parseRef(ref);
    if (!parsed) throw new SheetError('Ungültige Zelladresse', '#BEZUG!');
    return this.cell(parsed.row, parsed.col);
  }

  cell(row: number, col: number): SheetValue {
    const key = `${row}:${col}`;
    if (this.cache.has(key)) return this.cache.get(key) ?? null;
    if (this.visiting.has(key)) throw new SheetError('Zirkelbezug', '#ZIRKEL!');
    const raw = this.cells[row]?.[col] ?? '';
    if (!raw.trim()) {
      this.cache.set(key, null);
      return null;
    }
    let value: SheetValue;
    if (raw.trim().startsWith('=')) {
      this.visiting.add(key);
      try {
        const parsed = new FormulaParser(tokenize(raw.trim().slice(1)), this).parse();
        if (Array.isArray(parsed) || isRange(parsed)) {
          throw new SheetError('Bereich nicht erlaubt', '#WERT!');
        }
        value = parsed;
      } finally {
        this.visiting.delete(key);
      }
    } else {
      const number = Number(raw.replace(',', '.').trim());
      value = Number.isFinite(number) ? number : raw;
    }
    this.cache.set(key, value);
    return value;
  }

  evaluate(row: number, col: number, format: SheetFormat = 'auto'): SheetCell {
    const raw = this.cells[row]?.[col] ?? '';
    try {
      const value = this.cell(row, col);
      return { raw, value, display: formatSheetValue(value, format) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const code = error instanceof SheetError ? error.code : '#FEHLER!';
      return { raw, value: null, display: code, error: message };
    }
  }

  function(name: string, args: Value[]): Value {
    const flat = (values: Value[] = args): Value[] =>
      values.flatMap((value) => {
        if (Array.isArray(value)) return flat(value);
        if (isRange(value)) {
          const [from, to] = value.range;
          const a = parseRef(from);
          const b = parseRef(to);
          if (!a || !b) throw new SheetError('Ungültiger Bereich', '#BEZUG!');
          const result: Value[] = [];
          for (let row = Math.min(a.row, b.row); row <= Math.max(a.row, b.row); row += 1) {
            for (let col = Math.min(a.col, b.col); col <= Math.max(a.col, b.col); col += 1) {
              result.push(this.cell(row, col));
            }
          }
          return result;
        }
        return [value];
      });
    const values = flat();
    const numbers = values.filter((value): value is number => typeof value === 'number');
    const numeric = (index: number, fallback = 0) => {
      const value = args[index];
      if (value === undefined) return fallback;
      return numberOf(value);
    };
    const aggregate = (items: number[], fallback: number, operation: (list: number[]) => number) =>
      items.length ? operation(items) : fallback;
    const matrixOf = (value: Value | undefined): Value[][] => {
      if (value === undefined || value === null) return [[null]];
      if (isRange(value)) {
        const from = parseRef(value.range[0]);
        const to = parseRef(value.range[1]);
        if (!from || !to) throw new SheetError('Ungültiger Bereich', '#BEZUG!');
        return Array.from(
          { length: Math.abs(to.row - from.row) + 1 },
          (_, rowOffset) => {
            const row = Math.min(from.row, to.row) + rowOffset;
            return Array.from({ length: Math.abs(to.col - from.col) + 1 }, (_, colOffset) =>
              this.cell(row, Math.min(from.col, to.col) + colOffset),
            );
          },
        );
      }
      if (Array.isArray(value)) return [value];
      return [[value]];
    };
    const flatOf = (value: Value | undefined): Value[] => matrixOf(value).flat();
    const numericOf = (value: Value): number | null => {
      if (typeof value === 'number') return Number.isFinite(value) ? value : null;
      if (typeof value === 'boolean') return value ? 1 : 0;
      if (value === null || value === '') return null;
      const number = Number(textOf(value).replace(',', '.').trim());
      return Number.isFinite(number) ? number : null;
    };
    const sameValue = (a: Value, b: Value) => {
      const an = numericOf(a);
      const bn = numericOf(b);
      if (an !== null && bn !== null) return an === bn;
      return textOf(a).toLowerCase() === textOf(b).toLowerCase();
    };
    const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const criterionMatches = (value: Value, criterion: Value) => {
      if (criterion === null || criterion === '') return value === null || value === '';
      if (typeof criterion === 'number') return numericOf(value) === criterion;
      if (typeof criterion === 'boolean') return boolOf(value) === criterion;
      const raw = textOf(criterion).trim();
      const operator = /^(<=|>=|<>|=|<|>)(.*)$/.exec(raw);
      if (operator) {
        const rhs = operator[2].trim();
        const rn = Number(rhs.replace(',', '.'));
        const ln = numericOf(value);
        const compare =
          ln !== null && Number.isFinite(rn) && rhs !== ''
            ? ln - rn
            : textOf(value).toLowerCase().localeCompare(rhs.toLowerCase());
        return operator[1] === '='
          ? compare === 0
          : operator[1] === '<>'
            ? compare !== 0
            : operator[1] === '<'
              ? compare < 0
              : operator[1] === '<='
                ? compare <= 0
                : operator[1] === '>'
                  ? compare > 0
                  : compare >= 0;
      }
      if (/[*?]/.test(raw)) {
        const pattern = escapeRegex(raw).replace(/\\\*/g, '.*').replace(/\\\?/g, '.');
        return new RegExp(`^${pattern}$`, 'i').test(textOf(value));
      }
      const n = numericOf(value);
      const rn = Number(raw.replace(',', '.'));
      if (n !== null && Number.isFinite(rn)) return n === rn;
      return textOf(value).toLowerCase() === raw.toLowerCase();
    };
    const numbersOf = (value: Value | undefined) =>
      flatOf(value).filter((item): item is number => typeof item === 'number');
    const sortedNumbers = (value: Value | undefined) =>
      [...numbersOf(value)].sort((a, b) => a - b);
    const factorial = (value: number) => {
      const n = Math.trunc(value);
      if (n < 0) throw new SheetError('Fakultät nur ab 0', '#ZAHL!');
      let result = 1;
      for (let index = 2; index <= n; index += 1) result *= index;
      return result;
    };
    const serialFromDate = (date: Date) =>
      (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - EXCEL_EPOCH) /
        86_400_000 +
      (date.getUTCHours() * 3600 +
        date.getUTCMinutes() * 60 +
        date.getUTCSeconds() +
        date.getUTCMilliseconds() / 1000) /
        86_400;
    const dateFromSerial = (serial: number) =>
      new Date(EXCEL_EPOCH + Math.trunc(serial) * 86_400_000);
    const todaySerial = () => {
      const now = new Date();
      return (
        (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - EXCEL_EPOCH) /
        86_400_000
      );
    };
    const nowSerial = () => {
      const now = new Date();
      return (
        (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - EXCEL_EPOCH) /
          86_400_000 +
        (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86_400
      );
    };
    const addMonths = (serial: number, months: number, endOfMonth = false) => {
      const date = dateFromSerial(serial);
      const day = date.getUTCDate();
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() + Math.trunc(months) + (endOfMonth ? 1 : 0));
      const lastDay = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
      ).getUTCDate();
      date.setUTCDate(endOfMonth ? 0 : Math.min(day, lastDay));
      return serialFromDate(date);
    };
    const pairedNumbers = (left: Value | undefined, right: Value | undefined) => {
      const a = numbersOf(left);
      const b = numbersOf(right);
      const length = Math.min(a.length, b.length);
      return { a: a.slice(0, length), b: b.slice(0, length) };
    };
    const upper = name.toUpperCase();
    switch (upper) {
      case 'SUM':
        return numbers.reduce((sum, value) => sum + value, 0);
      case 'AVERAGE':
      case 'AVG':
        return aggregate(numbers, 0, (list) => list.reduce((sum, value) => sum + value, 0) / list.length);
      case 'PRODUCT':
        return aggregate(numbers, 0, (list) => list.reduce((product, value) => product * value, 1));
      case 'MIN':
        return aggregate(numbers, 0, (list) => Math.min(...list));
      case 'MAX':
        return aggregate(numbers, 0, (list) => Math.max(...list));
      case 'COUNT':
        return numbers.length;
      case 'COUNTA':
        return values.filter((value) => value !== null && value !== '').length;
      case 'MEDIAN': {
        if (!numbers.length) return 0;
        const sorted = [...numbers].sort((a, b) => a - b);
        const middle = Math.floor(sorted.length / 2);
        return sorted.length % 2
          ? sorted[middle]
          : (sorted[middle - 1] + sorted[middle]) / 2;
      }
      case 'STDEV':
      case 'STDEVP': {
        if (numbers.length < (upper === 'STDEV' ? 2 : 1)) return 0;
        const mean = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
        const variance =
          numbers.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
          (numbers.length - (upper === 'STDEV' ? 1 : 0));
        return Math.sqrt(variance);
      }
      case 'VAR':
      case 'VARP': {
        if (numbers.length < (upper === 'VAR' ? 2 : 1)) return 0;
        const mean = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
        return (
          numbers.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
          (numbers.length - (upper === 'VAR' ? 1 : 0))
        );
      }
      case 'ROUND':
      case 'ROUNDUP':
      case 'ROUNDDOWN': {
        const value = numeric(0);
        const digits = Math.trunc(numeric(1));
        const factor = 10 ** digits;
        const scaled = value * factor;
        const rounded =
          upper === 'ROUND'
            ? Math.round(scaled)
            : upper === 'ROUNDUP'
              ? Math.sign(scaled) * Math.ceil(Math.abs(scaled))
              : Math.sign(scaled) * Math.floor(Math.abs(scaled));
        return rounded / factor;
      }
      case 'ABS':
        return Math.abs(numeric(0));
      case 'SQRT':
        return Math.sqrt(numeric(0));
      case 'POWER':
        return numeric(0) ** numeric(1);
      case 'MOD': {
        const divisor = numeric(1);
        if (divisor === 0) throw new SheetError('Division durch 0', '#DIV/0!');
        return numeric(0) % divisor;
      }
      case 'INT':
        return Math.floor(numeric(0));
      case 'TRUNC':
        return Math.trunc(numeric(0));
      case 'SIGN':
        return Math.sign(numeric(0));
      case 'EXP':
        return Math.exp(numeric(0));
      case 'LN':
        return Math.log(numeric(0));
      case 'LOG10':
        return Math.log10(numeric(0));
      case 'LOG':
        return args.length > 1 ? Math.log(numeric(0)) / Math.log(numeric(1)) : Math.log10(numeric(0));
      case 'IF':
        return boolOf(args[0] ?? null) ? args[1] ?? null : args[2] ?? null;
      /* The parser handles these lazily; these branches are a direct-call
         fallback for callers that already resolved their arguments. */
      case 'IFERROR':
        return args[0] ?? null;
      case 'IFNA':
        return args[0] ?? null;
      case 'AND':
        return values.every(boolOf);
      case 'OR':
        return values.some(boolOf);
      case 'NOT':
        return !boolOf(args[0] ?? null);
      case 'CONCAT':
      case 'CONCATENATE':
        return values.map(textOf).join('');
      case 'LEN':
        return textOf(args[0] ?? null).length;
      case 'UPPER':
        return textOf(args[0] ?? null).toUpperCase();
      case 'LOWER':
        return textOf(args[0] ?? null).toLowerCase();
      case 'TRIM':
        return textOf(args[0] ?? null).trim();
      case 'LEFT':
        return textOf(args[0] ?? null).slice(0, Math.max(0, Math.trunc(numeric(1, 1))));
      case 'RIGHT': {
        const length = Math.max(0, Math.trunc(numeric(1, 1)));
        return length ? textOf(args[0] ?? null).slice(-length) : '';
      }
      case 'MID':
        return textOf(args[0] ?? null).slice(
          Math.max(0, Math.trunc(numeric(1, 1)) - 1),
          Math.max(0, Math.trunc(numeric(1, 1)) - 1) + Math.max(0, Math.trunc(numeric(2, 0))),
        );
      case 'SUMIF': {
        const range = flatOf(args[0]);
        const criterion = args[1] ?? null;
        const targets = args[2] !== undefined ? flatOf(args[2]) : range;
        return range.reduce<number>(
          (sum, value, index) =>
            criterionMatches(value, criterion)
              ? sum + (numericOf(targets[index] ?? null) ?? 0)
              : sum,
          0,
        );
      }
      case 'SUMIFS': {
        const sumRange = flatOf(args[0]);
        let total = 0;
        for (let index = 0; index < sumRange.length; index += 1) {
          let keep = true;
          for (let pair = 1; pair + 1 < args.length; pair += 2) {
            const range = flatOf(args[pair]);
            if (!criterionMatches(range[index] ?? null, args[pair + 1] ?? null)) {
              keep = false;
              break;
            }
          }
          if (keep) total += numericOf(sumRange[index] ?? null) ?? 0;
        }
        return total;
      }
      case 'AVERAGEIF': {
        const range = flatOf(args[0]);
        const criterion = args[1] ?? null;
        const targets = args[2] !== undefined ? flatOf(args[2]) : range;
        const matching = range
          .map((value, index) =>
            criterionMatches(value, criterion) ? numericOf(targets[index] ?? null) : null,
          )
          .filter((value): value is number => value !== null);
        return matching.length
          ? matching.reduce((sum, value) => sum + value, 0) / matching.length
          : 0;
      }
      case 'SUMPRODUCT': {
        const arrays = args.map((value) => flatOf(value));
        const length = Math.max(0, ...arrays.map((values) => values.length));
        let total = 0;
        for (let index = 0; index < length; index += 1) {
          let product = 1;
          for (const array of arrays) product *= numericOf(array[index] ?? null) ?? 0;
          total += product;
        }
        return total;
      }
      case 'SUMSQ':
        return numbers.reduce((sum, value) => sum + value * value, 0);
      case 'COUNTBLANK':
        return flatOf(args[0]).filter((value) => value === null || value === '').length;
      case 'COUNTIF': {
        const range = flatOf(args[0]);
        const criterion = args[1] ?? null;
        return range.filter((value) => criterionMatches(value, criterion)).length;
      }
      case 'COUNTIFS': {
        const ranges: Value[][] = [];
        for (let index = 0; index + 1 < args.length; index += 2) ranges.push(flatOf(args[index]));
        const length = ranges[0]?.length ?? 0;
        let count = 0;
        for (let index = 0; index < length; index += 1) {
          const keep = ranges.every((range, pair) =>
            criterionMatches(range[index] ?? null, args[pair * 2 + 1] ?? null),
          );
          if (keep) count += 1;
        }
        return count;
      }
      case 'MODE': {
        const counts = new Map<number, number>();
        for (const value of numbers) counts.set(value, (counts.get(value) ?? 0) + 1);
        let best: number | null = null;
        let bestCount = 0;
        for (const [value, count] of counts) {
          if (count > bestCount) {
            best = value;
            bestCount = count;
          }
        }
        return best ?? 0;
      }
      case 'LARGE':
      case 'SMALL': {
        const list = [...numbersOf(args[0])].sort((a, b) => a - b);
        const k = Math.trunc(numeric(1));
        if (k < 1 || k > list.length) throw new SheetError('k außerhalb', '#ZAHL!');
        return upper === 'LARGE' ? list[list.length - k] : list[k - 1];
      }
      case 'RANK': {
        const value = numeric(0);
        const list = numbersOf(args[1]);
        const descending = numeric(2, 0) === 0;
        return 1 + list.filter((item) => (descending ? item > value : item < value)).length;
      }
      case 'PERCENTILE':
      case 'QUARTILE': {
        const list = sortedNumbers(args[0]);
        if (!list.length) throw new SheetError('Leerer Bereich', '#ZAHL!');
        const p = upper === 'QUARTILE' ? numeric(1) / 4 : numeric(1);
        const position = (list.length - 1) * Math.max(0, Math.min(1, p));
        const lower = Math.floor(position);
        const upperIndex = Math.ceil(position);
        return lower === upperIndex
          ? list[lower]
          : list[lower] + (list[upperIndex] - list[lower]) * (position - lower);
      }
      case 'TEXTJOIN': {
        const delimiter = textOf(args[0] ?? null);
        const ignoreEmpty = boolOf(args[1] ?? false);
        const items = flat(args.slice(2)).filter(
          (value) => !ignoreEmpty || textOf(value) !== '',
        );
        return items.map(textOf).join(delimiter);
      }
      case 'SUBSTITUTE': {
        const source = textOf(args[0] ?? null);
        const oldText = textOf(args[1] ?? null);
        const newText = textOf(args[2] ?? null);
        const occurrence = args[3] === undefined ? 0 : Math.trunc(numeric(3));
        if (!oldText || occurrence < 0) return source;
        if (!occurrence) return source.split(oldText).join(newText);
        let index = -1;
        for (let found = 0; found < occurrence; found += 1) {
          index = source.indexOf(oldText, index + 1);
          if (index < 0) return source;
        }
        return source.slice(0, index) + newText + source.slice(index + oldText.length);
      }
      case 'REPLACE': {
        const source = textOf(args[0] ?? null);
        const start = Math.max(1, Math.trunc(numeric(1, 1)));
        const length = Math.max(0, Math.trunc(numeric(2, 0)));
        return source.slice(0, start - 1) + textOf(args[3] ?? null) + source.slice(start - 1 + length);
      }
      case 'FIND':
      case 'SEARCH': {
        const needle = textOf(args[0] ?? null);
        const haystack = textOf(args[1] ?? null);
        const start = Math.max(1, Math.trunc(numeric(2, 1)));
        const index =
          upper === 'FIND'
            ? haystack.indexOf(needle, start - 1)
            : haystack.toLowerCase().indexOf(needle.toLowerCase(), start - 1);
        if (index < 0) throw new SheetError('Nicht gefunden', '#WERT!');
        return index + 1;
      }
      case 'REPT':
        return textOf(args[0] ?? null).repeat(Math.max(0, Math.trunc(numeric(1))));
      case 'EXACT':
        return textOf(args[0] ?? null) === textOf(args[1] ?? null);
      case 'VALUE': {
        const value = numericOf(args[0] ?? null);
        if (value === null) throw new SheetError('Keine Zahl', '#WERT!');
        return value;
      }
      case 'CHAR':
        return String.fromCharCode(Math.trunc(numeric(0)));
      case 'CODE':
        return textOf(args[0] ?? null).charCodeAt(0) || 0;
      case 'PROPER':
        return textOf(args[0] ?? null).replace(
          /\S+/g,
          (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
        );
      case 'T':
        return typeof args[0] === 'string' ? args[0] : '';
      case 'IFS': {
        for (let index = 0; index + 1 < args.length; index += 2) {
          if (boolOf(args[index] ?? null)) return args[index + 1] ?? null;
        }
        throw new SheetError('Kein Treffer', '#N/A');
      }
      case 'XOR':
        return values.filter(boolOf).length % 2 === 1;
      case 'SWITCH': {
        const expression = args[0] ?? null;
        for (let index = 1; index + 1 < args.length; index += 2) {
          if (sameValue(expression, args[index] ?? null)) return args[index + 1] ?? null;
        }
        return args.length % 2 === 0 ? (args[args.length - 1] ?? null) : null;
      }
      case 'VLOOKUP':
      case 'HLOOKUP': {
        const lookup = args[0] ?? null;
        const rows = matrixOf(args[1]);
        const index = Math.trunc(numeric(2, 1));
        const approximate = args[3] === undefined ? true : boolOf(args[3]);
        if (upper === 'VLOOKUP') {
          if (index < 1) throw new SheetError('Spalte außerhalb', '#BEZUG!');
          let result: Value | null = null;
          for (const row of rows) {
            const candidate = row[0] ?? null;
            if (approximate) {
              const a = numericOf(candidate);
              const b = numericOf(lookup);
              const less =
                a !== null && b !== null
                  ? a <= b
                  : textOf(candidate).toLowerCase() <= textOf(lookup).toLowerCase();
              if (less) result = row[index - 1] ?? null;
            } else if (sameValue(candidate, lookup)) {
              result = row[index - 1] ?? null;
              break;
            }
          }
          if (result === null) throw new SheetError('Nicht gefunden', '#N/A');
          return result;
        }
        if (index < 1) throw new SheetError('Zeile außerhalb', '#BEZUG!');
        const header = rows[0] ?? [];
        let result: Value | null = null;
        for (let col = 0; col < header.length; col += 1) {
          const candidate = header[col] ?? null;
          if (approximate) {
            const a = numericOf(candidate);
            const b = numericOf(lookup);
            const less =
              a !== null && b !== null
                ? a <= b
                : textOf(candidate).toLowerCase() <= textOf(lookup).toLowerCase();
            if (less) result = rows[index - 1]?.[col] ?? null;
          } else if (sameValue(candidate, lookup)) {
            result = rows[index - 1]?.[col] ?? null;
            break;
          }
        }
        if (result === null) throw new SheetError('Nicht gefunden', '#N/A');
        return result;
      }
      case 'INDEX': {
        const rows = matrixOf(args[0]);
        const row = Math.trunc(numeric(1, 1));
        const col = Math.trunc(numeric(2, 1));
        if (row < 1 || col < 1 || row > rows.length || col > (rows[0]?.length ?? 0)) {
          throw new SheetError('Position außerhalb', '#BEZUG!');
        }
        return rows[row - 1]?.[col - 1] ?? null;
      }
      case 'MATCH': {
        const lookup = args[0] ?? null;
        const list = flatOf(args[1]);
        const type = Math.trunc(numeric(2, 1));
        if (type === 0) {
          const index = list.findIndex((value) => sameValue(value, lookup));
          if (index < 0) throw new SheetError('Nicht gefunden', '#N/A');
          return index + 1;
        }
        let result = -1;
        for (let index = 0; index < list.length; index += 1) {
          const candidate = list[index];
          const a = numericOf(candidate);
          const b = numericOf(lookup);
          const compare =
            a !== null && b !== null
              ? a - b
              : textOf(candidate).toLowerCase().localeCompare(textOf(lookup).toLowerCase());
          if ((type > 0 ? compare <= 0 : compare >= 0)) result = index;
        }
        if (result < 0) throw new SheetError('Nicht gefunden', '#N/A');
        return result + 1;
      }
      case 'CHOOSE': {
        const index = Math.trunc(numeric(0));
        if (index < 1 || index >= args.length) throw new SheetError('Index außerhalb', '#WERT!');
        return args[index] ?? null;
      }
      case 'CEILING':
      case 'FLOOR':
      case 'MROUND': {
        const value = numeric(0);
        const multiple = numeric(1, 1);
        if (multiple === 0) return 0;
        if (upper === 'MROUND') return Math.round(value / multiple) * multiple;
        return (upper === 'CEILING' ? Math.ceil(value / multiple) : Math.floor(value / multiple)) * multiple;
      }
      case 'RAND':
        return Math.random();
      case 'RANDBETWEEN': {
        const low = Math.ceil(numeric(0));
        const high = Math.floor(numeric(1));
        if (high < low) throw new SheetError('Bereich ungültig', '#ZAHL!');
        return low + Math.floor(Math.random() * (high - low + 1));
      }
      case 'GCD':
      case 'LCM': {
        const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
        const list = numbers.map((value) => Math.trunc(Math.abs(value)));
        if (!list.length) return 0;
        const result = list.reduce((a, b) =>
          upper === 'GCD' ? gcd(a, b) : Math.abs(a * b) / (gcd(a, b) || 1),
        );
        return result;
      }
      case 'FACT':
        return factorial(numeric(0));
      case 'COMBIN': {
        const n = Math.trunc(numeric(0));
        const k = Math.trunc(numeric(1));
        if (n < 0 || k < 0 || k > n) throw new SheetError('Werte ungültig', '#ZAHL!');
        return factorial(n) / (factorial(k) * factorial(n - k));
      }
      case 'SIN':
        return Math.sin(numeric(0));
      case 'COS':
        return Math.cos(numeric(0));
      case 'TAN':
        return Math.tan(numeric(0));
      case 'ASIN':
        return Math.asin(numeric(0));
      case 'ACOS':
        return Math.acos(numeric(0));
      case 'ATAN':
        return Math.atan(numeric(0));
      case 'DEGREES':
        return (numeric(0) * 180) / Math.PI;
      case 'RADIANS':
        return (numeric(0) * Math.PI) / 180;
      case 'PI':
        return Math.PI;
      case 'PMT': {
        const rate = numeric(0);
        const periods = numeric(1);
        const present = numeric(2);
        const future = numeric(3, 0);
        const type = numeric(4, 0);
        if (periods === 0) throw new SheetError('Perioden dürfen nicht 0 sein', '#ZAHL!');
        if (rate === 0) return -(present + future) / periods;
        const factor = (1 + rate) ** periods;
        return -(rate * (present * factor + future)) / ((1 + rate * type) * (factor - 1));
      }
      case 'FV': {
        const rate = numeric(0);
        const periods = numeric(1);
        const payment = numeric(2);
        const present = numeric(3, 0);
        const type = numeric(4, 0);
        if (rate === 0) return -(present + payment * periods);
        const factor = (1 + rate) ** periods;
        return -(present * factor + payment * (1 + rate * type) * ((factor - 1) / rate));
      }
      case 'PV': {
        const rate = numeric(0);
        const periods = numeric(1);
        const payment = numeric(2);
        const future = numeric(3, 0);
        const type = numeric(4, 0);
        if (rate === 0) return -(future + payment * periods);
        const factor = (1 + rate) ** periods;
        return -(
          (future + payment * (1 + rate * type) * ((factor - 1) / rate)) / factor
        );
      }
      case 'QUOTIENT': {
        const divisor = numeric(1);
        if (divisor === 0) throw new SheetError('Division durch 0', '#DIV/0!');
        return Math.trunc(numeric(0) / divisor);
      }
      case 'EVEN':
        return Math.sign(numeric(0)) * Math.ceil(Math.abs(numeric(0)) / 2) * 2;
      case 'ODD': {
        const value = Math.abs(numeric(0));
        const rounded = Math.ceil(value);
        return Math.sign(numeric(0)) * (rounded % 2 === 1 ? rounded : rounded + 1);
      }
      case 'GEOMEAN': {
        if (!numbers.length || numbers.some((value) => value <= 0)) return 0;
        return Math.exp(numbers.reduce((sum, value) => sum + Math.log(value), 0) / numbers.length);
      }
      case 'HARMEAN':
        return numbers.some((value) => value === 0)
          ? 0
          : numbers.length /
              numbers.reduce((sum, value) => sum + 1 / value, 0);
      case 'DEVSQ': {
        if (!numbers.length) return 0;
        const mean = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
        return numbers.reduce((sum, value) => sum + (value - mean) ** 2, 0);
      }
      case 'AVEDEV': {
        if (!numbers.length) return 0;
        const mean = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
        return numbers.reduce((sum, value) => sum + Math.abs(value - mean), 0) / numbers.length;
      }
      case 'CORREL':
      case 'SLOPE':
      case 'INTERCEPT':
      case 'RSQ': {
        const { a: ys, b: xs } = pairedNumbers(args[0], args[1]);
        if (ys.length < 2) return 0;
        const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length;
        const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length;
        let covariance = 0;
        let varianceX = 0;
        let varianceY = 0;
        for (let index = 0; index < ys.length; index += 1) {
          covariance += (xs[index] - meanX) * (ys[index] - meanY);
          varianceX += (xs[index] - meanX) ** 2;
          varianceY += (ys[index] - meanY) ** 2;
        }
        if (upper === 'SLOPE') return covariance / (varianceX || 1);
        if (upper === 'INTERCEPT') return meanY - (covariance / (varianceX || 1)) * meanX;
        const correlation = covariance / Math.sqrt((varianceX || 1) * (varianceY || 1));
        return upper === 'RSQ' ? correlation ** 2 : correlation;
      }
      case 'FORECAST': {
        const { a: ys, b: xs } = pairedNumbers(args[1], args[2]);
        if (ys.length < 2) return 0;
        const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length;
        const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length;
        let covariance = 0;
        let varianceX = 0;
        for (let index = 0; index < ys.length; index += 1) {
          covariance += (xs[index] - meanX) * (ys[index] - meanY);
          varianceX += (xs[index] - meanX) ** 2;
        }
        const slope = covariance / (varianceX || 1);
        return meanY + slope * (numeric(0) - meanX);
      }
      case 'CLEAN':
        return textOf(args[0] ?? null).replace(/[\u0000-\u001F\u007F]/g, '');
      case 'UNICHAR':
        return String.fromCodePoint(Math.max(0, Math.trunc(numeric(0))));
      case 'UNICODE':
        return textOf(args[0] ?? null).codePointAt(0) ?? 0;
      case 'TEXTBEFORE':
      case 'TEXTAFTER': {
        const source = textOf(args[0] ?? null);
        const delimiter = textOf(args[1] ?? null);
        const occurrence = Math.max(1, Math.trunc(numeric(2, 1)));
        if (!delimiter) return source;
        let index = -1;
        for (let found = 0; found < occurrence; found += 1) {
          index = source.indexOf(delimiter, index + 1);
          if (index < 0) throw new SheetError('Trennzeichen nicht gefunden', '#N/A');
        }
        return upper === 'TEXTBEFORE'
          ? source.slice(0, index)
          : source.slice(index + delimiter.length);
      }
      case 'NUMBERVALUE': {
        const decimal = textOf(args[1] ?? ',');
        const group = textOf(args[2] ?? '.');
        let value = textOf(args[0] ?? null).trim();
        if (group) value = value.split(group).join('');
        if (decimal) value = value.split(decimal).join('.');
        const number = Number(value);
        if (!Number.isFinite(number)) throw new SheetError('Keine Zahl', '#WERT!');
        return number;
      }
      case 'FIXED': {
        const value = numeric(0);
        const digits = Math.max(0, Math.trunc(numeric(1, 2)));
        const noSeparators = boolOf(args[2] ?? false);
        if (noSeparators) return value.toFixed(digits);
        return new Intl.NumberFormat('de-DE', {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(value);
      }
      case 'ISBLANK':
        return args[0] === null || args[0] === '' || args[0] === undefined;
      case 'ISNUMBER':
        return typeof args[0] === 'number';
      case 'ISTEXT':
        return typeof args[0] === 'string';
      case 'ISLOGICAL':
        return typeof args[0] === 'boolean';
      case 'ISEVEN':
      case 'ISODD': {
        const value = numericOf(args[0] ?? null);
        if (value === null) return false;
        return upper === 'ISEVEN' ? Math.trunc(value) % 2 === 0 : Math.abs(Math.trunc(value) % 2) === 1;
      }
      case 'NA':
        throw new SheetError('Nicht verfügbar', '#N/A');
      case 'XLOOKUP':
      case 'XMATCH': {
        const lookup = args[0] ?? null;
        const lookupList = flatOf(args[1]);
        const returnList = upper === 'XLOOKUP' ? flatOf(args[2]) : lookupList;
        const notFound = args[3];
        const matchMode = Math.trunc(numeric(4, 0));
        const reverse = Math.trunc(numeric(5, 1)) < 0;
        const indices = Array.from({ length: lookupList.length }, (_, index) => index);
        if (reverse) indices.reverse();
        let match = -1;
        for (const index of indices) {
          const candidate = lookupList[index];
          if (matchMode === 2 || (typeof lookup === 'string' && /[*?]/.test(lookup))) {
            if (criterionMatches(candidate, lookup)) {
              match = index;
              break;
            }
          } else if (sameValue(candidate, lookup)) {
            match = index;
            break;
          }
        }
        if (match < 0) {
          if (notFound !== undefined) return notFound;
          throw new SheetError('Nicht gefunden', '#N/A');
        }
        return upper === 'XMATCH' ? match + 1 : returnList[match] ?? null;
      }
      case 'LOOKUP': {
        const lookup = args[0] ?? null;
        const vector = flatOf(args[1]);
        const result = args[2] !== undefined ? flatOf(args[2]) : vector;
        let found = -1;
        for (let index = 0; index < vector.length; index += 1) {
          const candidate = vector[index];
          const a = numericOf(candidate);
          const b = numericOf(lookup);
          const less =
            a !== null && b !== null
              ? a <= b
              : textOf(candidate).toLowerCase() <= textOf(lookup).toLowerCase();
          if (less) found = index;
        }
        if (found < 0) throw new SheetError('Nicht gefunden', '#N/A');
        return result[found] ?? null;
      }
      case 'COLUMNS':
        return matrixOf(args[0])[0]?.length ?? 0;
      case 'ROWS':
        return matrixOf(args[0]).length;
      case 'ADDRESS': {
        const row = Math.trunc(numeric(0));
        const col = Math.trunc(numeric(1));
        const mode = Math.trunc(numeric(2, 1));
        if (row < 1 || col < 1) throw new SheetError('Adresse ungültig', '#WERT!');
        const rowPart = mode === 1 || mode === 2 ? `$${row}` : `${row}`;
        const colPart = mode === 1 || mode === 3 ? `$${sheetColumnName(col - 1)}` : sheetColumnName(col - 1);
        return `${colPart}${rowPart}`;
      }
      case 'TODAY':
        return todaySerial();
      case 'NOW':
        return nowSerial();
      case 'DATE': {
        const year = Math.trunc(numeric(0));
        const month = Math.trunc(numeric(1));
        const day = Math.trunc(numeric(2));
        return serialFromDate(new Date(Date.UTC(year, month - 1, day)));
      }
      case 'YEAR':
        return dateFromSerial(numeric(0)).getUTCFullYear();
      case 'MONTH':
        return dateFromSerial(numeric(0)).getUTCMonth() + 1;
      case 'DAY':
        return dateFromSerial(numeric(0)).getUTCDate();
      case 'WEEKDAY': {
        const day = dateFromSerial(numeric(0)).getUTCDay();
        const type = Math.trunc(numeric(1, 1));
        if (type === 2) return ((day + 6) % 7) + 1;
        if (type === 3) return (day + 6) % 7;
        return day + 1;
      }
      case 'DAYS':
        return Math.trunc(numeric(0)) - Math.trunc(numeric(1));
      case 'EDATE':
        return addMonths(numeric(0), numeric(1));
      case 'EOMONTH':
        return addMonths(numeric(0), numeric(1), true);
      case 'NPER': {
        const rate = numeric(0);
        const payment = numeric(1);
        const present = numeric(2);
        const future = numeric(3, 0);
        const type = numeric(4, 0);
        if (rate === 0) {
          if (payment === 0) throw new SheetError('Zahlung darf nicht 0 sein', '#ZAHL!');
          return -(present + future) / payment;
        }
        const adjusted = payment * (1 + rate * type);
        return Math.log((adjusted - future * rate) / (present * rate + adjusted)) / Math.log(1 + rate);
      }
      case 'NPV': {
        const rate = numeric(0);
        const values = flat(args.slice(1))
          .map((value) => numericOf(value))
          .filter((value): value is number => value !== null);
        return values.reduce(
          (sum, value, index) => sum + value / (1 + rate) ** (index + 1),
          0,
        );
      }
      case 'SLN': {
        const life = numeric(2);
        if (life === 0) throw new SheetError('Nutzungsdauer darf nicht 0 sein', '#ZAHL!');
        return (numeric(0) - numeric(1)) / life;
      }
      case 'SYD': {
        const life = numeric(2);
        const period = numeric(3);
        if (life <= 0 || period < 1 || period > life) {
          throw new SheetError('Periode ungültig', '#ZAHL!');
        }
        return ((numeric(0) - numeric(1)) * (life - period + 1) * 2) / (life * (life + 1));
      }
      default:
        throw new SheetError(`Unbekannte Funktion „${name}“`, '#NAME?');
    }
  }
}

/** Evaluate every cell, preserving the table's dimensions. */
export function evaluateSheet(cells: string[][], formats: string[][] = []): SheetCell[][] {
  const engine = new SheetEngine(cells);
  const width = Math.max(1, ...cells.map((row) => row.length));
  return cells.map((row, rowIndex) =>
    Array.from({ length: width }, (_, colIndex) => {
      const format = formats[rowIndex]?.[colIndex];
      return engine.evaluate(
        rowIndex,
        colIndex,
        format && SHEET_FORMAT_VALUES.has(format) ? (format as SheetFormat) : 'auto',
      );
    }),
  );
}
