#!/usr/bin/env python3
"""Holt Spielplan und Tabelle des Weidener TV von basketball-bund.net.

Nutzt die öffentlichen REST-Daten der Seite (ohne Login) und schreibt
data/spielplan.json und data/tabelle.json. Eine Datei wird nur neu
geschrieben, wenn sich ihr Inhalt geändert hat. Läuft per GitHub Action.
"""
import datetime
import json
import os
import re
import urllib.request

TEAM = 162886  # teamPermanentId des Weidener TV (Herren 1)
BASE = "https://www.basketball-bund.net/rest/"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def get(path):
    req = urllib.request.Request(BASE + path, headers={"Accept": "application/json", "User-Agent": "Weidener-TV-Stats (GitHub Actions)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        j = json.load(r)
    if str(j.get("status")) != "0" or not j.get("data"):
        raise SystemExit(f"Unerwartete Antwort für {path}: {str(j)[:200]}")
    return j["data"]


def write(name, content):
    path = os.path.join(ROOT, "data", name)
    try:
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        old = None
    if old is not None and {k: v for k, v in old.items() if k != "stand"} == {k: v for k, v in content.items() if k != "stand"}:
        print(f"{name}: unverändert")
        return
    with open(path, "w", encoding="utf-8") as f:
        json.dump(content, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"{name}: aktualisiert")


def main():
    stand = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
    m = get(f"team/id/{TEAM}/matches")
    matches = m.get("matches") or []
    liga = next((x.get("ligaData") for x in matches if x.get("ligaData")), {}) or {}
    spiele = []
    for x in matches:
        h, g = x.get("homeTeam") or {}, x.get("guestTeam") or {}
        spiele.append({
            "matchId": x.get("matchId"), "spieltag": x.get("matchDay"),
            "datum": x.get("kickoffDate"), "zeit": (x.get("kickoffTime") or "")[:5],
            "heim": h.get("teamname"), "heimId": h.get("teamPermanentId"),
            "gast": g.get("teamname"), "gastId": g.get("teamPermanentId"),
            "ergebnis": x.get("result"), "bestaetigt": bool(x.get("ergebnisbestaetigt")),
            "abgesagt": bool(x.get("abgesagt")), "verzicht": bool(x.get("verzicht")),
        })
    spiele.sort(key=lambda s: ((s["datum"] or ""), (s["zeit"] or "")))
    # Lieber nichts schreiben als einen kaputten Spielplan: die Seite braucht Datum (JJJJ-MM-TT) und beide Teams
    kaputt = [s for s in spiele if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(s["datum"])) or not s["heim"] or not s["gast"]]
    if len(spiele) < 10 or kaputt:
        raise SystemExit(f"Spielplan sieht unvollständig aus ({len(spiele)} Spiele, {len(kaputt)} ohne Datum/Teams), nichts geschrieben")
    write("spielplan.json", {"stand": stand, "teamId": TEAM, "team": (m.get("team") or {}).get("teamName"),
                             "ligaId": liga.get("ligaId"), "liga": liga.get("liganame"), "saison": liga.get("seasonName"), "spiele": spiele})
    if liga.get("ligaId"):
        t = get(f"competition/table/id/{liga['ligaId']}")
        rows = []
        for e in ((t.get("tabelle") or {}).get("entries") or []):
            tm = e.get("team") or {}
            rows.append({"rang": e.get("rang"), "team": tm.get("teamname"), "teamId": tm.get("teamPermanentId"),
                         "spiele": e.get("anzspiele"), "s": e.get("s"), "n": e.get("n"), "punkte": e.get("anzGewinnpunkte"),
                         "koerbe": e.get("koerbe"), "gegenkoerbe": e.get("gegenKoerbe"), "diff": e.get("korbdiff")})
        if len(rows) < 4 or any(r["rang"] is None or not r["team"] for r in rows):
            raise SystemExit(f"Tabelle sieht unvollständig aus ({len(rows)} Zeilen), nicht geschrieben")
        write("tabelle.json", {"stand": stand, "ligaId": liga.get("ligaId"), "liga": liga.get("liganame"), "tabelle": rows})


if __name__ == "__main__":
    main()
