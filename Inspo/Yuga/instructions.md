# Yuga
#### Intention
Ein untereinander verbundener Objektmanager für Kontakte, Termine, Tasks, Notizen mit einer Wörterbuch/Adressbuchfunktion, die auf alles erweitert werden kann (z.B. Tags)
#### Verwendungszwecke
z.B. Patientenmanagement einer Arztpraxis (Adressbuch, Kontakt verbunden mit Terminen, Tasks, Protokollen also Notizen, Diagnose -> Wörterbuch aller möglichen Diagnosen, im Protokoll mit verschiedenen Diagnosen verbunden oder einfach Tags (-> Tag-Wörterbuch))
#### Plattform
Flutter (Web, Windows, Linux, iPadOS, Android, Rest egal)

### Funktionen
- [ ] Tasks (eigenes Menü, rote Farbe, Google Icon (Material Symbols): Task Alt)
    - [ ] optional: mit Datum verbinden
    - [ ] optional: Priorität -> farbig markiert, keine Namen der Prioritäten (Priorität ist ein Wörterbuch, die jeweiligen Prioritäten Einträge darin, die Einträge sind mit den Tasks dieser Priorität verbunden)
    - [ ] optional: mit Kontakt/Wörterbucheintrag verbinden
    - [ ] optional: mit Notiz verbinden
    - [ ] optional: mit anderem Task verbinden / Untertask erstellen
    - [ ] Kanban-Board-Ansicht nach Prioritäten
    - [ ] Sortieren A-Z ASC DESC Zuletzt bearbeitet/hinzugefügt/geöffnet etc.
- [ ] Kalender (eigenes Menü, blaue Farbe, Google Icon: Calendar Today)
    - [ ] Termine
        - [ ] Zeit festlegen (oder ganztägig)
        - [ ] Farben
        - [ ] optional: Benachrichtigungen (NICHT standardmäßig voreingestellt)
        - [ ] optional: Wiederholungen
            - [ ] täglich von bis
            - [ ] wöchentlich von bis
            - [ ] monatlich von bis
            - [ ] jährlich
            - [ ] Python script (irgendeine Kalender Library)
        - [ ] optional: Notiz verbinden
        - [ ] optional: Unterdatum erstellen / mit anderem Datum verbinden
    - [ ] Ansichten
         - [ ] Tag (Pfeile für gestern/morgen, Standard im Hochformat auf Smartphones)
         - [ ] 3-Tage (Pfeile um es ein Tag zu verschieben)
         - [ ] Woche (Pfeile um es um eine ganze Woche zu verschieben, Standard im Querformat auf Smartphones)
         - [ ] Monat (+ Monat und Jahr auswählen, Standard auf allen anderen Plattformen)
     - [ ] mehrere Kalender
 - [ ] Notizen (eigenes Menü, gelbe Farbe, Google Icon: Note Stack) 
    - [ ] Liste mit Notizen
    - [ ] Sortieren A-Z ASC DESC Zuletzt bearbeitet/hinzugefügt/geöffnet etc.
    - [ ] Yuga-unabhängige .md Datei in Notizenmenü importieren/bearbeiten (Cloudpfad erlauben!) (WICHTIG: Bleibt Yuga-unabhängig)
    - [ ] Zeichnen (zwischen Zeichnen und Text wählen, Zeichnen kann auch einfach eine excalidraw-Einbindung sein, Speichern muss aber möglich sein, z.B. wie in der Obsidian excalidraw-Erweiterung)
        - [ ] Stiftstärke
        - [ ] Radierer
    - [ ] Text (Markdown)
        - [ ] Anzeige Modus / Code Modus (beide bearbeitbar)
        - [ ] Buttons für typische Aktionen (Bold, Italic, Strikethrough, Checklist, Tab in, Tab out)
    - [ ] optional: mit Termin/Task/Wörterbucheintrag/Kontakt/ anderer Notiz verbinden oder Unternotiz hinzufügen (quasi Ordnerstruktur durch Unternotizen)
- [ ] Wörterbuch/Adressbuch (grüne Farbe, Google Icon: Book 5)
    - [ ] Liste mit Einträgen und ggf. Profilbildern
    - [ ] Elemente für Einträge festlegen (Name ist Pflicht, optional z.B. Telefonnummer, Adresse, E-Mail)
    - [ ] Einträge einzeln anschauen & bearbeiten
    - [ ] Namen Sortieren A-Z ASC DESC Zuletzt hinzugefügt/geöffnet/bearbeitet etc.
    - [ ] optional: mit Notiz/Termin/Task oder anderem Wörterbucheintrag/Kontakt verbinden oder Wörterbuch/Adressbuch 
    - [ ] mehrere Wörterbücher/Adressbücher
    - [ ] als Datenbank oder einfach als CSV exportieren
- [ ] Menüübergreifende Suche
    - [ ] aktualisiert Suche automatisch (kein ewiges Enter drücken)
    - [ ] sucht nicht sehr streng (Leerzeichen egal, Wörterreihenfolgen-unabhängig & Caps egal, z.B. findet man "idiopathische Lumbalskoliose" mit der Suche "Skoliose lumbal idiopatisch")
    - [ ] markiert Suchbegriff in der Suche
    - [ ] Sortieren A-Z ASC DESC Zuletzt hinzugefügt/geöffnet/bearbeitet etc.
    - [ ] zeigt an, zu welchem Menü es gehört
- [ ] Papierkorb
    - [ ] Sortieren A-Z ASC DESC Zuletzt gelöscht etc.
    - [ ] zeigt an, zu welchem Menü es gehört hat
    - [ ] wiederherstellen (am ursprünglichen Ort)

### Allgemein
- [ ] Cloud-Funktionalität hat Priorität!
- [ ] Code soll auf Englisch geschrieben sein (auch die Kommentare)
- [ ] Importiere Yuga-Datei bzw. erstelle sie neu (automatisch bei einem Pfad), erlaube Cloudpfad (Yuga-Datei = .json? - wenn das auch .md enthalten kann (oder halt nur dessen Text, ist eigentlich auch ok), eigenes Dateiformat eher vermeiden)
- [ ] Speichert die Informationen automatisch in der Datei
- [ ] Verbindungen mit Yuga-Objekten (also Termin, Task, Notiz, Wörterbucheintrag, Kontakt) werden (wie z.B. Tags in anderen Apps) (oben) rechts angezeigt, in der Farbe des Menüs, aus dem das Objekt stammt
- [ ] Wenn ein Yuga-Objekt mit einem Wörterbucheintrag/Kontakt verbunden ist, wird es so angezeigt: "Wörterbuch/Eintrag", ebenso allgemein bei Unterobjekten


### Design
- ähnlicher Stil wie Obsidian (kleine, hellere Ränder, clean, übersichtlich)
- Menü/Titel-Schriftart: Space Grotesk (eher dick)
- Normaler Text: Inter
- Schriftgröße für Gerät angemessen/üblich
- Darkmode (2a2a2a hell (Menü) & 232323 dunkel (Rest))
- Hauptfarben: (0094ff, ffd800, 00b512, ff3030 (je nach Menü, aber immer eher dezent & ggf. verdunkelt für bessere Lesbarkeit))
- Wechsel zwischen Menüs unten (Reihenfolge (Symbole wie gesagt): Wörterbuch | Kalender | Tasks | Notizen | Suche)
- Obere Leiste: Sortieren/Anzeigemodus, Uhrzeit & Datum, Yuga-Datei oder Notiz importieren, Papierkorb
- Über unterer Menüleiste: Neu-Button

### Erweiterungsideen
- [ ] Mail
- [ ] Messenger-Dienst
- [ ] Cloud (Nicht nur Notiz sondern alle Dateien bzw. Dateipfade)
- [ ] Zeitzonen bei Kalender
- [ ] Gleichzeitige Zusammenarbeit (wie Google Docs)
- [ ] Extras: Taschenrechner, Timer, etc.
- [ ] Passwortgeschütztes & kryptifiziertes Wörterbuch ~ Passwortmanager
