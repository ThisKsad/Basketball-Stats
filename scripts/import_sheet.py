#!/usr/bin/env python3
"""Liest DSS-Spielberichtsbögen (INGAME-PDF "Acta 5vs5") und trägt die Spielerwerte
des Weidener TV in data/boxscores.json ein.

Punkte, Zweier, Dreier und Freiwürfe werden aus dem laufenden Ergebnis gezählt,
Fouls aus den Foulkästchen. Ein Bogen wird nur übernommen, wenn die Punkte der
Spieler genau den Teamscore ergeben. Spiele, deren Datum schon drin ist, werden
übersprungen.

Aufruf:  python3 -I scripts/import_sheet.py BOGEN.pdf [BOGEN2.pdf ...] [--docs ORDNER]
--docs schreibt zusätzlich je neuer Zeile eine JSON-Datei (Dateiname = Zeilen-ID),
zum Eintragen in das Claude-Dashboard.
"""
import json
import os
import re
import sys

import pdfplumber

TEAM = "Weidener TV"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "boxscores.json")
QW, M_Q2, CELL, FOUL0, FOULW = 66.8, 357.0, 13.3, 158.5, 17.0


def rows_of(ws, tol=2.5):
    out = []
    for w in sorted(ws, key=lambda w: (w["top"] + w["bottom"]) / 2):
        c = (w["top"] + w["bottom"]) / 2
        if out and abs(out[-1][0] - c) <= tol:
            out[-1][1].append(w)
        else:
            out.append([c, [w]])
    return out


def players(ws, top, bottom):
    out = []
    for c, row in rows_of([w for w in ws if top < w["top"] < bottom and w["x0"] < 250]):
        main = [w for w in row if w["size"] > 6]
        if not any(re.fullmatch(r"\(\d{3}\)", w["text"]) for w in main):
            continue
        name = " ".join(w["text"] for w in sorted(main, key=lambda w: w["x0"]) if 28 < w["x0"] < 115).replace("(CAP)", "").strip()
        nr = next((w["text"] for w in main if 115 < w["x0"] < 131), None)
        played = any(w["text"] == "X" and 131 < w["x0"] < 150 for w in main)
        boxes = {round(((w["x0"] + w["x1"]) / 2 - FOUL0) / FOULW) for w in main if 150 <= w["x0"] < 238}
        out.append({"nr": nr, "name": name, "played": played, "fouls": len(boxes)})
    return out


def running(ws, top, bottom):
    ev = {"A": [], "B": []}
    for c, row in rows_of([w for w in ws if top < w["top"] < bottom and w["x0"] > 255 and w["size"] < 7.5]):
        for q in range(5):
            mc, cells = M_Q2 + (q - 1) * QW, {}
            for w in row:
                xc = (w["x0"] + w["x1"]) / 2
                k = round((xc - mc) / CELL) + 2
                if 0 <= k <= 4 and abs(xc - (mc + (k - 2) * CELL)) < 6.5:
                    t = w["text"].strip("()[]{}|")
                    if t:
                        cells[k] = t
            if 1 in cells:
                ev["A"].append((q, c, cells.get(0), cells[1]))
            if 4 in cells:
                ev["B"].append((q, c, cells.get(3), cells[4]))
    return ev


def stats(events):
    per, last, prev = {}, None, 0
    for q, c, nr, val in sorted(events, key=lambda e: (e[0], e[1])):
        if nr and re.fullmatch(r"\d{1,2}", nr):
            last = nr
        if last is None:
            raise ValueError("Korb ohne Spielernummer")
        p = per.setdefault(last, {"pkt": 0, "zweier": 0, "dreier": 0, "ftm": 0, "fta": 0})
        if val in ("-", "–"):
            p["fta"] += 1
            continue
        s = int(val)
        d = s - prev
        if d == 1:
            p["ftm"] += 1
            p["fta"] += 1
        elif d == 2:
            p["zweier"] += 1
        elif d == 3:
            p["dreier"] += 1
        else:
            raise ValueError(f"Sprung um {d} auf {s} durch #{last}")
        p["pkt"] += d
        prev = s
    return per, prev


def parse(pdf):
    ws = pdfplumber.open(pdf).pages[0].extract_words(extra_attrs=["size"])
    line = " ".join(w["text"] for w in sorted([w for w in ws if w["top"] < 50], key=lambda w: w["x0"]))
    m = re.match(r"Team A\s+(.*?)\s+Team B\s+(.*)$", line)
    teams = {"A": m.group(1).strip(), "B": m.group(2).strip()}
    dd, mm, yy = next(w["text"] for w in ws if re.fullmatch(r"\d{2}/\d{2}/\d{4}", w["text"])).split("/")
    mt = re.search(r"Spiel-Nr\.\s+(\d+)", " ".join(w["text"] for w in sorted([w for w in ws if 55 < w["top"] < 80], key=lambda w: (round(w["top"]), w["x0"]))))
    mmb = sorted(w["top"] for w in ws if w["text"] == "MMB")
    tr = sorted(w["top"] for w in ws if w["text"] == "Trainer/in" and w["x0"] < 15)
    bottom = next(w["top"] for w in sorted([w for w in ws if w["text"] == "Viertel" and w["x0"] > 255], key=lambda w: w["top"]) if w["top"] > 300)
    ev = running(ws, 128, bottom - 5)
    side = "A" if teams["A"] == TEAM else "B" if teams["B"] == TEAM else None
    if not side:
        raise ValueError(f"{TEAM} steht nicht auf diesem Bogen: {teams}")
    other = "B" if side == "A" else "A"
    plist = players(ws, mmb[0], tr[0]) if side == "A" else players(ws, mmb[1], tr[1])
    per, total = stats(ev[side])
    _, opp_total = stats(ev[other])
    rows = []
    for p in plist:
        if not p["played"]:
            continue
        last, ini = [s.strip() for s in p["name"].split(",", 1)]
        s = per.get(p["nr"], {"pkt": 0, "zweier": 0, "dreier": 0, "ftm": 0, "fta": 0})
        rows.append({"spielNr": int(mt.group(1)) if mt else None, "datum": f"{yy}-{mm}-{dd}", "gegner": teams[other],
                     "ort": "Heim" if side == "A" else "Auswärts", "wtv": total, "geg": opp_total, "nr": p["nr"],
                     "spieler": ini + ". " + last, **s, "fouls": p["fouls"]})
    summe = sum(r["pkt"] for r in rows)
    unknown = sorted(set(per) - {p["nr"] for p in plist})
    return {"datum": f"{yy}-{mm}-{dd}", "gegner": teams[other], "ergebnis": f"{total}:{opp_total}",
            "ok": summe == total and not unknown, "summe_spieler": summe, "unbekannte_nummern": unknown, "rows": rows}


def main(argv):
    docs = None
    if "--docs" in argv:
        i = argv.index("--docs")
        docs = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    with open(DATA, encoding="utf-8") as f:
        data = json.load(f)
    have = {r["datum"] for r in data["zeilen"]}
    st = max((r["spieltag"] for r in data["zeilen"]), default=0)
    games = sorted((parse(p) for p in argv), key=lambda g: g["datum"])
    report = []
    for g in games:
        info = {k: g[k] for k in ("datum", "gegner", "ergebnis", "ok", "summe_spieler", "unbekannte_nummern")}
        if g["datum"] in have:
            info["status"] = "schon drin"
        elif not g["ok"]:
            info["status"] = "nicht übernommen: Summen passen nicht"
        else:
            st += 1
            new = [{"id": "st%02d-%s" % (st, r["nr"]), "spieltag": st, **r} for r in g["rows"]]
            data["zeilen"].extend(new)
            have.add(g["datum"])
            info.update(status="neu", spieltag=st, docs=[r["id"] for r in new])
            if docs:
                os.makedirs(docs, exist_ok=True)
                for r in new:
                    with open(os.path.join(docs, r["id"] + ".json"), "w", encoding="utf-8") as f:
                        json.dump({k: v for k, v in r.items() if k != "id"}, f, ensure_ascii=False)
        report.append(info)
    data["zeilen"].sort(key=lambda r: (r["spieltag"], -r["pkt"], r["nr"]))
    with open(DATA, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:])
