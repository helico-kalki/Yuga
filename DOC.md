# Yuga — Umsetzungsdokumentation

Stand: 24. Dezember 2026 · Version 0.11.231

## 1. Was gebaut wurde

Eine lauffähige Website für die Yuga-Suite mit **Text** (Rich-Text-Dokumente),
**Canvas**, **Math** (Rechner & Plotter), **Stage**
(Präsentationen), **Pics** (Bildbearbeitung) und **Vector** (SVG-Editor) als
vollwertigen Werkzeugen. **Files** ist der gemeinsame Datei-Hub; die
**Startseite ist ein Tab im Fenster-Manager**. Die gemeinsame Infrastruktur
für alle zehn Apps (Dox, Canvas, Math, Stage, Files, Pics, Vector, Terminal,
Einstellungen, Yuga) steht: Routing, App-Registry, Design-System, lokaler
Workspace-Speicher, Dateimanager und Command-Palette.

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

In 0.9.38 bekommt **Canvas Szenen** als Präsentationsrahmen: 16:9-Rechtecke
liegen über der unendlichen Fläche, tragen einen eigenen Hintergrund und
lassen Inhalte an einem 8-px-Raster einrasten. Die Sidebar listet die Szenen
in Präsentationsreihenfolge (per Ziehen umsortierbar), ein Klick auf
**Präsentieren** startet den Vollbildmodus. Beim Anlegen über **Aus Ansicht**
wird exakt der aktuelle Ausschnitt als 16:9-Szene platziert. Pro Szene sind
Übergang (**Bewegt · Fahrt** oder **Sprung · Fade**) und eine Schrittfolge
konfigurierbar: „Sequenz erzeugen“ blendet alle Szenenelemente nacheinander
ein, Ziehen ändert die Reihenfolge, „Alle sofort“ zeigt wieder alles
zusammen. Im Präsentationsmodus führen Klick, Leertaste und Pfeiltasten durch
Schritte und Szenen; Esc beendet.

In 0.9.39 ist **Geist** die UI-Schrift und **Martian Mono** die Display-Schrift
(ersetzt Inter und Space Grotesk; alte Dokumente mit Inter werden beim
Öffnen auf Geist abgebildet). Der Undo-Verlauf steigt von 60 auf standardmäßig **250 Schritte**
und ist in den Einstellungen zwischen 20 und 1000 einstellbar. Bei Szenen ist
**„Alle sofort“** standardmäßig aktiv; Schritte lassen sich über den
Zusammenfassen-Knopf zu einem gemeinsamen Auftritt bündeln, sodass mehrere
Elemente gleichzeitig erscheinen. Die fünf Flutter-Projekte in `Inspo/`
(Maha, Rama, Stage, Surya, Yuga) bauen als Web-Release; Kalki startet mit
PyQt6 und Pillow (neue `requirements.txt`).

In 0.9.40 ist die Canvas-Präsentation auf das Nötigste reduziert. Sie liegt als
Portal außerhalb des skalierten App-Roots und füllt dadurch exakt den
Bildschirm, statt durch `--ui` verschoben zu werden. Sichtbar bleiben nur der
Zähler (`02/02`, bei laufender Sequenz zusätzlich `1/2`) und zwei kleine
Knöpfe für Vollbild und Beenden; Titelzeile, Fortschrittspunkte und
Bedienhinweise sind entfallen. Der Presenter startet im Vollbild, `F`
schaltet es um, Esc beendet Präsentation und Vollbild. Tabs, Taskleiste und
Editorleisten sind verdeckt, und die Tastatur gehört der Präsentation:
Command-Palette und Layout-Shortcuts pausieren.

In 0.9.48 heißt die Bild-App **Pix** (Route `/pix`, alte `/pics`-Links leiten um)
und bekommt einen eigenen Effekt-Dialog: schwebend, per Kopfzeile frei
verschiebbar, ohne Blur und ohne die Hinweise „wirkt auf …“ / „Pixel-Effekte“.
Jeder Effekt hat ein Icon und ein kleines Live-Vorschaubild; **Wärmer** und
**Kälter** sind entfernt, die übrigen Namen sind englisch. Dazu kommen
Ebenen (Bildebenen mit Sichtbarkeit, Deckkraft, Reihenfolge), ein
Verlaufsmenü, Pixelraster, X/Y- und Auswahlgrößen-Anzeige im Bild, Runde Ecken,
Pfeillinien, Shift-Snapping, Kontur-Werkzeug, Kurven, Pinselstile
(Rund/Weich) mit AA-Schalter sowie Farbvorschläge (Komplementär, analog,
Triade). **Trax** (früher Vid) ist eine App für Video, Audio und Bilder mit Timeline,
Vorschau, Clips mit Start/Länge/Lautstärke und einem WebM-Renderer über
`canvas.captureStream` und `MediaRecorder`.

0.9.49 ergänzt in Trax **MIDI-Clips**. Der Button „MIDI“ legt einen Clip mit
drei Beispielnoten an; im Clip-Panel öffnet „MIDI bearbeiten“ ein Piano-Roll
mit 25 Tasten (C3–C5). Klick auf das Raster fügt eine Note ein, Ziehen ändert
Tonhöhe und Position, der rechte Rand die Länge, Doppelklick löscht sie.
Die Klangfarbe (Sine/Triangle/Square/Saw) und die Noten werden im Projekt
gespeichert. Beim Abspielen erzeugt ein WebAudio-Oszillator den Klang, beim
WebM-Rendern wird dieselbe Synthese in die Tonspur gemischt.

0.9.50 gibt der Trax-Timeline **mehrere Spuren**. „Track“ legt eine weitere
Spur an; jede Spur hat eine editierbare Nummer und Name, eine Stummschaltung
und einen Löschknopf (die Clips wandern dann auf die erste verbleibende Spur).
Neue Clips landen auf der ausgewählten Spur, im Clip-Panel lässt sich die Spur
wechseln, und Clips können mit der Maus vertikal zwischen Spuren gezogen
werden. Die Vorschau und das Rendering zeichnen Spuren von unten nach oben
übereinander; stummgeschaltete Spuren bleiben sichtbar, liefern aber keinen
Ton. Projekte aus der Einzelspur-Zeit werden beim Laden automatisch migriert.

0.9.51 entfernt **Graustufen** und **Sepia** aus dem Pix-Effektmenü (als
Regler bleiben sie unter den Anpassungen). Effekte mit Variablen öffnen jetzt
einen Dialog: Blur/Smooth mit Radius, Schärfen/Detail/Relief/Kanten betonen
mit Intensität, Unscharf maskieren mit Intensität und Radius, Konturen mit
Schwelle. Invert und Kanten finden wenden sich weiterhin sofort an.

0.9.52 zeigt im Effekt-Dialog eine Live-Vorschau des Effekts mit den aktuellen
Werten (bei aktiver Auswahl den Auswahlbereich) und entfernt den redundanten
Effekt **Stark glätten**.

0.9.53 blockiert Browser-Zoom per Strg + Scrollen seitenweit bereits in der
Capture-Phase und legt um Website-Widgets einen schmalen Rand, über den sie
ausgewählt werden und der Inspector aufgeht.

0.9.54 gibt jedem Canvas-Element und jedem Widget ein eigenes Linien-Icon
(auch den Formen) und erweitert den Rand-Klick auf alle Elemente: Ein Klick
auf die unsichtbare 6-px-Kante wählt das Element und öffnet den Inspector.

0.9.55 öffnet den Inspector bei einfachen Elementen auch per Klick auf die
Fläche, ergänzt einen kleinen Griff-Chip zum Verschieben der Auswahl und gibt
dem Metronom Taktarten von 2/4 bis 12/8 mit Gruppenakzenten für 6/8, 9/8 und
12/8.

0.9.56 macht aus **Ort** eine OpenStreetMap-Karte: Die Adresse wird über
Nominatim gesucht und als OSM-Embed angezeigt, eine eingetragene Embed-URL
überschreibt die Suche. Neuer **Intervall-Timer** mit benannten Intervallen,
Runden, Pausen zwischen Runden, Start/Pause, Überspringen und Zurücksetzen.

0.9.57 ordnet das Einfüge-Menü neu: Inhalts-, Text- und Medien-Widgets
stehen jetzt bei den **Grundformen**, Spiele und Werkzeuge unter **Live**.
Das Menü ist schmaler und höher, liegt am linken Canvas-Rand an und lässt
sich bei Bedarf mit Mausrad oder Scrollleiste durchscrollen.
**Emoji** und **Symbol** erscheinen ohne Kartenrahmen nur als Glyphe, die
**Weltuhr** zeigt Sekunden und bekommt eine gruppierte Zonen-Auswahl im
Inspector. Neu im Live-Bereich sind **Würfel** und **Münzwurf** mit
animiertem Wurf bzw. Kopf/Zahl-Ergebnis.

0.9.58 lässt frisch gezeichnete **Stift- und Marker-Striche** unselektiert.
Die Auswahl per Ziehen auf der leeren Canvas ist jetzt ein freies **Lasso**
statt eines Rechtecks; Striche lassen sich nur noch damit auswählen, nicht
durch einen einfachen Klick. Klick- und Shift-Klick-Auswahl für alle anderen
Elemente sowie das Verschieben bleiben unverändert.

0.9.59 lässt Klicks auf den **Szenen-Hintergrund** den darunterliegenden
Canvas erreichen: Sie wählen keine Szene mehr aus und blockieren auch das
Lasso nicht. Die Szene lässt sich weiterhin über ihr Label oder die
Szenenliste auswählen; eine bereits ausgewählte Szene bleibt am Hintergrund
verschiebbar. Das Einfüge-Menü fängt Pointer-Gesten jetzt selbst ab, damit
Scrollbalken und Klicks im Menü keine Canvas-Auswahl starten.

0.9.60 ergänzt das Live-Widget **Compromised Canvas**. Es zeigt eine lebende
Miniatur der ganzen Canvas: Jedes Element erscheint als farbige Fläche in
seiner Größe und Lage, die Szenen-Rahmen als gestrichelte Umrisse und der
aktuelle Bildausschnitt als eigener Rahmen. Der Augenkopf in der Kopfzeile
verbirgt oder zeigt das Bild („verborgen“/„sichtbar“), die Ebenen-Taste
schaltet die Szenen-Rahmen, Plus und Minus skalieren die Miniatur (0,4–3),
und ein Klick in die Miniatur springt mit der Canvas an diese Stelle. Titel,
Bildsichtbarkeit, Rahmen und Zoom stehen auch im Inspector.

0.9.60 gibt ausgewählten **Stift- und Markerstrichen** Resize-Griffe an den
vier Ecken. Beim Ziehen werden Punkte und Strichstärke mit dem neuen Rahmen
skaliert, der gegenüberliegende Eckpunkt bleibt fest.

0.9.61 gibt **Emoji** und **Symbol** eine wählbare Hintergrundform (Keine,
Kreis, Quadrat, Abgerundet, Raute), die die Flächenfarbe nutzt. **Widgets in der Canvas-Präsentation sind bedienbar**: Klicks auf ihre Buttons, Eingaben
und Links lösen keinen Szenenwechsel mehr aus, und Tastatureingaben in
Widget-Feldern blättern nicht weiter. Die Präsentationsreihenfolge der Szenen,
die Szenen-Schrittfolge, die Canvas-Ebenen, die Stage-Folien und die
Pix-Ebenen werden jetzt per **Ziehen** sortiert; die Pfeilknöpfe sind dort
entfernt.

0.9.62 ergänzt einen **Auswahl-Dialog** für Emoji und Symbol. Er öffnet sich
aus dem Inspector, gruppiert die Zeichen (Gesichter, Gestik, Natur, Dinge,
Reisen, Flaggen bzw. Formen, Pfeile, Mathe, Satzzeichen, Sterne & Haken,
Sonstiges), lässt sich durchsuchen und übernimmt einen Klick direkt auf das
Widget. Die kleine Schnellauswahl im Inspector bleibt erhalten.

0.9.63 verankert das **Einfüge-Menü** am Canvas-Rand statt am kleinen
Plus-Knopf: Es nutzt die volle Höhe der Zeichenfläche, hat kompaktere Zeilen
und zeigt bei kleineren Fenstern eine sichtbare Scrollleiste. Dadurch bleibt
auch der Mathe-Bereich erreichbar, ohne dass das Menü unten abgeschnitten wird.

0.9.64 koppelt die **Canvas-Farben an die Palette**. Beim Palettenwechsel
werden alle Farben, die einer Palette-Rolle entsprechen (Hintergrund, Fläche,
Schrift, gedämpft, Akzent), auf dieselbe Rolle der neuen Palette umgestellt –
bei Notizen, Formen, Stiften, Linien, Tabellen, Codeblöcken, Widgets und
Szenenflächen. Eigene Farben bleiben erhalten. Werkzeug-Standardfarben sowie
Undo/Redo folgen mit; Codeblöcke nutzen jetzt Fläche und Schrift der Palette.
Auch der Verbinden-Hinweis, die Szenenmarker, Widget-Schatten und
Akzentknöpfe beziehen ihre Farben aus den Canvas-Variablen.

0.9.65 benennt die App durchgehend nur noch **Canvas** statt „Infinite
Canvas“: in der App-Beschreibung, im Befehl „Neuer Canvas“, im Neu-Menü der
Files-Ansicht, in Dateizeilen und im Export-Dialog.

0.9.66 gestaltet das **Glücksrad** neu: größerer, mittiger Radkörper,
sauber skalierende Segmente mit Beschriftung, Akzent-Ring und Mittelachse,
ein hochwertigerer Zeiger, ein animiertes Ergebnis-Badge und ein deutlicher
Drehen-Knopf. Die Segmentfarben werden mit dem Widget-Akzent abgestimmt;
bei mehr als zwölf Optionen entfallen die Beschriftungen, damit das Rad
lesbar bleibt.

Neu ist außerdem der **Paletten-Manager**: Eigene Paletten lassen sich mit
Name, Hintergrund, Fläche, Schrift, gedämpfter Farbe und Akzent anlegen,
bearbeiten, duplizieren und löschen. Sie werden lokal gespeichert, erscheinen
im Canvas-Inspector und in der Stage-Theme-Auswahl und folgen den normalen
Palettenwechseln. Wird eine aktive eigene Palette bearbeitet, werden die
betroffenen Canvas-Elemente sofort neu eingefärbt; beim Löschen fällt das
Dokument auf Paper zurück.

0.9.67 ersetzt die einfache Kurven-Slider-Leiste in Pix durch einen
**Kurven-Dialog** im Vorbild klassischer Bildeditoren: Transferzuordnung als
RGB- oder Leuchtkraft-Modus, ein Raster mit gestrichelter Identitätslinie und
frei setzbaren, ziehbaren Kontrollpunkten für Rot, Grün, Blau bzw.
Leuchtkraft. Rechtsklick entfernt einen Kontrollpunkt, die Kanäle lassen sich
einzeln ein- und ausblenden. Die Kurven wirken live auf die Vorschau (auch
innerhalb einer Auswahl), Zurücksetzen stellt den Identitätsverlauf wieder
her, und erst OK bäckt das Ergebnis in die Ebene; Abbrechen verwirft die
Vorschau.

0.9.68 ergänzt die App **Code** für Code-Dateien wie `main.py` oder
`app.dart`. Der Editor (CodeMirror) bietet Zeilennummern, Falten,
Klammer-Matching, Autovervollständigung, Suchen/Ersetzen und Autosave in der
gemeinsamen Workspace-Ablage; links sitzt ein Explorer aller Code-Dateien,
unten eine Statusleiste mit Sprache, Cursor, Zeilen und Zeichen. Die Sprache
folgt der Dateiendung und lässt sich im Kopf umstellen; 22 Sprachen (u. a.
Python, TypeScript, Dart, Go, Rust, Java, C/C++, PHP, SQL, Shell, YAML)
bringen Hervorhebung und Vervollständigung mit. Der **Terminal**-Knopf öffnet
den Workspace-Chat mit dieser Datei als einzigem Kontext. Der
**Runner** (Button „Run“ oder Strg/Cmd+Enter) führt Code direkt im Browser
aus: JavaScript läuft in einer Sandbox-iframe mit Konsolenausgabe und
Fehlerstack, TypeScript/JSX wird zur Laufzeit kompiliert, HTML und CSS
zeigen eine Live-Vorschau, und Python läuft über Pyodide (CDN). Andere
Sprachen melden, dass noch kein Runner existiert.

**Lokale KI** läuft ohne Server im Browser (WebLLM/WebGPU, inferiert in einem
Worker). Zur Wahl stehen **Qwen3 4B**, **Qwen3 8B** und **Qwen2.5 Coder 7B**;
die Gewichte werden beim ersten Laden heruntergeladen (3,4–5,6 GB) und danach
vom Browser zwischengespeichert. Bereits gespeicherte Modelle erkennt die App
(`hasModelInCache`) und startet sie ohne erneuten Download; Terminal-Menü und
KI-Panel weisen auf den lokalen Cache hin. Im Terminal beantwortet `ai <frage>` Fragen
mit dem Workspace-Dateinamen als Kontext; `ai model [name]`, `ai load`,
`ai stop` und `ai reset` verwalten Modell und Verlauf. Aus dem Code-Editor
führt der Terminal-Knopf in denselben Chat, mit der offenen Datei als Kontext.

0.9.69 macht aus dem Terminal eine **Chat-Seite**: Der Composer steht unten,
Nachrichten laufen als Blasen (du rechts, Modell links), der Nutzer-Prompt
„yuga@workspace“ und die Fensterpunkte entfallen. Klartext ist ein Chat mit
dem lokalen Modell, Befehle tragen jetzt einen Schrägstrich (`/ls`, `/open`,
`/model`, …); `/help` listet sie.

0.9.70 räumt das Terminal auf: Der Workspace ist der **Root `/`**, der Pfad
steht als Chip im Kopf und am Composer; `~` und `/workspace` entfallen,
`/whoami` ist weg. Neu ist **`/cd <nr|name>`**: Das Modell bekommt dann nur
diese eine Datei als Kontext (`/cd ..` oder `/cd /` führt zurück zum Root) –
so lässt sich gezielt über eine Datei chatten, auch aus der Dateiliste. Ein
Schalter **„Kein Datei-Kontext“** schaltet jede Dateiübergabe ab. Der
**Sitzungsverlauf** liegt in einer Seitenleiste (öffnen über das
Verlaufs-Symbol): Chats lassen sich anheften (bleiben oben), wechseln, neu
anlegen und löschen; jeder Chat behält Verlauf, Kontextdatei und
Kontextschalter und übersteht einen Reload. Begrüßungsblase und
Vorschlagsaktionen sind entfernt. Das Eingabefeld ist mehrzeilig (Enter
sendet, Shift+Enter macht eine neue Zeile) und wächst mit; die
Verlaufs-Pfeiltasten sind durch zwei Buttons am Composer ersetzt. Pfad-Chip
und „Kein Datei-Kontext“-Schalter sitzen jetzt gemeinsam über dem Chatfeld.
Der Code-Editor zeigt dieselbe Darstellung; die **Extensions**-Leiste ist
entfernt – die Sprachpakete folgen einfach der Dateiendung.

Antworten des lokalen Modells werden aufbereitet: `<think>`-Blöcke erscheinen
als eigener Block mit animiertem Header („Denkt nach“ mit laufenden Punkten
und Lichtstreifen), solange das Modell denkt, und als aufklappbarer
„Gedacht“-Block danach. Weitere `<tag>`-Abschnitte werden als beschriftete
Karten gezeigt, statt als Rohtext durchzuschlagen (`src/components/AiText.tsx`,
`src/styles/ai.css`).

0.9.71 ersetzt das KI-Panel im Code-Editor durch einen eigenen **Terminal-Tab**:
Der Terminal-Knopf speichert die Datei und öffnet `/terminal?file=<id>` als
neuen Tab im Desk; der Code-Tab bleibt unverändert daneben offen. Der Chat hat
die offene Datei als einzigen Kontext (Chip `/datei.py`). Code und Terminal
haben jetzt **Rechtsklick-Menüs** (`src/components/ContextMenu.tsx`): im
Editor Undo, Redo, Ausschneiden, Kopieren, Einfügen, Alles auswählen, Run
und „Open terminal with this file“; im Chat Kopieren, Einfügen, Alles
auswählen, Neuer Chat und Leeren. Kopieren/Einfügen nutzt die Clipboard-API
mit Fallback (`src/lib/clipboard.ts`). Außerdem bricht Klicken auf Chattext
keine Auswahl mehr ab – dadurch funktionieren Strg+C und Strg+V wieder
normal, was zuvor am Fokus-Diebstahl des Composer-Klicks scheiterte.

Antwortet das Modell auf eine Code-Datei mit einem Codeblock, zeigt der Chat
**„In datei.py anwenden“**: der Block wird in die Datei geschrieben und der
offene Editor aktualisiert sich sofort (`src/code/edit.ts`, gleiches Dokument
per Event, andere Tabs per `BroadcastChannel`). Der System-Prompt bittet das
Modell dafür um die komplette, aktualisierte Datei in einem Block.

Der **Files**-Knopf im Terminal-Kopf ist entfernt; neben dem Verlauf sitzt
jetzt ein **Plus** für einen neuen Chat. `/open`, `/new` und `/files`
ersetzen den Terminal-Tab nicht mehr: Im Desk bittet der Chat den Elternframe
per `postMessage` um einen neuen Tab (`yuga:open-tab`), sodass das Terminal
offen bleibt und die Datei daneben aufklappt.

0.11.47 ergänzt das **Auswahl-Overlay** im Canvas-Werkzeug: Das Auswahlwerkzeug
bietet **Lasso** (Standard) und **Rechteck**; im Rechteck-Modus stehen die
Seitenverhältnisse 1:1, 16:9, 9:16, 4:3, 3:4, 19,5:9 und 9:19,5 bereit, und
**Shift** sperrt das Ziehen auf das gewählte Verhältnis. Nach einer
Rechteck-Auswahl öffnet ein Kontextmenü **Ausschneiden**, **Kopieren**,
**Einfügen**, **Leeren** und **Exportieren** (Dialog mit JSON, SVG, PDF, PRINT,
JPG und PNG; JSON legt eine neue Canvas mit nur diesen Elementen an derselben
Position an). Die Canvas bietet **Import JSON**, das die Elemente einer
exportierten JSON-Datei auf die bestehende Canvas hinzufügt, ohne sie zu
ersetzen.

0.11.89 entfernt den Hinweistext „Vektor: …“ beim Vektorwerkzeug.

0.11.90 ergänzt im **Form-Menü des Text-Overlays** Farbe und Radius für
Schatten bzw. Leuchten (Shadow/Glow) der Textbox.

0.11.91 lässt das **Vektor-/Linien-Overlay** das Zeichnen auf dem Canvas zu:
Es blockiert die Zeichenfläche nicht mehr, solange es geöffnet ist.

0.11.92 ergänzt im **Form-Overlay** und im **Widget-Overlay** Farbe und
Radius für Schatten bzw. Leuchten (Shadow/Glow).

0.11.93 zeigt im **Widget-Overlay** den Standard-Leuchtschein (Ink-Farbe mit
14 % über dem Hintergrund, Radius 28) statt „transparent“ und 0 an. Widgets
können ihn ändern oder mit Transparent/0 abschalten.

0.11.94 setzt den **Standard-Leuchtschein von Widgets auf 0**: Ohne eigene
Einstellung haben Widgets keinen Schatten und kein Leuchten.

0.11.95 ergänzt im **Widget-Overlay** eine Konturfarbe als Ring-Chip wie im
Form-Overlay, mit Palette, Transparent und Deckkraft.

0.11.96 setzt beim Wählen einer Konturfarbe die Deckkraft auf 100 %, solange
noch keine eigene Deckkraft eingestellt ist. Die neue Konturfarbe ist damit
sofort sichtbar.

0.11.97 zeigt im **Widget-Overlay** ein T-Symbol im Textfarbe-Chip und ein
Stern-Symbol im Akzentfarbe-Chip.

0.11.98 zeigt im **Widget-Overlay** ein Leucht-Symbol im Schattenfarbe-Chip.

0.11.99 nutzt im Schattenfarbe-Chip ein Sonnen-Symbol.

0.11.100 ordnet das **Widget-Overlay** neu: Schriftgröße rechts neben der
Textfarbe, Linienstil rechts neben der Konturfarbe.

0.11.101 setzt im **Widget-Overlay** die Akzentfarbe direkt rechts neben die
Flächenfarbe.

0.11.102 entfernt im **Widget-Overlay** die Trennlinie vor dem Linienstil,
richtet alle Bedienelemente auf 26 px Höhe aus und verkleinert den Rahmen.

0.11.103 setzt die Farb- und Linienstil-Wrapper im **Widget-Overlay** auf
dieselbe 26-px-Achse und entfernt die zusätzliche Mindesthöhe.

0.11.104 hält alle Farb-Chips im **Widget-Overlay** fest auf 26 × 26 px,
auch beim Überfahren mit der Maus.

0.11.105 zeichnet den Fokus- und Offen-Ring der Farb-Chips im
**Widget-Overlay** nach innen, damit kein Chip optisch größer wird.

0.11.106 ergänzt im **Widget-Overlay** ein Zahlenfeld für die Rahmenstärke.

0.11.107 ergänzt im **Widget-Overlay** je einen Deckkraft-Regler für Fläche,
Akzent, Text und Schattenfarbe.

0.11.108 nutzt als Standard-Konturfarbe von Widgets die Text-Variable der
Palette.

0.11.231 führt einen **Tablet-Modus** ein: Auf Touch-Geräten mit breitem Fenster (über 700 px) erscheint die normale Desktop-Oberfläche mit frei verschiebbaren Aktionsleisten, während Touch-Funktionen wie **Fertig** und **Abbrechen** beim Zeichnen eines Vektor-Pfads erhalten bleiben. Die mobile Aktionsleiste gilt nur noch für schmale Fenster. Außerdem ist der Abstand zwischen dem Zurück-Knopf und den Werkzeug-Aktionen in den mobilen Aktionsleisten größer.

0.11.230 öffnet im **Canvas** beim Klick auf ein Element (z. B. Text) nicht mehr automatisch den Inspector; die Seitenleiste öffnet nur noch über ihren Knopf. Außerdem bricht ein Zwei-Finger-Zoom die Auswahl oder ein laufendes Rechteck/Lasso des ersten Fingers ab und stellt die vorherige Auswahl wieder her, statt eine Auswahl zu erzeugen oder sichtbar zu lassen.

0.11.229 entfernt das mobile **Ziehen**-Werkzeug (Hand-Symbol) aus der Canvas-Werkzeugleiste; die Ansicht lässt sich weiterhin mit zwei Fingern verschieben und zoomen.

0.11.228 erlaubt beim Zwei-Finger-Zoom auf Touchscreens gleichzeitig das Verschieben der Ansicht: Bewegt sich der Mittelpunkt der beiden Finger, folgt die Ansicht dieser Bewegung in Canvas, Pics, 3D-Form, Karte und Yuga-Graph.

0.11.227 zeigt in der mobilen **Dateien**-Ansicht die Suchleiste, wenn die Werkzeuge zusammengeklappt sind, direkt neben dem Filter-Knopf, und verkleinert den Abstand zwischen der Tab-Leiste oben und diesem Knopf deutlich.

0.11.226 setzt den Standard der UI-Größe auf Mobilgeräten auf denselben Wert wie am Desktop: **100 %** entsprechen jetzt 1,3 × (bisher 130 %). Der Regler zeigt auf Touch-Geräten wie am Desktop 70–130 %, und alte gespeicherte Touch-Standardwerte (1,0) werden einmalig auf 1,3 umgestellt.

0.11.225 ergänzt auf Mobilgeräten im **Canvas** beim Zeichnen eines Vektors bzw. einer Linie zwei Knöpfe über der Werkzeugleiste: **Fertig** schließt den offenen Pfad ab und **Abbrechen** verwirft ihn. Damit lässt sich ein Pfad auf Touch-Geräten auch ohne Enter- und Escape-Taste beenden.

0.11.224 klappt in den Dateien auf Mobilgeräten Filter-Chips, Git, Import, Neuer Ordner, Listen-/Rasteransicht und Speichergröße in einen einzigen Werkzeug-Knopf zusammen: Er zeigt den aktiven Filter und blendet die Werkzeuge bei Bedarf ein; eine Filterwahl klappt sie wieder zu. Auf dem Desktop bleibt alles sichtbar.

0.11.223 setzt den Neuer-Tab-Knopf in der mobilen Fensterleiste direkt neben den Tab-Zähler; die übrigen Fenster-Aktionen bleiben rechts.

0.11.222 fasst in der mobilen Tab-Übersicht alle Fenster als Tab-Gruppen zusammen: Jedes Fenster erscheint als eigene Gruppe mit seinen Tabs, das aktive Fenster steht oben und ist markiert. Ein Tippen auf einen Tab holt sein Fenster nach vorn und öffnet den Tab; Schließen und Anlegen von Tabs wirken auf das jeweilige Fenster. Verschwindet das Fenster der Übersicht, bleibt die Übersicht beim nächsten Fenster.

0.11.221 zeigt angepinnte Dateien auf Mobilgeräten in der Tab-Übersicht statt in einer eigenen Zeile unter der Fensterleiste: Ein Antippen öffnet die Datei im Tab des Fensters, der Anheft-Knopf löst die Anheftung. Auf dem Desktop bleibt die Zeile unter der Fensterleiste erhalten.

0.11.220 ergänzt die mobile Tab-Übersicht um einen Bereich „Platzierung“ am unteren Rand: Er legt fest, ob der aktive Tab oben, unten oder im Vollbild liegt. Oben und Unten teilen den Bildschirm zwischen dem aktiven Tab und den übrigen Tabs bzw. Fenstern auf; ein Tab, der ein Fenster mit weiteren Tabs verlässt, bekommt ein eigenes Fenster, der Rest rückt in die andere Hälfte. Nicht überlappende Fenster stellt die mobile Ansicht jetzt an ihrer tatsächlichen Position dar, auch wenn eine Hälfte leer bleibt; im Stapelmodus scrollt das platzierte Fenster ins Sichtfeld.

0.11.219 repariert das Zeichnen auf Mobilgeräten: Auf Touch-Geräten bleibt das Flyout eines Zeichenwerkzeugs als Werkzeugleiste offen, und die unsichtbare Klickfläche zum Schließen der Flyouts lag über der Zeichenfläche und schluckte jede Berührung; auf Touch-Geräten entfällt sie jetzt. Der Desk merkt sich die geöffneten Fenster und Tabs über Sitzungen hinweg und stellt sie beim nächsten Start wieder her; ein expliziter Desk-Link öffnet weiterhin genau die genannten Dateien. Inspector und Präsentieren bleiben in der Canvas-Leiste sichtbar statt im Menü zu liegen. Die mobile Desk-Leiste zeigt nur noch eine Tab-Schaltfläche mit der Anzahl der Tabs; Neuer Tab, Taskbar, Fenster füllen und Fenster schließen stehen direkt als Symbole in der Leiste, angepinnte Dateien bleiben als eigene Zeile sichtbar.

0.11.218 ordnet die oberen Leisten auf Mobilgeräten neu: Die Leiste eines geöffneten Editors (Dox, Canvas, Pix, Karte, 3D, Code, Trax) zeigt nur noch Zurück, Dateiname und eine Menü-Schaltfläche, die alle Aktionen sammelt; eine vorhandene und geöffnete Seitenleiste bleibt unverändert sichtbar. Die Desk-Fensterleiste schrumpft auf eine Chrome-artige Tab-Schaltfläche mit Zähler und ein Fenster-Menü; die Tab-Schaltfläche öffnet eine Tab-Übersicht zum Wechseln, Schließen und Anlegen von Tabs, angepinnte Dateien und Fensterbefehle liegen im Fenster-Menü. Dateien werden im geöffneten Editor über einen Dialog umbenannt; ein Klick auf den Dateinamen öffnet ihn.

0.11.217 zeigt auf Mobilgeräten eine echte geteilte Ansicht: Fenster, die den Desk ohne Überlappung füllen (typisch: oben und unten, aber auch links und rechts), teilen den Bildschirm jetzt tatsächlich und bleiben gleichzeitig sichtbar; der Trenner lässt sich per Finger ziehen. Überlappende Fenster bleiben wie bisher als scrollbare Stapelansicht.

0.11.216 erweitert Tabellen: Rahmenfarbe und Rahmenstil (durchgezogen, gestrichelt, gepunktet, kein Rahmen), eigene Flächenfarbe pro Zelle über die aktive Zelle im Inspector sowie eine schwebende Textformat-Leiste beim Bearbeiten einer Zelle (Fett, Kursiv, Unterstrichen, Durchgestrichen, Größe, Text- und Markierungsfarbe) für die markierte Textauswahl. Zellflächen und Textformate wandern beim Verschieben, Hinzufügen und Entfernen von Zeilen und Spalten mit.

0.11.215 entfernt die Kopfzeilen-Behandlung bei Tabellen: Die erste Zeile ist immer eine normale Datenzeile, auch in bestehenden Dateien. Der Schalter „Kopfzeile“ im Inspector entfällt.

0.11.214 setzt die +-Schaltflächen für neue Spalten und Zeilen direkt neben den letzten Verschiebe-Griff: Spalte oben rechts neben den Spalten-Griff, Zeile links unten neben den Zeilen-Griff.

0.11.213 zeigt die Tabellen-Bedienelemente (+ für Zeile und Spalte, Verschiebe- und Größen-Griffe) jetzt auf allen Geräten dauerhaft an, also auch auf dem Desktop ohne Hover.

0.11.212 zeigt die Tabellen-Bedienelemente (+ für Zeile und Spalte, Verschiebe- und Größen-Griffe) auf Touchscreens dauerhaft an, damit sie ohne Hover erreichbar sind.

0.11.211 ergänzt auf Touchscreens das Canvas-Werkzeug „Ziehen“ (Hand-Symbol): Ein Finger verschiebt damit die Ansicht an jeder Stelle der Zeichenfläche, auch über Widgets. Auf dem Desktop bleibt das Werkzeug ausgeblendet.

0.11.210 gibt der Canvas-Tabelle eigene kleine Bedienfelder im Element: Beim Überfahren erscheinen Knöpfe zum Hinzufügen von Zeilen und Spalten, Griffe zum Verschieben von Zeilen und Spalten sowie Kanten zum Ändern von Spaltenbreite und Zeilenhöhe. Breiten und Höhen werden im Element als `colWidths` und `rowHeights` gespeichert und in Export, Präsentation und Text-Canvas-Blöcken mitgeführt.

0.11.209 setzt neben den Verschiebe-Griff eines ausgewählten Canvas-Elements einen Einstellungs-Knopf. Er öffnet ein Menü mit Geometrie, der Element-Überlagerung (z. B. Widget-Overlay) und den Befehlen des Rechtsklick-Menüs; auf kleinen Bildschirmen öffnet es sich als Dialog. Der Standard-Eckenradius von Tabellen ist jetzt 0.

0.11.208 entfernt den Standardwert „Spalte“ in neuen Canvas-Tabellen: Die Kopfzeile startet leer, alle Zellen sind leer.

0.11.207 gibt iPad- und Touch-Bildschirmen wieder den Standardmaßstab 1:1 (100 %), damit die Oberfläche ohne zu großes Scrollen passt; alte gespeicherte Desktop-Standardwerte (1,3) werden einmalig auf 1:1 umgestellt. Die UI-Größe in den Einstellungen wirkt weiterhin auch auf dem iPad, zeigt dort 1:1 als 100 % an und wird beim Laden schon vor dem ersten Paint angewendet.

0.11.206 lässt die getuckte mobile Aktionsleiste im Canvas (und in den anderen Apps) mit gedrückter linker Maustaste zuverlässig horizontal scrollen: Der Drag folgt der tatsächlich scrollbaren Achse, auch wenn die Leiste zuvor links/rechts angedockt war, und bleibt beim Verlassen der Leiste aktiv.

0.11.205 erlaubt beim **Kandidaten-Radius** für Knoten-Rasten jetzt auch **unendlich** (Slider ganz rechts, Anzeige `∞`); der Standardwert steigt von 160 auf **500** Bildschirm-Pixel, alte 160er-Werte werden einmalig umgestellt. Die KI-Aktion `set-setting` akzeptiert für `snapCandidateRadius` auch `infinite`.

0.11.204 entfernt die untere Taskleiste; die Taskleiste öffnet jetzt ein Chevron neben dem Tab-Plus (und weiterhin Strg+Shift+Leertaste) als Dialog, auch in Dateien und Einstellungen. In der 3D-App liegen Raster und Drahtgitter unter den Canvas-Optionen, und die obere Leiste hat keine Trennstriche mehr. Der Einfügen-Dialog hat kleinere Zeilenhöhen, keinen Weichzeichner-Hintergrund und kann bis zu drei Spalten nutzen. Minimierbare Formen zeigen minimiert nur das Plus, bewegen ihre enthaltenen Zeichnungen mit, minimieren nur Zeichnungen, die wirklich in der Form liegen, lassen sich auch aus dem Kontextmenü von Formen erstellen, und geschlossene Vektorformen haben jetzt auch zwischen Ende und Start einen Knoten-Hinzufügen-Punkt. Formen und Zeichnungen liegen in der Canvas in ihrer Dokumentreihenfolge, sodass Formen Zeichnungen nicht mehr immer überdecken.

0.11.203 öffnet auf Mobilgeräten beim Tippen auf **Einfügen** in Canvas und Text einen Dialog mit allen Widgets in Gruppen statt der zusammengeschobenen Widget-Reihe in der mobilen Aktionsleiste. Der Dialog schließt über Schließen, Tippen daneben oder Escape; auf dem Desktop bleibt das Einfügen-Menü unverändert.

0.11.202 zeichnet Peer-Cursor im Canvas in Dokumentkoordinaten, damit sie auf jedem Bildschirm, jeder Fenstergröße und jeder UI-Skalierung auf demselben Punkt sitzen; außerhalb des Canvas richten sich Zeiger, Auswahl und Cursor nach der sichtbaren Layout-Größe ohne Scrollleisten. Die aktiven Schalter für Knoten-Rastung, Raster-Rastung und Raster anzeigen nutzen die Canvas-App-Farbe (Hellblau) statt der Theme-Akzentfarbe. Die UI-Größe wird nicht mehr über Cloud-Sync übertragen und gilt jetzt auch auf iPad und Touch-Geräten, sodass dort die eigene Geräteeinstellung wirkt.

0.11.201 erlaubt beim Anlegen einer Datei eine Palette direkt in der Aktion: `[[create-file app="canvas" name="..." palette="Signal"]]` setzt das Theme schon beim Erstellen für Text- und Canvas-Dateien. Die Aktionshilfe für das KI-Terminal nennt die verfügbaren Paletten auch ohne Dateikontext; das Modell vergisst die Palette nicht mehr, und ein danach erzeugtes `set-theme` wirkt auf die neu angelegte Datei.

0.11.200 erlaubt mehrere Pfade als Kontext im KI-Terminal. Jeder Kontextpfad erscheint als eigener Chip mit Entfernen-Knopf; ein `+`-Chip öffnet eine durchsuchbare Dateiliste zum Hinzufügen. `/cd <nr|name>` fügt eine Datei zum Kontext hinzu, `/cd ..` leert den Kontext. Das Modell bekommt alle Kontextdateien und nur deren Aktionen; alte Chats mit einzelnem Kontext werden automatisch umgestellt.

0.11.199 öffnet beim Klick auf einen Eintrag der Taskleiste im Desk immer einen neuen Tab, auch wenn die Seite schon in einem Tab offen ist. Das gilt für Terminal, Dateien, Einstellungen und alle anderen Taskleisten-Einträge, im Desktop-Dock und im mobilen Taskleisten-Dialog.

0.11.198 veröffentlicht Yuga auf dem Raspberry Pi unter `https://<pi-name>.<tailnet>.ts.net:4173`. `SETUP.md` und `docs/LOCAL_BACKEND.md` nutzen dafür `sudo tailscale serve --bg --https=4173 4173` und erklären, wie eine alte Serve-Regel auf Port 443 entfernt wird.

0.11.197 lässt **Mail** das ganze Fenster ausfüllen: Die Seite hat keinen Rand und keine maximale Breite mehr, und die drei Spalten dehnen sich auf die volle Fensterbreite und -höhe aus. Auch eingebettet im Desk reicht Mail bis an alle Kanten.

0.11.196 setzt die Standard-Schriftstärke der Überschriften auf **500**. Bestehende Workspaces mit dem alten Standardwert 400 werden einmalig umgestellt; eigene Einstellungen bleiben erhalten. Der Standardwert ist auch in der Skala der Einstellungen markiert.

0.11.195 setzt die Standardschriften neu: **Beschriftungen** nutzen **Martian Mono**, **Überschriften** nutzen **Geist**. Bestehende Workspaces mit den alten Standardwerten werden einmalig umgestellt; eigene Schriftwahlen bleiben erhalten.

0.11.194 zeigt die **Canvas-Optionen** auf Mobilgeräten jetzt auch in **Pix**, **3D** und **Map**: Die Zoom-Leisten am unteren Rand werden dort ausgeblendet und öffnen sich über denselben Schaltflächen-Knopf in der Aktionsleiste wie im Canvas. Die X/Y-Anzeige in den Canvas-Optionen nutzt dieselbe Schrift, Farbe und zentrierte Breite wie die Zoom-Prozentanzeige. In der mobilen Karte sitzen das Info-Fenster und die Tourdetails oberhalb der unteren Aktionsleiste und werden nicht mehr abgeschnitten.

0.11.193 legt eine `LICENSE`-Datei an: Der eigene Yuga-Code und die eigenen
Assets stehen unter CC0 1.0 Universal. Die Ausnahmen sind dort aufgeführt:
Schriftarten (SIL OFL 1.1), npm- und Cargo-Abhängigkeiten, externe Dienste
sowie lokale Referenzordner.

0.11.192 hält Menüs aus den unteren mobilen Aktionsleisten im sichtbaren
Bereich. Typface-, Farb-, Ausrichtungs- und Listenmenüs hängen jetzt am
Viewport (`Pop`), öffnen über der Leiste, wenn unten kein Platz ist, und werden
an den Bildschirmrand geklemmt. FontMenu nutzt immer diese feste Position.
Auch die eigenen Menüs der Canvas-Werkzeugleiste (Objekt-, Form-, Auswahl-,
Farb- und Profilmenüs) sowie das Form-Menü öffnen auf Handy und Tablet über
der unteren Leiste.

0.11.191 ergänzt `SETUP.md` als vollständige Einrichtungsanleitung für
Cloudflare (D1, Access, API_ORIGIN, Deploy), lokalen Betrieb ohne Docker,
Docker Compose, Raspberry Pi (ARM64), Tailscale Serve und Updates. README und
Doku verweisen darauf.

0.11.190 baut ein unabhängiges lokales Backend für den Raspberry Pi. Eine
zentrale Plattformwahl (`APP_PLATFORM=cloudflare|local`) trennt die unveränderte
Cloudflare-D1-Implementierung vom lokalen SQLite-Adapter. Die gemeinsame
Cloud-Service-Schicht enthält Chunking, Validierung und Tombsstones; die
D1-Shards `DB_0` … `DB_9` bleiben auf Cloudflare erhalten. Lokal speichert eine
einzelne SQLite-Datei in `./data` mit WAL, Foreign Keys und versionierten
Migrationen (automatisches Backup vor Migrationen). Der Node-Server liefert
`dist`, Cloud-API, WebSocket-Kollaboration und Proxy zu `server-rs`; Docker
Compose und Dockerfile sind für ARM64 ausgelegt, der Port liegt nur auf
`127.0.0.1` für Tailscale Serve. Konten bleiben deaktiviert. Details stehen in
`docs/LOCAL_BACKEND.md`.

0.11.189 zeigt Handy- und iPad-Seiten mit voller Bildschirmgröße im Maßstab
1:1. Die UI-Skalierung `--ui` aus den Einstellungen gilt nur noch auf Geräten
mit Maus und Tastatur; auf Touch-Geräten füllen die Apps den verfügbaren
Platz, ohne dass Seiten zu groß werden und scrollen. Außerdem sind die
Trennlinien zwischen Ziehgriff, Rückgängig/Wiederholen und den Aktionen in den
Aktionsleisten von Canvas, Text, Form, Karte und Pics entfernt.

0.11.188 behebt den schwarzen Bildschirm im **Desk**: Die Shell des Desk hat
jetzt eine feste Höhe, sodass Desk und Fenster den sichtbaren Bildschirm
vollständig ausfüllen. Außerdem werden alte Schrift-Kennungen wie `martian`
beim Laden zu **Martian Mono** normalisiert, und relative Datumsangaben wie
**gerade eben** sind jetzt über `tr()` übersetzt.

0.11.186 heftet die Auswahl-Aktionsleiste in **Files** auf Mobilgeräten wie die
anderen Aktionsleisten an den unteren Rand. Sie ist eine horizontale,
seitlich scrollbare Reihe ohne Griff und folgt der Bildschirmtastatur.

0.11.187 synchronisiert die **Einstellungen** jetzt über **Cloud-Sync**:
Design, Sprache, Schriften, UI-Größe, Stylus-, Karten- und Navigationsoptionen
sowie alle weiteren Einstellungen liegen als eigener Datensatz `settings` in
der Cloud und werden geräteübergreifend abgeglichen. Konflikte löst wie bei
Dateien der Zeitstempel der letzten Änderung; lokale Änderungen werden sofort
im Hintergrund hochgeladen, fremde Änderungen ohne Rückkanal übernommen.

0.11.185 behebt die mobile Aktionsleiste auf Handy und iPad: Der Griff zum
Verschieben verschwindet in der mobilen Leiste, und alle geöffneten Overlays
bleiben in einer horizontalen, seitlich scrollbaren Reihe. Die Zoom-Leiste
unten links wird auf Mobilgeräten ausgeblendet; ihre Bedienung öffnet sich als
**Canvas-Optionen** über eine neue Schaltfläche neben Rückgängig und
Wiederholen in der Leiste. Der Desk und das Canvas-Fenster füllen auf Handy
und iPad den sichtbaren Bildschirm bis zum unteren Rand; die Fensterhöhe ist
nicht mehr auf `100vh - 160px` begrenzt. Die Aktionsleiste misst den
Tastatur-Überstand jetzt auch in eingebetteten Desk-Frames über den äußeren
`visualViewport` und bleibt so vollständig über der Bildschirmtastatur.

0.11.184 gibt dem **iPad** dieselbe Anordnung wie dem Handy: Die mobilen
Aktionsleisten, die gestapelte Fensteransicht, der Dialog **Fenster platzieren**
mit **Ganz**, **Oben** und **Unten** sowie die schmalen Kopf- und Seitenleisten
gelten auch auf Tablets mit Touch-Bedienung. Außerdem kommt in den
Einstellungen unter **Stylus Pressure Profile** der Schalter **Nur mit Stift
auf iPad zeichnen** hinzu: Auf dem iPad zeichnen dann nur Stift und Apple
Pencil; der Finger verschiebt die Ansicht, zwei Finger zoomen. Der Schalter
ist per `set-setting key="stylusOnlyOnIpad" value="true"` auch für die lokale KI
erreichbar.

0.11.183 beschränkt den Dialog **Fenster platzieren** auf Mobilgeräten auf
**Ganz**, **Oben** und **Unten**. Die Optionen Links, Rechts und die vier
Viertel erscheinen nur noch auf breiten Bildschirmen. Die Zonen für obere und
untere Hälfte sind neu und werden auch für die Platzierung genutzt.

0.11.182 zeigt die mobilen Aktionsleisten (Text, Canvas, Code, Form, Pics,
Karte) nur noch in einer horizontalen Reihe. Zusätzliche Schaltflächen werden
seitlich gescrollt statt in mehrere Zeilen umzubrechen; die Scrollleiste ist
ausgeblendet.

0.11.181 ergänzt im **Dokument scannen**-Dialog eine lokale KI-Verbesserung
mit Schalter direkt im Dialog. Sie arbeitet vollständig auf dem Gerät (kein
Modell-Download, kein Netz): Sie entfernt ungleiches Licht und Schatten,
spreizt den Kontrast, schärft Text und richtet kleine Schieflagen automatisch
gerade; danach werden leere Ränder beschnitten. Der Kamera-Ausschnitt folgt
jetzt dem Rahmen. Der Schalter wirkt auf neue und vorhandene Seiten und lässt
sich jederzeit aus- und wieder einschalten; ohne ihn bleibt der klassische
Graustufen-Scan erhalten.

0.11.180 behebt den **Dokument scannen**-Dialog: Der Dateiauswahldialog verlor
bisher die Dateiliste, bevor er sie las, und `capture` blockierte auf Desktop
den Bildpicker. Scans laufen jetzt über einen eigenen Dialog mit Live-Kamera
(`getUserMedia`), Rahmen, **Seite aufnehmen**, mehreren Seiten mit Vorschau und
Löschen sowie **Bilder wählen** als Fallback. Der Dialog wird vom Bild-Picker,
vom Widget **Datei-Ausdruck** und aus dem Inspector geöffnet. Die Scan-Logik
liegt in `src/docs/DocumentScanDialog.tsx` und `src/docs/docScan.ts`.
Hinweis: Apples VisionKit-Scanner und Androids ML Kit Document Scanner sind nur
in nativen Apps verfügbar, nicht im Browser.

0.11.179 verbessert die mobile Bedienung: Auf schmalen Bildschirmen sitzen alle
ziehbaren Aktionsleisten (Text, Canvas, Code, Form, Pics, Karte) bündig am
unteren Rand, folgen der Bildschirmtastatur über `visualViewport` und sind bei
mehreren Zeilen vertikal scrollbar. Im Canvas ersetzt ein geöffnetes
Werkzeug-Overlay (z. B. Stift) die Aktionsleiste; links bleibt ein Button mit
dem aktiven Werkzeug, der zurück zur Leiste führt. Der Taskleisten-Button in der
Fensterleiste ist jetzt auf allen Bildschirmgrößen sichtbar.

0.11.178 ergänzt im Widget **Datei-Ausdruck** die Funktion **Dokument scannen**:
Ein Foto oder eine Bilddatei wird lokal in einen kontrastreichen Graustufen-Scan
umgewandelt und als seitenfüllendes Bildelement anstelle des Widgets eingefügt.
Mehrere Bilder werden als Seiten untereinander gestapelt. Der Scan ist im
Inspector und direkt am leeren Widget verfügbar. Die Scan-Logik liegt jetzt
gemeinsam in `src/docs/docScan.ts`.

0.11.177 ergänzt in Trax weitere Videofunktionen: Bild und Video erhalten eine
Farbkorrektur mit Helligkeit, Kontrast, Sättigung und Farbton (wirkt in
Vorschau und WebM-Render). Clips lassen sich per Umschalt- oder Strg-Klick
mehrfach auswählen, gemeinsam verschieben, kopieren, einfügen und löschen.
**Audio trennen** legt den Ton eines Videos als eigenen Audio-Clip auf eine
andere Spur und schaltet das Video stumm. **Ripple löschen** entfernt einen Clip
und zieht spätere Clips auf derselben Spur nach links. Die neuen Clip-Felder sind
per `set-clip` steuerbar, `extract-audio` ergänzt den AI-Katalog.

0.11.176 ergänzt in Trax zentrale Videofunktionen: Clips lassen sich am
Abspielkopf teilen (S oder Kontextmenü) und an beiden Kanten kürzen; bei Video
und Audio merkt sich der linke Schnitt den Startpunkt (`inPoint`). Die
Timeline rastet an Clip-Kanten, Abspielkopf und Null ein (Schalter
**Einrasten**). Video und Bild haben jetzt X/Y, Skalierung, Drehung, Bildfüllung
(`contain`/`cover`) und Keyframes; Video und Audio haben eine Geschwindigkeit
(0,25–4×). Text-Clips (Schaltfläche **Text**) zeigen Titel im Vorschau-Bild und
im WebM-Render, mit Text, Schriftgröße, Farbe und Hintergrund. **Überblenden**
legt einen echten Überblendungsbereich zwischen zwei benachbarten Clips an.
Strg+C/Strg+V kopieren und fügen Clips ein, Entf löscht den ausgewählten Clip.
Alle neuen Clip-Felder sind per `set-clip` steuerbar; `add-text` und
`split-clip` ergänzen den AI-Katalog.

0.11.175 ergänzt in Trax die wichtigsten Musikfunktionen: Tempo (BPM) und
Taktart steuern Raster, Notation und Rhythmusspur; eine Tempoänderung hält
MIDI-Noten auf denselben Schlägen. Metronom, Einzählen und eine
Loop-Region auf der Timeline helfen beim Üben und Wiederholen. Der Verlauf
speichert Änderungen für Rückgängig/Wiederholen (Strg+Z / Strg+Umschalt+Z).
Der MIDI-Editor hat eine Werkzeugleiste mit Anschlagstärke, Raster und
Quantisieren, Swing, Kopieren/Einfügen/Löschen, Tonart/Skala-Hervorhebung und
Akkord-Schaltflächen (Dur/Moll). Mehrere Noten lassen sich per Umschalt- oder
Strg-Klick auswählen und mit den Pfeiltasten verschieben. Spuren haben jetzt
Lautstärke, Panorama und Solo; alle vier Regler wirken in Vorschau, WebM und
WAV. Neue Aufnahmen kommen über das Mikrofon auf die Timeline. Audio lässt
sich als WAV exportieren, MIDI als .mid exportieren und importieren. Projekt-
felder (`bpm`, `beatsPerBar`, `beatUnit`, `metronome`, `countIn`, `swing`, `key`,
`scale`, `loop`) sind per `set-field` oder AI-Aktionen `set-track`, `quantize-clip`
und `insert-chord` erreichbar.

0.11.174 macht die Rhythmusspur im MIDI-Editor zu einem Schritt-Raster: Pro
Takt gibt es 16 Klick-Schalter (16tel), die Noten an dieser Stelle ein- und
ausschalten. Ziehen und Größenänderung entfallen.

0.11.173 ergänzt in Trax Favoriten für Genre-Kits der Klangbibliothek und für
MIDI-Effekte: Ein Stern auf dem Kit bzw. Effekt heftet es oben an, Favoriten
erscheinen zuerst und werden im Projekt unter `favorites.kits` und
`favorites.effects` gespeichert (`[[toggle-favorite kind="kit" name="Hardstyle Kits"]]`).
Der MIDI-Editor hat eine dritte Ansicht **Rhythmusspur**: Sie zeigt alle Noten
als Balken auf einer Spur, gruppiert nach Takt, und bearbeitet nur Position und
Länge.

0.11.172 legt neue MIDI-Clips in Trax leer an: Sie starten ohne Beispielnoten.

0.11.171 rundet in Canvas die Ecken von Vektor- und Linienzügen ab: Das neue
Feld **Eckenradius** im Inspector glättet spitze Knoten, auch bei geschlossenen
Formen; `set-element property="cornerRadius"` steuert es per AI. Die Zoom-Leiste
hat jetzt einen Schalter zum Ein- und Ausblenden des Punktrasters. In Trax
bekommen MIDI-Clips einen Effekt-Dialog mit Master, Verzerrung, Bitcrusher,
Sidechain, Chorus, Flanger, Hall, Echo (Delay), Autotune, Filter und
Kompressor; die Effekte wirken live beim Abspielen und beim WebM-Rendern und
werden als `effects` am Clip gespeichert (`set-clip property="effects.reverb.on"`).
Jeder Klang im Sound-Dialog hat einen Probe-Knopf, und der MIDI-Editor hat
Abspielen/Pause.

0.11.170 lässt in Trax den Clip-Bereich (die Vorschau) für Audio-Arbeit
minimieren: Ein Knopf blendet die Bühne aus und lässt eine schmale Leiste mit
Abspielen/Pause, Zeitanzeige und Gesamtlänge stehen; der Zustand wird als
`previewMinimized` im Projekt gespeichert. Der Klangwähler ist jetzt ein
eigener Dialog mit Suche und Kategorien: Hardstyle-, Techno- und
Frenchcore-Kits stehen vorn, dazu Bass, 808, Drums & Machines, Synths, Keys,
Orchestral und Guitar. Die AI-Action `set-clip` akzeptiert `property="sound"`.

0.11.169 behebt auf dem iPad, dass der Inhalt eines Fensters breiter als das
Fenster wurde: Die App-Iframes sind mit `width: 1px; min-width: 100%` an die
Fenstergröße gebunden, damit iOS Safari sie nicht auf die Breite ihres
scrollbaren Inhalts aufzieht.

0.11.168 behandelt Start- und Endpunkt von Vektorformen mit Knoten wie
normale Knoten: gleiche Darstellung, Auswahl, Ziehen mit Snapping,
Doppelklick entfernt den Endpunkt (der Nachbarknoten rückt nach), und das
Rechtsklick-Menü ist das Knotenmenü. Beim Ziehen des Startpunkts bleiben
die übrigen Knoten an ihrem Ort.

0.11.167 verschiebt die Auswahl **Beschriftungen** direkt unter den
Regler für die Oberflächenschriftstärke.

0.11.166 macht die Schrift der kleinen Beschriftungen (z. B.
„INTERFACE“ in den Einstellungen) wählbar: Die Karte **Schrift** hat
eine neue Auswahl **Beschriftungen** (`monoFont`), die `--mono` setzt.
Sie ist auch per `[[set-setting key="monoFont"]]` erreichbar.

0.11.165 ändert den Standard-Kurzbefehl zum Wiederöffnen des letzten
geschlossenen Tabs auf **Strg+Alt+Umschalt+T**, weil **Strg+Alt+T** in
Chromium den geteilten Bildschirm öffnet. Gespeicherte alte Standardwerte
werden automatisch umgestellt.

0.11.164 ordnet die Einstellungen neu: Der Regler für die
Oberflächenschriftstärke steht direkt unter der Auswahl der
Oberflächenschrift, und die Karte **Schrift** steht neben **Cloud-Sync**.

0.11.163 zeigt in der linken Schnellnavigation der Einstellungen zu jedem
Abschnitt ein passendes Symbol an.

0.11.162 ändert das Erscheinungsbild **Moderat** von Moosgrün auf neutrales
Dunkelgrau mit der Basisfarbe `#1a1a1e`, und die Karte **Undo Limit** steht
in den Einstellungen jetzt neben **Sprache**.

0.11.161 nutzt für die **Code-Schrift** dasselbe Schriftmenü mit Vorschau
wie für Oberfläche und Überschriften (Auswahl aus der gemeinsamen Liste,
alte Werte werden zugeordnet). Zusätzlich gibt es einen eigenen Regler
**Überschriften-Schriftstärke** (300–700), der die Gewichte aller Elemente
mit Anzeigeschrift steuert (`--display-font-weight`).

0.11.160 ergänzt die Schriftauswahl in allen Apps (Dox, Canvas, Settings,
Pix, Inspector) um **System** (Systemschrift) und **System Mono**
(System-Monospace).

0.11.159 trennt die Schrift der Oberfläche in zwei eigene Einstellungen:
**Oberfläche** (Fließtext) und **Überschriften** (Titel/Anzeige). Beide
wählen ihre Schriftart über dasselbe Schriftmenü wie Text in Dox und Canvas
(Vorschau-Liste statt Ausklappliste). Alte Schrift-Paare werden beim Laden
zugeordnet. Die KI-Aktion `set-setting` kennt dafür `uiFont`, `displayFont`
und `codeFont`.

0.11.158 stellt **Nutzungsstatistik** und **Tab-Verlauf** als erste Karten in
den Einstellungen oben an und standardmäßig eingeklappt dar (aufklappen über
den Pfeil). Die Nutzungsstatistik wird jetzt pro Gerät gespeichert und über
Cloud-Sync zusammengerechnet, sodass Geräte einander nicht überschreiben.

0.11.157 entfernt den **Datenordner** vollständig: Der Abschnitt in den
Einstellungen, die Ordner-Auswahl, die Speicherung auf der Festplatte und die
zugehörigen Hilfsdateien entfallen. Der Workspace liegt wieder nur im Browser
(IndexedDB).

0.11.156 macht die Einstellungsseite kompakter (kleinere Abstände, Karten und
Bedienelemente) und ersetzt die schwebende Schnellnavigation durch eine feste
Navigationsspalte links mit allen Abschnitten. Auf schmalen Bildschirmen wird
daraus eine waagerechte Leiste über den Karten.

0.11.155 ergänzt in den Einstellungen für Knoten-Rasten den **Kandidaten-Radius**
(Bildschirm-Pixel, standardmäßig 160): Nur Knoten in diesem radialen Abstand
zählen als Rast-Kandidaten. Knoten außerhalb werden ignoriert. Der Wert ist
auch per KI-Aktion `set-setting` änderbar.

0.11.154 lässt Szenen-Mittelpunkte beim Knoten-Rasten Vorrang vor allen
Element-Knoten haben: Liegt ein Szenen-Mittelpunkt in Reichweite, rastet die
Bewegung dorthin, auch wenn ein Element-Knoten näher wäre.

0.11.153 hält beim Größe-Ändern von Formen und Widgets mit gedrückter
Umschalttaste Breite und Höhe immer im Verhältnis 1:1 (auch beim Aufziehen
einer neuen Form). Im Seitenverhältnis-Menü der Rechteck-Auswahl gibt es nun
ein eigenes Feld **Benutzerdefiniert** für Breite:Höhe (z. B. 5:3), das wie die
Vorgaben mit Umschalttaste auf das Auswahlrechteck angewendet wird.

0.11.152 macht Szenen auf der Canvas bedienbarer: Der Szenen-Schalter im
Auswahl-Overlay ist immer sichtbar (schaltet bei Bedarf auf Rechteck-Auswahl
um), und die Auswahl einer Szene zeigt oben rechts einen Augen-Schalter für
„Enthalten/Ausgeschlossen“. Rechtsklick auf das SZENE-X-Rechteck über einer
Szene oder auf ihren Auswahlrahmen öffnet ein Szenen-Kontextmenü (Ab hier
präsentieren, als SVG exportieren, in Präsentation aufnehmen/ausschließen,
Szene löschen). Die Mittelpunkte der Szenen sind jetzt Knoten-Rastziele.
Knoten-Rasten ist standardmäßig auf 12 px je Achse reduziert (0–500,
Schritt 1); der alte Standardwert 300 wird beim Laden einmalig auf 12 gesetzt.

0.11.151 entfernt die Element-zu-Element-Verbindungen (gestrichelte Bögen
zwischen Ankern ohne Linie, früher über die Taste C oder Ziehen zwischen zwei
Ankern): Verbindungen gibt es nur noch als echte Linien. Alte `connections`
werden beim Laden geleert und weder gezeichnet noch exportiert; die
KI-Aktion `connect-elements` entfällt. Das Knoten-Kontextmenü ist kompakter
(118 px statt 176 px Breite).

0.11.150 erweitert die Live-Zusammenarbeit von Tabs auf mehrere Geräte: Der
Worker stellt pro Datei einen Durable Object (`CollabRoom`) als WebSocket-Brücke
unter `/api/collab/<fileId>` bereit, über die Cursor, Auswahl, Laser, Präsenz
und Datei-Speicherungen genauso laufen wie zwischen Tabs. Ankommende Dateien
werden lokal gespeichert; Cloud-Sync meldet gepullte Dateien ebenfalls an
offene Editoren. `wrangler.jsonc` braucht die Bindung `COLLAB` und die
Migration `collab-v1`; die Cursor-Beschriftung heißt jetzt „Peer“.

0.11.149 entfernt im Szenen-Abschnitt der Seitenleiste die Knöpfe
**Aus Ansicht** und **Präsentieren**.

0.11.148 entfernt die Beschriftung „Spiegelung“ über den Spiegelungs-Symbolen
im Knoten-Kontextmenü.

0.11.147 entfernt den Abschnitt **Anordnung** (Nach vorn, Nach hinten,
Duplizieren, Löschen) aus der Seitenleiste, weil dieselben Befehle im
Rechtsklick-Kontextmenü stehen, und zeigt die **Knoten-Spiegelung** im
Knoten-Kontextmenü wieder als drei Symbol-Knöpfe (Frei/Weich/Symmetrisch).

0.11.146 verschiebt die **Knoten-Spiegelung** (Frei/Weich/Symmetrisch) in das
Rechtsklick-Kontextmenü eines Vektor-Knotens. Aus der Linien-Seitenleiste
entfallen Spiegelung, Farbe, Stärke, Pfeilspitzen, Geschlossen/Füllung,
Biegung und Linienstil; dort bleiben nur die Verbindungen und der Hinweis
(Stilregler stehen weiter im Element-Flyout). Beim Auswählen einer Linie/eines
Vektors oder ihrer Knoten öffnet sich die Seitenleiste nicht mehr.

0.11.145 gibt bei ausgewählter Linie/einem ausgewählten Vektor dem Knoten-
Kontextmenü Vorrang: Ein Rechtsklick auf oder nah an einem Knoten (14 Bild-
schirm-Pixel) öffnet das Knoten-Menü statt des Element-Menüs, auch bei
verkleinertem Zoom. Weit weg vom Knoten bleibt das Element-Menü.

0.11.144 öffnet die Seitenleiste nach dem Platzieren einer Linie/eines Vektors
nicht mehr automatisch und sperrt im Vektor-/Linien-Werkzeug das Element-
Kontextmenü, damit die Endpunkt-Menüs nicht kollidieren.

0.11.143 fügt der Zoom-Leiste Schalter für **Knoten-Rastung** und
**Raster-Rastung** hinzu; der Präsentieren-Knopf sitzt jetzt in der oberen
Leiste.

0.11.142 ergänzt in den Einstellungen den **Knoten-Rastradius** für X und Y
(Standard 12, 0–500 Bildschirm-Pixel; in 0.11.152 von 300 gesenkt); alle
Knoten-Rastfunktionen des Canvas nutzen diese Werte. Die KI-Aktion `set-setting` kennt `snapRadiusX` und
`snapRadiusY`.

0.11.141 rastet das Verschieben von Formen, Textboxen und Widgets an den
Knoten-Achsen anderer Elemente ein und zeigt die Führungslinien; ohne Treffer
bleibt die freie 1-px-Bewegung.

0.11.140 bewegen auch Formen und Textboxen frei in 1-px-Schritten, wie
Widgets, ohne Raster- oder Szenen-Rasten.

0.11.139 lässt Widgets auf dem Canvas frei in 1-px-Schritten wandern, ohne
Raster- oder Szenen-Rasten.

0.11.138 nutzt das Knoten-Rasten auch beim Erstellen und Größe-Ändern von
Formen, Textboxen und Widgets: Die Kanten rasten an den x-/y-Achsen der
Knoten anderer Elemente ein und zeigen die Führungslinien.

0.11.137 erweitert das Knoten-Rasten auf die acht Verbindungsknoten
(Ecken und Mittelpunkte) von Formen, Textboxen, Widgets und anderen
Canvas-Elementen: Vektor-Knoten rasten an deren x- und y-Achsen ein.

0.11.136 öffnet die Seitenleiste beim Auswählen einer Form auf dem Canvas
nicht mehr automatisch; sie bleibt geschlossen, bis der Nutzer sie selbst
öffnet.

0.11.135 setzt im Schattenfarben-Picker die Deckkraft auf 50 %, sobald eine
Standardfarbe gewählt wird (Form, Text, Vektor und Widget-Schatten).

0.11.134 richtet **Vektor-Knoten** an unsichtbaren Achsen anderer Knoten aus:
Beim Ziehen und Platzieren eines Knotens erscheinen die x- und y-Achsen
naher Knoten als Führungslinien, und der Knoten rastet dort ein.

0.11.133 ergänzt für Formen, Texte und Vektoren einen **Deckkraft-Regler**
(Schatten-Alpha) im Schattenfarben-Picker.

0.11.132 benennt die bisherige n-Flächen-Form in **n-gonales Prisma** um
und ergänzt den echten **n-Flächner** mit den platonischen Körpern
(Tetraeder 4, Würfel 6, Oktaeder 8, Dodekaeder 12, Ikosaeder 20 Flächen),
schattierten Flächen und Flächen-Knoten.

0.11.131 überarbeitet **Schriftrolle** und **Querschriftrolle** nach der
Grau-Vorlage (obere Rolle, Blatt mit gerundeter Ecke, kleine untere
Einrollung bzw. Banner mit zwei unteren Einrollungen und grauer Schattierung)
und übersetzt den Tooltip „Rechtwinkliges Dreieck“.

0.11.130 ergänzt den **n-Flächner** (n-Flächen-Polyeder) als schattierte
3D-Form mit Anzahl-Knoten für die Flächenzahl (5–20, Standard 8).

0.11.129 ergänzt das **Zahnrad** als Form mit Verhältnis- und Anzahl-Knoten
(Zähne) sowie Abrundung; für das Zahnrad gibt es keine Spiegel-Aktionen.

0.11.128 lässt die **Abrundung** der Sprechblase den Schwanz nicht mehr
verändern, ergänzt zwei ziehbare Knoten für die kleinen Kreise der
Gedankenblase und macht die Taskleiste auf schmalen Bildschirmen über ein
Symbol in der Tab-Leiste mit Dialog erreichbar.

0.11.127 behebt die **Textplatzierung** in Gedankenblasen und rechtwinkligen
Dreiecken, entfernt die störende Linie über dem Schwanz der Sprechblase und
ergänzt drei ziehbare Knoten für die Schwanzbasis und -spitze der
Sprechblase.

0.11.126 macht die **Abrundung** der Flagge nutzbar und ergänzt einen
**Amplitude**-Knoten für die Wellenstärke (0 = flach, 50 % = Standard,
100 % = stärkste Welle). Die Drehung von Formen rastet nahe Vielfachen von
45° ein.

0.11.125 entfernt das **Formen-Inspektor-Panel** (Form, Farbe & Kontur,
Anordnung) aus der Seitenleiste; die Vorschau beim Erstellen einer Form hat
Eckenradius 0. Die **Animation** jedes Canvas-Elements liegt jetzt im
Rechtsklick-Kontextmenü (Canvas und Canvas-Block) statt in der Seitenleiste.
**Konten** sind entfernt: Cloud-Sync läuft ohne Anmeldung automatisch im
Hintergrund (beim Start, nach lokalen Änderungen, bei Verbindung und
regelmäßig).

0.11.124 steuert die **Abrundung** für Sprechblase, Mond, Herz und
Tropfen: Der Radius rundet Ecken, Spitzen und Schwänze dieser Formen.
Bei Ellipse, Ellipsoid, Gedankenblase, Quader, abgeschrägtem Rechteck,
isometrischem Quader, Zylinder und beiden Schriftrollen entfällt der
Abrundungs-Regler.

0.11.123 zeigt das **n-Eck** als Fünfeck (Icon und Standardform). Bei
gedrehten Formen drehen sich Auswahlrahmen, Größen- und Eigenschafts-Knoten
mit; Ziehen an Ecken und Knoten rechnet in den gedrehten Achsen.

0.11.122 verbessert Formen weiter: Die **Schriftrolle** hat jetzt eine
zusammenhängende Silhouette mit sauberen Rollen und dezenten Spiralen;
die Querschriftrolle bleibt als Banner mit gerollter Unterkante. Beim
**Ellipsoid** entfällt die Äquatorlinie, die Schattierung ist weicher.
**Pfeil** hat einen Verhältnis-Knoten für die Schaftdicke, der **Mond**
einen Mondphasen-Knoten. „Horizontal spiegeln“ entfällt bei Stern,
N-Gon und Trapez.

0.11.121 zeichnet **Schriftrolle und Querschriftrolle** neu: Die Rollen
haben jetzt saubere Rundungen, Schattierungen und Spiral-Enden; die
Querschriftrolle besteht aus Mittelteil, geschwungenen Seitenbändern und
einer gerollten Unterkante mit zwei Spiralen. Außerdem: Das Dreieck hat
jetzt „Vertikal spiegeln“, die Querschriftrolle hat kein „Horizontal
spiegeln“ mehr.

0.11.120 ergänzt **Drehen und Spiegeln von Canvas-Formen**: Jede Form hat
jetzt einen Dreh-Knoten über der Auswahl, der sie um den Mittelpunkt dreht
(`rotation` in Grad); die Drehung wirkt in Editor, Seitenblock, Präsentation
und SVG-Export. „Horizontal spiegeln“ entfällt bei Tropfen und Herz,
„Vertikal spiegeln“ entfällt bei Pfeil und Mond; das rechtwinklige Dreieck
hat jetzt beide Spiegel-Optionen. `set-element` unterstützt `rotation`.

0.11.119 zeichnet die beiden **Schriftrollen** nach der Vorlage neu:
Die senkrechte Schriftrolle hat eine oben liegende Papierrolle mit grauer
Spirale am linken Ende, ein Blatt mit abgerundeter rechter Unterkante und
einen grauen Curl links unten. Die Querschriftrolle besteht aus zwei
Banderolen mit Eckkerben, einer mittigen abgerundeten Rolle und zwei grauen
Curls unten links und rechts. Die grauen Rollen-Schattierungen liegen als
Licht-/Schattenflächen in allen Canvas-Ansichten und im SVG-Export.

0.11.118 überarbeitet **Canvas-Formen**: Die Schriftrolle ist jetzt die
klassische senkrechte Papierrolle mit oberer Rolle und unterem Curl; dazu
kommt die Querschriftrolle mit zwei Banderolen und senkrechter Rolle als
eigene Form. Aus „Pfeile“ wird „Pfeil“ mit einem einzelnen Pfeil in eine
Richtung. Ellipsoid, Quader, Zylinder, isometrischer Quader und
abgeschrägtes Rechteck erhalten Licht-/Schattenflächen. Im Kontextmenü von
Formen gibt es „Horizontal spiegeln“ und „Vertikal spiegeln“ (unabhängig vom
Drehen) für alle Formen außer Rechteck, Kreis/Ellipse, Dreieck und
rechtwinkligem Dreieck; gespeichert in `flipX`/`flipY` und in Editor,
Seitenblock, Präsentation und SVG-Export angewendet.

0.11.117 ergänzt in **Einstellungen** eine schwebende Schnellnavigation
(Übersicht unten rechts): Der Listen-Knopf öffnet und schließt eine Overlay-
Liste aller Einstellungsbereiche; ein Klick springt sanft zum Abschnitt.
In der **Canvas-Form-Overlay** liegen Dreieck und Raute jetzt im Menü
„Weitere Formen“. Das abgeschrägte Rechteck hat jetzt einen Bilderrahmen-
Aufbau aus Außenrechteck, Innenrechteck und vier Eckfacetten; die Flagge ist
jetzt ein wellenförmiges Flaggentuch ohne Stange.

0.11.116 ergänzt in der **Canvas-Form-Overlay** ein aufklappbares Menü
„Weitere Formen“ mit 17 zusätzlichen Formen: Tropfen, Herz, Sprechblase,
Gedankenblase, Blitz, Mond, Schriftrolle, Flagge, Pfeile, rechtwinkliges
Dreieck, Parallelogramm, Trapez sowie die 3D-Formen Quader, Ellipsoid,
Zylinder, abgeschrägtes Rechteck und isometrischer Quader. Die neuen Formen
werden in Editor, Seitenblock, Präsentation und SVG-Export gerendert;
3D-Formen erhalten zusätzlich innere Kantenlinien. Das Menü lässt sich über
den Formen-Knopf ein- und ausklappen. `add-shape` und die Inspector-Formauswahl
kennen die neuen Formen ebenfalls.

0.11.115 erweitert **Canvas-Auswahl und Vektorformen**: Der Knopf „Neue Szene
aus der aktuellen Ansicht“ sitzt jetzt in der Auswahl-Overlay; im
Rechteck-Auswahlmodus schaltet ein Szene-Knopf die Auswahl so um, dass ein
Aufziehen eine neue Szene aus dem Rechteck erzeugt. Geschlossene
Vektor-/Linienformen haben im Kontextmenü „Minimierbares aus Form erstellen“.
Die Form wird dann als minimierbares Element gespeichert (`minimizable`,
`collapsed`, `contentIds`, `openState`) und zeigt außerhalb einen kleinen
Minus-Knopf; beim Minimieren schrumpft die Form auf 44 px, innere Elemente
werden ausgeblendet, und ein Plus-Knopf stellt die Originalgeometrie wieder her.
`set-element` unterstützt die Eigenschaften `minimizable` und `collapsed`.

0.11.114 überarbeitet die **Canvas-Overlays**: Die Schattenfarbe-Chips in der
Form-Overlay und im Form-Menü des Text-Overlays tragen jetzt ein Schatten-Symbol
(Sonne), Farbe-Chips können ein Symbol im Chip zeigen. Das Form-Menü des
Text-Overlays erlaubt das Abwählen von durchgezogen, gestrichelt und gepunktet
für einen rahmenlosen Textkasten (`lineStyle: none`). Die Form-Overlay zeigt
den Stärke-Regler direkt neben dem Kontur-Chip, getrennt vom Schattenwert.
Die Vektor-/Linien-Overlay hat ein aufklappbares Form-Menü mit Formfarbe
(Symbol: Quadrat), Schattenfarbe (Sonne) und Schattenradius; Linien speichern
`shadowColor`/`shadowRadius` und rendern den Schatten in Editor, Seitenblock,
Präsentation und SVG-Export.

0.11.113 ergänzt **Konten mit Anmeldung** und **Touch-Pinch-Zoom**: Der
Worker bietet `/api/auth/register`, `/api/auth/login`, `/api/auth/me` und
`/api/auth/logout` (PBKDF2-Passwort-Hash, Sitzungstoken 30 Tage gültig, in
`DB_0`). Ein Konto kann auf mehreren Geräten gleichzeitig angemeldet sein.
Cloud-Sync verlangt jetzt ein angemeldetes Konto und speichert die Datensätze
je Benutzer unter `u/<userId>/<key>` in den D1-Shards; die Statusanzeige zählt
nur die eigenen Datensätze. In **Einstellungen → Konto** gibt es Anmelden,
Konto erstellen und Abmelden; **Cloud-Sync** ist erst nach Anmeldung
verfügbar. KI-Aktionen: `[[cloud-login email="..." password="..."]]`,
`[[cloud-register email="..." password="..." name="..."]]` und
`[[cloud-logout]]`. Außerdem unterstützen Canvas, Form, Karte, Graph und Pics
Zwei-Finger-Pinch-Zoom auf Touchscreens (`src/lib/pinchZoom.ts`); der zweite
Finger bricht die laufende Ein-Finger-Geste ab.

0.11.112 ergänzt optionalen **Cloud-Sync** über Cloudflare D1: Der Worker
stellt `/api/cloud/*` bereit (Status, Liste, Lesen, Schreiben, Löschen) und
verteilt die Datensätze `file/<id>`, `folders` und `pref/<key>` auf bis zu
10 Datenbanken (`DB_0` … `DB_9`), passend zum D1-Free-Tarif mit 10 Datenbanken
und je höchstens 500 MB. Große Werte liegen in Blöcken (unter dem 2-MB-Zeilen-
limit), Datensätze werden bei Platzmangel auf die nächste Datenbank gelegt,
Löschungen bleiben als Tombstones erhalten. In den Einstellungen gibt es den
Abschnitt **Cloud-Sync** (einschalten, jetzt synchronisieren, Speicherbelegung);
`npm run d1:setup` legt die 10 Datenbanken an und trägt die IDs in
`wrangler.jsonc` ein. Die KI-Aktion `[[cloud-sync enabled="true"]]` schaltet
den Sync. `src/lib/cloudSync.ts` gleicht den Workspace bidirektional ab
(Last-Write-Wins) und überträgt lokale Änderungen kurz danach.

0.11.111 pinnt Node.js für Cloudflare Workers Builds über `.nvmrc`
(`24.22.1`) und `engines.node >= 22.19.0` in `package.json`, weil Wrangler
mindestens Node 22.19.0 verlangt.

0.11.110 stellt das Cloudflare-Deployment auf Workers mit statischen Assets
um: `wrangler.jsonc` setzt `not_found_handling: single-page-application` und
`run_worker_first` für `/api` und `/api/*`. `worker/index.js` proxyt `/api/*`
(optional über `API_ORIGIN`) an den Rust-Server, weil Worker-Antworten die
`_headers`-Regeln nicht erhalten. `public/_redirects` ist entfernt, weil
Cloudflare die Regel `/* /index.html 200` als Endlosschleife ablehnt
(Fehler 100324); `functions/` entfällt, weil Pages Functions auf Workers nicht
laufen. Die Anleitung für Cloudflare Workers und Cloudflare Access steht in
Abschnitt 6.

0.11.109 macht die Website Cloudflare-Pages-ready: `public/_headers` setzt
Security-Header inklusive Content-Security-Policy, langes Caching für
`/assets/*` und kurzes für Icons. `functions/api/[[path]].js` proxyt `/api/*`
(optional über `API_ORIGIN`) an den Rust-Server, weil Pages Functions die
`_headers`-Regeln nicht erhalten. Die Anleitung für Cloudflare Pages und
Cloudflare Access steht in Abschnitt 6.

0.11.88 verbindet **Vektor- und Linienpunkte** automatisch mit einem
Verbindungsknoten, sobald der Punkt in dessen Trefferfläche liegt. Das gilt
für Start, Ende, Zwischenknoten, einzelne Vektorpunkte und verschobene Linien.

0.11.87 legt die Eingabe-Aktionen des **Taschenrechners** in den normalen
Fluss der Eingabezeile, sodass sie nichts mehr überlagern, und setzt die
Standardgröße auf 280 × 294.

0.11.86 macht den Dezimalstellen-Regler im **Taschenrechner** sichtbar und
zeigt bei hohen Werten echte weitere Nachkommastellen einfacher Brüche.

0.11.85 verschiebt im **Taschenrechner** die Rechenzeichen `+ − × ÷` in die
rechte Spalte und färbt sie mit der Akzentfarbe.

0.11.84 ergänzt im **Taschenrechner** die Ausgabe-Einstellung „Dezimalstellen“
als Schieberegler mit editierbarem Wert und fügt `round`, `ceil`
(Aufrunden) und `floor` (Abrunden) im Menü „Weitere Funktionen“ hinzu.

0.11.83 zeigt im **Taschenrechner** bei Ausdrücken mit `random()` einen
Aktualisieren-Knopf in der Ausgabezeile; er würfelt neu.

0.11.82 gibt dem **Taschenrechner** eine Trigonometrie-Taste mit sin/cos/tan
und asin/acos/atan sowie eine Fakultät-Taste x!. Das Leeren-Symbol ist jetzt
eine Mülltonne; Fakultät, Trigonometrie und der doppelte Logarithmus fehlen
im Menü „Weitere Funktionen“.

0.11.81 verschiebt im **Taschenrechner** Löschen und Leeren als reine
Symboltasten in die Eingabezeile; die Tastatur lässt die beiden Plätze frei.

0.11.80 verschiebt im **Taschenrechner** Löschen und Leeren als reine
Symboltasten in die Ausgabezeile; die Tastatur lässt die beiden Plätze frei.

0.11.79 färbt im **Taschenrechner** nur noch die Tasten Löschen und C mit der
Akzentfarbe.

0.11.78 ordnet die Tasten des **Taschenrechners** neu an: `%` entfällt,
π und e liegen unter Löschen und C, `+` unter `−`, `()` neben dem Punkt, der
Knopf „Weitere Funktionen“ steht links neben der Ausgabe, und die
Strukturleiste enthält Bruch, Quadratwurzel, x-Wurzel, Potenz und `log`.

0.11.77 ergänzt im **Taschenrechner** die Funktionen `nPr`, `nCr`, `random`,
`mean`, `mad`, `stdev` und `stdevp` im Menü „Weitere Funktionen“; `nPr` und
`nCr` werden als nPr/nCr dargestellt, statistische Funktionen nehmen mehrere
Argumente mit einer Plus-Taste zum Hinzufügen.

0.11.76 zeigt im **Taschenrechner** das Gradzeichen bei Winkel-Ergebnissen
statt an der Eingabe, schreibt `abs(x)` als `|x|` und bearbeitet Umfrage- und
Quiz-Optionen mit derselben Chip-Leiste wie die Glücksrad-Optionen.

0.11.75 färbt im **Taschenrechner** die speziellen Tasten mit der Akzentfarbe,
zeigt das Menü „Weitere Funktionen“ als Raster, macht aus `%` die
Prozent-Funktion, ergänzt `mod` als Modulo-Funktion im Menü und entfernt die
Gradzeichen-Taste.

0.11.74 erlaubt im **Taschenrechner** das Löschen einer leeren Wurzel,
benennt die bisherige Logarithmus-Funktion in `lg` um, ergänzt `log` mit
editierbarer Basis, fügt ein Gradzeichen in die Eingabe ein und zeigt im
Grad-Modus ein `°`-Zeichen an der Eingabe.

0.11.73 verschiebt im **Taschenrechner** die Fakultät in das Menü „Weitere
Funktionen“, zeigt dort einen Chevron, beschriftet die Bruch-Taste mit x/y,
setzt den Wurzelgrad in den Wurzel-Symbolen nach links und korrigiert die
Darstellung des Wurzelgrads.

0.11.72 erlaubt im **Taschenrechner** das Tippen von Zahlen, Dezimalpunkt und
Grundrechenzeichen über die Tastatur.

0.11.71 zeigt im **Taschenrechner** bei Bruch-Ausgabe einfache irrationale
Ergebnisse symbolisch an: Quadratwurzeln, Vielfache von π und Vielfache von e.

0.11.70 vereinheitlicht im **Taschenrechner** die Symbolfarben des
Ausgabeformat-Menüs und kürzt den Tooltip auf „Output format“.

0.11.69 macht Elemente im **Taschenrechner** antippbar: Ein Klick auf Zahlen,
Operatoren oder verschachtelte Teile setzt den Schreib-Caret direkt dorthin.

0.11.68 verbessert die Einstellungen-Taste des **Taschenrechners**: neues
Schieberegler-Symbol, Tooltip mit aktuellem Ausgabeformat und Winkelmaß sowie
ein übersichtlicheres Menü mit Symbolen, Abschnitten und Häkchen.

0.11.67 ergänzt im **Taschenrechner** kleine Kopieren-, Ausschneiden- und
Einfügen-Tasten an der Eingabe sowie eine Kopieren-Taste am Ergebnis.

0.11.66 zeigt das Ergebnis im **Taschenrechner** direkt unter der Eingabe in
kleinerer Schrift; Bruchergebnisse werden wie Eingabebrüche gestapelt dargestellt.

0.11.65 ergänzt im **Taschenrechner** ein Einstellungsmenü für das
Ausgabeformat (Dezimal oder Bruch) und das Winkelmaß (Bogenmaß oder Grad).

0.11.64 macht den Schreib-Caret im **Taschenrechner** mit den Pfeiltasten
beweglich: links/rechts zwischen den Elementen und in verschachtelte Ebenen
(z. B. in die Wurzel), hoch/runter zwischen den Teilen von Bruch, Potenz und
Wurzel. Eingaben und Löschen folgen der Caret-Position.

0.11.63 ergänzt im **Taschenrechner** einen blinkenden Schreib-Caret an der
aktiven Einfügestelle, entfernt die Symbole und `sqrt()` aus dem fx-Menü und
erlaubt bei der Wurzel den Grad 2, 3 oder x.

0.11.62 korrigiert die Potenz-Taste des **Taschenrechners** und gestaltet die
Bruch-Taste mit klar getrenntem Zähler, Bruchstrich und Nenner.

0.11.61 entfernt das Caret-Zeichen `^` aus dem Ausdrucksfeld des
**Taschenrechners**: Alte Ausdrücke und gespeicherte Ausdrucksbäume mit `^`
werden in echte Potenzstrukturen umgewandelt.

0.11.60 überarbeitet den **Taschenrechner**: ausgewogenere Standardgröße
(300 × 270), saubere Wurzel-Darstellung mit SVG-Radikal, Einfüge-Knöpfe nur
bei fehlenden Werten, gleich große Tasten in einem 5-spaltigen Ziffernblock
und einer 6-spaltigen Strukturleiste. Die redundante Potenz-Taste `^` entfällt;
„Weitere Funktionen“ öffnet ein Kontextmenü im Stil des Ausrichtungsmenüs.

0.11.59 erlaubt in Widget- und Form-Overlay das Abwählen des aktiven
Linienstils (durchgezogen, gestrichelt, gepunktet) für keine Kontur. Escape
bricht eine laufende Vektor- oder Linienzeichnung ab, ohne sie anzulegen.

0.11.58 öffnet die Farbwähler im Widget-Overlay als eigenes, vom Overlay
unabhängiges Kontextmenü außerhalb des Overlays. Im Text-Overlay entfällt der
Radius im Form-Menü, der Form-Knopf zeigt einen Chevron, und der
Rahmen-Farbknopf entspricht dem Kontur-Knopf des Form-Werkzeugs.

0.11.57 ergänzt die Palette-Variablen in allen Farbwählern der Widgets.
**Glücksrad**, **Würfel** und **Münzwurf** starten jetzt in einer Größe, die
nur den Inhalt braucht. Das Kontextmenü der Glücksrad-Optionen kann die
Segmentfarbe bearbeiten. Die Farbknöpfe im Widget-Overlay sehen wieder wie
die Farbknöpfe im Stift-Overlay aus und öffnen ihren Wähler als schwebendes
Menü.

0.11.56 entfernt im Widget-Overlay des **Glücksrads** die Beschriftung
„Optionen“. Die Schriftgröße im Overlay steuert jetzt die Beschriftungen der
Radsegmente. In allen Widget-Overlays öffnet der Farbwähler als schwebendes
Kontextmenü außerhalb des Overlays.

0.11.55 trennt bei **Glücksrad**, **Würfel** und **Münzwurf** die Bedienfläche
von der Kartenfläche: Ein Klick auf Rad, Würfel oder Münze löst nur die Aktion
aus und markiert das Widget nicht. Nur ein Klick auf den Hintergrund der Karte
markiert das Widget.

0.11.54 ersetzt das Textfeld für die Optionen des **Glücksrads** durch eine
Chip-Leiste wie bei den Stift-Presets: Optionen hinzufügen, per Doppelklick
oder Rechtsklick umbenennen, per Rechtsklick löschen und per Ziehen sortieren.
Die Farbpunkte der Chips entsprechen den Segmentfarben des Rads.

0.11.53 richtet die Beschriftungen des **Glücksrads** nach ihrer endgültigen
Position auf dem Bildschirm aus, sodass Texte wie „Vielleicht“ und „Nein“ nach
dem Drehen nicht mehr kopfüber stehen.

0.11.52 gibt dem **Taschenrechner** einen vollständig visuellen Ausdrucks-Editor
ohne klassische Textzeile und ohne LaTeX: Zahlen, Operatoren und Konstanten
werden über eine kompakte Tastatur eingegeben; Brüche, Wurzeln, Potenzen,
Klammern, Fakultät und Funktionen (sin, cos, tan, asin, acos, atan, ln, log,
abs) werden als geschachtelte 2D-Bausteine dargestellt und bearbeitet. Der
Baum wird als `calcTree` gespeichert und für die Auswertung in die Math-Engine
übersetzt; alte einfache Ausdrücke werden beim Öffnen in den Baum gelesen.

0.11.51 vergrößert das Zahlenfeld für die Zeilenhöhe im Text-Overlay, sodass
Werte wie 1,32 vollständig sichtbar sind. Das **Glücksrad** stoppt jetzt immer
in der Mitte eines Feldes statt auf einer Trennlinie, und sein Drehen-Button
sowie die Ergebnispille entfallen; das Rad selbst dreht. **Würfel** und
**Münzwurf** haben ebenfalls keine Buttons und Ergebnislabels mehr und lösen
per Tippen aus; die Münze zeigt auf Zahl „1“ und auf Kopf das Yuga-Symbol.
Der **Taschenrechner** hat keinen 123/TeX-Umschalter und keine LaTeX-Anzeige
mehr, sondern ein Funktions-Dropdown mit Fakultät, Sinus, Kosinus, Tangens,
Arkustangens, Wurzel, Logarithmus und weiteren Funktionen; die Math-Engine
unterstützt nun auch `n!` und `factorial(n)`.

0.11.50 ergänzt im Text-Overlay ein Formen-Menü für Hintergrundfarbe,
Rahmenfarbe, Linienart (durchgezogen/gestrichelt/gepunktet), Innenabstand X/Y
und Radius; neue Textelemente starten mit Radius 0. Textmarkierung und
Hintergrund sind jetzt getrennte Farben. Schriftart, Größe, Farbe, Markierung
sowie Fett/Kursiv/Unterstrichen/Durchgestrichen/Hoch-/Tiefgestellt wirken
jetzt nur auf die ausgewählte Textstelle statt auf das ganze Element.

0.11.49 entfernt die Schachuhr aus dem **Schach**-Widget (Anzeige, Countdown
und Inspector-Einstellung). Die Figuren sind neu gezeichnet: dezente
Cel-Schattierung ohne Verläufe, weicher Comic-Umriss, versetzte 3D-Kante und
leichte Glanzstellen; der Turm hat einen kleineren Kopf. Das Brett ist jetzt
ein festes Quadrat mit gleichmäßigem
Raster. Im Canvas-Auswahl-Overlay stehen für Lasso und Rechteck nur noch
Symbole, das Verhältnis-Dropdown zeigt die echten Seitenverhältnisse als
Symbole, und die Leiste hat passende Abstände.

0.11.48 verschiebt **Import JSON** in die Canvas-Kopfleiste direkt neben
**Exportieren**. Das Auswahl-Overlay zeigt die Seitenverhältnisse jetzt in
einem horizontalen Dropdown im Stil der Text-Ausrichtung. In **Pics** folgt
die Auswahl direkt dem Zeiger: Die Live-Vorschau zeichnet nur noch die
Overlay-Ebene ohne React-Neuaufbau pro Bewegung, und die gestrichelten
Auswahlkanten laufen zeitbasiert animiert (Marching Ants) – auch für
Remote-Auswahlen.

0.11.46 trennt in **Form** drei Listen sauber: **Objekte** (Körper), **Formen**
(alle Punkte, Linien und Formen flach, unabhängig von ihrer Skizze) und
**Skizzen** (die Skizzen selbst). **Enter** schließt nur die aktuelle Zeichnung
und legt sie als Form ab; die Skizze bleibt offen, und die nächste Zeichnung
beginnt von vorn. Im Rechtsklick-Menü einer Skizze steht **Skizze bearbeiten**
und **Skizze ausblenden**; ausgeblendete Skizzen verschwinden aus der Szene und
zählen nicht mehr für Slicer und STL. Die KI kann das per
`[[set-sketch name="Sketch 1" hidden="true"]]`.

0.11.45 gibt **Form** eine echte Skizzen-Struktur: Eine Skizze ist ein Behälter,
und darin liegen ihre Objekte — Punkte, Linien und Formen. Das Panel zeigt
wieder zwei Abschnitte: **Objekte** (Körper) und **Skizzen**. Jede Skizze hat
einen Namen und zählt ihre Objekte; darunter stehen sie eingerückt. Was du in
einer Zeichensitzung anlegst, landet in derselben Skizze. Alte Objekte ohne
Zuordnung erscheinen gesammelt unter „Sketch“.

0.11.44 macht in **Form** Schluss mit der getrennten Skizzen-Liste: Punkte,
Linien und Formen sind Objekte und stehen jetzt in der Liste **Objekte**, wie
jeder Körper. Nur die Abschnitts-Überschrift bleibt, die zweite Liste fällt weg.
Neue Objekte werden nach ihrer Art benannt: **Point 1**, **Line 2**,
**Shape 3**. Bestehende Namen bleiben, wie sie sind.

0.11.43 übersetzt die **ganze Suite** ins Englische. Ein Scan über allen Code
fand 146 Texte ohne englische Fassung und 232 deutsche Texte, die gar nicht
durch die Übersetzung gingen (unter anderem die Rechner-Hilfe, die
App-Beschreibungen, Strassentypen, Mail-Beispiele und die Datenbank-Vorlagen).
Alle sind jetzt englisch. Ein zweiter Scan findet nichts mehr: 0 fehlende
Einträge, 0 deutsche Reste in der Oberfläche.

0.11.42 übersetzt **Form** ganz ins Englische: alle Beschriftungen, Buttons,
Titel und Meldungen der 3D-App haben jetzt einen englischen Text (unter
anderem „Click in the 3D view“, „Change color“, „Circular pattern“). Alle
200 Texte der Seite sind abgedeckt, keiner fehlt mehr.

0.11.41 räumt **Form** auf:

- Das Panel hat zwei Listen: **Objekte** (Körper) und **Skizzen** (Punkte,
  Linien, Formen). Die alte Liste „Szene“ gibt es nicht mehr.
- Der Knopf **Punkte bearbeiten** ist weg. Stattdessen steht bei einer
  ausgewählten Skizze **Skizze bearbeiten**: Sie wird im Zeichenmodus geöffnet,
  und Fertigstellen schreibt sie zurück an ihren Platz.
- Im Zeichenmodus lassen sich Punkte jederzeit ziehen; Alt-Klick löscht einen
  Punkt. Ein Klick auf eine Linie fügt keinen Punkt mehr ein.
- **Enter** beendet nur die aktuelle Zeichnung (Spline oder Linie). Die Skizze
  bleibt offen; in die Szene kommt sie nur über Fertigstellen.
- Zwei neue Werkzeuge legen direkt Objekte in die Szene: **Punkt** (ein Klick)
  und **Linie** (zwei Klicks). Formen kommen wie bisher über Fertigstellen.

0.11.40 erlaubt in **Form** einen **Loft zu einem Punkt**, also einen Kegel:
Ein Klick in die Skizze legt einen Punkt in die Szene (eine Skizze mit einem
Punkt wird als Punkt gezeichnet und ist anklickbar). Der Loft nimmt dann ein
geschlossenes Profil plus diesen Punkt als Spitze. Auch die lokale KI kann das:
`[[loft-point z="40"]]` loftet die aktuelle Skizze zu einem Punkt.

0.11.39 lässt in **Form** auch eine **fertige Skizze in der Szene** bearbeiten:
Ist eine Skizze ausgewählt, hat sie im Panel den Knopf **Punkte bearbeiten**
(neben Extrudieren). Danach gilt dasselbe wie beim Zeichnen: Punkt ziehen,
Klick auf die Linie fügt einen Punkt ein, Alt-Klick löscht ihn. Die Skizze
bleibt dabei an ihrem Platz und wird neu zentriert, auch wenn sie gedreht ist.

0.11.38 schließt einen **Spline** in **Form** weich: Ein Klick zurück auf den
ersten Punkt schließt die Kurve, und die Kurve läuft jetzt auch am Übergang
zwischen letztem und erstem Punkt als Spline weiter (geschlossener
Catmull-Rom-Lauf). Vorher entstand dort eine gerade Kante mit scharfer Ecke.
Die Punktebearbeitung rechnet die Kurve ebenfalls geschlossen neu.

0.11.37 gibt **Form** ein Werkzeug zum Bearbeiten einer Skizze: Der neue
Knopf **Punkte bearbeiten** (Pfeilkreuz neben Stutzen) lässt einen Punkt mit der
Maus ziehen. Ein Klick auf eine Linie fügt dort einen Punkt ein, Alt-Klick auf
einen Punkt löscht ihn. Bei einem Spline werden dabei die geklickten Punkte
bewegt und die Kurve neu gerechnet; alle Schritte lassen sich rückgängig machen.

0.11.36 ergänzt **Form** um drei Dinge: In der Szenenliste hat jedes Objekt
jetzt einen Farbpunkt, der den Farbwähler öffnet; die Farbe lässt sich damit
auch ohne Auswahl ändern. Die 3D-Darstellung wirft keine Schatten mehr auf die
Bauplatte; Körper beleuchten sich nur noch selbst. Und ein Spline zeigt
Leuchtpunkte nur an den geklickten Stellen (neues Feld `controls` in der
Skizze), nicht an jedem Zwischenschritt der Kurve.

0.11.35 räumt die 3D-Darstellung von **Form** auf: Der Home-Knopf über dem
Orientierungswürfel ist weg (die Isometrie erreicht man weiter über die
Würfelflächen). Die Umrisse sind breiter (zwei Pixel). Dreiecke, die nur durch
zusammengefallene Ringe entstehen, werden verworfen; damit ist der Stern am
Pol einer Kugel verschwunden. Die Flächen werden jetzt weich beschattet
(Kantenfarbe pro Ecke, dazwischen interpoliert) statt pro Dreieck, und das
Licht ist weicher (60 % Grundlicht), damit die abgewandte Seite einer Kugel
neben einem anderen Körper nicht als schwarzer Fleck wirkt.

0.11.34 gibt **Form** eine neue 3D-Darstellung aus Rust: Der Crate `form-rs`
(`npm run wasm`, rund 54 KB) rastert die Szene mit einem Tiefenpuffer und
zeichnet Füllungen, Kanten und Schlagschatten erst danach. Dadurch sind die
Umrisse eines Körpers hinter einem anderen nicht mehr sichtbar; im Bild davor
liefen die Würfelkanten durch die Kugel. Die Kanten werden mit Kantenglättung
gezeichnet, Schatten als weicher Schatten auf der Bauplatte (halbe Auflösung,
weichgerechnet). `src/form/render.ts` nutzt weiterhin den Zeichenweg auf dem
Canvas, solange das Modul lädt.

Gemessen an 1.932 Dreiecken und 620 × 620 Pixeln: Der komplette Rahmen braucht
6,2 ms statt 9,3 ms (Körper 8,9 ms plus Gitter 0,4 ms). Die Geometrie-Aktionen
(Extrudieren, Verbinden, Schneiden) laufen weiterhin in JavaScript; in Rust
liegt nur die Darstellung.

0.11.33 rechnet die schweren **Pics-Effekte in Rust**: Der neue Crate
`pix-rs` wird mit `npm run wasm` nach WebAssembly gebaut (`src/pics/pix.wasm`,
rund 33 KB) und übernimmt Weichzeichnen, Schärfen, Detail, Relief,
Unscharfmaskierung und Kantenfindung (`src/pics/wasm.ts`). Die JavaScript-Fassung
in `src/pics/ops.ts` bleibt als Rückfall, solange das Modul lädt oder nicht lädt.
Die Bilder bleiben Pixel für Pixel gleich. Gemessen an 3 Megapixeln: Weichzeichnen
Radius 12 von 2.055 ms auf 197 ms, Radius 3 von 731 ms auf 195 ms,
Unscharfmaskierung von 612 ms auf 230 ms; Schärfen und Kantenfindung werden
etwas schneller bis gleich schnell. Das Weichzeichnen nutzt jetzt einen
mitlaufenden Fenstersummen-Wert, seine Laufzeit hängt nicht mehr vom Radius ab.

0.11.32 entfernt **Text** und **Autor** aus dem Overlay des Zitat-Widgets; der
Text bleibt direkt in der Karte editierbar. Das **Umfrage-Widget** startet mit
neutralen Beispieldaten (Essensfrage) ohne Yuga-Bezug.

0.11.31 bringt **File integration** in die Grundformen des Einfüge-Menüs:
eine Karte für eine Workspace-Datei mit Typ-Plakette und Sprung ins Ziel. Sie
ersetzt Datum/Termin, Kontakt und Aufgabe, die als Dateien in Yuga gelten und
im Menü nicht mehr angeboten werden; gespeicherte Dokumente mit diesen drei
Widgets bleiben gültig.

0.11.30 sortiert das erweiterte **Einfüge-Menü** als Grundformen, Live,
Rechnen, Yuga und zeigt jedes Element nur einmal. Timer, Wetter,
Taschenrechner und Einheiten stehen nur noch in ihrer eigenen Gruppe, nicht
mehr zusätzlich bei den Grundformen.

0.11.29 misst im **Einfüge-Menü** die Höhe der Taskleiste und hält diesen
Platz frei. Das Menü endet auch dann über der Taskbar, wenn diese ausgeklappt
ist und die Taskbar-Zone das Menü sonst überdeckt.

0.11.28 zeigt im **Einfüge-Menü** erst Yuga, dann Math, dann Live. Das Menü
endet über der Taskbar, damit die Taskbar-Zone das Menü nicht überdeckt.

0.11.27 stellt die **Yuga-Gruppe** im Einfüge-Menü nach oben, damit Pinned,
Zuletzt geöffnet, Offene Tasks und E-Mail ohne Scrollen sichtbar sind.

0.11.26 hält das **Einfüge-Menü** in der Werkzeugleiste immer im Fenster:
Es rückt nach oben, wenn unten der Platz fehlt, und bleibt scrollbar.

0.11.25 nutzt im **Aktien-Widget** Cloudflare (NET) als Standardwert.

0.11.24 zeigt die **Animations-Sektion** wieder in der Seitenleiste eines Widgets.
Die Anordnung bleibt dort ausgeblendet.

0.11.23 erlaubt in der **Mathe-Tabelle** das Auswählen von Zeilen und Spalten
über die Kopfleiste. Die gewählten Zellen sind markiert, und ein Knopf in der
Fußleiste löscht die Zeile oder Spalte.

0.11.22 gibt dem **Zahlenformat** in der Mathe-Tabelle einen Icon-Picker:
zehn Symbole für Auto, Zahl, Ganzzahl, Prozent, €, $, Datum, Uhrzeit,
Datum + Zeit und Text, im Stil der Ausrichtungswahl des Text-Overlays.

0.11.21 zeigt im **Pinned-Widget** immer alle angepinnten Dateien. Titelfeld und
Einträge-Regler entfallen; die Karte heißt immer „Pinned“.

0.11.20 trennt **Widget und Seitenleiste**: Ein Widget zeigt in der Seitenleiste
nur noch die Geometrie; Widget-Regler, Animation und Anordnung fehlen dort.
Ein Klick auf ein Widget öffnet die Seitenleiste nicht mehr, nur das Overlay.
Im Wetter-Overlay entfällt das Label „Ort“.

0.11.19 räumt die **minimierbare Notiz** auf: Titelfeld, Minimieren- und
Leeren-Knopf sowie der Erklärtext fehlen im Overlay. Auf der Canvas sitzt der
Leeren-Knopf jetzt neben dem Minimieren-Knopf.

0.11.18 lässt das **Element-Overlay** nur so groß werden, wie sein Inhalt ist.
Die Bereiche stehen untereinander, jeder Bereich bleibt waagerecht.

0.11.17 gleicht das **Element-Overlay** an die Werkzeug-Overlays an: Farben sind
Swatch-Knöpfe ohne Label, der Linienstil nutzt die Stift-Leiste, die
Schriftgröße das Größenfeld des Text-Overlays. Radius fehlt im Overlay.

0.11.16 entfernt die ** „Element“-Sektion** aus der Canvas-Seitenleiste. Der
Widget-Typ lässt sich dort nicht mehr umstellen; alle übrigen Regler bleiben.

0.11.15 macht das **Element-Overlay kompakt**:

- Section-Titel wie „Element“ und „Farbe & Form“ fehlen im Overlay; im
  Inspektor bleiben sie.
- Der Widget-Typ lässt sich im Overlay nicht mehr umstellen.
- Die Farbzeilen zeigen nur noch den Farbknopf, ohne Labels wie „Fläche“
  oder „Text“.
- Das Overlay reiht seine Bereiche waagerecht auf und umbricht erst bei
  Platzmangel; es wird breit statt hoch.

0.11.14 hängt das **Element-Overlay an die Werkzeugleiste**:

- Die Einstellungen eines ausgewählten Elements erscheinen nicht mehr über
  seiner Box, sondern als Flyout am +-Knopf der Aktionsleiste — im selben
  Stil wie Stift- und Marker-Overlay. Auswahl aufheben schließt es.
- Für Form, Linie und Text bleibt das jeweilige Werkzeug-Overlay zuständig.

0.11.13 bringt **Nähe und Sichtbarkeit**:

- Das Einfügen-Menü hängt jetzt am +-Knopf der Werkzeugleiste und öffnet
  je nach Andockseite rechts, links, unter oder über ihm.
- Die kompakte Ansicht enthält zusätzlich Timer, Wetter, Taschenrechner und
  Einheiten als Symbole.
- Pix zeigt bei aktivem Klon-Werkzeug die Klonquelle als Fadenkreuz auf der
  Leinwand; es verschwindet beim Werkzeugwechsel.

0.11.12 rundet **Einfügen und Auswahl ab**:

- Das Einfügen-Menü hat keine „Insert“-Überschrift mehr; nur der Umschalter
  bleibt oben rechts.
- Die kompakte Ansicht zeigt jetzt alle Einträge der Gruppe „Grundformen“
  als Symbole, nicht nur die ersten fünf.
- **Element-Overlay:** Ist genau ein Element ausgewählt, erscheint über seiner
  Box ein schwebendes Einstellungsfenster. Es enthält dieselben Regler wie der
  Inspektor, scrollt bei viel Inhalt und lässt sich über das X schließen.

0.11.11 gibt dem **Einfügen-Menü zwei Größen**:

- Kompakt: eine Reihe mit den Basis-Symbolen (Notiz, Tabelle, Code, Bild und
  die minimierbare Notiz), ohne Beschriftung; nur der Tooltip nennt den Namen.
- Erweitert: das bekannte Menü mit allen Gruppen. Der Knopf oben rechts
  wechselt zwischen beiden; die Wahl bleibt gespeichert
  (`docInsertCompact`). Gilt für Canvas und Text.

0.11.10 macht **Umbenennen direkt im Overlay**:

- „Umbenennen“ im Profilmenü ersetzt den Profil-Chip durch ein Eingabefeld
  an derselben Stelle. Enter oder Klick daneben speichert, Esc bricht ab.
  Kein Browser-Dialog mehr.

0.11.9 zeigt **Text-Profile mit Buchstabe**:

- Jedes Profil im Text-Overlay trägt statt des Farbpunkts den Anfangsbuchstaben
  seines Namens. Der Buchstabe erscheint in Schriftart, Schriftschnitt und
  Farbe des Profils.

0.11.8 erlaubt **größere Werte als der Regler**:

- In den Eingabefeldern für Textgröße, Marker, Radierer, Vektor und
  Konturstärke darf ein Wert über dem Regler-Maximum stehen. Nur die
  Untergrenze wird geprüft; der Regler selbst bleibt im alten Bereich.

0.11.7 feilt am **Laserpointer**:

- Die Symbole im Laser-Overlay passen jetzt zur Form: die unendliche Linie
  trägt ein Unendlich-Zeichen, der Punkt einen einzelnen Punkt.
- Der Laserstrahl verblasst nach dem Loslassen in einer Sekunde (vorher zwei).

0.11.6 macht die **Größenfelder tippbar**:

- Die Zahlen neben den Reglern für Konturstärke, Stift, Marker, Radierer
  und Vektor sind Eingabefelder. Klick wählt die Zahl, Enter übernimmt,
  Esc verwirft; Werte werden auf den erlaubten Bereich begrenzt.
- Der Kontur-Knopf zeigt die Füllfarbe jetzt ohne schwarzen Zwischenring:
  Kreis und Ring berühren sich.

0.11.5 macht **Verläufe und Farben direkter**:

- **Verlauf bleibt offen für Änderungen**: Solange die zwei Knoten eines
  platzierten Verlaufs sichtbar sind, ändern Farbfelder und Stil-Picker den
  Verlauf sofort. Erst Enter (oder ein Werkzeugwechsel) backt ihn ein.
- **Aufräumen in Pix**: Der Hinweistext unter dem Werkzeug ist weg. Formen
  füllen nur noch vollton; der Verlauf gehört allein dem Verlauf-Werkzeug,
  und der Vollton-Stil fehlt dort (alte Werte wandern auf Linear).
- **Highlight-Variable**: Jede Palette hat jetzt eine `highlight`-Farbe
  (heller Marker-Ton). Sie ist die Standardfarbe des Textmarkers, steht in
  den Farbvariablen und wird beim Palettenwechsel mit umgefärbt.

0.11.4 räumt die **Canvas-Overlays auf**:

- **Palette raus aus der Seitenleiste**: Der Canvas-Inspektor zeigt keine
  Palette-Kacheln mehr; Farben wählt man in den Farbfeldern der Werkzeuge.
- **Formfarben mit Deckkraft und Variablen**: Füllung und Kontur der Form
  haben jetzt einen Deckkraft-Regler und die Palette-Variablen. Die Kontur
  bekommt zusätzlich einen Transparent-Knopf. Die Werte liegen als
  `fillAlpha`/`strokeAlpha` am Element und werden in Editor, Präsentation
  und Export gleich gezeichnet. Stift, Marker und Vektor zeigen die
  Palette-Variablen; der Vektor hat zusätzlich einen Deckkraft-Regler
  (`vectorAlpha`, gespeichert als `colorAlpha` an der Linie).
- **Profile für Vektor, Form und Text**: Die drei Overlays haben dieselbe
  Profilleiste wie Stift und Marker: Plus speichert die aktuellen
  Einstellungen, Klick wendet sie an, Ziehen sortiert, Rechtsklick öffnet das
  Menü. Gespeichert wird in `canvasObjectProfiles`.
- **Profilmenü am Profil**: Das Kontextmenü sitzt jetzt direkt unter dem
  angetippten Profil, ohne Titelzeile, mit kleineren Zeilen und Symbolen für
  Overwrite (Speichern), Umbenennen und Löschen.
- **Pfeilspitzen als Menü**: Der Vektor-Overlay zeigt statt einer
  Auswahlliste einen Knopf mit gezeichneter Linien-Vorschau; das Menü listet
  alle Spitzen mit eigenem Symbol und Name, im Stil der Ausrichtungs-Auswahl.
- **Werkzeugleiste**: Text steht jetzt rechts von Form.
- **Übersetzungen**: Zeilenhöhe, Checkliste, Profil-Tooltips und weitere
  Canvas-Tooltips haben englische Texte in `uiEn`.

0.11.3 lässt **platzierte Formen und Verläufe in Pix weiter bearbeiten**:

- **Formen behalten Griffe**: Nach dem Aufziehen bleibt die Form als Vorschau
  über dem Bild. Vier Eckgriffe skalieren sie (der gegenüberliegende Eckpunkt
  bleibt fest), ein runder Griff über der Oberkante dreht sie (Shift rastet
  auf 15°). Die Vorschau liegt über den Pixeln; erst Enter backt sie ein.
- **Verlauf mit zwei Knoten**: Start- und Endpunkt bleiben als Kreise
  sichtbar und lassen sich ziehen (Shift rastet auf 45°).
- **Abschluss**: Enter übernimmt, ein Werkzeugwechsel übernimmt ebenfalls,
  Esc verwirft. Auch ein Klick auf die Leinwand neben den Griffen übernimmt
  die alte Form und startet eine neue. Undo/Redo verwerfen die Vorschau.
- **Sieben Verlauf-Stile** wie in der Vorlage: Vollton, Linear, Gespiegelt,
  Radial, Raute (vierzackiger Stern), Spirale und Spirale rückwärts. Die
  Knöpfe zeigen echte Miniatur-Vorschauen (`src/pics/GradientStyles.tsx`),
  die Stile zeichnet `src/pics/gradients.ts`. Sie gelten für die Formfüllung
  und für das Verlauf-Werkzeug; `gradientStyle` steht in den Datei-Einstellungen
  (alte `shapeFill`-Werte wandern auf Linear). Raute und Spiralen rechnen
  pixelweise, große Flächen in halber Auflösung für eine flüssige Vorschau.
- **AA bleibt sichtbar**: Der Knopf für die Kantenglättung trägt jetzt ein
  Symbol; bei schmalen Fenstern wird nur die Beschriftung „AA“ ausgeblendet.

0.11.2 gibt **Formen im Canvas eine Beschriftung**. Ein Doppelklick oder Enter
öffnet auf einer Form ein Textfeld; der Text steht mittig in der Form, bricht
um und verlässt die Form nie:

- **Sicherer Kasten pro Form**: `shapeTextBox` in `src/docs/shapeText.ts`
  berechnet für Rechteck, Ellipse, Dreieck, Raute, Stern und Vieleck einen
  mittigen Kasten, der ganz in der Silhouette liegt. Der Text sitzt dort mit
  `overflow: hidden`; `.shape-label` in `src/styles/doc.css` zentriert ihn.
- **Automatische Größe**: Lange Texte werden kleiner gesetzt, bis ihre
  geschätzten Zeilen in den Kasten passen (`fitShapeLabelSize`, mindestens
  8 px). Kurze Texte behalten 16 px.
- **Überall gleich**: Canvas, eingebettete Canvas-Blöcke, Präsentation und der
  SVG-Export zeichnen dieselbe Beschriftung.
- **Gespeichert und per KI änderbar**: `text`, `fontSize`, `fontFamily` und
  `color` stehen am Form-Element. `[[add-shape … text="Label"]]` legt eine
  beschriftete Form an, `[[set-element id="…" property="text" value="…"]]`
  ändert die Beschriftung.

0.11.1 verlegt den lokalen Server nach **Rust**. Das neue Crate `server-rs/`
ersetzt die beiden Vite-Plugins `server/mailBridge.mjs` und
`server/stockBridge.mjs` und den `vite preview`-Host:

- **Gleiche API**: `/api/mail/*` (Status, Config, Disconnect, Folder, Messages,
  Message, Action, Send) und `/api/stocks` liefern dieselben JSON-Felder und
  Statuscodes wie vorher. Der Frontend-Code bleibt unverändert, das Design
  ändert sich nicht.
- **Ein Prozess für API und Website**: `yuga-server --static dist` liefert die
  gebaute Seite mit SPA-Fallback aus (unbekannte Pfade geben `index.html`,
  unbekannte `/api`-Pfade 404). Ohne `--static` antwortet nur die API.
- **Dev-Betrieb**: Vite proxyt `/api` nach `127.0.0.1:8788`; Start mit
  `npm run server`, danach `npm run dev`. Produktion: `npm run build`, dann
  `npm start` (Port 4173, `dist`).
- **Weniger Node-Abhängigkeiten**: `imapflow`, `mailparser`, `nodemailer` und
  ihre Typen sind entfernt (`package.json`); IMAP/SMTP und MIME-Parsing macht
  `server-rs/`.
- **Englisch zuerst**: Die neuen Server-Meldungen sind englisch
  ("No IMAP account connected.", "(no subject)", "Invalid symbol").

Bauen braucht Rust (GNU-Toolchain) und MinGW `dlltool`/`gcc` für
`windows-sys`; die Schritte stehen in `server-rs/README.md`.

0.11.0 bringt eine Änderung an der Dox-Leiste:

- **Leiste wie das Canvas-Text-Overlay**: Die Aktionsleiste im Text hat alle
  Bedienelemente des Overlays – Schrift, Größe, B I U S, Textfarbe,
  Markierung, Ausrichtung, Zeilenhöhe und Listen – und dazu den Griff, Rückgängig,
  Wiederholen, Einfügen und die Formatvorlage. Der Griff zeigt sechs Punkte
  (`GripVertical`). Die Knöpfe sind 26 px groß, die Felder sind dunkle Kästen
  wie im Overlay (`pen-look` in `src/styles/doc.css`).

0.10.4 bringt eine Änderung am Text-Overlay:

- **Farbfeld zeigt die Farbe**: Das Farbfeld schrieb die Farbe in
  `background-image`, und ein reiner Farbwert ist dort ungültig. Jetzt steht
  die Farbe in `background-color`, und das Feld im Overlay zeigt sofort die
  gewählte Farbe (`FlyoutSwatch` in `CanvasEditor.tsx`).

0.10.3 bringt zwei Änderungen am Text-Overlay:

- **Symbole mittig**: Fett, Kursiv, Unterstrichen und Durchgestrichen sitzen
  jetzt genau in der Mitte ihres Knopfes (`display: grid` an
  `.object-marks button`).
- **Einzug**: Das Listenmenü hat zwei weitere Befehle, „Einzug verkleinern“
  und „Einzug vergrößern“ (lucide `IndentDecrease`, `IndentIncrease`). Sie
  fügen zwei Leerzeichen am Zeilenanfang hinzu oder nehmen sie weg
  (`applyIndent` in `CanvasEditor.tsx`).

0.10.2 bringt eine Änderung am Text-Overlay:

- **Immer nur ein Menü offen**: Das Overlay merkt sich in `popup` genau ein
  offenes Menü oder Farbpanel. Ein anderes öffnen schließt das erste, und ein
  Klick außerhalb oder Escape schließt es (`ObjectFlyout` in
  `CanvasEditor.tsx`). Jeder Aufklapper trägt `data-popup`, auch die
  Farbfelder und das Schriftmenü.

0.10.1 bringt eine Änderung am Text-Overlay:

- **Farbpanel am Farbfeld**: Jedes Farbfeld hat einen eigenen Rahmen
  (`.pen-swatch-wrap`), und das Panel richtet sich an ihm aus statt am ganzen
  Overlay. Es steht rechtsbündig unter dem Feld in Horizontal- und
  Rechts-Docks, linksbündig im Links-Dock (`src/styles/doc.css`).

0.10.0 bringt zwei Änderungen an den Farbwählern des Text-Overlays:

- **Variablen und Deckkraft**: Beide Wähler zeigen die Variablen der
  Dokumentpalette und einen Regler für die Deckkraft (`withAlpha` in
  `src/lib/palettes.ts`). Die Deckkraft steht am Element als `colorAlpha` und
  `fillAlpha` und wirkt in Canvas, Präsentation und Export.
- **Markerfarben für die Markierung**: Der Markierungswähler zeigt die zehn
  Markerfarben des Stifts (`HIGHLIGHTER_SWATCHES`), und eine Farbe setzt die
  Deckkraft auf 50 %.

0.9.99 bringt zwei Änderungen am Text-Overlay:

- **Mehr Platz in den Zahlenfeldern**: Die Felder für Größe und Zeilenhöhe
  sind 34 px breit und haben 6 px Innenabstand, damit die Zahl nicht am Rand
  klebt (`.object-line input` in `src/styles/doc.css`).
- **Kleinere Farbfelder**: Textfarbe und Markierung sind 20 px groß statt
  26 px; die Felder des Stift-Overlays bleiben 26 px
  (`.is-text .object-swatches .pen-swatch`).

0.9.98 bringt zwei Änderungen am Text-Overlay:

- **Mehr Platz um die Symbole**: Die Felder für Größe und Zeilenhöhe haben
  jetzt 8 px Rand und 6 px Abstand zum Symbol statt 4 px und 3 px
  (`.object-line` in `src/styles/doc.css`).
- **Ausrichtung und Listen als kleines Menü**: Jede Gruppe hat einen eigenen
  Knopf (Symbol Ausrichtung, Symbol Liste). Der Knopf öffnet ein kleines Menü
  unter sich mit den Befehlen und schließt es nach der Wahl. Im Overlay selbst
  stehen die Befehle nicht mehr, es bleibt 463 px breit
  (`ObjectFlyout` in `CanvasEditor.tsx`).

0.9.97 bringt zwei Änderungen am Text-Overlay:

- **Schmaler Schriftknopf, Text links**: Der Schriftknopf ist 64 px breit
  statt 86 px, und der Name steht links statt in der Mitte
  (`.object-font-btn` in `src/styles/doc.css`).
- **Farben nach B I U S**: Textfarbe und Markierung stehen jetzt direkt nach
  Fett, Kursiv, Unterstrichen und Durchgestrichen. Reihenfolge: Schrift,
  Größe, B I U S, Farben mit Menü, Ausrichtung, Listen, Zeilenhöhe
  (`ObjectFlyout` in `src/docs/CanvasEditor.tsx`).

0.9.96 bringt zwei Änderungen am Text-Overlay:

- **Kein Überlauf**: Das waagerechte Overlay ist jetzt so breit wie seine
  Reihe (`width: max-content`, begrenzt auf die Fensterbreite), sodass das
  letzte Feld nicht mehr über den Rahmen läuft. Die senkrechte Form ist
  ebenfalls breiter (`auto`, mindestens 150 px).
- **B I U S mit Dox-Symbolen**: Fett, Kursiv, Unterstrichen und
  Durchgestrichen benutzen jetzt die Symbole der Dox-Leiste (lucide `Bold`,
  `Italic`, `Underline`, `Strikethrough`) statt der Buchstaben.

0.9.95 bringt eine Änderung:

- **Inter ist überall Geist**: Gespeicherte Schriften „Inter“ lesen und
  rendern jetzt als Geist (`normalizeFont` in `src/lib/fonts.ts`). Das
  Schriftmenü, der Schriftknopf im Text-Overlay, die Inspector-Auswahl, der
  Dox-Standard und `fontStack` benutzen die Normalisierung. Inter steht in
  keinem Menü und in keinem Quelltext mehr, außer in der Legacy-Tabelle.

0.9.94 bringt eine Änderung:

- **Geist überall**: Der Canvas-Text hat jetzt den Geist-Stack statt nur den
  Namen „Geist“, der im Browser auf die Systemschrift fiel (`fontStack` in
  `CanvasEditor.tsx`, `ScenePresenter.tsx`, `export.ts`). Die AI-Aktion legte
  Text in „Inter“ an; jetzt ist es „Geist“ (`src/lib/aiActions.ts`). Inter
  kommt im Code nicht mehr vor.

0.9.93 bringt fünf Änderungen am Text-Overlay:

- **Schriftmenü wie bei Dox**: Die Schriftwahl öffnet dasselbe Menü mit
  Vorschau (`FontMenu`) statt einer Auswahlliste.
- **Blocksatz**: Die Ausrichtung hat einen vierten Knopf (`AlignJustify`).
- **Symbole im Menü**: Hochgestellt, Tiefgestellt, Groß- und Kleinbuchstaben
  haben jetzt ein Symbol.
- **Kein Rahmen um B I U S**: Die vier Knöpfe stehen frei, ohne eigenen Kasten.
- **Neue Reihenfolge**: Schrift, Größe, B I U S mit Menü, Ausrichtung, Listen,
  Zeilenhöhe. Die Farben bleiben am Anfang.

0.9.92 bringt eine Änderung:

- **Menü neben B I U S**: Ein Pfeil öffnet vier Befehle: Superscript,
  Subscript, Uppercase und Lowercase. Die Schriftlage setzt Größe und Versatz
  am Text (`script` am Element), die Schreibung ändert den Text selbst
  (`applyCase` in `src/docs/CanvasEditor.tsx`).

0.9.91 bringt eine Änderung:

- **Fett, kursiv, unterstrichen, durchgestrichen**: Das Text-Overlay hat vier
  Knöpfe dafür. Ein neuer Text übernimmt den Stand aus dem Overlay
  (`TEXT_MARKS`, `textBold` bis `textStrike`).

0.9.90 bringt vier Änderungen am Text-Overlay:

- **Ein Doppelpfeil**: Die Zeilenhöhe zeigt einen Pfeil mit zwei Spitzen
  (`MoveVertical`) statt zwei einzelner Pfeile.
- **Größe ohne Regler**: Die Schriftgröße hat dasselbe Feld mit Symbol und Zahl
  wie die Zeilenhöhe. Im Overlay ist kein Regler mehr.
- **Schmalere Schriftauswahl**: Die Auswahl ist 74 px breit statt 104 px.
- **Gleiche Schriften wie bei Dox**: Die Auswahl nutzt `TEXT_FONTS`, also die
  elf Schriften des Dox-Schrift-Menüs.

0.9.89 bringt drei Änderungen:

- **Checkliste im Text-Overlay**: Ein dritter Knopf setzt oder entfernt ein
  Kästchen (`☐`) vor jeder Zeile (`applyList` in `src/docs/CanvasEditor.tsx`).
- **Text-Overlay in einer Zeile**: Die Kästen stehen wieder waagerecht
  nebeneinander (`src/styles/doc.css`).
- **Zeilenhöhe ohne Regler**: Ein Feld mit Pfeil-nach-oben-unten-Symbol und der
  Zahl ersetzt den Regler (`.object-line`).

0.9.88 bringt eine Änderung:

- **Formen werden nicht mehr abgeschnitten**: Die dicke Kontur einer Form, etwa
  an den Spitzen eines Sterns, reicht jetzt über das Rechteck hinaus
  (`.el.shape` und `.el.shape > svg` in `src/styles/doc.css`).

0.9.87 bringt vier Änderungen:

- **Radierer ohne Beschriftung**: Das Overlay zeigt kein „Radius“ mehr, sondern
  denselben Regler wie der Stift, mit der Zahl rechts (`FlyoutRange` in
  `src/docs/CanvasEditor.tsx`).
- **Mehr Text-Einstellungen**: Das Text-Overlay hat jetzt Schriftart,
  Markierungsfarbe, Zeilenhöhe, Ausrichtung (links, zentriert, rechts) und zwei
  Listen-Knöpfe. Die Liste setzt oder entfernt Marken an jeder Zeile
  (`applyList`).
- **Farbknopf im Text-Overlay**: Der Knopf zeigt die Farbe des gewählten Texts
  und ändert sie direkt am Element (`objectStyle`, `applyObject`).
- **Text ohne Innenabstand**: Neuer Text hat `padding: 0` und übernimmt
  Zeilenhöhe und Ausrichtung aus dem Overlay (`createNote`, `NoteElement`).

0.9.86 bringt eine Änderung:

- **Overlay zeigt und ändert die Auswahl**: Ist eine Form, eine Linie oder ein
  Text gewählt, erscheint das passende Overlay am Werkzeug-Knopf und zeigt die
  Werte dieses Elements. Änderungen wirken dann auf die Auswahl, nicht auf das
  nächste Element (`objectTargets`, `objectStyle` und `applyObject` in
  `src/docs/CanvasEditor.tsx`). Ohne Auswahl gilt weiter der Werkzeug-Standard.

0.9.85 bringt drei Änderungen:

- **Linienstil auch für Formen**: Das Form-Overlay zeigt jetzt die drei
  Linienstile. Eine neue Form bekommt den gewählten Stil, wie bei Linie und
  Text (`ObjectFlyout` in `src/docs/CanvasEditor.tsx`).
- **Radierer in einer Zeile**: Die Knöpfe für teilweises und ganzes Radieren
  stehen neben dem Radius-Regler, nicht darüber (`src/styles/doc.css`).
- **Breitere Pfeilknöpfe**: Die zwei Knöpfe für den Pfeil am Start und am Ende
  sind 42 px breit statt nur so breit wie das Zeichen (`src/styles/doc.css`).

0.9.84 bringt eine Änderung:

- **Kürzere Regler in den Overlays**: Form, Linie und Text zeigen einen Regler
  von 72 px statt 129 px. Die Zahl bleibt rechts daneben stehen
  (`src/styles/doc.css`).

0.9.83 bringt eine Änderung:

- **Formen in einer Zeile**: Das Form-Overlay zeigt die sechs Formen jetzt
  waagerecht nebeneinander statt in zwei Reihen. Das Feld wird breiter, wenn
  es sein muss (`is-shape` in `CanvasEditor.tsx`, `.object-shapes` in
  `src/styles/doc.css`).

0.9.82 bringt drei Änderungen:

- **Notiz lässt die Canvas-Werkzeuge in Ruhe**: Klicks und Tasten in der Notiz
  ändern weder Werkzeug noch Auswahl der Canvas. Die Tastenkürzel greifen
  nicht mehr, wenn die Notiz den Fokus hat (`isTyping` prüft `.w-note` in
  `src/docs/CanvasEditor.tsx`).
- **Overlays ohne Beschriftung**: Linie, Form und Text zeigen nur noch Farbe,
  Regler und Knöpfe, im Aussehen der Stift-Leiste. Die Farbe öffnet das
  Farbfeld über ein Farbkästchen, der Regler hat dieselbe Füllung wie die
  Stiftbreite (`FlyoutSwatch` und `FlyoutRange` in `src/docs/CanvasEditor.tsx`).
- **Radierer-Radius waagerecht**: Der Regler im Radierer-Overlay steht jetzt
  in einer Zeile und hat eine Mindestbreite (`src/styles/doc.css`).

0.9.81 bringt sieben Änderungen an Canvas und Notiz:

- **Formen-Symbol wie in Pix**: Das Formen-Werkzeug der Canvas-Leiste nutzt
  jetzt dasselbe Symbol wie Pix (`Shapes` in `src/docs/CanvasEditor.tsx`).
- **Notiz als unendliche Fläche**: Die Notiz im Widget hat eine eigene
  Ansicht. Das Mausrad zoomt (0,35 bis 6 fach, um den Zeiger herum), die
  mittlere Maustaste verschiebt, ein Punktgitter zeigt die Bewegung
  (`view`-Zustand in `src/docs/WidgetView.tsx`). Punkte liegen jetzt auch
  außerhalb der Notiz; gezeichnet wird immer an der Zeigerposition.
- **Vector-Overlay**: Das Vektor-Werkzeug öffnet eine schwebende Leiste mit
  Farbe, Stärke, Pfeilen an Start und Ende, Pfeilspitzen-Form (mit „Keine“)
  und Linienstil. Die Werte gelten für die nächste Linie
  (`ObjectFlyout` in `src/docs/CanvasEditor.tsx`).
- **Shape- und Text-Overlay**: Dieselbe Leiste zeigt für Formen Art,
  Füllung, Kontur und Stärke, für Text Farbe und Größe.
- **Laserpointer folgt dem Verschieben**: Laserpunkte liegen im Dokument,
  nicht mehr auf dem Bildschirm, und werden mit der Ansicht verschoben. Die
  Linienbreite bleibt auf dem Bildschirm gleich (`vector-effect`).
- **Pfeilspitze „Keine“**: `LineHeadKind` kennt `none`; die Linie endet dann
  ohne Spitze (`src/docs/geometry.ts`).
- **Mathe-Tabelle**: Neue Tabellen starten leer, die Formel-Hilfe unten ist
  weg, die Knöpfe heißen „Row“ und „Column“ und werden nicht mehr
  abgeschnitten. Neue englische Texte stehen in `src/lib/i18n.ts`.

0.9.80 bringt drei Änderungen an der minimierbaren Notiz
(`src/docs/WidgetView.tsx`, `src/styles/doc.css`):

- **Kleinere, glatte Minimierung**: Zugeklappt ist die Notiz nur noch 32 px
  groß, das Eckendreieck ist weg, nur ein kleines Notiz-Symbol und ein Punkt
  für vorhandene Striche bleiben (`NOTE_FOLDED`).
- **Canvas-Werkzeuge in der Notiz**: Auf der Canvas hat die Notiz keine eigene
  Leiste mehr; sie folgt der aktiven Canvas-Werkzeugleiste (Auswahl, Stift,
  Marker, Radierer, Vektor, Text, Form) und zeichnet mit deren Farben und
  Breiten. Ein kleiner Strich oben rechts klappt sie zu. Auswahl verschiebt
  und löscht Striche, Text tippt man direkt in die Notiz.
- **Dox mit eigener Leiste**: In Dox hat die Notiz ihre eigene Leiste mit
  denselben sieben Werkzeugen (Auswahl, Stift, Marker, Radierer, Vektor, Text,
  Form) plus Leeren und Minimieren. Die Notiz schreibt dort über den Handler
  der Seite (`onPatch`), damit die Änderungen im Dokument landen.

0.9.79 bringt vier Änderungen:

- **Gezeichnete Wetter-Icons**: Sonne, Wolke, Regen, Schnee, Nebel und
  Gewitter sind jetzt kleine SVGs mit eigenen Farben statt Emojis. Sie
  erscheinen im Wetter-Widget und an drei Stellen der Karte
  (`src/components/WeatherIcon.tsx`; `WeatherLook.icon` statt `glyph` in
  `src/lib/weather.ts`). Der Sonnenuntergang `clear-night` ist schon
  vorbereitet.
- **Striche bündeln ist standardmäßig an**: Die Ebenenliste gruppiert
  Stiftstriche beim Öffnen (`pileStrokes` in `src/docs/Inspector.tsx`).
- **Minimizable steht ganz oben in Basics**: Das Widget liegt in der Gruppe
  „Inhalt“ und der Einfügen-Dialog zeigt es als ersten Knopf
  (`src/docs/InsertMenu.tsx`).
- **Die Notiz hat keinen Titel mehr**: Die Kopfzeile mit „NOTE“ ist weg;
  Stift, Marker, Formen, Radierer, Leeren und der Strich zum Minimieren
  sitzen in einer einzigen Leiste (`src/docs/WidgetView.tsx`).

0.9.78 bringt drei Änderungen:

- **Files-Chips sortiert**: Der Mülleimer-Chip sitzt jetzt direkt neben „All“.
  Danach folgen drei Gruppen, die sich per Klick auf ihren Namen zuklappen
  lassen: **Apps** (Canvas, Dox, Pix, 3D, Trax, Code, Map), **System**
  (Cal, Task, DB, Mail) und **DB** (Pinned und weitere Einträge von
  Tabellen mit `sortInFiles`). Die zugeklappten Gruppen merkt sich
  `yuga:files:chipgroups` (`src/routes/FilesPage.tsx`).
- **Englisch zuerst**: Sichtbare Bezeichnungen und gespeicherte Daten sind
  englisch. Die „File Collections“-Tabelle heißt jetzt so, die Datenbank
  „Collections“, der Eintrag „Pinned“. `normalizeDatabase` benennt alte
  deutsche Werte beim Laden um (`LEGACY_NAMES` in `src/yuga/databases.ts`).
  Die Regel steht dauerhaft in `AGENTS.md`.
- **Minimizable statt „Compromised Canvas“**: Das Widget ist keine Miniatur
  der ganzen Canvas mehr, sondern eine **Notiz auf der unendlichen Canvas**.
  Stift, Marker, Rechteck und Kreis zeichnen direkt in der Notiz, der
  Radierer löscht Striche, Text gibt es dort nicht (Text gehört in Dox).
  Ein Klick auf den Strich oben rechts klappt die Notiz zu einem kleinen
  Zettel mit Ecke (46 × 46) zusammen; ein Klick darauf öffnet sie wieder in
  ihrer alten Größe (`src/docs/WidgetView.tsx`, `.w-note*` in
  `src/styles/doc.css`). Striche liegen als `noteStrokes` im Element, in
  0..1-Koordinaten, damit sie eine Größenänderung überstehen. Alte Elemente
  mit `widget: "compromised"` öffnen als dieselbe Notiz.

0.9.77 bringt fünf Korrekturen am laufenden Fenster und am Quellen-Dialog:

- Das **Video-Fenster zeigt das Bild**: Die Karte hat einen eigenen stummen
  Player unter der Kopfzeile, der dem Zeitpunkt des Widgets folgt
  (`VideoPreview` in `src/components/LivePip.tsx`, `.lw-video`). Die Quelle
  reist über einen `BroadcastChannel` mit; im localStorage liegt nur eine
  kurze Adresse, damit große Datensätze nicht das Kontingent sprengen.
- **Keine Schrägstreifen mehr** auf der Karte (die `repeating-linear-gradient`
  Fläche hinter `.lw::after` ist entfernt).
- **Die Zeit sprang beim Schwenken zurück**, weil das Widget den Startpunkt
  bei jeder Meldung aus dem letzten Zeitabgriff neu berechnete (der bis zu eine
  Viertelsekunde alt war). Jetzt hält `startRef` den Startpunkt fest und
  verschiebt ihn nur bei einem Sprung über 0,75 s, also bei Spulen oder einem
  Hänger (`MediaWidget` in `src/docs/WidgetView.tsx`).
- **»Datei oder Aufnahme« im Widget** schrieb die Quelle nicht: Der Canvas
  rendert `WidgetView` ohne `onPatch`, der Rückruf lief ins Leere. Der Editor
  gibt jetzt ein `onPatch` mit, das das Element über den Store speichert
  (`src/docs/CanvasEditor.tsx`).
- Der **Quellen-Dialog** des Widgets trübt den Hintergrund nicht mehr und lässt
  sich am Kopf ziehen (`floating` an `MediaSourceDialog`). Er liegt außerhalb
  des gezoomten Wurzelelements und rechnet Positionen daher in Fensterpixeln.

0.9.76 bringt fünf Korrekturen und Ergänzungen:

- Der **Audio-Widget** ist ein eigener Player statt der nativen Leiste:
  runder Play/Pause-Knopf, Titel, anklickbare Spurachse, Zeit und Fortschritt
  (`src/docs/WidgetView.tsx`, `.w-player` in `src/styles/doc.css`).
- Der **Klick auf den Namen eines laufenden Fensters** sprang nicht, weil der
  Ziehgriff den Zeiger festhielt und den Klick verschluckte. Buttons starten
  keinen Zug mehr, und Positionen werden beim ersten Zeichnen festgeschrieben,
  damit kein Fenster unter dem Zeiger wandert. Im Desk schickt das Fenster
  `yuga:open-tab` an den Elternframe: der Desk aktiviert den vorhandenen Tab
  und lädt ihn mit `?el=<id>`.
- Die **Filter-Chips in Files** haben je einen Chip pro Tag einer
  Datenbank-Tabelle (`?app=cat:<tabelle>:<eintrag>`). Ein Klick zeigt nur die
  Dateien mit dieser Verbindung.
- **Tabellen brauchen keine eigene Datenbank mehr**: auf der Startseite der
  Datenbanken legt „Neue Tabelle“ die Tabelle direkt in der Sammlung an.
- **Datei-Sammlungen** sind Vorlage und Standard-Tabelle zugleich: Beim ersten
  Start entsteht die Datenbank „Sammlungen“ mit der Tabelle
  „Datei-Sammlungen“ und dem Eintrag „Angepinnt“
  (`src/yuga/databases.ts`). Angepinnte Dateien sind Verbindungen zu diesem
  Eintrag: `syncPinnedEntry` hält `yuga:pins` und `entry.fileIds` gleich, in
  Files wie im Desk.

0.9.75 gab jedem **laufenden Live-Widget ein eigenes schwebendes Fenster**
(`src/components/LivePip.tsx`). Timer, Intervall-Timer, Stoppuhr, Metronom,
Audio und Video öffnen je eine Karte; sie sind einzeln verschiebbar (Position
bleibt gespeichert, `yuga:live:pos`) und haben oben rechts ein × zum Ausblenden.
Ein Wecker bekommt dieselbe Karte, sobald er klingelt – auch wenn er auf dem
Canvas sichtbar ist. Ein Klick auf den Namen springt zum Widget: der Editor
öffnet die Seite mit `?el=<id>` und zentriert das Element (`yuga:focus-widget`).
Die Karten hängen nicht am Canvas, sondern an einem gemeinsamen Speicher
(`src/docs/liveWidgets.ts`, localStorage `yuga:live:windows`); sie erscheinen
daher auf **jeder anderen Seite und in jedem Desk-Frame**, solange das Widget
läuft. Gespeichert werden Zeitpunkte (Ende, Start), nicht Werte: Jede Seite
rechnet die Uhr selbst weiter, ohne das Widget oder einen zweiten Zeitgeber.
Die Karte ist bewusst **nicht** das Widget, sondern eine reduzierte Anzeige im
Compromised-Stil: Mono-Uhr, Akzentkante, Fortschrittslinie.

0.9.74 zeigte **laufende Live-Widgets als Bild im Bild**: Timer, Intervall-Timer,
Stoppuhr, Metronom, Audio und Video erscheinen in einer kleinen, frei
verschiebbaren Karte, sobald das Widget nicht mehr zu sehen ist (weggescrollt,
weggezoomt oder ein anderer Tab ist aktiv). Die Karte liest denselben
Laufzeit-Zustand wie das Widget auf dem Canvas (`src/docs/liveWidgets.ts`): Die
Uhr läuft weiter, und die Karte zeigt dieselbe Zeit; Audio und Video zeigen
Titel, Fortschritt und Zeit. Ziehen am Griff verschiebt die Karte, × blendet ein
Widget bis zum nächsten Start aus. Die Karte ist passiv (Prop `passive` an
`WidgetView`), damit kein zweiter Zeitgeber läuft; ein erneutes Einhängen des
Widgets setzt eine laufende Uhr nicht mehr zurück.

0.9.73 startet bei jeder **Datei-Übergabe an das Terminal** eine eigene Sitzung:
`/terminal?file=<id>` öffnet einen neuen Chat mit dieser Datei als Kontext, der
vorherige Chat bleibt in der Sitzungsliste. Jede Übergabe trägt dafür ein
eigenes `session`-Ticket, damit auch im Desk ein neuer Tab entsteht. Am Composer
sitzt außerdem der Schalter **Auto-Aktionen** (Standard: aus, Wahl bleibt in
`yuga:terminal:auto-actions`): Ist er an, führt das Modell alle Aktionszeilen
einer Antwort sofort und in Reihenfolge aus, statt je Aktion einen Knopf zu
zeigen; der Prompt lädt dann zu mehreren Aktionen in einer Antwort ein, sodass
zusammengesetzte Ergebnisse in einem Schritt entstehen. Dafür gibt es im
Form-Modell die Aktionen `[[add-sketch sides="5" radius="20"]]` (regelmäßiges
Vieleck) und `[[extrude-sketch h="20" op="cut" target="Prism"]]`
(Extrusion, optional als Vereinigung oder Subtraktion), mit denen etwa ein
hohles Fünfkant-Prisma aus zwei Schritten entsteht.

0.9.72 benennt die Text-App in **Dox** um (Route bleibt `/text/:id`, neue
Dokumente heißen „Doc“). Dox, Canvas, Math, Trax, Map und Pix haben jetzt
einen **Terminal**-Knopf im Kopf: Er speichert die Datei und öffnet den Chat
als eigenen Tab mit dieser Datei als Kontext.

Der Chat versteht außerdem **Aktionen** auf der geöffneten Datei (`src/lib/aiActions.ts`).
Der System-Prompt listet je App die erlaubten Aktionen und den aktuellen
Dateizustand (bei Dox die Element-IDs, bei Map Layer, Zoom und Route). Das
Modell hängt eine Zeile der Form `[[set-theme palette="Ink"]]` an; der Chat
entfernt sie aus dem Text und zeigt sie als Knopf, z. B. **„Theme: Ink“**.
Ein Klick schreibt die Änderung in die Datei; der offene Editor zieht sofort
nach, auch bei Element-Änderungen (gleiches Dokument per Event, andere Tabs per
`BroadcastChannel`).
Alte oder kaputte JSON-Blöcke werden ebenfalls ausgeblendet und nach Möglichkeit
repariert, damit keine Rohdaten im Chat stehen.

Aktionen: `set-theme` (Dox/Canvas), `set-title` (überall), `set-layer`,
`set-degrees` und `set-adjustment` (Pix) wie bisher, neu dazu:

- Map: `set-route from="Berlin" to="Kopenhagen"` (mit optionalem
  `profile="car|bike|foot"`; Koordinaten wie `52.52,13.40` gehen auch) – Orte
  werden geokodiert, die Route geladen, Marker/Route/Zentrum live übernommen;
  `add-marker place="…"` und `clear-map`.
- Dox/Canvas: `remove-element id="…"` oder `match="Text"` entfernt ein
  Canvas-Element (auch eins in einem Canvas-Block einer Textseite),
  `set-element id="…" property="fill" value="#ff0000"` ändert eine Eigenschaft
  (text, fill, color, stroke, strokeWidth, fontSize, x, y, w, h, radius,
  align, bold, italic), `add-note text="…"` legt einen Zettel aufs Canvas.
  Dazu `set-page-setup`, `add-page`, `remove-page`, `set-font`, `add-shape`,
  `connect-elements`, `add-scene` und `clear-canvas`.
- Math: `add-function expression="sin(x)"`, `remove-function`,
  `toggle-function`, `set-view` und `set-degrees`.
- Trax: `add-track`, `rename-track`, `remove-track`, `mute-track`,
  `set-clip` (volume, opacity, start, duration), `remove-clip`,
  `clear-timeline`, `set-background` und `set-size`.
- Map zusätzlich: `set-zoom`, `set-center place="…"`, `toggle-overlay` und
  `clear-route`.
- Pix: alle Regler über `set-adjustment` (brightness, contrast, saturation,
  blur, grayscale, sepia, red, blue, yellow, temp, tint), `reset-adjustments`,
  `rotate` und `flip`.
- Ohne Dateikontext: `create-file`, `rename-file`, `duplicate-file`,
  `delete-file`, `pin-file`; Yuga `add-task`, `complete-task`, `remove-task`,
  `add-event`, `remove-event`, `add-mail`; `set-setting` für Theme, Sprache,
  Schrift, UI-Größe, Kartentöne und Papier-Einstellungen.
- Generisch: `set-field path="…" value="…"` ändert jedes gespeicherte Feld der
  geöffneten Datei (auch verschachtelt), damit neue Felder ohne neuen Code per
  KI bearbeitbar bleiben.

Der Prompt listet zusätzlich die Workspace-Aktionen; Chips funktionieren auch
ohne geöffnete Datei. Der System-Prompt bleibt bewusst unter dem 4096-Token-
Fenster von Qwen3-4B: Dateien werden über Element-IDs und Kurzzustand
beschrieben statt als rohes JSON, die Historie wird auf drei kurze Nachrichten
begrenzt und der Prompt hart bei 8000 Zeichen gekappt. Route-Endpunkte liest
der Parser auch aus einer einzelnen `value="Berlin nach Kopenhagen"`-Zeile
oder aus JSON-artigen Attributen. Falls ein kleines Modell die Aktion trotzdem
vergisst oder leer lässt, ergänzt der Chat sie aus der Anfrage selbst.
Die Regel „jede Funktion hat eine KI-Aktion“ steht mit Checkliste in
`README.md`.
Auf eine Frage ohne Änderungswunsch folgt keine Aktion.

In 0.9.47 ist **English vollständig umgesetzt**: Auch die Editor-Panels
(Canvas-Inspector, Szenen, Widget-Formulare, Text-Werkzeugleiste,
Stage/Pics/Math/Vector/Yuga-Leisten, Export- und Leerdialoge) zeigen englische
Labels, Tooltips, Platzhalter und Toasts. Die Übersetzungen der Panels liegen
als deutsche Quelltext-Schlüssel in `uiEn` (`src/lib/i18n.ts`); `tr()` bzw.
`useUiText()` liefern bei Deutsch unverändert den Quelltext zurück. In den
Einstellungen steht **English links von Deutsch** und ist die aktive Wahl.

In 0.9.46 ist **English die Standardsprache**. Ohne gespeicherte Wahl startet
die Suite auf Englisch (`lang="en"` schon im HTML und im Early-Paint-Skript);
Deutsch bleibt als zweite Sprache vollständig erhalten und wird nur noch
gewählt, wenn `language: 'de'` gespeichert ist.

In 0.9.45 sind die Prozentwerte der **UI-Größe um 30 Punkte nach unten
versetzt**: der bisherige Standard 1,3 × heißt jetzt **100 %**, der Regler
läuft von 70 % bis 130 % (roh 1,0–1,6 ×), und dieselbe Verschiebung gilt für
Marken, Regler und die gespeicherte Anzeige. Die Karte **Druck** heißt jetzt
**Stylus Pressure Profile**. Bei der Schrift gibt es fünf Paare: Geist +
Martian Mono (Standard), nur Geist, Geist + Space Grotesk, JetBrains Mono +
Martian Mono und Systemschrift; alte Werte (`martian`, `mono`, `grotesk`)
werden auf JetBrains Mono + Martian Mono migriert.

In 0.9.44 ist **130 % UI-Größe** der neue Standard; der Regler reicht von
100 % bis 160 % (±30 %). Die Farbvorschau unter „Schrift“ ist entfernt, die
Karte zeigt nur noch die Auswahl. Der `--ui`-Fallback in `global.css` steht
entsprechend auf 1.3; gespeicherte 114 % (der alte Standard) wandern beim
Laden einmalig auf 130 %, eigene Werte zwischen 100 % und 160 % bleiben.

In 0.9.43 ist die **Druckkurve** in den Einstellungen editierbar: **Leicht**
und **Stark** legen die Strichbreite bei minimalem bzw. vollem Stiftdruck fest
(5–100 % der eingestellten Stärke), **Kurve** formt den Verlauf dazwischen
(`p^Kurve`, 0,25–3). Eine kleine Vorschau zeichnet die resultierende
Verjüngung; dieselbe Kurve gilt für den Canvas-Stift und für Pinsel/Radierer
in Pics, Maus und Finger bleiben bei voller Stärke. Die Karte „Verlauf“ heißt
jetzt **Undo Limit**. Die Einstellungsseite kommt ohne Seitenüberschrift und
ohne erklärende Untertitel unter den Karten aus; die Karten selbst tragen nur
noch ihre Überschrift.

In 0.9.42 bekommen Szenen zwei klarere Übergänge: **Bewegt · Fahrt** fährt
die Szene wie ein Kamera-Keyframe aus leichtem Zoom und Versatz ein, während
**Sprung · Fade** ohne jede Bewegung nur still überblendet. Alte Dokumente
werden beim Öffnen migriert (`soft` → Sprung, `keyframe` → Bewegt). Der Stift
erkennt außerdem **Druck von Grafiktabletts**: Pointer-Events liefern den Druck
pro Punkt, der Strich wird mit variabler Breite (30–100 % der Stärke) als
geschlossener Umriss gezeichnet — im Canvas, in der Präsentation und im
SVG-Export. Der Schalter **Druck** im Inspector (Standard an) schaltet die
Dynamik ab; Maus und Finger zeichnen weiterhin in voller Stärke. Derselbe
Schalter **Druck** liegt in Pics unter „Enden“ (Werkzeuge Pinsel und
Radierer).

In 0.9.41 bekommt **Canvas eine Familie lebendiger Elemente**: Das Plus-Menü
gruppiert Notiz, Tabelle, Codeblock und Bild/GIF sowie 25 `widget`-Elemente in
Inhalt, Text, Live, Rechnen, Spiel und Medien. Jedes Widget ist ein eigenes
Canvas-Element mit Typ-Diskriminator (`widget: 'timer'` …), fester Standardgröße,
eigenem Inspector-Abschnitt und Zugriff auf Fläche, Textfarbe, Akzent, Radius
und Schriftgröße. Statische Karten (Link, Datei, Termin, Kontakt, Zitat,
Aufgabe, Emoji, Symbol) zeigen direkt ihren Inhalt; Live-Karten laufen im
Browser (Timer, Stoppuhr, Wecker und Metronom mit WebAudio-Ton, Weltuhr),
Rechner nutzen die Math-Engine (Taschenrechner, Einheiten, Gleichungslöser,
Funktionsgraph, Diagramm), und Flashcard und Glücksrad reagieren auf Klick.
Audio, Video, PDF-Ausdruck und Website laden lokale Dateien bzw. eine Adresse.
Interaktive Flächen sind vom Canvas-Ziehen ausgenommen; in der Präsentation
werden Widgets statisch mitgerendert. Wetter bleibt offen, weil dafür eine
externe Datenquelle angebunden werden müsste.

Die Website besteht aus:

| Route | Inhalt |
| --- | --- |
| `/`, `/files` | öffnen den Desk mit Files als Tab (Startseite) |
| `/text` | leitet auf Files mit Text-Filter um |
| `/text/:id` | Text-Editor (Rich-Text-Dokument) |
| `/canvas` | leitet auf Files mit Canvas-Filter um |
| `/canvas/:id` | Canvas-Editor |
| `/stage` | leitet auf Files mit Stage-Filter um (keine eigene Bibliothek) |
| `/stage/:id` | Stage-Editor: Folien-Rail, Bühne, Inspector, Presenter |
| `/math`, `/math/:id` | Math-Rechner und Plotter, öffnet das zuletzt genutzte Sheet |
| `/pics` | leitet auf Files mit Pics-Filter um |
| `/pics/:id` | Pics-Editor: Canvas-Filter, Drehen/Spiegeln, PNG-Export |
| `/vector` | leitet auf Files mit Vector-Filter um |
| `/vector/:id` | Vector-Editor: Formen, Linien, Text, Inspector, SVG-Export |
| `/code` | leitet auf Files mit Code-Filter um |
| `/code/:id` | Code-Editor: Explorer, Sprache, Statusleiste; Terminal-Knopf öffnet einen eigenen Tab mit Datei-Kontext |
| `/terminal` | Workspace-Chat: Klartext an die lokale KI, `/`-Befehle für Dateien; `?file=<id>` übernimmt eine Datei als Kontext |
| `/yuga` | Yuga-Dashboard mit angepinnten Dateien, Tasks, Terminen und Entwürfen |
| `/yuga/calendar` | Kalender mit Monatsansicht und lokalen Terminen |
| `/yuga/tasks` | Aufgabenliste mit Offen/Alle-Filter |
| `/yuga/databases` | Workspace-Datenbank: alle Dateien als filterbare Tabelle |
| `/yuga/mail` | Lokale Mail-Entwürfe (kein Versand) |
| `/desk` | Standard-Hülle: Fenster-Manager mit Tabs und Snap-Platzierung |

### Text & Canvas — implementiert

**Dokumentmodell**
- Zwei getrennte Apps: **Text** für Rich-Text-Dokumente, **Canvas** für
  freie Zeichenflächen. Beide teilen das `Doc`-Datenmodell und den Editor-Code,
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

**Canvas (eigene Engine, SVG + DOM)**
- Pan (Mausrad, Handwerkzeug, Leertaste), Zoom (Strg/Meta + Mausrad, Buttons,
  Fit-to-content), Punkt-Raster, Zoom-Anzeige.
- **Elemente einfügen:** Das Plus-Werkzeug öffnet ein gruppiertes Menü mit den
  Grundformen (Notiz, Tabelle, Codeblock, Bild/GIF) und den Widget-Gruppen.
  Jedes Widget landet in der Mitte der Ansicht, wird ausgewählt und lässt sich
  wie jedes andere Element verschieben, skalieren, verbinden und verbinden
  lassen.
  - **Grundformen:** Notiz, Tabelle, Codeblock, Bild/GIF sowie die Inhalts-,
    Text- und Medien-Widgets: Link-Chip (Titel, Adresse, Host, öffnet im neuen
    Tab), Datei-Link (Workspace-Datei wählen, öffnet ihren Editor), Website
    (iframe), Datei-Ausdruck (PDF im Rahmen), Datum/Termin mit Wochentag und
    Abstand in Tagen, Kontaktkarte, Ortskarte (OpenStreetMap-Suche oder eigener
    Kartenlink), Zitat, Aufgabe, Emoji und Symbol (ohne Kartenrahmen, nur die
    Glyphe; optional mit Kreis-, Quadrat-, Rauten- oder abgerundeter
    Hintergrundform und großem Auswahl-Dialog) sowie Audio- und Videoplayer.
  - **Live:** Timer (Start/Pause/Zurück mit Fortschrittsbalken und Ton am
    Ende), Intervall-Timer, Stoppuhr in Hundertsteln, Wecker, Weltuhr (mit
    Sekunden und gruppierter IANA-Zonen-Auswahl), Metronom (40–240 bpm,
    Viertelanzeige, hörbarer Klick), Flashcard (Klick dreht zwischen Vorder-
    und Rückseite), Glücksrad (Optionen, animierte Drehung, Ergebnis), Würfel
    (animierter Wurf, 1–6), Münzwurf (Kopf oder Zahl) und **Compromised
    Canvas** (Miniatur der ganzen Canvas mit Augenkopf zum Verbergen,
    Ebenen-Taste für die Szenen-Rahmen, Plus/Minus für den Zoom und
    Klick-Sprung an die gewählte Stelle).
  - **Rechnen:** Taschenrechner (Ausdruck der Math-Engine, Ergebnis live),
    Einheitenrechner (Länge, Masse, Temperatur, Zeit, Daten), Gleichungslöser
    für lineare und quadratische Gleichungen samt Lösungsmenge,
    Funktionsgraph (f(x) von −10 bis 10, Achsen, Asymptomenbruch) und
    Balkendiagramm aus Werten und Beschriftungen.
- **Interaktion:** Klicks auf Buttons, Eingaben, Links und Widget-Flächen
  starten kein Canvas-Ziehen; der Rest der Karte bleibt Auswahl- und
  Ziehfläche. Alle Widget-Werte liegen im Dokument (Autosave, Undo, JSON),
  Laufzeitzustände wie Timer-Restzeit oder Drehung bewusst nicht.
- **Inspector:** Typwechsel, alle typspezifischen Felder (Titel, Adresse,
  Datum, Zeitzonen, Ausdruck, Werte, Optionen …), Werteliste für Diagramme,
  Datei-Auswahl aus dem Workspace sowie Fläche, Textfarbe, Akzent, Radius und
  Schriftgröße.
- **Präsentation:** Szenen rendern Widgets maßstabsgetreu und mit bedienbaren
  Bedienelementen; Szenenschritte blenden sie wie andere Elemente ein. Klicks
  auf Widget-Steuerung wechseln die Szene nicht.
- Werkzeuge: Auswahl, Hand, Stift, Marker/Textmarker, Radierer,
  Linie, Form, Notiz, Bild, Verbinden.
- Stift mit geglätteten Freihandstrichen (eigene Quadratik-Glättung) und
  optionaler **Druckdynamik** vom Grafiktablett: Pro gesampeltem Punkt wird
  `pointerpressure` gespeichert und der Strich als Umriss mit 30–100 % der
  Stärke gefüllt (auch im SVG-Export und in der Präsentation). Der Schalter
  **Druck** in den Stiftoptionen schaltet das ab, Maus/Touch bleiben voll.
  Marker mit Transparenz.
- Radierer löscht Striche partiell per Segmentabstand.
- Formen: Rechteck (abrundbar), Ellipse, Dreieck, Raute, Stern (Spitzenzahl),
  n-Eck (Eckenzahl), Füllung, Kontur, Konturstärke, Strichelung.
- Linien mit 0–2 Pfeilspitzen, Stärke, Farbe, Strichelung, Krümmung.
  Eine frisch gezogene Linie bleibt absichtlich unselektiert, damit der nächste
  Strich nicht versehentlich an ihrem Endpunkt hängt.
- Notiz-Knoten mit Text, Schrift, Größe, Farbe, Fläche (auch transparent),
  Ausrichtung, Rahmen, Radius, Innenabstand; Doppelklick/Enter zum Schreiben,
  automatische Höhe beim Verlassen. **Text-Elemente starten ohne Füllung und
  ohne Rahmen** – neuer Text steht frei auf der Fläche; Fläche und Rahmen
  lassen sich im Inspector jederzeit nachrüsten (alte Elemente behalten ihre
  gespeicherten Werte).
- Tabellen- und Code-Elemente; Bilder per Dateiauswahl (Data-URL, lokal).
- **Tabellen lassen sich erweitern:** Der Inspector zeigt unter „Tabelle“ die
  aktuelle Größe (z. B. „3 × 3“) und die Schaltflächen „+ Zeile“ und
  „+ Spalte“; dieselben Befehle stehen im Kontextmenü der ausgewählten Tabelle
  („Zeile hinzufügen“, „Spalte hinzufügen“). Eine neue Zeile bekommt so viele
  Zellen wie die breiteste Zeile und das Element wächst um deren Höhe, eine
  neue Spalte wird an jede Zeile angehängt.
- **Codeblöcke tragen eine Kopfleiste:** links die Sprache aus dem
  Inspector-Feld (z. B. `typescript`, sonst „Code“), rechts ein
  Kopier-Button, der den reinen Code in die Zwischenablage legt und kurz mit
  einem Haken „Kopiert“ bestätigt. Die Kopfleiste ist nicht editierbar; der
  Code darunter öffnet sich weiterhin per Doppelklick inline.
- **Text wird im Element selbst bearbeitet, nicht in der Seitenleiste:**
  Notizen, Tabellenzellen und Codeblöcke werden per Doppelklick oder Enter
  contenteditable und übernehmen ihren Inhalt beim Verlassen (Blur); Esc
  bricht ab, bei Notizen wächst die Höhe automatisch. Der Doppelklick wird
  per `elementFromPoint` auf das Element unter dem Zeiger aufgelöst, weil
  Pointer-Capture das native Ziel sonst auf die Bühne umleitet.
- Der Inspector zeigt für Text nur noch Schrift, Größe, Ausrichtung, Farben
  und Form – kein Textfeld mehr; bei Tabellen kommen Größe, Zeilen-/Spalten-
  Befehle, Kopfzeile, Schriftgröße und Farben, bei Code die Sprache (als
  Beschriftung im Codeblock) dazu.
- Verbindungen zwischen Elementen (gestrichelte Bezier-Kurven, Punkte).
- Auswahl per Klick und Shift-Klick für Elemente, freies **Lasso** per Ziehen
  auf der leeren Canvas; Stift- und Markerstriche werden nur vom Lasso erfasst.
  Gemeinsames Verschieben, Resize-Griffe an Ecken, Linien-Endpunkte ziehbar.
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
- Der Kopf „Files · Dateien“ und der geteilte „Neu ▾“-Button sind entfallen.
  Jeder App-Chip (Text, Canvas, Math, Stage, Pics, Vector) hat rechts ein
  **Plus**, das direkt eine Datei dieser App anlegt; das Plus am Chip „Alle“
  öffnet weiterhin die Typauswahl. **Importieren** steht in derselben Zeile
  rechts neben den Chips. Der Filter lässt sich per URL teilen
  (`/?app=stage`).
- `/stage`, `/text` und `/canvas` leiten auf die passenden Files-Filter um.

**Terminal `/terminal`**
- **Rechtsklick-Menü:** Kopieren, Einfügen, Alles auswählen, Neuer Chat und
  Leeren; im Code-Editor Undo/Redo, Ausschneiden, Kopieren, Einfügen, Alles
  auswählen, Run und „Open terminal with this file“.
- **Tabs bleiben stehen:** `/open`, `/new` und `/files` öffnen im Desk einen
  neuen Tab statt den Chat zu ersetzen; `/terminal?file=<id>` setzt eine Datei
  als Kontext, startet eine neue Sitzung und räumt `file` und `session` wieder
  aus der URL.
- **Auto-Aktionen:** Der Schalter am Composer (Standard aus) führt alle
  Aktionszeilen einer Antwort sofort in Reihenfolge aus; ausgeschaltet zeigt
  jede Aktion weiterhin einen Bestätigungs-Knopf.
- **Datei-Bearbeitung:** Hat der Chat eine Code-Datei als Kontext, bekommt
  jede Antwort mit Codeblock einen „In datei.py anwenden“-Knopf, der die
  Datei schreibt und den offenen Editor sofort aktualisiert.
- **Workspace-Chat** statt Konsole: Nachrichtenblasen für dich und das
  lokale Modell, ein mehrzeiliger Composer (Enter sendet, Shift+Enter neue
  Zeile) mit Pfad-Chip und Kontext-Schalter darüber, der Kopf zeigt den Pfad
  und die Dateizahl. Der Workspace ist der Root `/`; `/cd <nr|name>` setzt
  eine Datei als einzigen Kontext, `/cd ..` führt zurück. Der Schalter
  „Kein Datei-Kontext“ gibt dem Modell keine Dateien. Klartext geht direkt an
  das lokale Modell; **Befehle beginnen mit `/`**: `/ls`, `/open <nr|name>`,
  `/cat <nr|name>`, `/cd <nr|name>`, `/new <typ>` (text, canvas, math, pics,
  map, code), `/files`, `/clear`, `/model [name]`, `/load`, `/stop`,
  `/reset`, `/pwd`, `/date`, `/echo <text>`, `/help`. Ausgaben erscheinen als
  Mono-Karte im Verlauf. Der **Sitzungsverlauf** (Verlaufs-Symbol im Kopf)
  listet alle Chats, angeheftete zuerst, und lässt sie wechseln, neu anlegen
  oder löschen. Zwei Buttons am Composer blättern durch die
  Eingabehistorie, Strg/Cmd+L leert den Chat. Die Taskleiste ist auf dieser
  Seite ausgeblendet.

**Editor `/stage/:id`**
- **Folien-Rail** mit Live-Thumbnails, Folie hinzufügen (nach der aktuellen),
  duplizieren, per Ziehen umsortieren, löschen; jede Folie behält
  Sprechernotizen.
- **Bühne** mit Fit-to-window, Zoom (± und Zurücksetzen), Werkzeugen für
  Auswahl, Text, Rechteck, Ellipse, Linie und Bild.
- **Zoom & Pan**: Mausrad verschiebt die Ansicht (Delta X/Y), Strg/Meta +
  Mausrad zoomt 25–300 % um den Zeiger herum, die Zoom-Buttons zoomen um die
  Mitte. Pan mit mittlerer Maustaste oder Leertaste + Ziehen (mit Pointer-
  Capture), Cursor wird dabei zum Greifer; Strg/Meta+0, der Prozentwert und
  „Einpassen“ setzen Zoom und Versatz zurück. Die Zoomstufe bleibt pro
  Ansicht erhalten, die Folie ist dafür nicht mehr scrollbar, sondern frei
  verschiebbar.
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
  Lasso), Zauberstab, **Formen**, Text, Pinsel, Radierer, Pipette, Füllen und
  Verlauf. Stift und Marker gibt es nicht mehr; alle Formen teilen sich ein
  Werkzeug (`R`, die Form wird im Panel gewählt – Rechteck `R`, Ellipse `O`,
  Dreieck `D`, rechtwinkliges Dreieck `Q`, Linie `L`).
- **Malen auf dem Raster**: runde oder kantige Pinselenden (`lineCap`/
  `lineJoin` umschaltbar wie in Kalki). Pinsel, Formen, Text und Verlauf nehmen
  die Deckkraft aus dem **Alpha der Farbe**; einen eigenen
  Deckkraft-Regler haben sie nicht mehr. Der Radierer hat einen **echten
  Deckkraft-Regler** im echten Alpha-Bereich **0–255**: Ein Strich wird als
  Deckungsmaske gesammelt und erst am Ende einmal angewendet. 255 löscht
  vollständig, 0 radiert nichts, 128 reduziert das Alpha pro Strich um rund
  die Hälfte (255 → 127). Überlappende Pinselstempel innerhalb eines Strichs
  verstärken die Löschung nicht mehr; ein zweiter Strich reduziert erneut.
  Stift- und Touch-Eingaben
  mit Druck (Pointer-Events) verdünnen den Strich, die Maus zeichnet immer mit
  voller Stärke. Der Schalter **Druck** in der Seitenleiste (unter „Enden“,
  bei Pinsel und Radierer) schaltet die Dynamik ab. Formen wahlweise als
  Kontur oder gefüllt, mit Stärke und durchgezogenem, gestricheltem oder
  gepunktetem Rand; gefüllte Formen können **Vollton oder Verlauf** nutzen
  (Primär → Sekundär). Vorschau während des Zugs über einen Snapshot des
  Arbeitsbilds. **Rechtsklick zeichnet mit der Sekundärfarbe** (Kalkis zweite
  Farbe): Pinsel, Formen, Füllen, Verlauf und Text verwenden dann `color2`,
  ohne dass vorher getauscht werden muss; das Browser-Kontextmenü bleibt auf
  der Leinwand unterdrückt.
- **Text**: Klick setzt eine Inline-Eingabe direkt auf die Leinwand, Enter
  übernimmt (Shift+Enter für Zeilen), Esc verwirft; 22 Fonts, 8–128 px (das
  Zahlenfeld darf darüber hinausgehen), fett, Farbe inklusive Alpha. Der Text
  wird ins Raster gebacken.
- **Pipette** liest die Pixelfarbe **inklusive Alpha** unter dem Cursor und
  übernimmt sie als `#rrggbbaa`, wenn der Pixel nicht vollständig deckend ist;
  die Deckkraft im Farbpanel zeigt den aufgenommenen Wert. **Füllen** flutet
  zusammenhängende Flächen mit einstellbarer Toleranz (Schieber 0–160,
  Standard 40; höhere Werte schließen ähnliche Farbtöne mit ein). Am Anschlag
  („Alles“) vergleicht der Füllen-Befehl keine Farben mehr, sondern füllt die
  gesamte Fläche – bei aktiver Auswahl nur deren Bereich, auch über harte
  Farbkanten hinweg. Gefüllt wird mit der Primär- bzw. Sekundärfarbe **inklusive
  deren Alpha**; einen eigenen Deckkraft-Regler gibt es beim Füllen nicht mehr.
  **Verlauf** zieht einen linearen Verlauf von Primär- zu Sekundärfarbe über
  die ganze Fläche.
- **Auswahl**: Rechteck, Ellipse oder Lasso mit Marching-Ants-Overlay in
  konstanter Bildschirmstärke; Zuschneiden auf die Auswahl, Kopieren und
  Einfügen über eine interne Zwischenablage, Löschen der Auswahl (Entf) bzw.
  der ganzen Fläche ohne Auswahl. Die Ameisenstraßen sind **animiert und
  zweifarbig**: Weiß und die Akzentfarbe der App wechseln sich entlang des
  Umrisses ab und wandern mit ca. 26 px/s; ein weicher dunkler Halo hält sie
  auf hellen wie dunklen Bildern lesbar. Griffe, Dreh-Griff und die Tönung
  von Zauberstab-Auswahlen nutzen ebenfalls die Akzentfarbe statt nur
  Schwarz/Weiß. Das Overlay ist eine **eigene, bildschirmfeste Canvas-Ebene**
  über der zoombaren Bildfläche: Sie hat immer die Größe der Bühne (nicht des
  Bildes), wird mit `devicePixelRatio` und UI-Zoom gerendert und bleibt
  deshalb auch bei 6400 % gestochen scharf – die Auswahl gehört nicht zum
  Bild und wird nie mitgepixelt. Nur ein eigener rAF-Loop zeichnet das Overlay
  neu (nicht das Bild), Pfade werden pro Auswahlobjekt gecacht; bei
  `prefers-reduced-motion: reduce` bleibt die Darstellung statisch.
- **Zauberstab (W)**: Ein Klick wählt die zusammenhängende Fläche mit ähnlicher
  Farbe; ein Toleranzregler (0–160) steuert, wie weit „ähnlich“ reicht. Wie
  beim Füllen gibt es am Anschlag („Alles“) keinen Farbvergleich mehr: Der
  Zauberstab wählt dann das ganze Bild, ohne den Klickpunkt zu prüfen.
  Umschalt+Klick vereinigt mit der bestehenden Auswahl. Die Auswahl ist eine
  Pixelmaske (`kind: 'mask'`) und verhält sich wie jede andere: Effekte,
  Anpassungen, Pinsel, Füllen, Text, Zuschneiden, Kopieren, Löschen und
  Bewegen wirken nur darin. Sie wird mit einer leichten Tönung und einem
  gepunkteten Rand statt der Marching-Ants-Linie dargestellt, weil ihr Umriss
  beliebig gezackt sein kann; intern werden Zeilenläufe zu einem `Path2D`
  zusammengefasst.
- **Auswahl bewegen**: Mit dem Auswahlwerkzeug zieht ein Griff innerhalb der
  Auswahl deren Pixel an eine neue Stelle (Kalkis „Move Selection“); das
  Original wird dabei transparent, die Auswahl wandert mit. Der erste
  Ziehzug legt den Undo-Schritt an, ein Klick daneben zeichnet wieder eine
  neue Auswahl auf.
- **Auswahl skalieren**: Bei aktivem Auswahl- oder Zauberstab-Werkzeug zeigt
  die Auswahl acht Griffe (Ecken und Kantenmitten). Ein Griff skaliert Inhalt
  und Auswahl live um den gegenüberliegenden Punkt; der Zeiger wechselt auf
  das passende Resize-Symbol, die minimale Größe ist 4 px. Rechteck-, Ellipsen-
  und Lasso-Auswahlen skalieren ihre Geometrie und Punkte, Zauberstab-Auswahlen
  resampeln ihre Pixelmaske per `drawImage`, sodass der Umriss erhalten bleibt.
  Der erste Ziehzug legt wieder den Undo-Schritt an.
- **Auswahl drehen**: Über der Auswahl sitzt ein runder Dreh-Griff mit
  Stiel; Ziehen dreht Inhalt und Auswahl live um den Auswahlmittelpunkt,
  Shift rastet in 15°-Schritten ein. Beim Loslassen wird der gedrehte Umriss
  als Pixelmaske gebacken (`rotateSelectionToMask`), damit Effekte, Zuschneiden
  und weiteres Bewegen auf der gedrehten Form stimmen; die Auswahl bleibt
  danach als Maske erhalten. Auch das Drehen setzt einen Undo-Schritt.
- **Auswahl begrenzt die Bearbeitung**: Solange eine Auswahl aktiv ist, wirken
  Pixel-Effekte, „Anpassungen übernehmen“, Pinsel/Stift/Marker/Radierer,
  Formen, Verlauf, Füllen, Text und Einfügen nur innerhalb des Auswahlpfads
  (Rect, Ellipse oder Lasso). Effekte und Filter laufen dafür auf einer Kopie
  und werden per `compositeSelection` maskiert zurückgeschrieben; die
  Filter-Vorschau zeigt ebenfalls nur die Auswahl. Menü, Bedienfeld und Toast
  kennzeichnen den Wirkungsbereich („wirkt in der Auswahl“); Esc hebt die
  Auswahl auf.
- **Farbe in der Seitenleiste** (kein Dialog): Die beiden Farbfelder heißen
  **Primär** und **Sekundär**; ein Klick wählt nur, welche der beiden bearbeitet
  wird (aktiver Kasten mit Akzentrahmen, Kopf zeigt „Primär“/„Sekundär“). Direkt
  darunter steht die **42er-Palette**, darüber die Farbfelder – die Presets
  liegen also über HEX, HSL und RGB. Darunter folgt die Farbbearbeitung:
  - **HEX-Feld** (editierbar, 6- oder 8-stellig),
  - **HSL-Regler** Farbton (0–360), Sättigung und Helligkeit (0–100),
  - **RGB-Regler** Rot, Grün und Blau (0–255),
  - **Alpha-Regler** (0–255).
  Jede Reglerzeile ist kompakt: **Name links, Regler in der Mitte, editierbares
  Zahlenfeld rechts** auf einer Linie; das Zahlenfeld klemmt Eingaben auf den
  gültigen Bereich. Die Schienen sind rund und zeigen den Fortschritt **in
  Pink**, der runde Griff ist genauso hoch wie die Schiene. Änderungen wirken
  sofort auf die gewählte Primär- bzw. Sekundärfarbe. Linksklick auf die
  Palette setzt die gewählte Farbe, Rechtsklick die Sekundärfarbe. Der
  **Pipetten-Knopf** aktiviert das Pipettenwerkzeug für das gewählte Feld
  (Linksklick Primär, Rechtsklick Sekundär). **Alpha** ist ein echter Kanal:
  Werte unter 255 werden als `#rrggbbaa` gespeichert, sodass Pinsel, Füllen,
  Formen, Text und Verlauf halbtransparent malen.
- **Bildoperationen**: 90°-Drehungen in beide Richtungen, horizontales und
  vertikales Spiegeln, Leinwandgröße ändern, neue leere Leinwand (1280 × 800,
  weiß oder transparent), Bild öffnen/ersetzen per Datei oder Drag-and-drop.
  Alle Operationen arbeiten zerstörend auf dem Arbeitsbild; **Undo/Redo**
  führt bis zu 24 Raster-Snapshots zurück.
- **Effekte** (Menü „Effekte“): Invertieren, Graustufen, Sepia, Weichzeichnen,
  Glätten, stark Glätten, Schärfen, Unscharf maskieren, Detail, Relief,
  Kanten finden, Kontur, Kanten betonen, wärmer, kälter – eigene Pixel- und
  Faltungsroutinen (Box-Blur, Sobel, Kernel) ohne Bibliothek.
- **Anpassungen** bleiben live, sitzen aber nicht mehr in der Seitenleiste,
  sondern im Menü **Effekte** (wie im alten Kalki). „Kombinierte Anpassungen …“
  öffnet einen Dialog mit **Helligkeit, Kontrast, Sättigung, Weichzeichnen,
  Graustufen, Sepia** sowie den Kanal-Offsets **Rot, Gelb, Blau**; „Temperatur …“
  enthält **Temperatur** (Blau ↔ Orange) und **Farbton** (Grün ↔ Magenta). Alle
  Regler gehen von −100…100, die Filter von 0…2 bzw. 0…1, und die Vorschau
  bleibt live. „übernehmen“ backt den Effekt (innerhalb einer Auswahl nur dort)
  als echte Pixelmathe und setzt die Regler zurück, „zurücksetzen“ nullt sie
  ohne zu backen, Schließen stellen den Stand beim Öffnen wieder her. Die
  Seitenleiste verweist mit einem Hinweis auf den neuen Ort. Die Vorschau rechnet eine
  gecachte Kopie des Arbeitsbilds und respektiert die Auswahl wie alle
  anderen Werkzeuge.
- **Statuszeile**: zeigt Bildgröße, Zoom, die laufende Zeigerposition in
  Bildpixeln (x/y) sowie Größe und Wirkungsbereich der Auswahl.
- **Ansicht**: Zoom 5–6400 % (Buttons, Strg/Meta+Mausrad, Einpassen mit
  ⌘/Strg+0), Pan per Handwerkzeug, Leertaste, Mitteltaste oder Mausrad;
  karierter Transparenz-Hintergrund, Bild in Bildschirmkoordinaten zentriert.
  Der hohe Zoom deckt einzelne Bildpixel ab und eignet sich für Pixelart.
- **Einheitliche Schieberegler**: Stärke/Radierer, Deckkraft (nur Radierer),
  Toleranz, Schriftgröße, HSL, RGB, Alpha und alle Effekt-Regler nutzen dieselbe Zeile
  **Name | Regler | editierbares Zahlenfeld** wie HSL/RGB; die Namen sind
  11 px groß wie die alten Regler-Labels, Zahlenfelder 10 px. Bei **Stärke /
  Radierer** und **Schriftgröße** darf das Zahlenfeld über den Regler-Maximalwert
  hinausgehen (z. B. Radierer 300 px); der Regler wächst dann mit und der
  Daumen bleibt am rechten Anschlag. Alle anderen Felder klemmen auf ihren
  sinnvollen Bereich und runden je nach Schrittweite.
- **Kantenglättung der Werkzeuge**: Der **AA**-Knopf schaltet die Glättung
  der Malwerkzeuge um, nicht der Leinwand. Die Anzeige bleibt immer scharf
  (`image-rendering: pixelated`), auch bei 6400 %; sie rendert in
  Geräteauflösung (`Anzeigebreite × devicePixelRatio`, inklusive UI-Zoom) und
  deckelt die Backing-Größe bei extremem Zoom auf 2× bzw. 12 Megapixel statt
  zu verwischen. AA aus schaltet **Pinsel/Radierer** auf harte Pixelstempel
  (gerade/runde Masken, keine weichen Kanten), **Formen** und **Text** werden
  in eine Ebene gerastert und deren Alpha auf 0/255 geschwellt. AA an malt
  weich wie bisher. Zeigerkoordinaten werden auf Bildpixel umgerechnet;
  Inline-Text sitzt auch bei jedem Zoom exakt an der Klickposition.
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
- Dreispaltiger Client nach Thunderbird-Vorbild: Kontoleiste mit Ordnern
  (Posteingang, Entwürfe, Gesendet, Archiv, Junk, Papierkorb inkl. Zähler),
  Nachrichtenliste und Lesefenster.
- Lesen markiert als gelesen; Stern, Gelesen/Ungelesen, Archivieren, Löschen
  (Papierkorb, dort endgültig), Papierkorb leeren, „alles gelesen“.
- Antworten, Allen antworten, Weiterleiten mit zitierter Originalnachricht;
  Verfassen-Fenster mit An/Cc/Bcc, Betreff, Text, Entwurf speichern und
  Senden (Strg/⌘+Enter). Senden legt die Nachricht unter „Gesendet“ ab.
- Suche über Absender, Empfänger, Betreff und Text; Anhänge werden angezeigt.
- Persistenz über `yuga:mailbox`, Erststart legt ein Beispielpostfach an und
  übernimmt alte Entwürfe aus `yuga:mail`. Bewusst ohne IMAP/SMTP – die
  Seitenleiste kennzeichnet „kein IMAP/SMTP verbunden“.

### Fenster & Taskleiste

**Taskleiste**
- Ersetzt die früheren Topbar-Links. Sie liegt fest am unteren Rand, ist
  normalerweise ausgeblendet und fährt bei Annäherung an den unteren Rand
  heraus; ein kleiner Griff bleibt sichtbar.
- Shortcut: **Strg/Cmd+Shift+Leertaste** schaltet sie um, Esc schließt sie.
- Einträge: Dashboard, Dateien, Kalender, Tasks, Datenbanken, E-Mail,
  Terminal, Einstellungen und Neue Datei. Im Desk öffnen sie jeweils einen
  Tab im obersten Fenster.
- **Dauerhaft sichtbar** auf den Arbeitsseiten Dateien, Dashboard, Kalender,
  Tasks, Datenbanken, E-Mail und Einstellungen. Auf der Terminal-Seite ist die Taskleiste
  **komplett ausgeblendet** (auch der Griff), im Desk ebenso, solange der
  aktive Tab `/terminal` ist. Solange der oberste Tab eine der genannten
  Arbeitsseiten ist, blendet die Leiste nicht aus. Bei Dokument-Tabs (Text, Canvas, Stage,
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
- **Spalten-Layouts**: Die Layouts sind Spaltenanzahlen — 1 (Vollbild),
  2, 3 und 4 gleich breite Spalten. Shortcuts
  **Strg/Cmd+Alt+1/2/3/4** ordnen den Desk entsprechend neu an und behalten
  alle Tabs; **Strg/Cmd+Alt+0** führt dasselbe Einzelansicht-Layout aus.
  Beim Verdichten (z. B. 4 → 2) wandern die Tabs der übrigen Fenster in das
  letzte verbleibende Fenster; beim Erweitern entstehen fehlende Fenster mit
  Kernseiten. Die alte Vierer-Aufteilung (2 × 2) ist damit durch vier Spalten
  ersetzt; frei platzierte Viertel gibt es weiterhin über das Snap-Overlay
  beim Tab-Ziehen.
- Kein Dokument-Terminal und kein Quellcode-Button mehr in der Oberfläche.

### UI-Skalierung

Die gesamte Oberfläche nutzt `zoom: var(--ui)` auf `#root` (`--ui: 1.3` als
Standard), damit Typografie und Bedienelemente auf großen Displays größer
wirken. Die Einstellungen zeigen die UI-Größe um 30 Punkte versetzt an:
70–130 % (roh 1,0–1,6 ×, Standard 100 % ≙ 1,3 ×), in 1-%-Schritten; der Wert wird
sofort auf dem Wurzel-Dokument angewendet. `#root`
selbst bleibt `width/height: 100%`; eine Division durch `--ui` füllt die Seite
in aktuellen Chrome-Versionen nicht mehr aus (Contents endeten bei ~88 % der
Breite, sichtbar als schwarzer Streifen rechts). Vollhöhen, Overlays,
Presenter und Scrims rechnen weiterhin mit `--ui`, sodass kein horizontales
Scrollen entsteht. Eingebettete Fenster setzen `--ui: 1` (`html.embed`),
übernehmen die Skalierung also vom Desk und füllen ihren Iframe exakt.

### Einstellungen

- Eigene Seite `/settings` mit Taskleisten-Eintrag **Einstellungen** (Zahnrad)
  und eigenem Tab; die Taskleiste bleibt dort sichtbar.
- **Darstellung**: Hell oder Dunkel. Die Wahl steht in `localStorage` unter
  `yuga:settings`, wird schon vor dem ersten Paint in `index.html` gesetzt und
  schaltet Favicon sowie `theme-color` mit. Das dunkle Theme bleibt Standard;
  `styles/theme.css` überschreibt für Hell die Chrome-Flächen und Tokens,
  während Dokumentpapier und Bildflächen ihre eigenen Farben behalten.
- **UI-Größe**: Regler von 70 % bis 130 % (Standard 100 %, entspricht 1,3 ×),
  Reset-Knopf und Live-Vorschau. Nur das oberste Dokument setzt `--ui`; eingebettete Tabs
  bleiben bei `--ui: 1`, damit der Desk die Skalierung genau einmal übernimmt.
- **Sprache**: English (Standard) oder Deutsch. Die Wahl setzt `lang` am Dokument;
  `lib/i18n.ts` übersetzt Taskleiste, Einstellungen, Dateien,
  Terminal, Befehlspalette und die Tab-Titel des Desks sofort. Die Panels der
  Editoren (Text, Canvas, Stage, Math, Pics, Vector) bleiben vorerst deutsch.
- **Schrift**: Geist + Martian Mono (Standard), nur Geist, Geist + Space
  Grotesk, JetBrains Mono + Martian Mono oder Systemschrift. `data-font` an `<html>` schaltet die CSS-Variablen
  `--sans`/`--display` um; Dokument- und Bildinhalte behalten ihre eigenen
  Schriften. Die Wahl wird wie Theme und Größe vor dem ersten Paint gesetzt.
- **Undo Limit**: 20 bis 1000 Undo-Schritte, Standard 250. Der Wert wird in
  `yuga:settings` gespeichert; er begrenzt die Canvas-Snapshots, während Text
  weiterhin die eigene ProseMirror-Historie nutzt.
- **Druck**: Druckkurve für Stift und Grafiktablett. **Leicht** (5–100 %,
  Standard 30 %) ist die Breite bei minimalem Druck, **Stark** die Breite bei
  vollem Druck. **Kurve** (0,25–3, Standard 1) formt den Verlauf dazwischen:
  Werte unter 1 machen den Strich schon bei wenig Druck breit, Werte über 1
  halten ihn lange dünn. Die Vorschau zeigt die Kurve als verjüngten Strich;
  `pressureWidth()` in `lib/settings.ts` wendet sie auf Canvas und Pics an.
- **Tastenkürzel**: Befehlspalette, Taskleiste und die vier Desk-Layouts sowie
  „Dateien öffnen“ sind frei belegbar. Ein Klick auf das Kürzel startet die
  Aufnahme, Esc bricht ab. Doppelte Belegungen und Kürzel ohne Strg/Cmd oder
  Alt werden abgelehnt; jede Zeile und die ganze Liste lassen sich zurücksetzen.
  Die Kürzel gelten in Shell und Taskleiste sofort, ohne Neuladen.

### Schnelle Navigation

- **Kein Ladebalken mehr**: Routenwechsel und Tab-Wechsel bleiben ruhig; es
  gibt weder einen globalen Fortschrittsbalken noch Blink-Effekte beim Öffnen.
- **Chunk-Prefetch**: `lib/lazyRoutes.ts` lädt den passenden Editor-Chunk beim
  Hovern/Fokussieren einer Datei, bei Befehlen der Command Palette und nach
  dem ersten Aufbau im Idle für Text und Canvas.
- **Desk-Tabs bleiben gemountet**: Jeder Tab behält seinen eigenen Iframe,
  nur der aktive ist sichtbar (`visibility`). Tab-Wechsel zeigen denselben
  Zustand statt neu zu laden — Scrollposition, Cursor und Undo bleiben.
- **Suspense innerhalb der Shell**: Die Taskleiste bleibt bedienbar, während
  ein Editor-Chunk lädt, statt die ganze Seite zu ersetzen.
- **Files-Liste im Speicher**: Die zuletzt gelesene Liste wird
  modulweit gecacht, damit der Rückweg zur Bibliothek ohne Skeleton erscheint.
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
- **App-Icon** (`public/yuga.svg`, `public/yuga-dark.svg`): schwarze bzw.
  weiße Vergina-Sonne mit acht nach außen breiter werdenden, runden Strahlen
  um einen Ring; die Tab-Ikone wählt per `matchMedia` die Hell- oder
  Dunkelvariante (in `index.html` geprüft: hell `yuga.svg`, dunkel
  `yuga-dark.svg`).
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
- **Pics und Vector** teilen Registry, Shell, Storage und Autosave-Muster;
  Bildverarbeitung und SVG-Modell sind app-spezifisch.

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
    ConfirmDialog.tsx     Löschbestätigung im App-Stil (kein window.confirm)
    PageFallback.tsx      Suspense-Fallback und Listen-Skeletons
    Pop.tsx               kleines Popover-Primitive
    Toast.tsx             Toast-Host
  lib/
    apps.ts               App-Registry (eine Quelle der Wahrheit)
    storage.ts            IndexedDB-Workspace + Prefs + Events
    desk.ts               Fenster-Layouts und /desk-URLs
    settings.ts           Theme, Sprache, Schrift, UI-Größe, Shortcuts
    i18n.ts               Deutsch/English-Wörterbuch und `useI18n`
    fileRoutes.ts         Datei → Editor-Route
    lazyRoutes.ts         Lazy-Editoren und Chunk-Prefetch
    palettes.ts           10 Dokument-Paletten, Swatches
    fonts.ts              Font-Katalog und CSS-Stacks
    utils.ts              IDs, Debounce, Download, Slugify
    toast.ts              Toast-Event
  yuga/
    types.ts              Tasks, Termine, Mail-Entwürfe (Alt), Pref-Keys
  mail/
    types.ts              Ordner, Nachricht, Mailbox, Pref-Key
    model.ts              Beispielpostfach, Draft-Migration, Datum/Zitat/Adressen
    store.ts              useMailbox: Laden, Seeding und Persistenz
    MailClient.tsx        dreispaltiger Client, Lesen, Aktionen, Verfassen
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
    TerminalPage.tsx       Workspace-Konsole
    SettingsPage.tsx       Theme, UI-Größe, Tastenkürzel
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
    settings.css          Einstellungsseite
    theme.css             Hell-Theme-Overrides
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
  brightness, contrast, saturation, blur, grayscale, sepia: number,
  red, blue, yellow, temp, tint: number  // kombinierte Anpassungen, −100…100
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
  - Files-Zeilen zeigen „Text · Dokument“ und „Canvas“; keine alten
    App-IDs sichtbar.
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
  - Pics lädt mit 16 Werkzeugen; „Neue Leinwand“ legt 1280 × 800 an.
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
- Headless-Chrome-Smoke-Test 0.9.1 (Tab-Persistenz, frisches Profil):
  - Kein `.route-progress`-Element mehr im DOM.
  - Zweiter Tab über `yuga:open-tab` erzeugt einen zweiten Frame; der erste
    Frame bleibt samt gesetztem `window`-Marker bestehen.
  - Zurückschalten zeigt den alten Frame wieder (`visibility: visible`), der
    Marker ist unverändert — kein Neuladen des Tabs.
- Löschbestätigungen für Dateien und Math-Sheets sind In-App-Dialoge
  (`ConfirmDialog`); kein `window.confirm` mehr im Code.
- `npx tsc --noEmit` und `npm run build` nach 0.9.1 erfolgreich.
- Headless-Chrome-Check 0.9.3 (Spalten-Layouts, 1200 × 800):
  - `/desk?layout=3` erzeugt drei Fenster mit je 1/3 Breite und voller Höhe
    (400 px bei 1200 px Desk), `/desk?layout=4` vier Fenster mit je 300 px.
  - Strg+Alt+4 aus dem 3-Spalten-Layout erweitert auf vier Fenster, ohne
    Tabs zu verlieren; Strg+Alt+1 führt sie wieder zu einem zusammen.
  - Command Palette listet Einzelansicht, Zwei/Drei/Vier Spalten.
- Headless-Chrome-Test 0.9.2 (Mail-Client, frisches Profil):
  - Ordnerleiste mit sechs Ordnern und Ungelesen-Zählern, Liste mit 4
    Nachrichten im Posteingang, 3 davon ungelesen.
  - Nachricht öffnen markiert sie als gelesen (3 → 2) und zeigt Betreff,
    Absender, Empfänger und Text.
  - „Antworten“ füllt Empfänger und „Re:“-Betreff, zitiert den Originaltext;
    Senden schließt das Fenster, wechselt zu „Gesendet“ und legt die
    Nachricht dort ab.
  - Suche nach „kickoff“ filtert auf einen Treffer.
  - Schmal (720 px): Ordnerleiste schrumpft auf Symbole, Lesefenster ersetzt
    die Liste und der Zurück-Pfeil erscheint.
  - Im Desk-Tab füllt der Client die Fläche (989 × 518 bei 1053 × 667
    Viewport), kein Überlauf.
- `npx tsc --noEmit` und `npm run build` nach 0.9.2 erfolgreich.
- Headless-Chrome-Check 0.9.4 (Auswahl als Maske, Testbild 240 × 160):
  - Rechteck-Auswahl 53 × 28 px: Bedienfeld zeigt „in Auswahl“, Effektmenü
    „wirkt in der Auswahl“, Auswahlinfo „Effekte und Werkzeuge wirken darin“.
  - „Invertieren“ ändert nur Pixel im Auswahlbereich (rot → cyan, blau →
    gelb); Pixel außerhalb bleiben unverändert (blau).
  - Undo stellt das Bild wieder her, die Auswahl bleibt bestehen.
  - Füllen mit Grün in der Auswahl ändert nur den Auswahlbereich, außerhalb
    bleibt Blau; Toast meldet den Effektumfang.
  - Der Hinweis „Leere Fläche“ erscheint im Canvas nicht mehr.
- Headless-Chrome-Check 0.9.5 (Canvas, 1400 × 900):
  - Codeblock-Kopfleiste: Sprache links (14 px Abstand zur Elementkante),
    Kopier-Button rechts (6 px), kein Überlauf; Klick legt den Code in die
    Zwischenablage und zeigt den Haken-Zustand.
  - Doppelklick in den Code öffnet weiterhin nur den Code-Bereich
    (`contenteditable`), die Kopfleiste bleibt außerhalb; nach Blur ist der
    geänderte Code gespeichert und die Kopfleiste weiterhin vorhanden.
  - Tabelle 3 × 3: „+ Zeile“ ergibt 4 Zeilen, „+ Spalte“ 4 Zellen je Zeile,
    Elementhöhe wächst von 150 auf 200 px; das Kontextmenü der Tabelle zeigt
    „Zeile hinzufügen“ und „Spalte hinzufügen“.
  - Nach dem Neuladen sind die 4 × 4-Zellen erhalten.
- Headless-Chrome-Check 0.9.6 (Pics, Testbild 240 × 160, 1400 × 900):
  - Farbwahl-Popup öffnet mit HSV-/RGB-Reglern, 42 Presets, Hex-Feld und
    Pipette (seit 0.9.15 zusätzlich Alpha); Eingabe von `#00ff00` setzt
    Farbfeld und Vorschau sofort auf grün.
  - „Rot“ auf +100 hebt den Rotkanal der Vorschau von 32 auf 132, ohne das
    Bild zu speichern; „übernehmen“ backt den Wert und setzt den Regler auf 0.
  - Mit aktiver Auswahl wirkt dieselbe Anpassung nur darin (innen 132/64/255,
    außen unverändert 32/64/255) – in Vorschau und nach dem Übernehmen.
  - Auswahl 80 × 60 px aufziehen, dann innerhalb der Auswahl um 30/20 px
    ziehen: Originalbereich wird transparent (Alpha 0), Zielbereich deckend
    (Alpha 255), Auswahl bleibt erhalten.
  - Statuszeile zeigt „x 200 · y 120“ unter dem Zeiger und die Auswahlgröße.
  - „Enden“-Umschalter wechselt zwischen rund und kantig (Klasse `on`).
- Headless-Chrome-Check 0.9.7 (Zauberstab, 240 × 160 mit rotem Kreis und
  grünem Quadrat):
  - Klick in den Kreis wählt 70 × 70 px; der Effekt „Invertieren“ färbt nur den
    Kreis um (rot → cyan), Hintergrund und Ecken bleiben unverändert.
  - Umschalt+Klick auf das grüne Quadrat vereinigt beide Flächen zu 165 × 95 px.
  - Mit dem Auswahlwerkzeug lässt sich die Zauberstab-Auswahl verschieben:
    alte Stelle Alpha 0, neue Stelle Alpha 255, Auswahl bleibt erhalten.
  - Zuschneiden auf die Auswahl ergibt exakt 165 × 95 px.
  - Overlay-Probe: innen 16 % Weiß, außen transparent, Rand deckend.
- Headless-Chrome-Check 0.9.8 (Auswahl skalieren, 240 × 160):
  - Rechteck-Auswahl 60 × 40 px; Zeiger über der SE-Ecke wird zu
    `nwse-resize`.
  - SE-Griff um 40/30 px nach außen gezogen: Auswahl wird live und nach dem
    Loslassen 100 × 70 px, der Inhalt füllt die neuen Grenzen (Randpixel
    deckend, Mitte rot), die alten Kanten werden transparent.
  - Zauberstab-Auswahl 40 × 30 px über den NW-Griff auf 70 × 50 px
    vergrößert; die Pixelmaske wird resampelt, die Auswahl bleibt wandelbar.
  - Acht Griffe werden im Overlay gezeichnet; Skalieren setzt wie Bewegen
    einen Undo-Schritt.
- Headless-Chrome-Check 0.9.9 (Auswahl drehen, 240 × 160):
  - Rechteck-Auswahl 60 × 40 px; Zeiger über dem Dreh-Griff wird zu `grab`.
  - Griff um 90° gedreht: Auswahl wird 40 × 60 px, der rote Block steht hochkant
    (rote Pixelbox 50..90 × 31..89), der Rest wird transparent.
  - Shift-Drehung um 45° rastet ein und ergibt eine 70 × 70 px große
    Maskenauswahl.
  - Screenshot bestätigt Griff, Auswahlrahmen und gedrehten Inhalt.
- Headless-Chrome-Check 0.9.10 (animierte Auswahl, 240 × 160):
  - Mit emuliertem `prefers-reduced-motion: no-preference` verschieben sich
    die Ameisen zwischen drei Proben (je 160 ms) sichtbar entlang der Kante;
    die Pixelzeile enthält abwechselnd Weiß und die Akzentfarbe `#E0679A`.
  - Zauberstab-Auswahl: Innenfläche wird mit Akzent-Tönung (Alpha 41)
    gefüllt, nicht mehr mit Weiß.
  - Screenshot: Griffe und Dreh-Griff in Akzentfarbe, Umriss zweifarbig.
- Headless-Chrome-Check 0.9.11 (Canvas-Text):
  - „Einfügen → Notiz“ legt ein Element mit `fill: 'transparent'` und
    `border: false` an; im DOM hat es `background: rgba(0,0,0,0)` und
    `border-style: none`.
  - Nach dem Tippen steht der Text frei auf der gefliesten Canvas-Fläche
    (Screenshot ohne Karte/Rahmen, nur Auswahlrahmen und Griffe).
- Headless-Chrome-Check 0.9.12 (zwei Korrekturen):
  - Pics, Rechtsklick mit dem Stift auf blauem Bild: der Strich ist weiß
    (Hintergrundfarbe `#ffffff`) statt schwarz.
  - Pics, Rechtsklick mit dem Füllwerkzeug: die zusammenhängende Fläche wird
    mit `color2` gefüllt.
  - Canvas, Linienwerkzeug: nach dem Ziehen existiert genau eine Linie,
    keine Auswahlbox, der Inspector zeigt „Dokument“ – die Linie ist nicht
    ausgewählt.
- Headless-Chrome-Check 0.9.13:
  - Pics, Füllwerkzeug: Schieber erscheint mit „Toleranz 40“; bei Toleranz 0
    bleibt ein minimal andersfarbiger Block (`#2a4aff` auf `#2040ff`)
    unberührt, bei 90 wird auch er mitgefüllt.
  - Stage: Mausrad verschiebt den Frame (`translate3d(0px, -120px, 0px)`),
    Strg+Mausrad erhöht den Zoom (65 → 98 %, Frame 838 → 1250 px), Leertaste
    + Ziehen verschiebt um 60/40 px, Strg+0 setzt Zoom und Versatz zurück.
  - Pics, Toleranz 160 („Alles“) mit Rechteck-Auswahl: der rote Block und der
    blaue Grund innerhalb der Auswahl werden komplett schwarz gefüllt, der
    grüne Block und der Grund außerhalb bleiben unverändert (`#20ff40` /
    `#2040ff`).
- Headless-Chrome-Check 0.9.15:
  - Farbwahl-Popup: 258 × 455 px, Hintergrund `rgb(211, 211, 211)`, 82 × 82-
    Vorschau, 7 Reglerzeilen (Farbton, Sätt., Helligk., Rot, Grün, Blau,
    Alpha) und 42 Presets in 6 × 7; das Popover hat keinen dunklen Rand mehr.
  - Alpha 128 auf Schwarz: Hex-Feld zeigt `#00000080`, das Farbfeld
    `rgba(0, 0, 0, 0.5)`; ein Pinselstrich auf `#2040ff` mischt zu
    `rgb(16, 32, 127)` – der Alphakanal wirkt also beim Malen.
  - Zauberstab-Toleranz auf Maximum: Anzeige „Alles“, Klick auf den roten
    Block (320 × 220-Bild) ergibt „Auswahl 320 × 220 px“ – das ganze Bild.
  - Seitenleiste zeigt „Anpassen“ ohne Temperaturregler (zuvor standen
    Rot/Gelb/Blau/Temperatur/Tint darunter).
- Headless-Chrome-Check 0.9.17 (Effekte-Menü):
  - Das Effekte-Menü beginnt mit „Kombinierte Anpassungen …“ und
    „Temperatur …“, danach folgen die Pixel-Effekte.
  - Der Dialog „Kombinierte Anpassungen“ zeigt nur Rot/Gelb/Blau; Rot +100
    hebt die Vorschau von 32/64/255 auf 132/64/255, „übernehmen“ backt den
    Wert ins Bild.
  - Der Dialog „Temperatur“ zeigt Temperatur/Farbton; +100 ändert die Vorschau
    auf 212/64/175, „zurücksetzen“ stellt 132/64/255 wieder her, Schließen
    schließt den Dialog.
- Headless-Chrome-Check 0.9.18 (Anpassen im Effekt-Dialog):
  - Seitenleiste enthält nur noch „Werkzeug“, „Farbe“ und „Auswahl“, keinen
    Schieber mehr und den Hinweis auf „Kombinierte Anpassungen“.
  - Der Dialog listet Helligkeit, Kontrast, Sättigung, Weichzeichnen,
    Graustufen, Sepia, Rot, Gelb, Blau; Helligkeit 1,5 hebt die Vorschau von
    32/64/255 auf 48/96/255, „übernehmen“ backt den Wert ins Bild und setzt
    die Regler zurück.
- Headless-Chrome-Check 0.9.19 (Farbwerte):
  - Das Popup zeigt unter den Reglern drei Zeilen: `HEX #000000`,
    `RGB rgb(0, 0, 0)` und `HSL hsl(0, 0%, 0%)`; Rot auf 200 ändert sie
    sofort auf `#c80000`, `rgb(200, 0, 0)` und `hsl(0, 100%, 39%)`.
  - Der neue Pipetten-Knopf im Farbkasten trägt den Tooltip „Pipette (K) ·
    Linksklick Vordergrund, Rechtsklick Hintergrund“ und aktiviert das
    Pipettenwerkzeug.
- Headless-Chrome-Check 0.9.20 (editierbare Farbwerte):
  - Eingabe von `rgb(200, 30, 40)` ins RGB-Feld setzt Hex `#c81e28`, HSL
    `hsl(356, 74%, 45%)`, das Farbfeld und die Pipetten-Vorschau.
  - Eingabe von `hsl(120, 100%, 50%)` ins HSL-Feld setzt `#00ff00`/
    `rgb(0, 255, 0)`.
  - Unvollständiges `rgb(12, 34` bleibt im Feld stehen, ohne die Farbe zu
    ändern.
- Headless-Chrome-Check 0.9.21 (HSL-Regler und großes Panel):
  - Picker misst 580 × 311 px, liegt als `position: fixed` bei (670, 174) und
    ragt nicht über den Viewport hinaus.
  - Reglerzeilen: Farbton, Sättigung, Helligkeit, Rot, Grün, Blau, Alpha;
    Felder: HEX `#000000`, RGB `rgb(0, 0, 0)`, HSL `hsl(0, 0%, 0%)`.
  - Preset Rot → HSL 0/100/50; Farbton 240 ergibt `#0000ff`, Helligkeit 25
    dann `#000080` – die HSL-Regler setzen die Farbe direkt.
- Headless-Chrome-Check 0.9.22 (Farbfelder in der Seitenleiste):
  - Der Abschnitt „Farbe“ zeigt HEX/RGB/HSL-Felder zwischen Farbkasten und
    Palette; Startwerte `#000000`, `rgb(0, 0, 0)`, `hsl(0, 0%, 0%)`.
  - Eingabe `#22aa44` setzt RGB `rgb(34, 170, 68)` / HSL `hsl(135, 67%, 40%)`
    und das Vordergrund-Farbfeld; `hsl(30, 100%, 50%)` ergibt `#ff8000` /
    `rgb(255, 128, 0)`.
- Headless-Chrome-Check 0.9.23 (Sidebar-Regler):
  - Der Farbe-Abschnitt zeigt HEX-Feld, Gruppen „HSL“ und „RGB“ mit sechs
    Reglern: Farbton, Sättigung, Helligkeit, Rot, Grün, Blau.
  - Rot auf 200 ergibt `#c80000`, `rgb(200, 0, 0)` und stellt Sättigung 100 /
    Helligkeit 39 ein; Farbton 120 ergibt `#00c800`.
- Headless-Chrome-Check 0.9.24 (Farbbearbeitung nur in der Seitenleiste):
  - Klick auf ein Farbfeld öffnet kein Popover (`.popover` und `.pics-picker`
    fehlen), markiert nur das Feld („Vordergrund bearbeiten“) und zeigt den
    Zielnamen im Kopf.
  - Reglerzeilen liegen auf einer Linie (Label, Regler, Zahlenfeld); das
    Zahlenfeld ist ein `input[type=number]`. Eingabe 200 bei Rot ergibt
    `#c80000`, `rgb(200, 0, 0)` und färbt das Vordergrundfeld.
  - Klick auf das Hintergrundfeld wechselt den Kopf auf „Hintergrund“ und die
    Regler zeigen dessen Werte (`#ffffff`).
- Headless-Chrome-Check 0.9.25 (Werkzeuge und Farbblock):
  - Werkzeugleiste: Hand, Auswahl, Zauberstab, Formen (R), Text, Pinsel,
    Radierer, Pipette, Füllen, Verlauf – kein Stift und kein Marker mehr.
  - Formen-Panel zeigt Formauswahl (Rechteck, Ellipse, Dreieck, rechtwinkliges
    Dreieck, Linie), Stärke, Enden, Deckkraft, Füllung und Linienstil; bei
    gefüllten Formen zusätzlich **Verlauf** zwischen Vollton und Primär →
    Sekundär. Ein Rechteck mit Verlauf läuft von `rgb(50,50,50)` links nach
    `rgb(214,214,214)` rechts.
  - Farbblock: Palette steht zwischen Farbfeldern und HEX/HSL/RGB, Kopf zeigt
    „Primär“; Regler: Farbton, Sättigung, Helligkeit, Rot, Grün, Blau,
    Deckkraft (Alpha).
- Headless-Chrome-Check 0.9.28 (einheitliche Schieberegler):
  - Pinsel-Panel: Stärke, Deckkraft und alle Farbregler stehen in derselben
    Zeile, Label `getComputedStyle(...).fontSize` ist **11 px**, die Spalten
    sind 88 px / 1fr / 38 px.
  - Effekte-Dialog „Kombinierte Anpassungen“: Helligkeit, Kontrast,
    Sättigung, Weichzeichnen, Graustufen, Sepia, Rot, Gelb und Blau sind
    ebenfalls Zeilen mit Zahlenfeld; „Weichzeichnen“ wird nicht abgeschnitten.
- Headless-Chrome-Check 0.9.29 (Werkzeug-AA, Füllen, Pipette):
  - Die Leinwand hat bei 200 % und 6400 % immer `image-rendering: pixelated`,
    ist also nie weichgezeichnet.
  - AA an/aus wirkt auf Werkzeuge: Diagonale Pinselstriche haben mit AA 144
    Zwischengrau-Pixel, ohne AA **0**; gefüllte Ellipsen 160 zu **0**; Text
    288 zu **0**.
  - **AA**-Knopf ist bei aktivierter Werkzeug-Glättung markiert
    (`aria-pressed=true`, Titel „Kantenglättung der Werkzeuge ausschalten“).
  - Füllen-Panel zeigt nur Toleranz plus Farbregler, keinen Deckkraft-Regler;
    Füllen mit `#ff000080` ergibt `[255, 0, 0, 128]` – das Alpha kommt aus der
    Farbe.
- Headless-Chrome-Check 0.9.40 (Präsentationsmodus):
  - `.scene-present` hängt als Portal direkt an `BODY` und belegt bei
    1600 × 900 exakt `0,0 – 1600,900` – trotz `#root { zoom: 1.14 }`, das
    den Modus vorher verschob. Rahmen und Szene messen ebenfalls 1600 × 900
    (16:9 randlos), Elemente sitzen an derselben Stelle wie im Editor.
  - Die Chrome besteht nur aus Zähler und zwei Knöpfen; Titel, Pfeile,
    Fortschrittspunkte und Tipp-Zeile fehlen. Der Zähler läuft
    `01/02 · 0/2` → `1/2` → `2/2` → `02/02`.
  - Vollbild wird beim Start angefordert; im Headless-Test ohne
    Nutzergeste verweigert der Browser, der Knopf und `F` nutzen denselben
    Aufruf. Beim Beenden wird `document.exitFullscreen()` aufgerufen.
- Headless-Chrome-Check 0.9.39 (Fonts, Verlauf, Szenen-Gruppen):
  - Die Einstellungen zeigen `data-font="geist"`, Body **Geist Variable** und
    Überschriften **Martian Mono Variable**; die Schriftauswahl bietet Geist +
    Martian Mono, Martian Mono, JetBrains Mono und Systemschrift.
  - Der Verlauf steht auf 250 (Regler 20–1000) und ist zurückgesetzt auf 250;
    der Wert wird in `yuga:settings` gespeichert.
  - Eine neue Szene startet mit aktivem **Alle sofort** (`aria-pressed=true`).
    „Sequenz erzeugen“ erzeugt zwei Schritte; der Zusammenfassen-Knopf macht
    daraus einen Schritt mit zwei Elementen. Im Presenter erscheinen nach
    einem Klick beide Notizen gleichzeitig (`0/1` → `1/1`).
  - `flutter analyze`, `flutter test` und `flutter build web --release` laufen
    für Maha, Rama, Stage, Surya und Yuga durch (Stage baut auch ohne
    `--no-tree-shake-icons`). Kalki startet mit
    `QT_QPA_PLATFORM=offscreen python gui.py`.
- Headless-Chrome-Check 0.9.38 (Canvas-Szenen):
  - **Aus Ansicht** legt bei 1440 × 1000 genau eine Szene mit Verhältnis
    1,7778 an (1152 × 648 Welt-Pixel); die Sidebar zeigt sie als „Szene 1“.
  - Der Präsentieren-Knopf öffnet `.scene-present`; die Bühne hat 16:9 und
    den eingestellten Hintergrund. Esc schließt den Modus.
  - „Sequenz erzeugen“ erzeugt einen Schritt: vor dem ersten Klick ist kein
    `.scene-note` im DOM, nach einem Klick genau eines; die Anzeige wechselt
    von `0/1` auf `1/1`.
  - Zwei Szenen lassen sich in der Sidebar mit den Pfeilen umsortieren; die
    Szenenrahmen bleiben 16:9 und zeigen ihre Nummern.
- Headless-Chrome-Check 0.9.37 (Auswahl-Overlay, Pipette-Alpha):
  - Das Auswahl-Overlay hat bei 339 % Zoom weiterhin die Bühnengröße
    (934 × 854 px) und nicht die Bildgröße (400 × 400); die Ameisen und
    Griffe sitzen exakt auf der Bildkante und bleiben scharf.
  - Ein halbtransparentes rotes Bild (50 % Alpha) ergibt mit der Pipette
    `#ff00007f`; das Farbfeld übernimmt den Alpha-Wert, statt ihn zu verwerfen.
- Headless-Chrome-Check 0.9.36 (Sprache, Schrift, Slider über Max):
  - Umschalten auf English setzt `lang="en"` am Desk und im
    Einstellungs-Iframe; „Einstellungen“ wird zu „Settings“, die Taskleiste
    zeigt Files/Calendar/Databases/Mail/Settings/New file, die Tab-Titel
    wechseln zu Files und Settings.
  - Dateien zeigt danach All, Import, „Search files …“ und „No files yet.“
  - Schrift „JetBrains Mono“ setzt `data-font="mono"`; Body und
    Einstellungs-Iframe rendern mit JetBrains Mono, die Vorschau ebenfalls.
  - Theme, Sprache, Schrift und UI-Größe bleiben nach einem Reload erhalten.
  - Im Pics-Radierer lässt sich der Zahlenwert 300 eingeben, obwohl der
    Regler bei 150 beginnt: `number.max` ist leer, der Regler-max wächst auf
    300 und der Wert bleibt 300.
- Headless-Chrome-Check 0.9.35 (Radierer-Alpha):
  - Der Deckkraft-Regler des Radierers hat `min=0`, `max=255` und zeigt den
    Alpha-Wert statt Prozent.
  - Auf einem roten 200×200-Bild ergibt ein Radierstrich mit Wert 128 über
    viele überlappende Mausbewegungen `[255, 0, 0, 127]`, nicht 0.
  - Ein zweiter Strich über dieselbe Stelle halbiert das Alpha erneut auf
    `[255, 0, 0, 63]`; mit 0 bleibt das Bild unverändert.
  - Die Deckung wird als Strichmaske erst beim Pointer-Up einmal mit der
    Deckkraft auf das Bild angewendet.
- Headless-Chrome-Check 0.9.34 (Radierer-Deckkraft):
  - Auf einem roten 200×200-Bild ergibt ein Radierstrich mit Deckkraft 50 %
    über viele überlappende Mausbewegungen `[255, 0, 0, 127]`, nicht 0.
  - Ein zweiter Strich über dieselbe Stelle halbiert das Alpha erneut auf
    `[255, 0, 0, 63]`.
  - Die Deckung wird als Strichmaske erst beim Pointer-Up einmal mit der
    Deckkraft auf das Bild angewendet.
- Headless-Chrome-Check 0.9.33 (Einstellungen, Theme, Größe, Shortcuts):
  - Taskleiste enthält „Einstellungen“ zwischen Terminal und „Neue Datei“;
    ein Klick öffnet den Einstellungen-Tab und die Leiste bleibt sichtbar.
  - Klick auf **Hell** setzt `html[data-theme=light]` im Desk und im
    Einstellungs-Iframe; Body-Hintergrund wechselt auf `rgb(247, 245, 241)`.
  - UI-Größe 125 % setzt `--ui` im Desk auf `1.25`, im Iframe bleibt sie bei
    `1`; die Anzeige zeigt 125 %.
  - Umbelegen der Befehlspalette auf `Strg+Shift+P` speichert
    `Mod+Shift+P` in `yuga:settings`; das neue Kürzel öffnet die Palette,
    ein Reload behält Theme, Größe und Kürzel.
- Headless-Chrome-Check 0.9.32 (Terminal-Layout):
  - Auf `/terminal` und im Desk-Tab Terminal existiert weder `.dock` noch
    `.dock-peek`; die Taskleiste ist vollständig weg.
  - Die Befehlszeile (`.term-input-row`) liegt im Terminal-Dokument vor dem
    Ausgabebereich (`.term-body`).
- Headless-Chrome-Check 0.9.31 (Files-Chips, Terminal):
  - Files hat keinen `fit-hero`/„Files · Dateien“-Kopf mehr; die Chips-Zeile
    ist der oberste Inhalt.
  - Chips mit Plus: Alle (öffnet Typauswahl), Text, Canvas, Math, Stage, Pics,
    Vector; Files und Yuga ohne Plus. **Importieren** liegt in derselben
    `.files-chips`-Zeile.
  - Plus am Pics-Chip legt eine Pics-Datei an und navigiert zum Editor.
  - Die Taskleiste enthält „Terminal“; ein Klick öffnet einen Tab mit der
    Terminal-Seite.
  - `help` und `ls` im Terminal geben die Befehlsliste bzw. die Workspace-
    Dateien mit Nummer, App und Datum aus.
- Headless-Chrome-Check 0.9.30 (Deckkraft, Pipette):
  - Werkzeug-Slider: Pinsel `["Stärke"]`, Formen `["Stärke"]`, Text
    `["Schriftgröße"]`, Verlauf `[]`, Füllen `["Toleranz"]`, Radierer
    `["Radierer", "Deckkraft"]` – nur der Radierer hat eine Deckkraft.
  - Radierer mit Deckkraft 50 auf rotem Bild ergibt `[255, 0, 0, 128]`, löscht
    also halbtransparent statt voll.
  - Pinsel, Formen, Text und Verlauf malen mit dem Alpha der Farbe; der
    Verlauf nutzt beide Farben direkt.
  - Pipette nutzt wieder das alte Lucide-Icon in Werkzeugleiste und Farbzeile.
- Headless-Chrome-Check 0.9.27 (Zoom):
  - Ein 8 × 8-Pixelbild lässt sich per Zoomknopf bis **6400 %** vergrößern
    (30 Klicks), die Leinwand ist dann 512 × 512 CSS-Pixel groß.
- Headless-Chrome-Check 0.9.16:
  - Pics, Pipette (K): Rechtsklick auf `#ff8020` setzt nur das
    Hintergrundfeld (`rgb(255, 128, 32)`), das Vordergrundfeld bleibt schwarz;
    ein folgender Linksklick auf `#2040ff` setzt den Vordergrund und lässt den
    Hintergrund unverändert.
- Headless-Chrome-Geometriecheck (1200 × 800, `/desk`): `#root`, `.desk`,
  `.desk-window` und der Iframe füllen 1200 × 800 ohne Scrollbalken;
  eingebettete Seite 1053 × 667 CSS bei dPR 1,14 (= volle Fläche).
  Command-Palette-Scrim deckt 1200 × 800 ab. Zuvor endete der Inhalt bei
  1053 px Breite und ließ 147 px schwarz.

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
- Safari/Firefox, echte Touch-/Pen-Hardware, Barrierefreiheits-Audit. Die
  Stift-Druckdynamik ist implementiert und mit simulierten Pen-Pointer-Events
  geprüft, aber noch nicht auf einem echten Tablet.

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
- **Kollaboration/Cloud** ist nur teilweise umgesetzt: Konten (E-Mail und
  Passwort) und Cloud-Sync des Workspace über Cloudflare D1 sind vorhanden
  (nur auf der Cloudflare-Bereitstellung, in den Einstellungen einschaltbar),
  aber es gibt keine Live-Zusammenarbeit und keine Passwort-Wiederherstellung.
  Der statische Build ist weiterhin Cloudflare-/Self-host-ready.
- **Schriften** außerhalb der gebündelten (Geist, Martian Mono, Space
  Grotesk, JetBrains Mono) kommen über Google Fonts; offline greift der
  Fallback. Instrument Serif
  wurde vollständig entfernt (auch aus den Stage-Standardtexten und Exporten);
  Serif-Texte nutzen Newsreader.
- **Mobile**: Inspector ist standardmäßig geschlossen und per Button
  erreichbar; Touch-Pinch-Zoom gibt es in Canvas, Form, Karte, Graph und Pics,
  die übrigen Gesten sind für Maus/Trackpad optimiert (Stage, Math-Plot und
  Notiz-Widget ohne Pinch).
- **Undo im Textmodus** läuft über ProseMirror, Undo im Canvas über die eigene
  Snapshot-Historie; ein gemeinsamer appweiter Verlauf existiert nicht.
- **Stage**: keine Übergänge/Animationen, keine Master-Layouts oder
  wiederverwendbaren Komponenten, kein Presenter-Fenster mit Timer und
  Notizen, keine Rotation, kein Bild-Zuschnitt, kein SVG/PNG je Folie und
  keine interaktive Navigation im HTML-Export (statische Folien bzw. Druck).
  Sprechernotizen sind nur im Editor sichtbar.
- **Canvas-Szenen** sind Rahmen über demselben Canvas, keine getrennten
  Folien-Dokumente: Elemente werden zwischen Szenen geteilt statt pro Szene
  gespeichert. Es gibt noch keinen Szenen-Export, keine Notizen pro Szene,
  keine freien Übergangszeiten und nur einen 16:9-Griff unten rechts; die
  Fahrt ist ein fester Kamera-Übergang, keine Keyframe-Timeline.
- **Stage mobil** zeigt die Folien als horizontale Leiste; Touch-Pinch und
  Pinch-Zoom fehlen, wie in Canvas. Der Inspector wird dort als Overlay
  eingeblendet.
- **Pics** speichert das Arbeitsbild als PNG-Data-URL im Workspace; jede
  Änderung schreibt das komplette Bild neu, sehr große Bilder treiben damit
  die IndexedDB-Größe und die Undo-Snapshots (max. 24) hoch. Es gibt keine
  Ebenen, Masken, Zuschneidegriffe, weichen Pinsel (Stiftdruck verdünnt nur
  den Strich), Farbverlaufs-Editor oder nachträgliche Textbearbeitung – Text
  wird beim
  Setzen gerastert. Die Auswahl-Zwischenablage ist intern, nicht die
  System-Zwischenablage. WebP- und SVG-Export fehlen. Aus Kalkis README sind
  bewusst offen: Pics-eigene Werkzeug-Shortcuts und eine separate
  Konfigurationsdatei (die globalen Kürzel liegen in den Einstellungen und im
  Browser-Speicher) sowie die Ideen-Liste (Ebenen, Verlauf-Editor,
  Pixelraster, HSL-Slider). Hell/Dunkel und die UI-Größe sind inzwischen
  global einstellbar.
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

**Cloudflare Workers (statische Assets):** Build-Command `npm run build`,
Deploy-Command `npx wrangler deploy` (oder `npm run deploy`). `wrangler.jsonc`
liegt bei: Name `yuga`, `assets.directory ./dist`, `not_found_handling
single-page-application` (SPA-Fallback für direkte Routen wie `/text/:id`) und
`run_worker_first` für `/api` und `/api/*`. Keine `_redirects`-Datei anlegen:
Cloudflare lehnt die Regel `/* /index.html 200` beim Deploy als Endlosschleife
ab (Fehler 100324); der SPA-Fallback kommt aus `not_found_handling`.
Alternativ als statische Dateien hinter nginx/Caddy mit SPA-Fallback
ausliefern.

**Security-Header:** `public/_headers` wird mit nach `dist/` kopiert und von
Cloudflare Workers für statische Assets ausgewertet. Sie setzt
`X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN` (eigene iframes),
`Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`,
`Cross-Origin-Opener-Policy` und eine `Content-Security-Policy`. `script-src`
enthält weiterhin `'unsafe-inline'` und `'unsafe-eval'`, weil der Code-Runner
Nutzer-JS, HTML und Pyodide in sandboxed iframes ausführt (srcdoc erbt die
Policy) und Pyodide per `new Function` lädt. `connect-src` listet alle
externen APIs der Widgets (WebLLM-Modelle auf huggingface.co, Pyodide-CDN,
Wetter, Geocoding, Transit, Routing, Overpass, Yahoo-Fallback).
`Cache-Control` steht nie in `/*`, weil Cloudflare Werte sich überschneidender
Regeln mit Komma zusammenfügt; HTML nutzt das Standard-Revalidieren.
Worker-Antworten unter `/api/*` erhalten die `_headers`-Regeln nicht und
setzen ihre Header selbst.

**API-Proxy:** `worker/index.js` leitet `/api/*` an den Rust-Server weiter.
Dafür im Worker unter **Settings → Variables and Secrets** die Variable
`API_ORIGIN` auf die öffentliche HTTPS-Adresse von `server-rs` setzen (oder
`npx wrangler secret put API_ORIGIN`). Ohne `API_ORIGIN` antwortet der Proxy
mit 503 und die Mail-App zeigt „nicht verbunden“. Der Proxy hat keinen
eigenen Login und gehört deshalb hinter Cloudflare Access.

**Cloudflare Access:** im Worker unter **Settings → Domains & Routes** für
`workers.dev` und für Preview-URLs **Enable Cloudflare Access** anklicken
(erstellt eine wiederverwendbare Policy; E-Mail-Adressen unter **Manage
Cloudflare Access** pflegen). Alternativ den ganzen Worker über **Zero Trust →
Access controls → Applications** als Self-hosted-App schützen (Domain oder
Worker als Ziel), eine Allow-Policy mit den erlaubten E-Mails setzen und
One-time PIN (E-Mail-Code) als Login-Methode aktivieren. Eine eigene Domain
muss als Zone im Cloudflare-Konto liegen. Details: Cloudflare-Doku „Headers“,
„Redirects“, „Single Page Application“, „Cloudflare Access for Workers“ und
„Publish a self-hosted application“.

**Node-Version:** Cloudflare Workers Builds braucht für `npx wrangler deploy`
Node.js ab 22.19.0. `.nvmrc` pinnt `24.22.1`. Im Dashboard unter
**Settings → Variables and Secrets** keine ältere `NODE_VERSION` setzen.

**Cloud-Sync (D1):** Optional und für den D1-Free-Tarif ausgelegt: höchstens
10 Datenbanken mit je höchstens 500 MB (5 GB gesamt). Einmalig lokal
`npx wrangler login` und `npm run d1:setup` ausführen; das Skript legt die
Datenbanken `yuga-cloud-0` … `yuga-cloud-9` an und schreibt die Bindings
`DB_0` … `DB_9` mit ihren IDs in `wrangler.jsonc`. Danach committen und
neu bereitstellen. Die Tabellen legt der Worker beim ersten Zugriff selbst an
(`worker/schema.sql` liegt zur Referenz bei). Endpunkte: `GET /api/cloud/status`,
`GET /api/cloud/records`, `GET|PUT|DELETE /api/cloud/records/<key>`; alle
Cloud-Endpunkte laufen ohne Anmeldung und Konten; die früheren
`/api/auth/*`-Routen sind entfernt. Der
Worker verteilt Datensätze per Hash auf die Datenbanken und weicht auf die
nächste aus, wenn eine voll ist (Antwort 507, wenn alle voll sind). Werte
liegen in Blöcken von höchstens 250.000 Zeichen (unter dem D1-Limit von 2 MB
pro Zeile); ein einzelner Datensatz darf höchstens 32 MB groß sein.
Löschungen bleiben als Tombstones erhalten, damit andere Geräte sie
übernehmen. Der Sync läuft automatisch ohne Schalter: bei App-Start, nach
lokalen Änderungen, bei erneuter Verbindung und alle 30 Sekunden; er
synchronisiert Dateien (auch Papierkorb), Ordner und Workspace-Einstellungen
(`pref/<key>`) mit Last-Write-Wins. Ohne die Bindings
antworten die Endpunkte mit 503 und die Einstellungen zeigen einen Hinweis.
Hinweis: Jede D1-Abfrage zählt im Free-Tarif (Tageslimits), und der Sync
braucht die Cloudflare-Bereitstellung; in der lokalen Entwicklung mit dem
Rust-Server gibt es diese Endpunkte nicht.

Per CLI: `npm run build`, dann `npx wrangler deploy`.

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
4. **Files/Cloud**: D1-Cloud-Sync ist umgesetzt (10 Datenbanken, 500 MB je
   Datenbank); offen sind R2 für große Dateien und eine Konflikt-Ansicht.
5. **Canvas-Feinschliff**: Lasso, Objekt-Radierer, Verbinden per Drag,
   Touch-Pinch, Export mit echten Fonts, Auto-Layout für Notizen.
6. **Fenster & Yuga vertiefen**: Sitzungswiederherstellung, Snap an
   Bildschirmkanten, Touch-Tab-Drag, echte Datenbank-Objekte,
   Kalender-Wiederholungen und optionaler Mail-Versand über einen Provider.
7. **Qualität**: Tastatur-Fokusführung, ARIA für Toolbar/Canvas, Tests für
   Store-Historie, Geometrie und Math-Engine, Cross-Browser-Checks.
8. **Pics vertiefen**: Ebenen und Masken, nachträgliche Textbearbeitung,
   WebP/SVG-Export und Anbindung an die System-Zwischenablage.
9. **Text-Feinschliff**: harte Seitenumbrüche am Cursor, Spalten, freie
   Kopf-/Fußzeilen und Seitenvorlagen.

---

Gebaut aus den Fragmenten in `Inspo/` (Stage-Paletten und Chrome-Sprache,
Yuga-Themes, Math-Aufbau, Vector/Flutter-Struktur) — ohne Flutter zu übernehmen.
