# Yuga — Umsetzungsdokumentation

Stand: 5. Dezember 2026 · Version 0.2.0

## 1. Was gebaut wurde

Eine lauffähige Website für die Yuga-Suite mit **Gita** (Text & Canvas) und
**Stage** (Präsentationen) als ersten vollwertigen Werkzeugen. Die gemeinsame
Infrastruktur für alle sieben Apps (Gita, Stage, Rama, Yuga, Vāc, Kalki, Surya)
steht: Routing, App-Registry, Design-System, lokaler Workspace-Speicher,
Dateimanager und Command-Palette.

Die Website besteht aus:

| Route | Inhalt |
| --- | --- |
| `/` | Landing Page mit Suite-Übersicht, Gita-Showcase, Prinzipien, Status |
| `/gita` | Dokumentenbibliothek (Text & Canvas), Suche, Sortierung, Verwaltung |
| `/gita/:id` | Gita-Editor (Rich-Text-Dokument oder Infinite Canvas) |
| `/stage` | Deck-Bibliothek mit Vorschauen, Suche, Sortierung, Verwaltung |
| `/stage/:id` | Stage-Editor: Folien-Rail, Bühne, Inspector, Presenter |
| `/vac` | Vāc-Dateimanager für den gesamten Workspace, Import/Export |
| `/rama`, `/yuga`, `/kalki`, `/surya` | Gestaltete App-Seiten mit Roadmap und Status |

### Gita — implementiert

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

**Dokument-Terminal**
- Befehle: `help`, `ls`, `rm <index>`, `search`, `replace alt -> neu`,
  `mode page|canvas`, `palette <id>`, `title`, `zoom`, `export
  html|md|json|svg|png|pdf`, `undo`, `redo`, `clear`.
- Befehlshistorie mit ↑/↓, farbige Ausgaben, direkte Wirkung auf das Dokument.

**Export**
- Text: HTML (eigenständig, Inline-Styles), Markdown, JSON, PDF (Druckdialog).
- Canvas: SVG (echte Vektorausgabe), PNG (2× Rasterung), JSON, PDF (Druck).
- Import: JSON im Vāc-Dateimanager.

**Persistenz**
- Autosave mit 650 ms Debounce in IndexedDB, Speicherstatus in der Leiste
  („speichert / ungespeichert / gespeichert“), Flush beim Verlassen.
- Bibliothek, Dateimanager und Editor teilen ein Workspace-Dateiformat.

### Stage — implementiert

**Deck-Modell**
- `StageDeck` mit Theme (Palette), Folien und optionalem Titel. Jede Folie hat
  Elemente, einen optionalen Hintergrund und Sprechernotizen.
- Feste 16:9-Fläche (1280 × 720) als Koordinatenraum; alle Objekte sind frei
  positioniert. Drei gestaltete Startfolien erzeugen ein sofort präsentierbares
  Deck, statt mit einer leeren Seite zu beginnen.
- Stage nutzt dieselben Elementtypen wie Gita (Notiz/Text, Form, Linie, Bild,
  Tabelle, Code, Strich) und dieselbe Geometrie-Bibliothek.

**Bibliothek `/stage`**
- Neues Deck mit Starterfolien, Öffnen, Umbenennen, Duplizieren, Löschen,
  JSON-Export, Suche und Sortierung (bearbeitet/erstellt/Name).
- Karten zeigen eine echte, maßstäblich gerenderte Vorschau der ersten Folie,
  Folienzahl und Datum.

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
  Wiederimport (auch über Vāc).

### Infrastruktur für die anderen Apps

- **App-Registry** (`src/lib/apps.ts`): Name, Tagline, Beschreibung, Akzentfarbe,
  Kategorie, Status, Route, Glyph — eine Quelle für Landing Page, Command
  Palette, Vāc-Filter und App-Seiten.
- **Gemeinsamer Workspace** (`src/lib/storage.ts`): IndexedDB `yuga-workspace`
  mit `files`-Store (`id`, `app`, `name`, `kind`, `createdAt`, `updatedAt`,
  `data`, `meta`) und `prefs`-Store. Jede App kann Dateien lesen/schreiben;
  ein Event (`yuga:files-changed`) aktualisiert Listen live.
- **Fallback** auf In-Memory und `localStorage`-Preferences, falls IndexedDB
  nicht verfügbar ist; Migration eines alten `yuga:files`-Prototyps.
- **Design-System** (`src/styles/global.css`): Chromefarben aus der Stage-
  Inspiration, Hairline-Rahmen, Mono-Labels, Akzent pro App, Buttons, Chips,
  Popover, Dialoge, Toast, Command-Palette.
- **Shell & Navigation** (`src/components/Shell.tsx`): Topbar, App-Kontext,
  globale Befehlspalette (⌘/Strg+K), Toast-Host.
- **Rama/Yuga/Kalki/Surya**: gestaltete Seiten mit konkretem Funktionsumfang
  als Roadmap und Verweis auf die geteilte Infrastruktur.
- **Stage** nutzt dieselbe Registry, Shell, Storage-API, Design-Tokens,
  Geometrie und Export-Grundlagen; nur Store, Editor, Inspector und Presenter
  sind app-spezifisch.

## 2. Framework-Entscheidung

**React 19 + TypeScript + Vite** statt Flutter Web.

Begründung:
- Gita braucht DOM-Textbearbeitung, echte Auswahl/Caret, Contenteditable und
  Tiptap — im Web ist das reifer und barriereärmer als eine Flutter-Web-App.
- Vite liefert schnelle Builds und Code-Splitting; beide Editoren werden lazy
  geladen (Initial-Bundle ca. 351 kB, Gita-Editor ca. 559 kB, Stage-Editor ca.
  36 kB separat). Damit bleibt die Landing Page leichtgewichtig.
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
    Shell.tsx             Topbar, App-Shell, App-Grid
    CommandPalette.tsx    ⌘K-Navigation und Aktionen
    Pop.tsx               kleines Popover-Primitive
    Toast.tsx             Toast-Host
  lib/
    apps.ts               App-Registry (eine Quelle der Wahrheit)
    storage.ts            IndexedDB-Workspace + Prefs + Events
    palettes.ts           10 Dokument-Paletten, Swatches
    fonts.ts              Font-Katalog und CSS-Stacks
    utils.ts              IDs, Debounce, Download, Slugify
    toast.ts              Toast-Event
  gita/
    types.ts              GitaDoc, Elements, Connections
    model.ts              neue Dokumente, Starter-Canvas, Markdown
    store.ts              Zustand-Editor-Store + Canvas-Historie
    geometry.ts           Formen, Linien, Verbindungen, Bounds
    pageExtensions.ts     FontSize/LineHeight für Tiptap
    PageEditor.tsx        Tiptap-Workspace + Format-Toolbar
    CanvasEditor.tsx      Canvas-Engine, Werkzeuge, Gesten
    Inspector.tsx         Eigenschaften, Palette, Ebenen, Verbindungen
    Terminal.tsx          Dokument-Terminal
    export.ts             HTML/Markdown/SVG/PNG/Druck
    editorBridge.ts       Editor-Referenz für Terminal/Status
  stage/
    types.ts              StageDeck, StageSlide, 16:9-Konstanten
    model.ts              Starterdeck, neue Decks, Excerpt
    store.ts              Zustand-Deck-Store, Folien- und Elementaktionen
    SlideView.tsx         Element-Renderer für Bühne, Thumbnails, Presenter
    StageInspector.tsx    Objekt-, Folien- und Deck-Eigenschaften
    Presenter.tsx         Vollbild-Präsentation mit Tastatursteuerung
    export.ts             HTML/Druck und JSON
  routes/
    Home.tsx, GitaLibrary.tsx, GitaEditor.tsx,
    StageLibrary.tsx, StageEditor.tsx, VacPage.tsx, AppPage.tsx
  styles/
    global.css            Basis, Shell, Home, App-Seiten
    gita.css              Gita-Bibliothek, Editor, Tiptap, Canvas, Terminal
    stage.css             Stage-Rail, Bühne, Inspector, Presenter
```

### Datenmodell (Auszug)

```ts
GitaDoc = {
  version: 1,
  mode: 'page' | 'canvas',
  palette: string,          // paper, ink, mono, cobalt, …
  page: JSONContent,        // Tiptap
  elements: GitaElement[],  // note | shape | stroke | line | image | table | code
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
    elements: GitaElement[] // dieselben Typen wie Gita
  }]
}
```

Canvas-Koordinaten sind weltbasiert; der Viewport wird als
`translate(x,y) scale(z)` auf eine Welt-Div gelegt. Striche und Linien liegen in
einem SVG, Notizen/Bilder/Tabellen/Code in HTML. Die Auswahl-Overlays und
Resize-Griffe liegen ebenfalls in Weltkoordinaten. Jede Änderung erzeugt ein
neues Dokumentobjekt (Immutabilität), was Undo/Redo und Autosave vereinfacht.

### Speicherung

`WorkspaceFile` ist die gemeinsame Einheit aller Apps. Gita legt dort
`app: 'gita'`, `kind: 'gita.page' | 'gita.canvas'` und `data: GitaDoc` ab;
Stage nutzt `app: 'stage'`, `kind: 'stage.deck'` und `data: StageDeck`. Vāc
listet dieselben Datensätze, zeigt Größe/App/Typ, öffnet Gita und Stage in
ihrem jeweiligen Editor und importiert beide JSON-Formate. Damit ist der Weg
für Rama-Sheets oder andere App-Typen bereits geebnet.

## 4. Verifikation

Ausgeführt:
- `npx tsc --noEmit` — erfolgreich.
- `npm run build` — erfolgreich (Vite 6; Initial-Bundle ~351 kB / 110 kB gzip,
  Gita-Editor-Chunk ~559 kB, Stage-Editor-Chunk ~36 kB; die Vite-Warnung für
  Chunks > 500 kB bleibt).
- Headless-Chrome-Smoke-Tests über das DevTools-Protokoll:
  - Landing Page und Bibliothek rendern.
  - Neues Textdokument über `?new=page`; Tippen, Fettformatierung, Autosave.
  - Titel umbenennen; IndexedDB enthält den neuen Namen; Reload zeigt ihn.
  - Canvas: Starterelemente, Stift zeichnet (SVG-Pfad +1), Undo/Redo,
    Moduswechsel Text↔Canvas, Reload-Persistenz.
  - Notiz-Doppelklick, Tastatureingabe, Blur speichert, Reload-Persistenz.
  - Terminal `help` und `replace` im Textdokument; Ergebnis bleibt nach Reload.
  - **Stage**: Deck über die Bibliothek anlegen (3 Starterfolien), Folie
    hinzufügen (4), letzte Folie wählen, Deck umbenennen.
  - Textwerkzeug: Klick auf die Bühne, Inline-Eingabe, Escape/Blur übernimmt
    Text; Rechteck per Drag erzeugt; Undo entfernt es, Redo bringt es zurück.
  - Presenter öffnet auf Folie 04/04, ← wechselt auf 03/04, Esc schließt.
  - Reload: 4 Folien, Titel, Text und Form sind weiterhin da; Bibliothekskarte
    zeigt den neuen Namen und „4 Folien“.
  - HTML-Export: Datei enthält 4 Folien, den bearbeiteten Text, Web-Fonts und
    das Druck-Seitenformat `@page`.
  - Stage mobil (390 × 844): Folien-Rail wird zur horizontalen Leiste, kein
    horizontaler Overflow; Desktop 1440 × 900 unverändert nutzbar.
  - Gita-Bibliothek nach den Routing-Änderungen weiterhin intakt.
  - Keine Konsolen-Exceptions in den getesteten Flows.

Nicht geprüft:
- Visuelle Detailabnahme (es wurde kein Screenshot-Review durchgeführt).
- Echte Downloads/PDF-Druck in verschiedenen Browsern.
- Safari/Firefox, Touch-/Pen-Eingabe, Barrierefreiheits-Audit.
- Große Dokumente (Performance-Benchmark fehlt).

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
- **Schriften** außerhalb der gebündelten (Inter, Space Grotesk, Instrument
  Serif, JetBrains Mono) kommen über Google Fonts; offline greift der Fallback.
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
  Pinch-Zoom fehlen, wie in Gita. Der Inspector wird dort als Overlay
  eingeblendet.
- **Stage-Export** bettet Schriften nicht ein; die HTML-Datei lädt Web-Fonts
  online und fällt offline auf Systemschriften zurück. Der Druckdialog öffnet
  nach 350 ms – bei langsamen Fonts kann ein zweiter Druck nötig sein.
- JSON-Import in Vāc legt Gita-Dokumente oder Stage-Decks an; andere App-Typen
  folgen mit deren Modellen.
- Der GitHub-Link in der Topbar ist ein Platzhalter, solange kein
  Repository-Ziel feststeht.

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
`/gita/:id` funktionieren. Alternativ als statische Dateien hinter nginx/Caddy
mit SPA-Fallback ausliefern. Kein Server, keine Datenbank, keine Secrets nötig.

## 7. Nächste Schritte

1. **Stage-Feinschliff**: Folien-Master und Komponenten, Übergänge,
   Presenter-Fenster mit Notizen/Timer, Rotation und Bild-Zuschnitt,
   PNG/SVG je Folie, Touch-Gesten.
2. **Gita-Textmodus** um eingebettete Canvas-Karten und Link-Chips erweitern
   (Text first, Zeichnung als Element).
3. **Rama-Engine** als eigenes Package: Ausdrucksparser, Einheiten, Plotter,
   Einbettung in Gita.
4. **Vāc/Cloud**: optionaler Sync über Cloudflare (D1/R2) mit lokaler
   First-Write-Ablage und Konfliktstrategie.
5. **Canvas-Feinschliff**: Lasso, Objekt-Radierer, Verbinden per Drag,
   Touch-Pinch, Export mit echten Fonts, Auto-Layout für Notizen.
6. **Qualität**: Tastatur-Fokusführung, ARIA für Toolbar/Canvas, Tests für
   Store-Historie und Geometrie, Cross-Browser-Checks.

---

Gebaut aus den Fragmenten in `Inspo/` (Stage-Paletten und Chrome-Sprache,
Yuga-Themes, Rama-Aufbau, Surya/Flutter-Struktur) — ohne Flutter zu übernehmen.
