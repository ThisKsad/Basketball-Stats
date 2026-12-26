(() => {
  const TEAM_ID = 162886, US = 'Weidener TV';
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const app = document.getElementById('app'), foot = document.getElementById('foot');
  let D = null, lastW = 0;

  // Helfer
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const de = (x, d = 1) => (x == null || !isFinite(x) ? '–' : x.toFixed(d).replace('.', ','));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + ' %' : '–');
  const signed = x => (x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x).toFixed(1).replace('.', ','));
  const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
  const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const nm = s => esc(s).replace(/\//g, '/<wbr>');   // lange Vereinsnamen dürfen nach dem Schrägstrich umbrechen
  const pad = n => String(n).padStart(2, '0');
  const day = iso => { const [y, m, d] = iso.split('-').map(Number); return `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${pad(d)}.${pad(m)}.`; };
  const today = () => { const n = new Date(); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; };
  const rec = gs => ({ n: gs.length, s: gs.filter(g => g.own > g.opp).length, l: gs.filter(g => g.own < g.opp).length,
    ppg: gs.length ? sum(gs, g => g.own) / gs.length : null, oppg: gs.length ? sum(gs, g => g.opp) / gs.length : null });
  const tag = (own, opp) => `<span class="tag ${own > opp ? 'w' : ''}">${own > opp ? 'S' : own < opp ? 'N' : 'U'}</span>`;
  const resCell = g => (g.played ? `${tag(g.own, g.opp)} <span class="res ${g.own > g.opp ? 'w' : 'l'}">${g.own}:${g.opp}</span>` : '<span class="dim">–</span>');
  const kpi = (l, v, s, hot) => `<div class="kpi${hot ? ' hot' : ''}"><div class="l">${esc(l)}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  const chartWidth = () => Math.max(260, Math.min(app.clientWidth, 1100) - 32 - 26);   // Rand der Seite 2 × 16, Rahmen und Innenabstand des Diagramms 26

  // Daten laden und aufbereiten
  async function load() {
    const get = n => ((window.DATEN && window.DATEN[n]) || fetch(`data/${n}.json`, { cache: 'no-cache' })).then(r => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.json(); });
    const [box, plan, tab] = await Promise.all([get('boxscores'), get('spielplan'), get('tabelle')]);
    const rows = box.zeilen || [];
    const games = (plan.spiele || []).filter(s => !s.abgesagt).map(s => {
      const home = s.heimId === TEAM_ID, m = /^(\d+)\s*:\s*(\d+)$/.exec(s.ergebnis || '');
      return { ...s, home, gegner: home ? s.gast : s.heim, own: m ? +(home ? m[1] : m[2]) : null, opp: m ? +(home ? m[2] : m[1]) : null };
    });
    for (const d of new Set(rows.map(r => r.datum))) {   // Bogen ohne passendes Datum im Spielplan (z. B. verlegt)
      if (!games.some(g => g.datum === d)) { const r = rows.find(x => x.datum === d); games.push({ datum: d, zeit: '', home: r.ort === 'Heim', gegner: r.gegner, own: r.wtv, opp: r.geg }); }
    }
    for (const g of games) {
      g.box = rows.filter(r => r.datum === g.datum).sort((a, b) => b.pkt - a.pkt || a.nr - b.nr);
      if (g.own == null && g.box.length) { g.own = g.box[0].wtv; g.opp = g.box[0].geg; }   // Ergebnis aus dem Bogen, falls der Spielplan es noch nicht hat
      g.played = g.own != null;
      g.st = g.box[0]?.spieltag ?? g.spieltag;
    }
    games.sort((a, b) => (a.datum + (a.zeit || '')).localeCompare(b.datum + (b.zeit || '')));
    const sheetDates = new Set(rows.map(r => r.datum));
    const players = [...new Set(rows.map(r => r.spieler))].map(name => {
      const mine = rows.filter(r => r.spieler === name).sort((a, b) => a.datum.localeCompare(b.datum));
      const dates = new Set(mine.map(r => r.datum));
      const mit = mine.map(r => ({ own: r.wtv, opp: r.geg }));
      const ohne = games.filter(g => g.played && sheetDates.has(g.datum) && !dates.has(g.datum));
      return { name, slug: slug(name), nr: mine[mine.length - 1].nr, rows: mine, sp: mine.length, pkt: sum(mine, r => r.pkt),
        zweier: sum(mine, r => r.zweier), dreier: sum(mine, r => r.dreier), ftm: sum(mine, r => r.ftm), fta: sum(mine, r => r.fta),
        fouls: sum(mine, r => r.fouls), best: mine.reduce((a, b) => (b.pkt > a.pkt ? b : a)), mit: rec(mit), ohne: rec(ohne), teamPkt: sum(mit, g => g.own) };
    }).map(p => ({ ...p, ppg: p.pkt / p.sp })).sort((a, b) => b.ppg - a.ppg || b.pkt - a.pkt || a.name.localeCompare(b.name, 'de'));
    D = { rows, games, players, plan, tab, sheetDates };
  }

  // Diagramm: Balken je Spiel (a = eigene Werte, b = optional Gegner)
  function bars({ items, label, avg = null, pair = false }) {
    const w = chartWidth(), h = 230, m = { t: 22, r: 4, b: 26, l: 30 };
    const max = Math.max(10, ...items.map(i => Math.max(i.a ?? 0, i.b ?? 0)));
    const step = max <= 10 ? 5 : max <= 40 ? 10 : max <= 100 ? 20 : 25, top = Math.ceil(max / step) * step;
    const iw = w - m.l - m.r, ih = h - m.t - m.b, band = iw / Math.max(1, items.length);
    const bw = Math.min(pair ? band * 0.36 : band * 0.6, 34), y = v => m.t + ih - (v / top) * ih;
    const both = band >= 44, vals = band >= 22, short = band < 34, every = short ? Math.ceil(20 / band) : 1;   // bei vielen Spielen Werte und Beschriftung ausdünnen
    let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">`;
    for (let t = 0; t <= top; t += step) s += `<line class="grid" x1="${m.l}" x2="${w - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
    items.forEach((it, i) => {
      const cx = m.l + band * i + band / 2;
      if (it.a == null) { if (vals) s += `<text class="val" x="${cx}" y="${y(0) - 6}" text-anchor="middle">–</text>`; }
      else if (pair) {
        s += `<rect class="bar" x="${cx - bw - 1}" y="${y(it.a)}" width="${bw}" height="${y(0) - y(it.a)}" rx="3"><title>${esc(it.title)}</title></rect>`;
        s += `<rect class="bar opp" x="${cx + 1}" y="${y(it.b)}" width="${bw}" height="${y(0) - y(it.b)}" rx="3"><title>${esc(it.title)}</title></rect>`;
        if (vals) s += `<text class="val" x="${cx - bw / 2 - 1}" y="${y(it.a) - 5}" text-anchor="middle">${it.a}</text>`;
        if (both) s += `<text x="${cx + bw / 2 + 1}" y="${y(it.b) - 5}" text-anchor="middle">${it.b}</text>`;
      } else {
        s += `<rect class="bar" x="${cx - bw / 2}" y="${y(it.a)}" width="${bw}" height="${Math.max(0, y(0) - y(it.a))}" rx="3"><title>${esc(it.title)}</title></rect>`;
        if (vals) s += `<text class="val" x="${cx}" y="${y(it.a) - 5}" text-anchor="middle">${it.a}</text>`;
      }
      if (i % every === 0) s += `<text x="${cx}" y="${h - 8}" text-anchor="middle">${esc(short ? String(it.x).replace('ST ', '') : it.x)}</text>`;
    });
    if (avg != null) s += `<line class="avg" x1="${m.l}" x2="${w - m.r}" y1="${y(avg)}" y2="${y(avg)}"/>`;
    return s + '</svg>';
  }

  function board(g, label) {
    const h = g.home ? US : g.gegner, a = g.home ? g.gegner : US;
    const big = g.played ? `${g.home ? g.own : g.opp}:${g.home ? g.opp : g.own}` : g.zeit || '–';
    const inner = `<p class="label">${esc(label)}</p>
      <div><div class="when">${day(g.datum)}</div><div class="big">${esc(big)}</div></div>
      <div class="teams"><div class="team${g.home ? ' us' : ''}"><small>Heim</small>${esc(h)}</div><div class="team${g.home ? '' : ' us'}"><small>Gast</small>${esc(a)}</div></div>`;
    return g.played ? `<a class="board" href="#/spiel/${g.datum}">${inner}</a>` : `<div class="board">${inner}</div>`;
  }

  // Seite: Team
  function teamPage() {
    const { games, players, tab, plan, rows } = D, played = games.filter(g => g.played), t = today();
    const next = games.find(g => !g.played && g.datum >= t), last = played[played.length - 1];
    const me = (tab.tabelle || []).find(r => r.teamId === TEAM_ID), r = rec(played), withSheet = played.filter(g => g.box.length);
    const ftm = sum(rows, x => x.ftm), fta = sum(rows, x => x.fta), dreier = sum(rows, x => x.dreier);
    document.title = 'Weidener TV · Statistik';
    app.innerHTML = `
      <section class="band"><div class="wrap">
        <p class="eyebrow">${esc(plan.liga || 'Bezirksliga')}${plan.saison ? ' · Saison ' + esc(plan.saison) : ''}</p>
        <h1 class="h1">Herren 1</h1>
        <div class="band-grid">
          ${next ? board(next, 'Nächstes Spiel') : last ? board(last, 'Letztes Spiel') : ''}
          <div class="stand"><div class="big">${me ? `Platz <span>${me.rang}</span>` : 'Tabelle'}</div>
            <p>${me ? `${me.s} ${me.s === 1 ? 'Sieg' : 'Siege'}, ${me.n} ${me.n === 1 ? 'Niederlage' : 'Niederlagen'} · ${me.punkte} Punkte` : 'noch kein Stand'}</p></div>
        </div>
      </div></section>
      <div class="wrap">
        <section class="sec" id="teamwerte">
          <div class="sec-head"><h2 class="h2">Teamwerte</h2><p class="hint">nach ${r.n} ${r.n === 1 ? 'Spiel' : 'Spielen'}</p></div>
          <div class="kpis">
            ${kpi('Punkte pro Spiel', de(r.ppg), `Gegner im Schnitt ${de(r.oppg)}`, true)}
            ${kpi('Differenz pro Spiel', signed(r.ppg - r.oppg), `${r.s} S · ${r.l} N`)}
            ${kpi('Freiwurfquote', pct(ftm, fta), `${ftm} von ${fta} getroffen`)}
            ${kpi('Dreier pro Spiel', de(withSheet.length ? dreier / withSheet.length : null), `${dreier} insgesamt`)}
          </div>
        </section>
        <section class="sec" id="verlauf">
          <div class="sec-head"><h2 class="h2">Punkte je Spiel</h2></div>
          <div class="chart" data-chart="team">
            <div class="legend"><span><i style="background:var(--orange)"></i>${US}</span><span><i style="background:var(--line)"></i>Gegner</span></div>
            ${bars({ pair: true, label: 'Punkte von Weidener TV und Gegner je Spiel', items: played.map(g => ({ x: g.st ? 'ST ' + g.st : day(g.datum), a: g.own, b: g.opp, title: `${day(g.datum)} gegen ${g.gegner}: ${g.own}:${g.opp}` })) })}
          </div>
        </section>
        <section class="sec" id="spielplan">
          <div class="sec-head"><h2 class="h2">Spielplan</h2><p class="hint">Tippe auf ein gespieltes Spiel für den Boxscore</p></div>
          <div class="scroll"><table>
            <thead><tr><th class="n hide-s">ST</th><th>Datum</th><th class="hide-s">Zeit</th><th>Gegner</th><th class="hide-s">Ort</th><th>Ergebnis</th><th class="hide-s">Topscorer</th></tr></thead>
            <tbody>${games.map(g => `<tr${g.played ? ` data-href="#/spiel/${g.datum}" tabindex="0"` : ''}${g === next ? ' class="next"' : ''}>
              <td class="n hide-s">${g.spieltag ?? ''}</td><td>${day(g.datum)}</td><td class="hide-s">${esc(g.zeit)}</td>
              <td class="t">${nm(g.gegner)}<span class="only-s">${g.home ? 'Heim' : 'Auswärts'}${g.zeit && !g.played ? ' · ' + esc(g.zeit) : ''}${g.box.length ? ` · ${esc(g.box[0].spieler)} (${g.box[0].pkt})` : ''}</span></td>
              <td class="dim hide-s">${g.home ? 'Heim' : 'Auswärts'}</td>
              <td>${resCell(g)}</td><td class="hide-s">${g.box.length ? `${esc(g.box[0].spieler)} <span class="dim">(${g.box[0].pkt})</span>` : ''}</td></tr>`).join('')}</tbody>
          </table></div>
        </section>
        <div class="cols">
          <section class="sec" id="tabelle">
            <div class="sec-head"><h2 class="h2">Tabelle</h2></div>
            <div class="scroll"><table>
              <thead><tr><th class="n">Pl.</th><th>Team</th><th class="n">Sp.</th><th class="n">S</th><th class="n">N</th><th class="n">Diff.</th><th class="n">Pkt.</th></tr></thead>
              <tbody>${(tab.tabelle || []).map(x => `<tr${x.teamId === TEAM_ID ? ' class="me"' : ''}><td class="n">${x.rang}</td><td class="t">${nm(x.team)}</td><td class="n">${x.spiele}</td><td class="n">${x.s}</td><td class="n">${x.n}</td><td class="n">${x.diff > 0 ? '+' : ''}${x.diff}</td><td class="n">${x.punkte}</td></tr>`).join('')}</tbody>
            </table></div>
          </section>
          <section class="sec" id="topscorer">
            <div class="sec-head"><h2 class="h2">Topscorer</h2><a class="link hint" href="#/spieler">Alle Spieler →</a></div>
            <div class="players one">${players.slice(0, 6).map(pcard).join('')}</div>
          </section>
        </div>
      </div>`;
  }

  const pcard = p => `<a class="pcard" href="#/spieler/${p.slug}"><span class="nr">${esc(p.nr)}</span><span><span class="nm">${esc(p.name)}</span><br><span class="sub">${p.sp} ${p.sp === 1 ? 'Spiel' : 'Spiele'} · ${p.pkt} Pkt.</span></span><span class="ppg">${de(p.ppg)}<small>Pkt./Spiel</small></span></a>`;

  // Seite: alle Spieler
  function playersPage() {
    const { players, plan } = D;
    document.title = 'Spieler · Weidener TV';
    app.innerHTML = `
      <section class="band"><div class="wrap"><p class="eyebrow">${US}${plan.saison ? ' · Saison ' + esc(plan.saison) : ''}</p><h1 class="h1">Spieler</h1></div></section>
      <div class="wrap">
        <section class="sec"><div class="players">${players.map(pcard).join('')}</div></section>
        <section class="sec" id="vergleich">
          <div class="sec-head"><h2 class="h2">Alle Werte</h2><p class="hint">Sortiert nach Punkten pro Spiel</p></div>
          <div class="scroll"><table class="sticky1">
            <thead><tr><th>Spieler</th><th class="n">Nr.</th><th class="n">Sp.</th><th class="n">Pkt.</th><th class="n">Ø Pkt.</th><th class="n">2er</th><th class="n">3er</th><th class="n">FW</th><th class="n">FW %</th><th class="n">Ø Fouls</th><th class="n">Bilanz</th></tr></thead>
            <tbody>${players.map(p => `<tr data-href="#/spieler/${p.slug}" tabindex="0"><td><a class="link" href="#/spieler/${p.slug}">${esc(p.name)}</a></td><td class="n">${esc(p.nr)}</td><td class="n">${p.sp}</td><td class="n">${p.pkt}</td><td class="n">${de(p.ppg)}</td><td class="n">${p.zweier}</td><td class="n">${p.dreier}</td><td class="n">${p.ftm}/${p.fta}</td><td class="n">${pct(p.ftm, p.fta)}</td><td class="n">${de(p.fouls / p.sp)}</td><td class="n">${p.mit.s}:${p.mit.l}</td></tr>`).join('')}</tbody>
          </table></div>
        </section>
      </div>`;
  }

  // Seite: ein Spieler
  function playerPage(s) {
    const p = D.players.find(x => x.slug === s);
    if (!p) return notFound('Diesen Spieler gibt es nicht.', '#/spieler', 'Alle Spieler');
    const sheetGames = D.games.filter(g => g.played && D.sheetDates.has(g.datum));
    const byDate = new Map(p.rows.map(r => [r.datum, r]));
    const share = p.teamPkt ? Math.round((p.pkt / p.teamPkt) * 100) : null;
    const cmp = (title, x, note) => `<div class="card"><h3>${title}</h3>${x.n ? `<dl class="rows">
        <div><dt>Spiele</dt><dd>${x.n}</dd></div>
        <div><dt>Bilanz</dt><dd>${x.s} S · ${x.l} N</dd></div>
        <div><dt>Siegquote</dt><dd>${pct(x.s, x.n)}</dd></div>
        <div><dt>Team-Punkte pro Spiel</dt><dd>${de(x.ppg)}</dd></div>
        <div><dt>Gegner-Punkte pro Spiel</dt><dd>${de(x.oppg)}</dd></div>
        <div><dt>Differenz pro Spiel</dt><dd>${signed(x.ppg - x.oppg)}</dd></div></dl>` : `<p class="hint">${note}</p>`}</div>`;
    document.title = `${p.name} · Weidener TV`;
    app.innerHTML = `
      <section class="band"><div class="wrap">
        <a class="back" href="#/spieler">← Alle Spieler</a>
        <p class="eyebrow">Nr. ${esc(p.nr)} · ${US}</p>
        <h1 class="h1">${esc(p.name)}</h1>
        <p class="eyebrow" style="margin-top:6px">${p.sp} von ${sheetGames.length} Spielen mit Spielbericht</p>
      </div></section>
      <div class="wrap">
        <section class="sec" id="werte">
          <div class="sec-head"><h2 class="h2">Seine Werte</h2></div>
          <div class="kpis">
            ${kpi('Punkte pro Spiel', de(p.ppg), `${p.pkt} Punkte insgesamt`, true)}
            ${kpi('Bestwert', String(p.best.pkt), `gegen ${esc(p.best.gegner)}`)}
            ${kpi('Freiwürfe', `${p.ftm}/${p.fta}`, pct(p.ftm, p.fta) + ' getroffen')}
            ${kpi('Dreier', String(p.dreier), `${p.zweier} Zweier`)}
            ${kpi('Fouls pro Spiel', de(p.fouls / p.sp), `${p.fouls} insgesamt`)}
            ${kpi('Anteil an Teampunkten', share == null ? '–' : share + ' %', 'in seinen Spielen')}
          </div>
        </section>
        <section class="sec" id="team-mit-ihm">
          <div class="sec-head"><h2 class="h2">Das Team in seinen Spielen</h2></div>
          <div class="split">${cmp('Wenn er spielt', p.mit, '')}${cmp('Ohne ihn', p.ohne, 'Er hat jedes Spiel mit Spielbericht gespielt.')}</div>
        </section>
        <section class="sec" id="verlauf">
          <div class="sec-head"><h2 class="h2">Punkte je Spiel</h2><p class="hint">Gestrichelt: sein Schnitt, – = nicht gespielt</p></div>
          <div class="chart" data-chart="player">${bars({ avg: p.ppg, label: `Punkte von ${p.name} je Spiel, im Schnitt ${de(p.ppg)}`,
            items: sheetGames.map(g => { const r = byDate.get(g.datum); return { x: g.st ? 'ST ' + g.st : day(g.datum), a: r ? r.pkt : null, title: `${day(g.datum)} gegen ${g.gegner}: ${r ? r.pkt + ' Punkte' : 'nicht gespielt'}` }; }) })}</div>
        </section>
        <section class="sec" id="spiele">
          <div class="sec-head"><h2 class="h2">Spiel für Spiel</h2></div>
          <div class="scroll"><table>
            <thead><tr><th class="n hide-s">ST</th><th class="hide-s">Datum</th><th>Gegner</th><th class="hide-s">Ergebnis</th><th class="n">Pkt.</th><th class="n hide-s">2er</th><th class="n">3er</th><th class="n">FW</th><th class="n">Fouls</th></tr></thead>
            <tbody>${[...p.rows].reverse().map(r => `<tr data-href="#/spiel/${r.datum}" tabindex="0"><td class="n hide-s">${r.spieltag}</td><td class="hide-s">${day(r.datum)}</td><td class="t">${nm(r.gegner)}<span class="only-s">${day(r.datum)} · ${r.wtv > r.geg ? 'S' : 'N'} ${r.wtv}:${r.geg}</span></td><td class="hide-s">${tag(r.wtv, r.geg)} <span class="res ${r.wtv > r.geg ? 'w' : 'l'}">${r.wtv}:${r.geg}</span></td><td class="n"><b>${r.pkt}</b></td><td class="n hide-s">${r.zweier}</td><td class="n">${r.dreier}</td><td class="n">${r.ftm}/${r.fta}</td><td class="n">${r.fouls}</td></tr>`).join('')}</tbody>
          </table></div>
        </section>
      </div>`;
  }

  // Seite: ein Spiel
  function gamePage(datum) {
    const g = D.games.find(x => x.datum === datum);
    if (!g) return notFound('Dieses Spiel gibt es nicht.', '#/', 'Zum Team');
    const b = g.box, t = k => sum(b, r => r[k]);
    document.title = `${US} gegen ${g.gegner}`;
    app.innerHTML = `
      <section class="band"><div class="wrap">
        <a class="back" href="#/">← Team</a>
        <p class="eyebrow">${g.spieltag ? 'Spieltag ' + g.spieltag + ' · ' : ''}${g.home ? 'Heimspiel' : 'Auswärtsspiel'}${g.played ? ' · ' + (g.own > g.opp ? 'Sieg' : g.own < g.opp ? 'Niederlage' : 'Unentschieden') : ''}</p>
        <h1 class="h1">gegen ${esc(g.gegner)}</h1>
        <div class="band-grid">${board(g, g.played ? 'Endstand' : 'Anpfiff')}</div>
      </div></section>
      <div class="wrap"><section class="sec" id="boxscore">
        <div class="sec-head"><h2 class="h2">Boxscore</h2><p class="hint">aus dem Spielberichtsbogen</p></div>
        ${b.length ? `<div class="scroll"><table>
          <thead><tr><th class="n">Nr.</th><th>Spieler</th><th class="n">Pkt.</th><th class="n hide-s">2er</th><th class="n">3er</th><th class="n">FW</th><th class="n">Fouls</th></tr></thead>
          <tbody>${b.map(r => `<tr data-href="#/spieler/${slug(r.spieler)}" tabindex="0"><td class="n">${esc(r.nr)}</td><td><a class="link" href="#/spieler/${slug(r.spieler)}">${esc(r.spieler)}</a></td><td class="n"><b>${r.pkt}</b></td><td class="n hide-s">${r.zweier}</td><td class="n">${r.dreier}</td><td class="n">${r.ftm}/${r.fta}</td><td class="n">${r.fouls}</td></tr>`).join('')}
            <tr><td></td><td><b>Team</b></td><td class="n"><b>${t('pkt')}</b></td><td class="n hide-s">${t('zweier')}</td><td class="n">${t('dreier')}</td><td class="n">${t('ftm')}/${t('fta')}</td><td class="n">${t('fouls')}</td></tr></tbody>
        </table></div>` : `<p class="empty">${g.played ? 'Für dieses Spiel liegt noch kein Spielbericht vor.' : 'Das Spiel ist noch nicht gespielt.'}</p>`}
      </section></div>`;
  }

  function notFound(msg, href, txt) {
    app.innerHTML = `<div class="wrap"><p class="empty">${esc(msg)} <a class="link" href="${href}">${esc(txt)}</a></p></div>`;
  }

  function route() {
    if (!D) return;
    const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
    const tab = a === 'spieler' ? 'spieler' : 'team';
    document.querySelectorAll('.tabs a').forEach(x => (x.dataset.tab === tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    if (a === 'spieler' && b) playerPage(decodeURIComponent(b));
    else if (a === 'spieler') playersPage();
    else if (a === 'spiel' && b) gamePage(b);
    else teamPage();
    lastW = app.clientWidth;
    const target = !b && ['spielplan', 'tabelle', 'teamwerte'].includes(a) ? document.getElementById(a) : null;
    if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
  }

  // Tabellenzeilen als Links
  app.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.href; });
  app.addEventListener('keydown', e => { const tr = e.target.closest('tr[data-href]'); if (tr && e.key === 'Enter') location.hash = tr.dataset.href; });
  window.addEventListener('hashchange', route);
  let timer;
  window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (Math.abs(app.clientWidth - lastW) > 40) { const y = scrollY; route(); scrollTo(0, y); } }, 200); });

  load().then(() => {
    const st = s => { if (!s) return '–'; const d = new Date(s); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    foot.innerHTML = `<p>Spielplan und Tabelle: basketball-bund.net, Stand ${st(D.plan.stand)}. Spielerwerte: gezählt aus den DSS-Spielberichtsbögen (laufendes Ergebnis und Fouls), die Summen stimmen mit den Endständen überein.</p>
      <p>Spielminuten, Rebounds und Assists stehen nicht auf dem Bogen und fehlen deshalb.</p>`;
    route();
  }).catch(err => { app.innerHTML = `<div class="wrap"><p class="empty">Die Daten konnten nicht geladen werden (${esc(err.message)}).</p></div>`; });
})();
