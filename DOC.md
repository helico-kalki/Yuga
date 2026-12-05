# Yuga — Umsetzungsdokumentation

Stand: 5. Dezember 2026 · Version 0.6.0

## 1. Was gebaut wurde

Eine lauffähige Website für die Yuga-Suite mit **Notes** (Text & Canvas),
**Math** (Rechner & Plotter), **Stage** (Präsentationen), **Pics**
(Bildbearbeitung) und **Vector** (SVG-Editor) als vollwertigen Werkzeugen.
**Files** ist der gemeinsame Datei-Hub und die Landing Page. Die
gemeinsame Infrastruktur für alle sieben Apps (Notes, Math, Stage, Yuga,
Files, Pics, Vector) steht: Routing, App-Registry, Design-System, lokaler
Workspace-Speicher, Dateimanager und Command-Palette.

Neu in 0.5: **Yuga** ist als echter Workspace live (Dashboard mit
angepinnten Dateien, Kalender, Tasks, Datenbankansicht und lokale
Mail-Entwürfe), die Topbar-Links sind durch eine automatisch einblendende
**Taskleiste** am unteren Rand ersetzt. Ein **Fenster-Manager** mit
Browser-Tabs öffnet Apps als frei platzierbare Fenster: Ein Tab aus der Leiste
ziehen, Ziel wählen (links, rechts, ganz oder eine Viertelfläche), fertig.
Neue Dokumente starten vollständig leer – ohne Seed-Elemente oder
Beispielinhalte. Dokument-Terminal und Quellcode-Button wurden entfernt.

Die internen App-IDs der ersten Version (`doc`, `math`, `files`, `pics`,
`vector`) bleiben in Registry, Speicher und Datenmodellen erhalten, damit
bestehende Workspace-Dateien weiter funktionieren; sichtbar sind nur die
neuen Namen und Slugs.

Die Website besteht aus:

| Route | Inhalt |
| --- | --- |
| `/`, `/files` | Files-Dateimanager als Landing Page (Einstieg in die Suite) |
| `/notes` | leitet auf Files mit Notes-Filter um (keine eigene Bibliothek) |
| `/notes/:id` | Notes-Editor (Rich-Text-Dokument oder Infinite Canvas) |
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
| `/desk` | Fenster-Manager: Tabs, mehrere Fenster und Snap-Platzierung |
| `/doc`, `/math`, `/files`, `/pics`, `/vector` | Legacy-Redirects auf die neuen Pfade |

### Notes — implementiert (intern `doc`)

**Dokumentmodell**
- Zwei Dokumenttypen bei der Erstellung: **Textdokument** (Text first) und
  **Infinite Canvas** (Draw first).
- Beide Inhalte (Tiptap-Dokument + Canvas-Elemente) werden im selben Dokument
  gespeichert; die Ansicht ist jederzeit umschaltbar, ohne Datenverlust.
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
- Stage nutzt dieselben Elementtypen wie Notes (Notiz/Text, Form, Linie, Bild,
  Tabelle, Code, Strich) und dieselbe Geometrie-Bibliothek.

**Dateiverwaltung (Files)**
- Stage hat keine eigene Bibliothek mehr: Decks werden in Files angelegt,
  gesucht, geöffnet, exportiert und gelöscht.
- Files bietet ein „Neu“-Menü für Textdokument, Infinite Canvas, Deck,
  Math-Sheet, Bild und Grafik; der Filter lässt sich per URL teilen
  (`/?app=stage`).
- `/stage` und `/notes` leiten auf den passenden Files-Filter um, damit alte
  Links weiter funktionieren.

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

**Editor `/pics/:id`**
- Bild per Klick oder Drag-and-drop wählen; die Quelle liegt als Data-URL im
  Workspace, das Original bleibt unangetastet.
- Echtzeit-Anpassungen auf einem Canvas: Helligkeit, Kontrast, Sättigung,
  Weichzeichnen (0–20 px), Graustufen und Sepia.
- Ausrichtung: 90°-Drehungen in beide Richtungen, horizontales und vertikales
  Spiegeln; die Canvas-Größe folgt der Drehung.
- Zurücksetzen auf die Standardwerte, Bild ersetzen, PNG-Export in Original-
  auflösung.
- Autosave (650 ms Debounce) mit Speicherstatus und Flush beim Verlassen.
- Ohne Bild zeigt der Editor eine Drop-Fläche; die Filter bleiben deaktiviert.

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
  Neue Datei (öffnet das Files-Neu-Menü).

**Fenster `/desk`**
- **Tabs pro Fenster**: Jedes Fenster hat eine Tab-Leiste mit Plus-Menü
  (Kernseiten und zuletzt genutzte Dateien), Tab-Schließen, Reload,
  „Fenster füllen“ und Fenster-Schließen.
- **Tab herausziehen**: Ein Tab lässt sich aus der Leiste ziehen; ein
  Snap-Overlay zeigt „Ganz“, „Links“, „Rechts“ und die vier Viertel. Nach dem
  Ablegen wird daraus ein eigenes Fenster; der Rest-Tab bleibt im Quellfenster
  und rückt in die komplementäre Hälfte.
- Jedes Fenster lädt seinen aktiven Tab in einem eingebetteten iframe ohne
  doppelte Topbar/Taskleiste.
- Shortcuts: **Strg/Cmd+Alt+1/2/4** öffnen 1/2/4 Fenster als Startlayout,
  **Strg/Cmd+Alt+0** kehrt zur ersten Pane zurück.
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
- **Suspense innerhalb der Shell**: Topbar und Taskleiste bleiben bedienbar,
  während ein Editor-Chunk lädt, statt die ganze Seite zu ersetzen.
- **Skeletons** für Notes-, Stage- und Files-Listen, solange IndexedDB liest.
- **Schriften**: Das große Google-Fonts-Stylesheet wird nicht mehr
  render-blockierend geladen (`media="print"` + `onload`), sodass der erste
  Aufbau sofort mit gebündelten Fonts und System-Fallbacks erscheint.
- Vite ignoriert `.tmp-*`-Ordner im Watcher; Testprofile im Projektordner
  crashten den Dev-Server zuvor mit `EBUSY`.

### Infrastruktur für die anderen Apps

- **App-Registry** (`src/lib/apps.ts`): Name, Tagline, Beschreibung, Akzentfarbe,
  Kategorie, Status, Route, Glyph — eine Quelle für Topbar, Command Palette,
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
- **Shell & Navigation** (`src/components/Shell.tsx`): schlanke Topbar,
  App-Kontext, Taskleiste (`components/Dock.tsx`), Fenster-Shortcuts,
  globale Befehlspalette (⌘/Strg+K), Toast-Host.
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
- Notes braucht DOM-Textbearbeitung, echte Auswahl/Caret, Contenteditable und
  Tiptap — im Web ist das reifer und barriereärmer als eine Flutter-Web-App.
- Vite liefert schnelle Builds und Code-Splitting; Editoren und Apps werden
  lazy geladen und bei Hover vorgewärmt (Initial-Bundle ca. 318 kB, Notes ca.
  559 kB, Stage ca. 46 kB, Math ca. 23 kB, Pics ca. 8 kB, Vector ca. 12 kB
  separat). Damit bleibt der Einstieg leichtgewichtig.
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
    Shell.tsx             Topbar, App-Shell, Fenster-Shortcuts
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
    types.ts              Doc, Elements, Connections
    model.ts              neue leere Dokumente, Markdown
    store.ts              Zustand-Editor-Store + Canvas-Historie
    geometry.ts           Formen, Linien, Verbindungen, Bounds
    pageExtensions.ts     FontSize/LineHeight für Tiptap
    PageEditor.tsx        Tiptap-Workspace + Format-Toolbar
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
  vector/
    types.ts              VectorDoc, Rect/Ellipse/Line/Text
    model.ts              neues leeres Dokument, SVG-Export
  routes/
    FilesPage.tsx            Files-Landing, Dateimanager, Pins, Anlegen/Öffnen
    DocEditor.tsx         Notes-Editor (interner Name)
    StageEditor.tsx
    MathPage.tsx           Math-App (interner Name)
    PicsPage.tsx           Canvas-Filtereditor, PNG-Export
    VectorPage.tsx         SVG-Editor, Inspector, SVG-Export
    YugaPage.tsx           Dashboard, Kalender, Tasks, Datenbank, Mail
    DeskPage.tsx           Tab-Fenster, Drag-out und Snap-Platzierung
  styles/
    global.css            Basis, Shell, App-Seiten, UI-Zoom, Embed-Modus
    doc.css              Notes-Editor, Tiptap, Canvas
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
  page: JSONContent,        // Tiptap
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
    elements: DocElement[] // dieselben Typen wie Notes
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
  src: string,                    // Data-URL der Quelle
  width: number, height: number,
  rotate: 0 | 90 | 180 | 270,
  flipX: boolean, flipY: boolean,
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

`WorkspaceFile` ist die gemeinsame Einheit aller Apps. Notes legt dort
`app: 'doc'`, `kind: 'doc.page' | 'doc.canvas'` und `data: Doc` ab;
Stage nutzt `app: 'stage'`, `kind: 'stage.deck'` und `data: StageDeck`; Math
`app: 'math'`, `kind: 'math.sheet'` und `data: MathSheet`; Pics `app: 'pics'`,
`kind: 'pics.image'` und `data: PicsDoc`; Vector `app: 'vector'`,
`kind: 'vector.drawing'` und `data: VectorDoc`. Files listet dieselben
Datensätze, zeigt Größe/App/Typ, öffnet alle Editoren und importiert die
JSON-Formate. Die internen IDs bleiben trotz neuer sichtbarer Namen stabil.

Yuga legt seine kleinen Daten nicht als Dateien, sondern im `prefs`-Store ab:
`yuga:pins` (Datei-IDs), `yuga:tasks`, `yuga:calendar` (Map `YYYY-MM-DD` →
Termine) und `yuga:mail`. Damit tauchen Tasks und Entwürfe nicht im
Dateimanager auf und überleben trotzdem Reloads.

## 4. Verifikation

Ausgeführt:
- `npx tsc --noEmit` — erfolgreich.
- `npm run build` — erfolgreich (Vite 6; Initial-Bundle ~334 kB / 104 kB gzip,
  Notes-Chunk ~559 kB, Stage ~46 kB, Math ~23 kB, Pics ~8 kB, Vector ~12 kB;
  die Vite-Warnung für Chunks > 500 kB bleibt).
- Headless-Chrome-Smoke-Test 0.5 (27 Checks, frisches Profil):
  - Taskleiste geschlossen/offen, per Griff, Annäherung und Tastatur;
    alle sieben Einträge; „Neue Datei“ öffnet das Files-Neu-Menü.
  - **Yuga**: Dashboard, Tasks mit Reload-Persistenz, Termin, Mail-Entwurf,
    Datenbankansicht; Pin erscheint auf dem Dashboard.
  - **Leere neue Dokumente**: Vector 0 Objekte, Stage 1 Folie ohne Elemente,
    Notes-Canvas 0 Elemente, Math ohne Funktionen/Verlauf (per IndexedDB).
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
  - Frühere Läufe deckten Notes, Stage, Math, Pics, Vector und den
    Ladebalken ab; diese Feindetails wurden in 0.6 nicht erneut durchgeklickt.

Nicht geprüft:
- Visuelle Detailabnahme (es wurde kein Screenshot-Review durchgeführt).
- Echte Downloads/PDF-Druck (inkl. Pics-PNG und Vector-SVG) in verschiedenen
  Browsern.
- Yuga auf Mobilgeräten im Detail (nur Overflow-Check für Desk).
- Interaktion zwischen mehreren Fenstern (z. B. dieselbe Datei doppelt) und
  iframe-Fokus/Tastaturführung.
- Touch-Variante des Tab-Herausziehens und freies Verschieben/Skalieren von
  Fenstern.
- Legacy-Redirects (`/doc`, `/math`, `/files`, `/pics`, `/vector`) wurden
  nicht separat durchgeklickt.
- Pics mit großen Fotos, Vector mit vielen Objekten (Performance-Benchmark
  fehlt).
- Safari/Firefox, Touch-/Pen-Eingabe, Barrierefreiheits-Audit.

## 5. Bewusste Grenzen / bekannte Lücken

- **Textdokument + Zeichnung:** Canvas-Elemente werden im Textmodus nicht
  angezeigt. Beide Daten existieren, die kombinierte Ansicht (Text first mit
  eingebetteten Canvas-Elementen) ist der nächste große Schritt.
- **DOCX/ODT-Export** fehlt; vorhanden sind HTML, Markdown, PDF, JSON, SVG, PNG.
- **Lasso-Auswahl**, Objekt-Radierer, Zirkel/Lineal, Form-Verbinden per Drag,
  Füllung/Muster, Bild-Zuschnitt und Seitengrößen fehlen noch.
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
  Pinch-Zoom fehlen, wie in Notes. Der Inspector wird dort als Overlay
  eingeblendet.
- **Pics** speichert das Quellbild als Data-URL im Workspace; sehr große
  Bilder treiben die IndexedDB-Größe entsprechend hoch. Es gibt noch keine
  Zuschneide-, Auswahl- oder Ebenenfunktionen und keinen JPEG/WebP-Export.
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
- JSON-Import in Files legt Notes-Dokumente, Stage-Decks, Math-Sheets, Bilder
  und Grafiken an; Pics und Vector exportieren selbst noch kein JSON.
- **Yuga** ist lokal und bewusst schlank: E-Mail hat keinen Versand, die
  Datenbankansicht ist read-only (keine eigenen Objekttypen/Felder), der
  Kalender kennt keine Wiederholungen und Tasks keine Projekte/Unteraufgaben.
  Alles liegt im Prefs-Store, nicht als Workspace-Datei.
- **Fenster** sind tabbasierte iframe-Fenster; sie lassen sich per Snap-Raster
  platzieren und füllen, aber (noch) nicht frei mit der Maus verschieben oder
  an Kanten skalieren. Die Anordnung wird nicht als Sitzung gespeichert; die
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
`/notes/:id` funktionieren. Alternativ als statische Dateien hinter nginx/Caddy
mit SPA-Fallback ausliefern. Kein Server, keine Datenbank, keine Secrets nötig.

## 7. Nächste Schritte

1. **Stage-Feinschliff**: Folien-Master und Komponenten, Übergänge,
   Presenter-Fenster mit Notizen/Timer, Rotation und Bild-Zuschnitt,
   PNG/SVG je Folie, Touch-Gesten.
2. **Notes-Textmodus** um eingebettete Canvas-Karten und Link-Chips erweitern
   (Text first, Zeichnung als Element).
3. **Math ausbauen**: Gleichungslöser mit Rechenweg, Einheiten-Umrechner,
   Wertetabellen mit Regression und CSV-Export, Ableitung/Integral numerisch,
   Plot-Pinch und Einbettung von Math-Karten in Notes.
4. **Files/Cloud**: optionaler Sync über Cloudflare (D1/R2) mit lokaler
   First-Write-Ablage und Konfliktstrategie.
5. **Canvas-Feinschliff**: Lasso, Objekt-Radierer, Verbinden per Drag,
   Touch-Pinch, Export mit echten Fonts, Auto-Layout für Notizen.
6. **Fenster & Yuga vertiefen**: frei verschiebbare/skalierbare Fenster,
   Sitzungswiederherstellung, Touch-Tab-Drag, echte Datenbank-Objekte,
   Kalender-Wiederholungen und optionaler Mail-Versand über einen Provider.
6. **Qualität**: Tastatur-Fokusführung, ARIA für Toolbar/Canvas, Tests für
   Store-Historie, Geometrie und Math-Engine, Cross-Browser-Checks.

---

Gebaut aus den Fragmenten in `Inspo/` (Stage-Paletten und Chrome-Sprache,
Yuga-Themes, Math-Aufbau, Vector/Flutter-Struktur) — ohne Flutter zu übernehmen.
