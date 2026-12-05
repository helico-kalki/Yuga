### Beschreibung
Ein funktionsreiches, aber intuitives Matheprogramm mit Wissenschaftlichem Taschenrechner, Einheitsumrechner (auch Live-Währungen), Gleichnislöser mit Wertetabellen(, Tabellenkalkulation, ist aber nebensächlich) und Graphersteller (wie in GeoGebra) für schnelle Matherecherchen von Nutzern, die komplexere Systeme kennen oder sie erforschen wollen. Die Nutzer sollen aber nicht erschlagen werden, wenn sie das Programm das erste Mal öffnen, sondern sofort zurechtfinden.

### Framework
Flutter (alle Plattformen (Web, Win, Mac, Linux, iOS, Android))
gleiches Design (Farben, Schriftarten, Aufbau) wie Yuga (zu Finden im Yuga Ordner)
ganzer Code & alles andere auf Englisch
Dateien im Rama Ordner erstellen (nicht in Yuga)

Design Instructions
- ähnlicher Stil wie Obsidian (kleine, hellere Ränder, clean, übersichtlich)
- Menü/Titel-Schriftart: Space Grotesk (eher dick)
- Normaler Text: Inter
- Schriftgröße für Gerät angemessen/üblich
- Darkmode (2a2a2a hell (Menü) & 232323 dunkel (Rest))
- Hauptfarben: (0094ff, ffd800, 00b512, ff3030 (je nach Menü, aber immer eher dezent & ggf. verdunkelt für bessere Lesbarkeit))
- Wechsel zwischen Menüs unten (Reihenfolge (Symbole: Material Symbols (klassische Flutter Icons)): Calculator | Equation | Graph | Converter | Table )
- Obere Leiste: Uhrzeit & Datum (horizontal), Verlauf,
- Über unterer Menüleiste: Neu-Button

### Funktionen
- [ ] Taschenrechner
    - [ ] Klassische Operatoren & Bedienfeld (Kopieren, Clearen, Einfügen)
    - [ ] Ans
    - [ ] Pi, e
    - [ ] Potenz, Wurzel, Logarithmus, ln, Fakultät
    - [ ] Sin, Cos, Tan (& ^-1) (& Degree/Radians)
    - [ ] Klammern
    - [ ] Brüche
    - [ ] Format des Ausgabewerts (Mathe/Dezimal), %
    - [ ] Menü mit weiteren Operatoren
- [ ] Einheitsumrechner
    - [ ] Input 1, Input 2 Tauschen, Clearen, Kopieren, Einfügen
    - [ ] Längen, Flächen, Volumen, Gewicht, Temperatur, Währung (mit Livedaten)
    - [ ] Runden-Checkbox auf x-Nachkommastellen (freiwillig)
- [ ] Gleichnislöser
    - [ ] Eingabe der Funktionen (~Taschenrechnereingabe, auch Brüche erlauben)
    - [ ] Auflistung aller Variablen und deren Werte bzw. ihren Gleichungen
    - [ ] Wertetabelle (Bereich, Zahlenabstand) (optional, hinter Button "versteckt")
- [ ] Graph
    - [ ] Eingabe der Funktionen (~Taschenrechnereingabe, auch Brüche erlauben)
    - [ ] Mehrere Funktionen, Farben festlegen (automatisch eine andere)
    - [ ] Zoom mit Strg+Scroll/Pan
- [ ] Tabellenkalkulation
    - [ ] Reihen/Spalten hinzufügen (Standardmäßig je 5)
    - [ ] So viele englische Excel-Funktionen wie möglich (=SUM(), =COUNTIF(), etc.)
    - [ ] Ziehen zum Zeilenabhängigen Kopieren
- [ ] Einstellungen
    - [ ] decimal point / comma
    - [ ] Standardoutput im Taschenrechner (Mathe/Dezimal Degree/Radians)
    - [ ] Standardeinheit im Einheitsumrechner
    - [ ] ggf. Standardnachkommastellen fürs Runden im Taschenrechner & Einheitenumrechner (freiwillig)
