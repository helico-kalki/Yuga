# Yuga — Umsetzungsdokumentation

Stand: 5. Dezember 2026 · Version 0.9.0

## 1. Was gebaut wurde

Eine lauffähige Website für die Yuga-Suite mit **Text** (Rich-Text-Dokumente),
**Canvas** (Infinite Canvas), **Math** (Rechner & Plotter), **Stage**
(Präsentationen), **Pics** (Bildbearbeitung) und **Vector** (SVG-Editor) als
vollwertigen Werkzeugen. **Files** ist der gemeinsame Datei-Hub; die
**Startseite ist ein Tab im Fenster-Manager**. Die gemeinsame Infrastruktur
für alle acht Apps (Text, Canvas, Math, Stage, Files, Pics, Vector, Yuga)
steht: Routing, App-Registry, Design-System, lokaler Workspace-Speicher,
Dateimanager und Command-Palette.

Neu in 0.5: **Yuga** ist als echter Workspace live (Dashboard mit
angepinnten Dateien, Kalender, Tasks, Datenbankansicht und lokale
Mail-Entwürfe), die Topbar-Links sind durch eine automatisch einblendende
**Taskleiste** am unteren Rand ersetzt. Ein **Fenster-Manager** mit
Browser-Tabs öffnet Apps als frei platzierbare Fenster: Ein Tab aus der Leiste
ziehen, Ziel wählen (links, rechts, ganz oder eine Viertelfläche), fertig.
Neue Dokumente starten vollständig leer – ohne Seed-Elemente oder
Beispielinhalte. Dokument-Terminal und Quellcode-Button wurden entfernt.

In 0.7 wurde die frühere kombinierte Dokument-App in **zwei eigenständige Apps getrennt**: Text und Canvas.
Jede Datei gehört fest zu einer der beiden Apps; der Modus-Umschalter im
Editor ist entfallen. Alte Workspace-Einträge werden beim Öffnen einmalig in
das neue Modell migriert. Die früheren internen App-Bezeichnungen kommen in
UI, Routen, Datensätzen und Quellcode nicht mehr vor; nur die Migrationsdatei
kennt sie noch.

In 0.7.1 ist der **Fenster-Manager der Standard**: Die App startet direkt mit
Tabs und Fenstern, die Startseite liegt als erster Tab „Dateien“ darin. Jede
top-level Route wird als Tab geöffnet; der separate Fenster-Button in der
Topbar ist entfallen. Tabs lassen sich sofort aus der Leiste ziehen. Die
Taskleiste und die Befehlspalette öffnen Ziele als neue Tabs im aktiven
Fenster, statt den Desk zu verlassen.

In 0.7.2 wurden redundante Leisten entfernt: Der Desk-Kopf („FENSTER · n
Fenster · n Tabs“ samt „Neues Fenster“), die Topbar mit Yuga-Label und
Befehlspalette-Button sowie die Yuga-Bereichsleiste (Dashboard, Kalender,
Tasks, Datenbanken, E-Mail, Dateien). Neue Fenster entstehen durch
Herausziehen eines Tabs; die Befehlspalette bleibt über **Strg/Cmd+K**
erreichbar. Die großen Seitenüberschriften der Yuga-Bereiche sind ebenfalls
entfernt.

In 0.7.3 füllt ein einzelnes Fenster den gesamten Desk randlos aus (kein
Rahmen, keine Rundung, kein Schatten); geteilte Fenster stoßen ohne Lücken
aneinander. Tabs lassen sich auf ein anderes Fenster ziehen und werden dort
als Tab übernommen. Der nutzlose Reload-Button in der Fensterleiste ist
entfernt.

In 0.7.4 lassen sich Fenster an allen vier Kanten und Ecken skalieren
(Mindestgröße 220 × 120 px). Die Größe wird relativ zum Desk gespeichert;
„Fenster füllen“ stellt das randlose Vollbild wieder her.

In 0.8 wurde **Pics zu einem echten Rasterbild-Editor** nach dem Vorbild von
Kalki (und mit PixiEditor als Anregung): Werkzeugleiste mit Mal-, Form-, Text-,
Auswahl- und Füllwerkzeugen, Pipette, Verlauf, Zuschneiden, Kopieren/Einfügen
von Auswahlen, Leinwandgröße, Bild drehen/spiegeln, 15 Pixel-Effekte,
Undo/Redo, Zoom/Pan, neue leere Leinwand sowie PNG-/JPG-Export. Die
Anpassungsregler bleiben live und lassen sich ins Bild backen. Außerdem wird
**Text in Canvas-Elementen direkt im Element bearbeitet** – Notizen,
Tabellenzellen und Codeblöcke öffnen per Doppelklick oder Enter; die
Seitenleiste enthält nur noch Stil- und Formoptionen. Ein dabei gefundener
Fehler ist behoben: Pointer-Capture auf der Canvas-Bühne leitete den nativen
Doppelklick auf die Bühne um, sodass Inline-Bearbeitung nie öffnete; der
Treffer wird jetzt über die Zeigerposition ermittelt.

In 0.8.1 öffnet das **Plus in der Tab-Leiste** direkt einen Dateien-Tab, statt
ein Menü mit Kernseiten und zuletzt genutzten Dateien aufzuklappen. Die
**Taskleiste** bleibt auf den Arbeitsseiten (Dateien, Dashboard, Kalender,
Tasks, Datenbanken, E-Mail) dauerhaft sichtbar und blendet sich nur bei
Dokument-Tabs automatisch aus. **Text** besteht seitdem aus einem echten
**Seitensystem**: mehrere Seitenblätter mit Kopf-/Fußzeile, Seitenleiste,
Seitengröße (A4/Letter/A5, Hoch-/Querformat, Ränder) und Seitenzählung. Der
Seitenumbruch zwischen den Blättern fließt in HTML-, Druck- und Markdown-Export
ein.

In 0.9 paginiert Text wie eine Textverarbeitung. Beim Tippen wird der Inhalt
jeder Seite gemessen: Was nicht mehr auf das Blatt passt, rutscht auf die
nächste Seite, überlange Absätze werden an der letzten vollständig passenden
Zeile am Wortende geteilt. Wird Platz frei, zieht der Text wieder nach oben und
überzählige leere Seiten verschwinden. Neue Seiten entstehen automatisch,
Seitenzahlen, Wortzahlen und Seitenleiste folgen, der Cursor wandert mit auf
die neue Seite. Die manuellen Aktionen „Neue Seite“ und „Zusammenführen“
entfallen.

Die Website besteht aus:

| Route | Inhalt |
| --- | --- |
| `/`, `/files` | öffnen den Desk mit Files als Tab (Startseite) |
| `/text` | leitet auf Files mit Text-Filter um |
| `/text/:id` | Text-Editor (Rich-Text-Dokument) |
| `/canvas` | leitet auf Files mit Canvas-Filter um |
| `/canvas/:id` | Canvas-Editor (Infinite Canvas) |
| `/stage` | leitet auf Files mit Stage-Filter um (keine eigene Bibliothek) |
| `/stage/:id` | Stage-Editor: Folien-Rail, Bühne, Inspector, Presenter |
| `/math`, `/math/:id` | Math-Rechner und Plotter, öffnet das zuletzt genutzte Sheet |
| `/pics` | leitet auf Files mit Pics-Filter um |
| `/pics/:id` | Pics-Editor: Canvas-Filter, Drehen/Spiegeln, PNG-Export |
| `/vector` | leitet auf Files mit Vector-Filter um |
| `/vector/:id` | Vector-Editor: Formen, Linien, Text, Inspector, SVG-Export |
| `/yuga` | Yuga-Dashboard mit angepinnten Dateien, Tasks, Terminen und Entwürfen |
| `/yuga/calendar` | Kalender mit Monatsansicht und lokalen Terminen |
| `/yuga/tasks` | Aufgabenliste mit Offen/Alle-Filter |
| `/yuga/databases` | Workspace-Datenbank: alle Dateien als filterbare Tabelle |
| `/yuga/mail` | Lokale Mail-Entwürfe (kein Versand) |
| `/desk` | Standard-Hülle: Fenster-Manager mit Tabs und Snap-Platzierung |

### Text & Canvas — implementiert

**Dokumentmodell**
- Zwei getrennte Apps: **Text** für Rich-Text-Dokumente, **Canvas** für
  Infinite Canvas. Beide teilen das `Doc`-Datenmodell und den Editor-Code,
  aber jede Datei ist fest einer App zugeordnet.
- Kein Umschalten zwischen Text und Canvas mehr: Der Editor lädt nur die
  passende Ansicht und lehnt Dateien der anderen App ab.
- Titel, Palette, Standard-Schrift und -Größe, Canvas-Viewport, Verbindungen.

**Rich Text (Tiptap/ProseMirror)**
- Fett, kursiv, unterstrichen, durchgestrichen, Inline-Code.
- Textfarbe, Textmarkierung (6 Farben), Schriftfamilie (22 kuratierte Fonts),
  Schriftgröße 11–96 px.
- Überschriften H1–H3, Zitat, Codeblock, Absatz.
- Ausrichtung (links/zentriert/rechts/Blocksatz), Zeilenabstand.
- Aufzählung, nummerierte Liste, Aufgabenliste, Tabellen (einfügen, Zeilen/
  Spalten, löschen), Bilder als Data-URL, Links, Trennlinie.
- Platzhalter, Wort-/Zeichenzählung, Undo/Redo über die Editor-Historie.

**Infinite Canvas (eigene Engine, SVG + DOM)**
- Pan (Mausrad, Handwerkzeug, Leertaste), Zoom (Strg/Meta + Mausrad, Buttons,
  Fit-to-content), Punkt-Raster, Zoom-Anzeige.
- Werkzeuge: Auswahl, Hand, Stift, Marker/Textmarker, Radierer,
  Linie, Form, Notiz, Bild, Verbinden.
- Stift mit geglätteten Freihandstrichen (eigene Quadratik-Glättung,
  druckabhängig ausbaubar), Marker mit Transparenz.
- Radierer löscht Striche partiell per Segmentabstand.
- Formen: Rechteck (abrundbar), Ellipse, Dreieck, Raute, Stern (Spitzenzahl),
  n-Eck (Eckenzahl), Füllung, Kontur, Konturstärke, Strichelung.
- Linien mit 0–2 Pfeilspitzen, Stärke, Farbe, Strichelung, Krümmung.
- Notiz-Knoten mit Text, Schrift, Größe, Farbe, Fläche (auch transparent),
  Ausrichtung, Rahmen, Radius, Innenabstand; Doppelklick/Enter zum Schreiben,
  automatische Höhe beim Verlassen.
- Tabellen- und Code-Elemente; Bilder per Dateiauswahl (Data-URL, lokal).
- **Text wird im Element selbst bearbeitet, nicht in der Seitenleiste:**
  Notizen, Tabellenzellen und Codeblöcke werden per Doppelklick oder Enter
  contenteditable und übernehmen ihren Inhalt beim Verlassen (Blur); Esc
  bricht ab, bei Notizen wächst die Höhe automatisch. Der Doppelklick wird
  per `elementFromPoint` auf das Element unter dem Zeiger aufgelöst, weil
  Pointer-Capture das native Ziel sonst auf die Bühne umleitet.
- Der Inspector zeigt für Text nur noch Schrift, Größe, Ausrichtung, Farben
  und Form – kein Textfeld mehr; bei Tabellen bleiben Kopfzeile, Schriftgröße
  und Farben, bei Code die Sprache.
- Verbindungen zwischen Elementen (gestrichelte Bezier-Kurven, Punkte).
- Auswahl per Klick, Shift-Klick, Rechteck-Marquee; gemeinsames Verschieben;
  Resize-Griffe an Ecken; Linien-Endpunkte ziehbar.
- Kontextmenü, Ebenenliste, Anordnen (vorn/hinten), Duplizieren, Löschen,
  Kopieren/Einfügen, Nudge mit Pfeiltasten.
- Vollständiges Canvas-Undo/Redo (Snapshot-Historie, 60 Schritte).
- Tastatur: V/H/P/M/E/L/R/T/I/C, Entf, ⌘A, ⌘D, ⌘C/⌘V, ⌘Z/⇧⌘Z, ⌘0, +/-.

**Export**
- Text: HTML (eigenständig, Inline-Styles), Markdown, JSON, PDF (Druckdialog).
- Canvas: SVG (echte Vektorausgabe), PNG (2× Rasterung), JSON, PDF (Druck).
- Import: JSON im Files-Dateimanager.

**Seiten (Text)**
- Ein Textdokument besteht aus `pages` (eine Tiptap-Seite pro Blatt) und
  `pageSetup`; `page` spiegelt die erste Seite für alte Exportpfade.
- Jede Seite ist ein eigenes Blatt mit Kopf („Doc · Palette“ und
  „Seite n / m“) und Fuß (Titel, Wörter, Zeichen, Speicherstatus).
- **Automatische Paginierung:** 140 ms nach der letzten Änderung werden die
  Top-Level-Blöcke jeder Seite gegen die nutzbare Höhe gemessen. Blöcke, die
  nicht mehr passen, wandern geschlossen auf die nächste Seite. Ist ein Absatz
  höher als der freie Platz, wird er an der letzten vollständig passenden
  Zeile geteilt – an einer Wortgrenze – und auf der Folgeseite fortgesetzt.
  Die Folgeseite wird genauso geprüft, bis alles passt.
- **Rückfluss:** Wird durch Löschen Platz frei, holt sich eine Seite die ersten
  Blöcke der Folgeseite zurück; eine leer gewordene letzte Seite wird entfernt.
- **Cursor:** Wandert der Block mit dem Cursor auf die nächste Seite, folgt die
  Auswahl mit. Neue Seiten entstehen ohne Unterbrechung des Tippens.
- **Seitenleiste** links: Seitenzahlen mit Wortzahl; ein Klick springt zur
  Seite. Ein manuelles Anlegen oder Zusammenführen von Seiten gibt es nicht
  mehr, weil der Umbruch automatisch entsteht.
- **Seiteneinrichtung** im Inspector: Format A4, Letter oder A5,
  Hoch-/Querformat und Ränder (schmal/normal/breit). Die Geometrie nutzt
  CSS-Pixel bei 96 dpi (A4 794 × 1123); auf schmalen Fenstern bleiben die
  Blätter bei maximal 100 % Breite. Änderungen paginieren sofort neu.
- Alte Dokumente ohne `pages` werden beim Öffnen als einseitig geladen; neue
  Textdateien starten mit einer leeren A4-Seite.
- Tabellen, Listen, Zitate und Bilder wandern als ganze Blöcke; nur Absätze
  werden zeilenweise geteilt. Eine Seite wächst über die Seitengröße hinaus
  nur dann, wenn ein einzelner nicht teilbarer Block höher als das Blatt ist.

**Persistenz**
- Autosave mit 650 ms Debounce in IndexedDB, Speicherstatus in der Leiste
  („speichert / ungespeichert / gespeichert“), Flush beim Verlassen.
- Dateimanager und Editor teilen ein Workspace-Dateiformat.

### Stage — implementiert

**Deck-Modell**
- `StageDeck` mit Theme (Palette), Folien und optionalem Titel. Jede Folie hat
  Elemente, einen optionalen Hintergrund und Sprechernotizen.
- Feste 16:9-Fläche (1280 × 720) als Koordinatenraum; alle Objekte sind frei
  positioniert. Ein neues Deck besteht aus **einer leeren Folie** – ohne
  Beispielinhalte. Frühere Versionen angelegte Decks bleiben unverändert.
- Stage nutzt dieselben Elementtypen wie Text und Canvas (Notiz/Text, Form, Linie, Bild,
  Tabelle, Code, Strich) und dieselbe Geometrie-Bibliothek.

**Dateiverwaltung (Files)**
- Stage hat keine eigene Bibliothek mehr: Decks werden in Files angelegt,
  gesucht, geöffnet, exportiert und gelöscht.
- Files bietet ein „Neu“-Menü für Textdokument, Infinite Canvas, Deck,
  Math-Sheet, Bild und Grafik; der Filter lässt sich per URL teilen
  (`/?app=stage`).
- `/stage`, `/text` und `/canvas` leiten auf die passenden Files-Filter um.

**Editor `/stage/:id`**
- **Folien-Rail** mit Live-Thumbnails, Folie hinzufügen (nach der aktuellen),
  duplizieren, nach oben/unten verschieben, löschen; jede Folie behält
  Sprechernotizen.
- **Bühne** mit Fit-to-window, Zoom (± und Zurücksetzen), Werkzeugen für
  Auswahl, Text, Rechteck, Ellipse, Linie und Bild.
- **Direkte Manipulation**: Klicken, Shift-Klick, Marquee-Auswahl, Ziehen mit
  Mehrfachauswahl, Resize an vier Ecken, Löschen, Duplizieren, Ebenen
  (vorn/hinten), Pfeiltasten-Nudge (Shift = 10 px).
- **Raster & Führung**: 8-px-Snapping und magnetische Mittellinien; Alt
  pausiert beides. Hilfslinien erscheinen nur während des Ziehens.
- **Text**: Textwerkzeug setzt einen Textblock, Doppelklick oder Enter
  bearbeitet ihn inline; Blur übernimmt Text und Höhe. Leere neue Blöcke
  werden verworfen.
- **Undo/Redo** über eine Deck-Snapshot-Historie (60 Schritte), unabhängig von
  der Folie.
- **Inspector**: X/Y/B/H, Ausrichten an der Folie, Ebene, Kopie, Löschen;
  Text (22 Fonts, Größe, Farbe, Fläche, fett/kursiv, Ausrichtung, Innenabstand,
  Radius, Rahmen); Form (Typ, Füllung, Kontur, Stärke, Radius, Ecken,
  gestrichelt); Linie (Farbe, Stärke, Kurve, Pfeile, gestrichelt); Bild
  (ersetzen, Radius); Deck-Theme, Folienhintergrund und Sprechernotizen.
- **Autosave** mit 700 ms Debounce in IndexedDB, Speicherstatus in der Leiste,
  Flush beim Verlassen; Titel und Deck überleben Reload.

**Presenter**
- Vollflächiges Overlay, Folie maßstäblich auf das Fenster eingepasst.
- Weiter/Zurück per ←/→, Leertaste, Enter, PageUp/PageDown, Klick auf die
  linke/rechte Bildschirmhälfte; Home/End springen an Anfang/Ende.
- Folienzähler, Fortschrittsleiste, Vollbild-Umschalter, Esc beendet.
- Sprechernotizen bleiben im Editor und erscheinen nie auf der Bühne.

**Export**
- **HTML**: eigenständige Datei mit allen Folien, Web-Fonts, Screen-Vorschau
  und Druck-CSS (13,333 × 7,5 in pro Folie).
- **PDF/Druck**: derselbe HTML-Export über den Druckdialog.
- **JSON**: vollständiges Deck inklusive Notizen, Theme und Folien zu
  Wiederimport (auch über Files).

### Math — implementiert (intern `math`)

**Engine (`src/math/engine.ts`, ohne Abhängigkeiten)**
- Eigener Tokenizer und Recursive-Descent-Parser.
- Operatoren `+ - * / % ^`, Vorzeichen, Klammern, implizite Multiplikation
  (`2x`, `3(x+1)`, `2sin(x)`).
- Konstanten `pi`, `e`, `tau`, `ans`; Variablen per Zuweisung (`a = 3`), gültig
  im ganzen Sheet.
- Funktionen: sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, sqrt, cbrt,
  abs, ln, log, log2, exp, floor, ceil, round, sign, min, max, pow, hypot,
  mod, logb.
- DEG/RAD-Umschaltung für Trigonometrie; deutsche Fehlermeldungen (Division
  durch 0, unbekannte Variable, fehlende Klammer …).
- Zahlenformatierung nach de-DE, wissenschaftliche Notation bei extremen
  Werten.

**Rechner `/math`**
- Live-Vorschau während des Tippens; Enter berechnet und schreibt in den
  Verlauf.
- Ziffernblock plus Funktions-/Konstantentasten, cursor-bewusstes Einfügen und
  Löschen (Auswahl wird ersetzt).
- Verlauf (bis 100 Einträge) mit Klick zum Wiederverwenden, Variablenchips zum
  Einfügen/Entfernen, „Verlauf leeren“ inklusive Variablen.
- Mehrere Sheets in der gemeinsamen Workspace-Ablage (`app: 'math'`,
  `kind: 'math.sheet'`): Rail mit Wechsel und Löschen, editierbarer Name,
  JSON-Export, Autosave (600 ms) und Flush beim Verlassen.

**Plotter**
- Bis zu vier Kurven mit eigener Farbe, Sichtbarkeit und Term.
- Sampling mit 700 Punkten; Segmentbruch an Definitionslücken und senkrechten
  Asymptoten, Clipping an der Zeichenfläche.
- Raster mit 1/2/5-Schritten, Achsen, Tick-Beschriftung, Zoom-Buttons und
  numerischen Bereichsfeldern (xmin/xmax/ymin/ymax).
- Hover-Crosshair mit x/y und f(x) für jede sichtbare Kurve.

**Grenzen:** kein Gleichungslöser mit Rechenweg, kein Einheiten-Umrechner,
keine Tabellen/Regression/CSV, kein Touch-Pinch im Plot.

### Pics — implementiert (intern `pics`)

**Editor `/pics/:id` — Rasterbildbearbeitung nach Kalki-Vorbild**
- **Werkzeugleiste** links: Hand/Verschieben, Auswahl (Rechteck, Ellipse,
  Lasso), Rechteck, Ellipse, Dreieck, rechtwinkliges Dreieck, Linie, Text,
  Stift, Pinsel, Marker, Radierer, Pipette, Füllen und Verlauf.
- **Malen auf dem Raster**: runde Pinselspitzen, Deckkraft 5–100 %, Marker mit
  transparenter Farbe, Radierer löscht nach Transparenz. Formen wahlweise als
  Kontur oder gefüllt, mit Stärke und durchgezogenem, gestricheltem oder
  gepunktetem Rand; Linien werden frei gezogen. Vorschau während des Zugs
  über einen Snapshot des Arbeitsbilds.
- **Text**: Klick setzt eine Inline-Eingabe direkt auf die Leinwand, Enter
  übernimmt (Shift+Enter für Zeilen), Esc verwirft; 22 Fonts, 8–128 px, fett,
  Farbe und Deckkraft. Der Text wird ins Raster gebacken.
- **Pipette** liest die Pixelfarbe unter dem Cursor, **Füllen** flutet
  zusammenhängende Flächen (Toleranz 40), **Verlauf** zieht einen linearen
  Verlauf von Vorder- zu Hintergrundfarbe über die ganze Fläche.
- **Auswahl**: Rechteck, Ellipse oder Lasso mit Marching-Ants-Overlay in
  konstanter Bildschirmstärke; Zuschneiden auf die Auswahl, Kopieren und
  Einfügen über eine interne Zwischenablage, Löschen der Auswahl (Entf) bzw.
  der ganzen Fläche ohne Auswahl.
- **Farben**: 42-Farben-Palette aus Kalki, Vorder- und Hintergrundfarbe mit
  Tausch und freien Farbwählern; Rechtsklick auf ein Feld setzt die
  Hintergrundfarbe.
- **Bildoperationen**: 90°-Drehungen in beide Richtungen, horizontales und
  vertikales Spiegeln, Leinwandgröße ändern, neue leere Leinwand (1280 × 800,
  weiß oder transparent), Bild öffnen/ersetzen per Datei oder Drag-and-drop.
  Alle Operationen arbeiten zerstörend auf dem Arbeitsbild; **Undo/Redo**
  führt bis zu 24 Raster-Snapshots zurück.
- **Effekte** (Menü „Effekte“): Invertieren, Graustufen, Sepia, Weichzeichnen,
  Glätten, stark Glätten, Schärfen, Unscharf maskieren, Detail, Relief,
  Kanten finden, Kontur, Kanten betonen, wärmer, kälter – eigene Pixel- und
  Faltungsroutinen (Box-Blur, Sobel, Kernel) ohne Bibliothek.
- **Anpassungen** bleiben live als Canvas-Filter (Helligkeit, Kontrast,
  Sättigung, Weichzeichnen, Graustufen, Sepia) und lassen sich mit
  „übernehmen“ ins Bild backen.
- **Ansicht**: Zoom 5–800 % (Buttons, Strg/Meta+Mausrad, Einpassen mit
  ⌘/Strg+0), Pan per Handwerkzeug, Leertaste, Mitteltaste oder Mausrad;
  karierter Transparenz-Hintergrund, Bild in Bildschirmkoordinaten zentriert.
- **Scharfe Darstellung**: Die sichtbare Leinwand rendert in Geräteauflösung
  (`Anzeigebreite × devicePixelRatio`, also inklusive UI-Zoom), sodass das
  Bitmap nicht durch CSS-Skalierung verwischt. Bei extremem Zoom wird die
  Backing-Größe auf 2× bzw. 12 Megapixel gedeckelt und dann pixelgenau
  (`image-rendering: pixelated`) statt weichgezeichnet dargestellt.
  Zeigerkoordinaten werden auf Bildpixel umgerechnet; Inline-Text sitzt auch
  bei jedem Zoom exakt an der Klickposition.
- **Export**: PNG in voller Auflösung inklusive Anpassungen, JPG auf Weiß
  geflattet; Autosave (700 ms Debounce) in IndexedDB, Speicherstatus in der
  Leiste, Flush beim Verlassen.
- Alte Datensätze mit `rotate`/`flipX`/`flipY` werden beim Öffnen einmalig ins
  Raster gebacken und auf 0 zurückgesetzt; `src` ist danach das Arbeitsbild.
- Ohne Bild zeigt der Editor eine Drop-Fläche mit „Bild wählen“ und „Neue
  Leinwand“; die Werkzeuge sind dann deaktiviert.
- Kurzbefehle: V/H/P/B/M/E/T/R/O/L/G/F/K, ⌘/Strg+Z und ⇧⌘/Strg+Z,
  ⌘/Strg+C/V, Entf, ⌘/Strg+0, +/−, Esc hebt die Auswahl auf.

### Vector — implementiert (intern `vector`)

**Editor `/vector/:id`**
- Eigene Zeichenfläche (1280 × 800) mit Rechteck, Ellipse, Linie und Text;
  Ziehen erzeugt Formen, Klick setzt Text, Auswahl verschiebt Objekte.
- Inspector: X/Y/B/H, Radius, Füllung, Kontur und Konturstärke, Text und
  Schriftgröße, Hintergrundfarbe; Ebenen nach vorn/hinten, Duplizieren,
  Löschen.
- Undo/Redo (60 Snapshots), Tastatur: Entf, Esc, ⌘/Strg+Z, ⇧⌘/Strg+Z.
- SVG-Export (echtes Vektor-SVG mit Titel und Hintergrund), Autosave und
  Flush beim Verlassen.
- Neue Grafiken starten leer (keine Beispielformen); die Fläche zeigt nur
  Hintergrund, Raster und das Auswahlwerkzeug.

### Yuga — implementiert

**Dashboard `/yuga`**
- Angepinnte Dateien aus dem Files-Workspace (Pin-Symbol in jeder Dateizeile),
  zuletzt geöffnete Dateien, offene Tasks, heutige Termine und Mail-Entwürfe.
- Schnellaktion „Neue Datei“ öffnet direkt das Neu-Menü im Files-Hub.

**Kalender `/yuga/calendar`**
- Monatsraster mit Wochenstart Montag, Heute-Sprung und Tagesauswahl.
- Termine pro Tag anlegen und löschen; Persistenz über den gemeinsamen
  Prefs-Store (kein Server).

**Tasks `/yuga/tasks`**
- Aufgaben anlegen, abhaken, löschen; Filter Offen/Alle; Zähler und
  Erledigt-Darstellung.

**Datenbanken `/yuga/databases`**
- Alle Workspace-Dateien als Tabelle mit Name, App, Typ, Größe und Datum,
  Suche über Name/App/Typ und Direktlink in den jeweiligen Editor.

**E-Mail `/yuga/mail`**
- Lokale Entwürfe mit An, Betreff und Text; Speichern und Löschen.
  Bewusst ohne Versand oder Konto – die Oberfläche kennzeichnet das.

### Fenster & Taskleiste

**Taskleiste**
- Ersetzt die früheren Topbar-Links. Sie liegt fest am unteren Rand, ist
  normalerweise ausgeblendet und fährt bei Annäherung an den unteren Rand
  heraus; ein kleiner Griff bleibt sichtbar.
- Shortcut: **Strg/Cmd+Shift+Leertaste** schaltet sie um, Esc schließt sie.
- Einträge: Dashboard, Dateien, Kalender, Tasks, Datenbanken, E-Mail und
  Neue Datei. Im Desk öffnen sie jeweils einen Tab im obersten Fenster.
- **Dauerhaft sichtbar** auf den Arbeitsseiten Dateien, Dashboard, Kalender,
  Tasks, Datenbanken und E-Mail: Solange der oberste Tab eine dieser Seiten
  ist, blendet die Leiste nicht aus. Bei Dokument-Tabs (Text, Canvas, Stage,
  Math, Pics, Vector) greift wieder das automatische Ausblenden. Der Desk
  meldet die aktive Route über `yuga:desk-active` an die Shell.

**Fenster `/desk` — Standardmodus**
- Die App startet direkt hier; Topbar und Desk-Kopf sind entfernt. Ohne `p0`
  enthält der Desk den Startseiten-Tab „Dateien“.
- Jede top-level Route (`/text/:id`, `/yuga/tasks`, …) wird automatisch zu
  `/desk?p0=…` und damit zu einem Tab; iframes behalten den eingebetteten
  Modus auch nach interner Navigation.
- **Tabs pro Fenster**: Jedes Fenster hat eine Tab-Leiste mit Plus-Button,
  der direkt einen neuen **Dateien**-Tab öffnet, Tab-Schließen,
  „Fenster füllen“ und Fenster-Schließen. Ein Auswahlmenü für Kernseiten und
  zuletzt genutzte Dateien gibt es nicht mehr.
- **Tab herausziehen**: Ein Tab lässt sich aus der Leiste ziehen; ein
  Snap-Overlay zeigt „Ganz“, „Links“, „Rechts“ und die vier Viertel. Nach dem
  Ablegen wird daraus ein eigenes Fenster; der Rest-Tab bleibt im Quellfenster
  und rückt in die komplementäre Hälfte.
- **Tab in ein anderes Fenster ziehen**: Beim Ziehen auf ein bestehendes
  Fenster wird dieses hervorgehoben; beim Ablegen wandert der Tab dorthin und
  wird aktiv. Ein leer gewordenes Quellfenster schließt sich.
- **Randlos**: Ein einzelnes Full-Size-Fenster hat keinen Rahmen, keine
  Rundung und keinen Schatten. Geteilte Fenster liegen exakt auf ihren
  Rasterflächen, ohne 4-px-Lücken.
- **Größe ändern**: Acht unsichtbare Griffe an Kanten und Ecken skalieren das
  Fenster; Mindestgröße 220 × 120 px. Die Proportionen bleiben relativ zum
  Desk, „Fenster füllen“ setzt wieder 100 % × 100 %.
- Jedes Fenster lädt seinen aktiven Tab in einem eingebetteten iframe ohne
  doppelte Topbar/Taskleiste.
- Shortcuts: **Strg/Cmd+Alt+1/2/4** ordnen den Desk als 1/2/4-Fenster-Layout
  neu an und behalten alle Tabs; **Strg/Cmd+Alt+0** führt dasselbe
  Einzelansicht-Layout aus.
- Kein Dokument-Terminal und kein Quellcode-Button mehr in der Oberfläche.

### UI-Skalierung

Die gesamte Oberfläche nutzt `zoom: var(--ui)` auf `#root` (`--ui: 1.14`),
damit Typografie und Bedienelemente auf großen Displays größer wirken. Die
Root-Fläche wird per `calc(100% / var(--ui))` kompensiert; Vollhöhen,
Overlays, Presenter, Scrims und der Fortschrittsbalken rechnen ebenfalls mit
`--ui`, sodass kein horizontales Scrollen entsteht.

### Schnelle Navigation

- **Fortschrittsbalken** (`src/lib/progress.ts`, `components/ProgressBar.tsx`):
  startet bei jedem Routenwechsel, bleibt bei 90 % stehen, solange Lazy-Chunks
  oder IndexedDB-Daten laden, springt dann auf 100 % und blendet aus. Seiten
  melden ihre Arbeit über `useProgressTask`; ein Watchdog verhindert, dass der
  Balken hängen bleibt.
- **Suspense innerhalb der Shell**: Die Taskleiste bleibt bedienbar, während
  ein Editor-Chunk lädt, statt die ganze Seite zu ersetzen.
- **Skeletons** für Text-/Canvas-, Stage- und Files-Listen, solange IndexedDB liest.
- **Schriften**: Das große Google-Fonts-Stylesheet wird nicht mehr
  render-blockierend geladen (`media="print"` + `onload`), sodass der erste
  Aufbau sofort mit gebündelten Fonts und System-Fallbacks erscheint.
- Vite ignoriert `.tmp-*`-Ordner im Watcher; Testprofile im Projektordner
  crashten den Dev-Server zuvor mit `EBUSY`.

### Infrastruktur für die anderen Apps

- **App-Registry** (`src/lib/apps.ts`): Name, Tagline, Beschreibung, Akzentfarbe,
  Kategorie, Status, Route, Glyph — eine Quelle für Taskleiste, Command Palette,
  Files-Filter und App-Seiten.
- **Gemeinsamer Workspace** (`src/lib/storage.ts`): IndexedDB `yuga-workspace`
  mit `files`-Store (`id`, `app`, `name`, `kind`, `createdAt`, `updatedAt`,
  `data`, `meta`) und `prefs`-Store. Jede App kann Dateien lesen/schreiben;
  ein Event (`yuga:files-changed`) aktualisiert Listen live.
- **Fallback** auf In-Memory und `localStorage`-Preferences, falls IndexedDB
  nicht verfügbar ist; Migration eines alten `yuga:files`-Prototyps.
- **Design-System** (`src/styles/global.css`): Chromefarben aus der Stage-
  Inspiration, Hairline-Rahmen, Mono-Labels, Akzent pro App, Buttons, Chips,
  Popover, Dialoge, Toast, Command-Palette.
- **Shell & Navigation** (`src/components/Shell.tsx`): App-Kontext ohne
  Topbar, Taskleiste (`components/Dock.tsx`), Fenster-Shortcuts, globale
  Befehlspalette (⌘/Strg+K), Toast-Host.
- **Yuga-Daten** (`src/yuga/types.ts`): Tasks, Termine und Mail-Entwürfe liegen
  im `prefs`-Store (`yuga:tasks`, `yuga:calendar`, `yuga:mail`); Pins unter
  `yuga:pins`. Kein neues Dateiformat nötig.
- **Math** nutzt Registry, Shell, Storage, Design-Tokens und denselben
  Akzent-pro-App-Ansatz; Engine und Plotter sind app-spezifisch.
- **Yuga** nutzt Registry, Shell, Storage-Prefs und Design-Tokens; Dashboard,
  Kalender, Tasks, Datenbankansicht und Mail sind app-spezifisch.
- **Stage** nutzt dieselbe Registry, Shell, Storage-API, Design-Tokens,
  Geometrie und Export-Grundlagen; nur Store, Editor, Inspector und Presenter
  sind app-spezifisch.
- **Pics und Vector** teilen Registry, Shell, Storage, Ladebalken und
  Autosave-Muster; Bildverarbeitung und SVG-Modell sind app-spezifisch.

## 2. Framework-Entscheidung

**React 19 + TypeScript + Vite** statt Flutter Web.

Begründung:
- Text braucht DOM-Textbearbeitung, echte Auswahl/Caret, Contenteditable und
  Tiptap — im Web ist das reifer und barriereärmer als eine Flutter-Web-App.
- Vite liefert schnelle Builds und Code-Splitting; Editoren und Apps werden
  lazy geladen und bei Hover vorgewärmt (Initial-Bundle ca. 340 kB,
  DocEditor ca. 550 kB, Stage ca. 46 kB, Math ca. 23 kB, Pics ca. 40 kB,
  Vector ca. 12 kB separat). Damit bleibt der Einstieg leichtgewichtig.
- Das Design-System profitiert von CSS (Custom Properties, `color-mix`,
  Grid, Print-Styles) — passend zu Stage/Inspo.
- Alles ist statisch hostbar (Cloudflare Pages/Workers oder eigener Webserver)
  und benötigt keinen Backend-Zwang.

Verwendete Bibliotheken: React, React Router, Zustand, idb, Tiptap
(StarterKit, TextStyle, Color, FontFamily, TextAlign, Highlight, Placeholder,
TableKit, TaskList, Image), lucide-react, @fontsource.

## 3. Architektur

```
src/
  App.tsx                 Routen, Lazy-Loading des Editors
  components/
    Shell.tsx             App-Shell, Fenster-Shortcuts, Toast
    Dock.tsx              untere Taskleiste mit Auto-Reveal
    CommandPalette.tsx    ⌘K-Navigation, Fenster und Aktionen
    ProgressBar.tsx       globaler Ladebalken
    PageFallback.tsx      Suspense-Fallback und Listen-Skeletons
    Pop.tsx               kleines Popover-Primitive
    Toast.tsx             Toast-Host
  lib/
    apps.ts               App-Registry (eine Quelle der Wahrheit)
    storage.ts            IndexedDB-Workspace + Prefs + Events
    desk.ts               Fenster-Layouts und /desk-URLs
    fileRoutes.ts         Datei → Editor-Route
    progress.ts           Ladebalken-Store + Hooks für Routen und Daten
    lazyRoutes.ts         Lazy-Editoren und Chunk-Prefetch
    palettes.ts           10 Dokument-Paletten, Swatches
    fonts.ts              Font-Katalog und CSS-Stacks
    utils.ts              IDs, Debounce, Download, Slugify
    toast.ts              Toast-Event
  yuga/
    types.ts              Tasks, Termine, Mail-Entwürfe, Pref-Keys
  doc/
    types.ts              Doc, Seitenformate/-geometrie, Elements, Connections
    model.ts              neue leere Dokumente/Seiten, Markdown
    store.ts              Zustand-Editor-Store + Canvas-Historie
    geometry.ts           Formen, Linien, Verbindungen, Bounds
    pageExtensions.ts     FontSize/LineHeight für Tiptap
    PageEditor.tsx        mehrseitiger Tiptap-Workspace, Format-Toolbar,
                          Seitenleiste, Seiteneinrichtung, Auto-Paginierung
    CanvasEditor.tsx      Canvas-Engine, Werkzeuge, Gesten
    Inspector.tsx         Eigenschaften, Palette, Ebenen, Verbindungen
    export.ts             HTML/Markdown/SVG/PNG/Druck
    editorBridge.ts       Editor-Referenz für Status
  stage/
    types.ts              StageDeck, StageSlide, 16:9-Konstanten
    model.ts              neue leere Decks, Excerpt
    store.ts              Zustand-Deck-Store, Folien- und Elementaktionen
    SlideView.tsx         Element-Renderer für Bühne, Thumbnails, Presenter
    StageInspector.tsx    Objekt-, Folien- und Deck-Eigenschaften
    Presenter.tsx         Vollbild-Präsentation mit Tastatursteuerung
    export.ts             HTML/Druck und JSON
  math/
    engine.ts             Tokenizer, Parser, Evaluator, Zahlformat, Sampling
    types.ts              MathSheet, MathFunction, MathView, MathEntry
    model.ts              neue Sheets, Workspace-Datei, Excerpt
    Plot.tsx              SVG-Plot mit Raster, Achsen, Hover-Readout
  pics/
    types.ts              PicsDoc, Filter-Defaults
    model.ts              neue Bilder, Workspace-Datei, Excerpt
    ops.ts                Auswahl, Zuschnitt, Drehen/Spiegeln, Füllen,
                          Filter-Backen, 15 Pixel-Effekte, Farbpalette
  vector/
    types.ts              VectorDoc, Rect/Ellipse/Line/Text
    model.ts              neues leeres Dokument, SVG-Export
  routes/
    FilesPage.tsx            Files-Landing, Dateimanager, Pins, Anlegen/Öffnen
    DocEditor.tsx         Text-/Canvas-Editor (gemeinsamer Code)
    StageEditor.tsx
    MathPage.tsx           Math-App (interner Name)
    PicsPage.tsx           Raster-Editor: Werkzeuge, Auswahl, Effekte, Export
    VectorPage.tsx         SVG-Editor, Inspector, SVG-Export
    YugaPage.tsx           Dashboard, Kalender, Tasks, Datenbank, Mail
    DeskPage.tsx           Tab-Fenster, Drag-out und Snap-Platzierung
  styles/
    global.css            Basis, Shell, App-Seiten, UI-Zoom, Embed-Modus
    doc.css              Text-/Canvas-Editor, Tiptap, Canvas
    stage.css             Stage-Rail, Bühne, Inspector, Presenter
    math.css              Rechner, Keypad, Verlauf, Plot, Sheet-Rail
    pics.css              Bildbühne, Slider-Panel, Drop-Fläche
    vector.css            Werkzeugleiste, SVG-Bühne, Inspector
    yuga.css              Dashboard, Kalender, Tasks, Tabelle, Mail
    dock.css              untere Taskleiste
    desk.css              Tab-Leisten, Fenster, Snap-Overlay
```

### Datenmodell (Auszug)

```ts
Doc = {
  version: 1,
  mode: 'page' | 'canvas',
  palette: string,          // paper, ink, mono, cobalt, …
  page: JSONContent,        // Tiptap (Text: erste Seite)
  pages?: JSONContent[],    // Text: ein Eintrag pro Seitenblatt
  pageSetup?: {             // Text: a4 | letter | a5, Hoch-/Querformat, Ränder
    format, orientation, margin
  },
  elements: DocElement[],  // note | shape | stroke | line | image | table | code
  connections: { id, from, to }[],
  view: { x, y, zoom },
  defaultFont, defaultFontSize
}
```

```ts
StageDeck = {
  version: 1,
  theme: string,            // palette id für Grund, Ink und Akzent
  title?: string,
  slides: [{
    id: string,
    background?: string,    // optionaler Folienhintergrund
    notes?: string,         // Sprechernotizen
    elements: DocElement[] // dieselben Typen wie Text/Canvas
  }]
}
```

```ts
MathSheet = {
  version: 1,
  vars: Record<string, number>,   // a = 3, ans
  history: { id, expression, result, ok, at }[],
  functions: { id, expression, color, visible }[],
  view: { xmin, xmax, ymin, ymax },
  degrees: boolean
}
```

```ts
PicsDoc = {
  version: 1,
  src: string,                    // Data-URL des aktuellen Arbeitsbilds
  width: number, height: number,
  rotate: 0 | 90 | 180 | 270,     // nur noch Altbestand, beim Öffnen gebacken
  flipX: boolean, flipY: boolean, // dito
  brightness, contrast, saturation, blur, grayscale, sepia: number
}
```

```ts
VectorDoc = {
  version: 1,
  width: 1280, height: 800,
  background: string,
  shapes: ({ kind: 'rect' | 'ellipse', x, y, w, h, fill, stroke, strokeWidth }
        | { kind: 'line', x1, y1, x2, y2, stroke, strokeWidth }
        | { kind: 'text', x, y, text, fontSize, fontFamily, fill })[]
}
```

Canvas-Koordinaten sind weltbasiert; der Viewport wird als
`translate(x,y) scale(z)` auf eine Welt-Div gelegt. Striche und Linien liegen in
einem SVG, Notizen/Bilder/Tabellen/Code in HTML. Die Auswahl-Overlays und
Resize-Griffe liegen ebenfalls in Weltkoordinaten. Jede Änderung erzeugt ein
neues Dokumentobjekt (Immutabilität), was Undo/Redo und Autosave vereinfacht.

### Speicherung

`WorkspaceFile` ist die gemeinsame Einheit aller Apps. Text legt dort
`app: 'text'`, `kind: 'text.page'` und `data: Doc` ab; Canvas nutzt
`app: 'canvas'`, `kind: 'canvas.doc'` und dasselbe `Doc`-Modell; Stage nutzt
`app: 'stage'`, `kind: 'stage.deck'` und `data: StageDeck`; Math
`app: 'math'`, `kind: 'math.sheet'` und `data: MathSheet`; Pics `app: 'pics'`,
`kind: 'pics.image'` und `data: PicsDoc`; Vector `app: 'vector'`,
`kind: 'vector.drawing'` und `data: VectorDoc`. Files listet dieselben
Datensätze, zeigt Größe/App/Typ, öffnet alle Editoren und importiert die
JSON-Formate. Einmalig migriert `src/lib/legacy.ts` alte Datensätze auf dieses
Schema.

Yuga legt seine kleinen Daten nicht als Dateien, sondern im `prefs`-Store ab:
`yuga:pins` (Datei-IDs), `yuga:tasks`, `yuga:calendar` (Map `YYYY-MM-DD` →
Termine) und `yuga:mail`. Damit tauchen Tasks und Entwürfe nicht im
Dateimanager auf und überleben trotzdem Reloads.

## 4. Verifikation

Ausgeführt:
- `npx tsc --noEmit` — erfolgreich.
- `npm run build` — erfolgreich (Vite 6; Initial-Bundle ~340 kB / 105 kB gzip,
  DocEditor-Chunk ~550 kB, Stage ~46 kB, Math ~23 kB, Pics ~8 kB, Vector ~12 kB;
  die Vite-Warnung für Chunks > 500 kB bleibt).
- Headless-Chrome-Smoke-Test 0.5 (27 Checks, frisches Profil):
  - Taskleiste geschlossen/offen, per Griff, Annäherung und Tastatur;
    alle sieben Einträge; „Neue Datei“ öffnet das Files-Neu-Menü.
  - **Yuga**: Dashboard, Tasks mit Reload-Persistenz, Termin, Mail-Entwurf,
    Datenbankansicht; Pin erscheint auf dem Dashboard.
  - **Leere neue Dokumente**: Vector 0 Objekte, Stage 1 Folie ohne Elemente,
    Text- und Canvas-Dokumente ohne Elemente, Math ohne Funktionen/Verlauf
    (per IndexedDB).
  - Eingebettete Fenster ohne Topbar/Taskleiste; Strg+Alt+2/4; Strg+Alt+0.
- Headless-Chrome-Smoke-Test 0.6 (15 Checks, frisches Profil):
  - Kein GitHub-Link und kein Terminal-Button mehr.
  - Zwei Startfenster; Fenster schließen; Tab über das Plus-Menü hinzufügen.
  - Tab per synthetischem Drag aus der Leiste auf „Links“ ziehen: neues
    Fenster, Quellfenster rückt in die rechte Hälfte, Tabs bleiben erhalten.
  - Einzeltab eines Fensters nach „Rechts oben“ ziehen: Quellfenster
    verschwindet, das neue Fenster übernimmt die Viertelfläche; Snap-Vorschau
    erscheint beim Überfahren.
  - Mobiler Overflow-Check (390 × 844) und keine Konsolen-Exceptions.
  - Frühere Läufe deckten Text/Canvas, Stage, Math, Pics, Vector und den
    Ladebalken ab; diese Feindetails wurden in 0.6 nicht erneut durchgeklickt.
- Headless-Chrome-Smoke-Test 0.7 (16 Checks, frisches Profil):
  - Neu-Menü enthält Text und Canvas getrennt, keine kombinierte Dokument-App mehr.
  - Text legt `app: 'text'`, `kind: 'text.page'`, Modus `page` an; Canvas
    `app: 'canvas'`, `kind: 'canvas.doc'`, Modus `canvas`.
  - Der Editor hat keinen Modus-Umschalter mehr; die jeweilige Datei öffnet
    nur in ihrer App.
  - Files-Zeilen zeigen „Text · Dokument“ und „Canvas · Infinite Canvas“;
    keine alten App-IDs sichtbar.
  - Filter `?app=text` und `?app=canvas` funktionieren.
  - Migrationstest: künstlich eingefügte Vor-Split-Datensätze werden beim
    Öffnen auf Text/Canvas umgeschrieben und lassen sich im richtigen Editor
    öffnen.
  - Keine Konsolen-Exceptions in diesem Lauf.
- Headless-Chrome-Smoke-Test 0.7.1 (19 Checks, frisches Profil):
  - Start landet direkt auf `/desk?layout=1&p0=/`; ein Fenster, ein Tab
    „Dateien“, Files rendert im eingebetteten Tab.
  - Der frühere Fenster-Button ist aus der Topbar entfernt.
  - Der Startseiten-Tab lässt sich sofort per Drag auf die rechte Hälfte
    ziehen; Snap-Vorschau und Platzierung funktionieren ohne Vorbereitung.
  - Ein Fenster lässt sich an seiner Titelleiste frei verschieben.
  - Taskleiste öffnet Dashboard als Tab, ohne `/desk` zu verlassen.
  - „Neue Datei“ öffnet einen weiteren Tab samt Neu-Menü.
  - Strg+Alt+4 erzeugt vier Fenster, Strg+Alt+1 führt sie wieder zusammen,
    ohne Tabs zu verlieren.
  - Deep Link `/yuga/tasks` wird als Desk-Tab geöffnet; `/desk?p0=/yuga`
    stellt den Tab nach Reload wieder her.
  - Text-Anlage aus dem Files-Tab heraus bleibt im Desk; der Tab-Titel folgt
    der internen Navigation.
  - Keine Konsolen-Exceptions.
- Headless-Chrome-Smoke-Test 0.7.2 (11 Checks, frisches Profil):
  - Keine Topbar, kein Yuga-Label und kein Befehlspalette-Button mehr.
  - Kein Desk-Kopf mit „FENSTER“, Fenster-/Tab-Zähler oder „Neues Fenster“.
  - Startseiten-Tab und Taskleiste bleiben erhalten.
  - Der Desk füllt die volle Viewport-Höhe.
  - **Strg+K** öffnet die Befehlspalette weiterhin.
  - Yuga-Bereichsleiste und Seitenüberschriften sind auf Dashboard und
    Kalender entfernt; die Inhalte rendern normal.
  - Keine Konsolen-Exceptions.
- Headless-Chrome-Smoke-Test 0.7.3 (10 Checks, frisches Profil):
  - Ein einzelnes Fenster füllt Breite und Höhe zu 100 %.
  - Kein Rahmen, keine Rundung und kein Schatten am Einzelfenster.
  - Zwei geteilte Fenster füllen exakt ihre 50-%-Hälften ohne Lücken.
  - Ein Tab lässt sich per Drag auf ein anderes Fenster ziehen, wird dort
    aktiver Tab und das leere Quellfenster verschwindet.
  - Der Reload-Button ist nicht mehr vorhanden.
  - Alte Top-/Desk-Leisten bleiben entfernt; keine Konsolen-Exceptions.
- Headless-Chrome-Smoke-Test 0.7.4 (6 Checks, frisches Profil):
  - Acht Resize-Griffe sind vorhanden.
  - Ziehen an der rechten Kante verkleinert die Breite und stellt den Rahmen
    wieder her.
  - Ziehen an der linken Kante verschiebt die Position und behält die rechte
    Kante bei.
  - „Fenster füllen“ stellt das randlose 100-%-Fenster wieder her.
  - Keine Konsolen-Exceptions.
- Headless-Chrome-Smoke-Test 0.8 (12 Checks, frisches Profil):
  - Pics lädt mit 15 Werkzeugen; „Neue Leinwand“ legt 1280 × 800 an.
  - Ein Pinselstrich per echter Maus landet auf der Leinwand (schwarzer
    Pixel an der Strichposition).
  - Rückgängig entfernt den Strich wieder (weißer Pixel).
  - Der Effekt „Invertieren“ dreht eine weiße Leinwand auf Schwarz.
  - Nach dem Autosave liegt das bearbeitete Bild als PNG-Data-URL mit
    1280 × 800 in IndexedDB.
  - Doppelklick öffnet Tabellenzellen inline (contenteditable); getippter
    Text wird beim Blur in `rows` übernommen.
  - Doppelklick öffnet auch den Codeblock inline; getippter Code wird beim
    Blur übernommen.
  - Keine Konsolen-Exceptions in diesem Lauf.
- Pics-Scharfzeichnungs-Test (3 Checks):
  - Backing-Store der Leinwand entspricht exakt Anzeigebreite ×
    devicePixelRatio, sowohl beim Einpassen (79 %) als auch bei 136 % Zoom;
    das Auswahl-Overlay hat dieselbe Auflösung.
  - Ein Pinselstrich bei 136 % trifft die geklickte Bildstelle (schwarzer
    Pixel), der Nachbarbereich bleibt weiß.
  - Die Inline-Text-Eingabe sitzt bei Zoom exakt an der Klickposition
    (Abweichung < 2 %).
- Headless-Chrome-Smoke-Test 0.9 (automatische Paginierung, frisches Profil):
  - 46 Absätze (1748 Wörter) auf einer A5-Seite ergeben 12 Seiten; Wortzahl
    exakt erhalten, alle Blätter 794 px hoch, kein Überlauf, Kopfzeilen
    „Seite n / 12“.
  - Ein einzelner Absatz mit 120 Sätzen (2640 Wörter) ergibt 18 Seiten; der
    Absatz wird an Zeilengrenzen geteilt, Wortzahl exakt erhalten, kein Blatt
    läuft über.
  - 14 weitere Absätze am Ende eintippen erzeugt zwei neue Seiten; der Cursor
    steht danach auf der letzten Seite (14/14).
  - Taskleiste ist auf dem Dateien-Tab offen und bleibt nach Wegziehen des
    Zeigers offen.
  - `+` in der Tab-Leiste legt direkt einen aktiven „Dateien“-Tab an, ohne
    Auswahlmenü.
  - Öffnen eines Textdokuments aus Dateien löst die Pin-Bindung, danach
    blendet die Taskleiste beim Wegziehen wieder aus.
  - Keine Konsolen-Exceptions.
- `npx tsc --noEmit` und `npm run build` nach 0.9 erfolgreich
  (Pics-Chunk ca. 40 kB, Initial-Bundle unverändert ~343 kB).

Nicht geprüft:
- Visuelle Detailabnahme (es wurde kein Screenshot-Review durchgeführt).
- Echte Downloads/PDF-Druck (inkl. Pics-PNG und Vector-SVG) in verschiedenen
  Browsern.
- Yuga auf Mobilgeräten im Detail (nur Overflow-Check für Desk).
- Interaktion zwischen mehreren Fenstern (z. B. dieselbe Datei doppelt) und
  iframe-Fokus/Tastaturführung.
- Touch-Variante des Tab-Herausziehens und freies Verschieben/Skalieren von
  Fenstern.
- Pics mit großen Fotos, Vector mit vielen Objekten (Performance-Benchmark
  fehlt).
- Safari/Firefox, Touch-/Pen-Eingabe, Barrierefreiheits-Audit.

## 5. Bewusste Grenzen / bekannte Lücken

- **Text und Canvas sind getrennt:** Eine Datei gehört fest zu einer App;
  es gibt keine eingebetteten Canvas-Karten in Text oder Text-Auszüge auf dem
  Canvas. Bestehende kombinierte Dokumente werden beim ersten Laden als Text
  oder Canvas eingeordnet; die jeweils andere Hälfte bleibt im Datenobjekt
  erhalten, wird aber nicht angezeigt.
- **DOCX/ODT-Export** fehlt; vorhanden sind HTML, Markdown, PDF, JSON, SVG, PNG.
- **Lasso-Auswahl**, Objekt-Radierer, Zirkel/Lineal, Form-Verbinden per Drag,
  Füllung/Muster, Bild-Zuschnitt und Seitengrößen auf dem Canvas fehlen noch.
- **Text-Paginierung** arbeitet auf Blockebene: Absätze werden an
  Zeilengrenzen und Wortenden geteilt, Listen, Tabellen, Zitate und Bilder
  wandern jedoch als Ganzes und können eine Seite überlaufen, wenn sie höher
  als das Blatt sind. Harte Seitenumbrüche, Spalten, unterschiedliche Formate
  pro Seite und editierbare Kopf-/Fußzeilentexte fehlen. Jede Seite hat einen
  eigenen ProseMirror-Undo-Verlauf; automatische Umbrüche landen nicht in der
  Historie.
- **Kollaboration/Cloud** ist nicht implementiert. Alles ist lokal; es gibt
  keine Konten, kein Sync, keine Server-API. Der statische Build ist aber
  Cloudflare-/Self-host-ready.
- **Schriften** außerhalb der gebündelten (Inter, Space Grotesk, JetBrains
  Mono) kommen über Google Fonts; offline greift der Fallback. Instrument Serif
  wurde vollständig entfernt (auch aus den Stage-Standardtexten und Exporten);
  Serif-Texte nutzen Newsreader.
- **Mobile**: Inspector ist standardmäßig geschlossen und per Button
  erreichbar; Canvas-Gesten sind für Maus/Trackpad optimiert, Touch-Pinch
  fehlt.
- **Undo im Textmodus** läuft über ProseMirror, Undo im Canvas über die eigene
  Snapshot-Historie; ein gemeinsamer appweiter Verlauf existiert nicht.
- **Stage**: keine Übergänge/Animationen, keine Master-Layouts oder
  wiederverwendbaren Komponenten, kein Presenter-Fenster mit Timer und
  Notizen, keine Rotation, kein Bild-Zuschnitt, kein SVG/PNG je Folie und
  keine interaktive Navigation im HTML-Export (statische Folien bzw. Druck).
  Sprechernotizen sind nur im Editor sichtbar.
- **Stage mobil** zeigt die Folien als horizontale Leiste; Touch-Pinch und
  Pinch-Zoom fehlen, wie in Canvas. Der Inspector wird dort als Overlay
  eingeblendet.
- **Pics** speichert das Arbeitsbild als PNG-Data-URL im Workspace; jede
  Änderung schreibt das komplette Bild neu, sehr große Bilder treiben damit
  die IndexedDB-Größe und die Undo-Snapshots (max. 24) hoch. Es gibt keine
  Ebenen, Masken, Zauberstab-Auswahl, Zuschneidegriffe, weichen Pinsel mit
  Druck, Farbverlaufs-Editor oder nachträgliche Textbearbeitung – Text wird
  beim Setzen gerastert. Die Auswahl-Zwischenablage ist intern, nicht die
  System-Zwischenablage; Effekte wirken immer auf das ganze Bild. WebP- und
  SVG-Export fehlen.
- **Vector** kennt nur Rechteck, Ellipse, Linie und Text; keine Pfade,
  Stiftwerkzeug,Gruppierung, Rotation, Farbverläufe oder Import bestehender
  SVGs. Text wird nicht umgebrochen, das SVG nutzt System-/Webfonts ohne
  Einbettung.
- **Math**: kein Gleichungslöser mit Rechenweg, kein Einheiten-Umrechner,
  keine Tabellen/Regression/CSV, keine Ableitungen/Integrale und kein
  Touch-Pinch im Plot. Die Engine kennt nur reelle Zahlen (keine komplexen
  Zahlen, keine Matrizen).
- **Stage-Export** bettet Schriften nicht ein; die HTML-Datei lädt Web-Fonts
  online und fällt offline auf Systemschriften zurück. Der Druckdialog öffnet
  nach 350 ms – bei langsamen Fonts kann ein zweiter Druck nötig sein.
- JSON-Import in Files legt Text-/Canvas-Dokumente, Stage-Decks, Math-Sheets, Bilder
  und Grafiken an; Pics und Vector exportieren selbst noch kein JSON.
- **Yuga** ist lokal und bewusst schlank: E-Mail hat keinen Versand, die
  Datenbankansicht ist read-only (keine eigenen Objekttypen/Felder), der
  Kalender kennt keine Wiederholungen und Tasks keine Projekte/Unteraufgaben.
  Alles liegt im Prefs-Store, nicht als Workspace-Datei.
- **Fenster** sind tabbasierte iframe-Fenster; Tabs lassen sich per Snap-Raster
  platzieren, Fenster an der Titelleiste frei verschieben, an Kanten/Ecken
  skalieren und füllen. Die Anordnung wird nicht als Sitzung gespeichert; die
  URL trägt nur das Startlayout. Fenster teilen sich dieselbe IndexedDB, aber
  nicht ihren React-Zustand.
- **Tab-Drag** nutzt native HTML5-Drag-and-Drop; auf Touch-Geräten gibt es
  dafür noch keine eigene Geste.
- **Taskleiste** öffnet per Annäherung an den unteren Rand, Klick auf den
  Griff oder Shortcut; sie ist keine native OS-Taskleiste und zeigt keine
  laufenden Fenster.
- Bereits vorhandene Workspace-Dateien behalten ihre früheren Beispielinhalte;
  nur neu angelegte Dokumente sind leer.

## 6. Starten und Deployment

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # dist/
npm run preview
```

**Cloudflare Pages:** Build-Command `npm run build`, Output `dist`. Die Datei
`public/_redirects` (`/* /index.html 200`) liegt bei, damit direkte Routen wie
`/text/:id` funktionieren. Alternativ als statische Dateien hinter nginx/Caddy
mit SPA-Fallback ausliefern. Kein Server, keine Datenbank, keine Secrets nötig.

## 7. Nächste Schritte

1. **Stage-Feinschliff**: Folien-Master und Komponenten, Übergänge,
   Presenter-Fenster mit Notizen/Timer, Rotation und Bild-Zuschnitt,
   PNG/SVG je Folie, Touch-Gesten.
2. **Text und Canvas koppeln**: eingebettete Canvas-Karten in Text-Dokumenten
   und verlinkte Text-Auszüge auf dem Canvas – ohne die Apps wieder zu
   verschmelzen.
3. **Math ausbauen**: Gleichungslöser mit Rechenweg, Einheiten-Umrechner,
   Wertetabellen mit Regression und CSV-Export, Ableitung/Integral numerisch,
   Plot-Pinch und Einbettung von Math-Karten in Text und Canvas.
4. **Files/Cloud**: optionaler Sync über Cloudflare (D1/R2) mit lokaler
   First-Write-Ablage und Konfliktstrategie.
5. **Canvas-Feinschliff**: Lasso, Objekt-Radierer, Verbinden per Drag,
   Touch-Pinch, Export mit echten Fonts, Auto-Layout für Notizen.
6. **Fenster & Yuga vertiefen**: Sitzungswiederherstellung, Snap an
   Bildschirmkanten, Touch-Tab-Drag, echte Datenbank-Objekte,
   Kalender-Wiederholungen und optionaler Mail-Versand über einen Provider.
7. **Qualität**: Tastatur-Fokusführung, ARIA für Toolbar/Canvas, Tests für
   Store-Historie, Geometrie und Math-Engine, Cross-Browser-Checks.
8. **Pics vertiefen**: Ebenen und Masken, Zauberstab, weiche Pinsel mit
   Stiftdruck, nachträgliche Textbearbeitung, WebP/SVG-Export und Anbindung
   an die System-Zwischenablage.
9. **Text-Feinschliff**: harte Seitenumbrüche am Cursor, Spalten, freie
   Kopf-/Fußzeilen und Seitenvorlagen.

---

Gebaut aus den Fragmenten in `Inspo/` (Stage-Paletten und Chrome-Sprache,
Yuga-Themes, Math-Aufbau, Vector/Flutter-Struktur) — ohne Flutter zu übernehmen.
