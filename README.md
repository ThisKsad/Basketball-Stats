# Weidener TV · Herren 1 · Statistik

Kleine Web-App mit den Statistiken der Herren 1 des Weidener TV in der Bezirksliga 01 Herren (Aachen).

**Seite:** https://thisksad.github.io/Basketball-Stats/

## Was drin ist

- **Team:** nächstes Spiel, Tabellenplatz, Teamwerte, Punkte je Spiel, kompletter Spielplan, Tabelle, Topscorer
- **Spieler:** alle Spieler mit Punkten, Zweiern, Dreiern, Freiwürfen, Fouls und Bilanz
- **Spielerseite:** seine Werte, wie das Team spielt, wenn er dabei ist und wenn nicht (Siegquote, Punkte, Differenz), Punkte je Spiel, Spiel für Spiel
- **Spielseite:** Boxscore eines Spiels (Klick auf ein gespieltes Spiel)

## Woher die Daten kommen

| Datei | Inhalt | Quelle | Aktualisierung |
|---|---|---|---|
| `data/spielplan.json` | Spielplan und Ergebnisse | basketball-bund.net (öffentliche Daten) | GitHub Action alle 3 Stunden |
| `data/tabelle.json` | Tabelle der Liga | basketball-bund.net | GitHub Action alle 3 Stunden |
| `data/boxscores.json` | Spielerwerte je Spiel | DSS-Spielberichtsbögen (PDF per Mail) | Claude, ein paar Stunden nach jedem Spiel |

Die Spielerwerte werden aus dem laufenden Ergebnis und den Foul-Kästchen des Spielberichtsbogens gezählt. Ein Bogen wird nur übernommen, wenn die Summe der Spielerpunkte genau dem Endstand entspricht. Spielminuten, Rebounds und Assists stehen nicht auf dem Bogen.

## Von Hand

```sh
# Spielplan und Tabelle neu holen
python3 scripts/update_dbb.py

# einen oder mehrere Spielberichtsbögen einlesen (schon vorhandene Spiele werden übersprungen)
pip install pdfplumber
python3 -I scripts/import_sheet.py Report-....pdf

# lokal ansehen
python3 -m http.server 8000   # dann http://localhost:8000
```

Jeder Push auf `main` veröffentlicht die Seite neu. Bei Pages-Quelle „Deploy from a branch“ macht das GitHub selbst, bei „GitHub Actions“ der Workflow „Daten holen und Seite veröffentlichen“.

## Geplante Claude-Aufgaben

- **Nach jedem Spiel** (3,5 Stunden nach Anpfiff): neuen Spielberichtsbogen aus Gmail einlesen und in `data/boxscores.json` eintragen. Anweisung: `scripts/aufgabe_spielbericht.txt`.
- **Mittwochs um 23:54**: prüft, ob Spiele verlegt wurden oder neu dazukamen. Nur dann werden die Aufgaben „nach jedem Spiel“ auf den neuen Termin geschoben oder neu angelegt. Spielplan und Tabelle selbst aktualisiert der Workflow alle 3 Stunden.

## Hinweis

Das Repo und die Seite sind öffentlich. Die Seite ist für Suchmaschinen gesperrt (`noindex`), wer den Link hat, kann sie aber sehen. Nur fürs Team gedacht, die Daten bitte nicht weiterverbreiten.
