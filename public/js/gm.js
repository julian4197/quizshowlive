/* Spielleiter: PIN-Anmeldung, Steuerung der Show und eine Vorschau des Fernsehers. */
(function () {
  'use strict';
  const { esc, ic, connect, applyTheme, setHTML, fx, tvBox } = SQ;
  const app = document.getElementById('app');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  const L = { error: '', joinUrl: '' };
  let V = null, conn = null, rGm = null, rTv = null, errTimer = null;

  function login(msg) {
    app.innerHTML = `<form class="login" id="login"><h1>Spielleiter</h1><p class="muted" style="margin:0">Die PIN steht im Fenster, in dem der Server läuft.</p>
      <label for="pin" class="small">PIN</label><input id="pin" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required autofocus>
      <p class="err" role="alert">${esc(msg || '')}</p><button class="btn primary" type="submit">Anmelden</button></form>`;
    document.getElementById('login').addEventListener('submit', e => { e.preventDefault(); const p = document.getElementById('pin').value.trim(); if (p) start(p); });
  }
  function layout() {
    app.innerHTML = `<header class="top"><div class="brand">Showquiz</div><span class="spacer"></span>${SQ.ROOM ? `<span class="small muted" title="Diese Show läuft unabhängig von anderen Shows">Show-Code <b>${esc(SQ.ROOM)}</b></span>` : ''}<a href="${SQ.withRoom('/tv')}" target="_blank" rel="noopener">Fernseher öffnen</a><a href="${SQ.withRoom('/play?test=1')}" target="_blank" rel="noopener" id="testphone" title="Jeder Klick öffnet ein weiteres Test-Handy als eigenen Spieler">Test-Handy öffnen</a><button class="btn sm ghost" id="logout">Abmelden</button></header>
      <div class="v-gm"><div><h2 class="pane-h">Spielleiter</h2><div class="gm" id="r-gm"></div></div><div class="sticky"><h2 class="pane-h">Vorschau Fernseher</h2>${tvBox()}</div></div>`;
    // Probelauf allein: jeder Klick öffnet ein neues Test-Handy (/play?test=1, 2, 3 …), jedes ist ein eigener Spieler
    const tp = document.getElementById('testphone'); let tn = 1;
    tp.addEventListener('click', () => { setTimeout(() => { tn++; tp.href = SQ.withRoom('/play?test=' + tn); tp.textContent = `Test-Handy ${tn} öffnen`; }, 0); });
    rGm = document.getElementById('r-gm'); rTv = document.getElementById('r-tv'); SQ.resetTheme();
    fx.attach(document.getElementById('fx'));
    document.getElementById('logout').addEventListener('click', () => { store.del('sq-pin'); conn && conn.close(); conn = null; V = null; rGm = null; login(); });
  }
  function render() {
    if (!V || !rGm) return;
    applyTheme(V, { fx: true });
    setHTML(rGm, SQV.gmHTML(V, L));
    if (setHTML(rTv, SQV.tvHTML(V, { joinHost: L.joinUrl.replace(/^https?:\/\//, '') }))) SQ.fitTV(rTv);
    SQ.pixelate(rTv);
  }
  function showError(msg) { L.error = msg || ''; render(); clearTimeout(errTimer); if (msg) errTimer = setTimeout(() => { L.error = ''; render(); }, 4000); }

  function start(pin) {
    conn = connect({ role: 'gm', pin }, {
      auth(a) {
        if (!a.ok) { store.del('sq-pin'); conn.close(); conn = null; rGm = null; login(a.error); return; }
        store.set('sq-pin', pin); L.joinUrl = a.joinUrl || '';
        if (!rGm || !document.body.contains(rGm)) layout();
      },
      notice(n) { if (n && n.text) showError(n.text); },
      state(v) { const k = `${v.g}-${v.i}-${v.playStart}`; if (L.liveKey !== k) { L.liveKey = k; L.liveWin = []; } V = v; render();
        if (L.pick !== undefined && V.games[L.pick]) { const p = L.pick; delete L.pick; openEditor(p, true); } }
    });
  }

  const ARGS = {
    fix: a => { const [t, d] = a.split(':'); return /^\d$/.test(t) ? { t: Number(t), d: Number(d) } : { pid: t, d: Number(d) }; },
    award: a => a === '' ? null : /^\d$/.test(a) ? Number(a) : a.split(','),
    judge: a => a === '1',
    ceremony: a => Number(a),
    finale: a => { const [k, v] = a.split(':'); return { [k]: k === 'on' ? v === '1' : Number(v) }; },
    jump: a => Number(a),
    lineupRemove: a => Number(a),
    quickJudge: a => { const [pid, k, ok] = a.split(':'); return { pid, k: Number(k), ok: ok === '1' }; },
    lineupMove: a => { const [k, d] = a.split(':').map(Number); return { k, d }; },
    reset: a => ({ keepPlayers: a === 'keep' })
  };
  app.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled || !conn) return;
    const type = b.dataset.act; let arg = b.dataset.arg;
    if (type === 'reset' && !confirm(arg === 'keep' ? 'Show zurücksetzen? Punkte und Fortschritt gehen verloren, die Spieler bleiben.' : 'Neue Show? Alle Spieler müssen neu beitreten.')) return;
    if (type === 'kick' && !confirm('Diesen Spieler entfernen?')) return;
    if (type === 'kickOffline' && !confirm('Alle Spieler entfernen, die gerade nicht verbunden sind?')) return;
    // Spiel dazunehmen und gleich die Fragen aus dem Katalog aussuchen
    if (type === 'lineupPick') { const r = await conn.act('lineupAdd', arg); if (!r || r.error) { showError(r ? r.error : 'Keine Verbindung'); return; }
      if (V.games[r.k]) openEditor(r.k, true); else L.pick = r.k; return; }
    if (type === 'edit') { openEditor(Number(arg)); return; }
    if (type === 'finaleAsk') { const T = { trees: 'Wie viele Bäume sind es? Sie sind von 1 an durchnummeriert.', perPoint: 'Wie viele Sekunden Vorsprung bringt ein Punkt?', max: 'Wie viele Sekunden warten die Letzten höchstens?' };
      const v = prompt(T[arg], V.finale[arg]); if (v === null || !v.trim()) return; const r = await conn.act('finale', { [arg]: v }); if (r && r.error) showError(r.error); return; }
    if (type === 'huntPrint') { huntPrint(); return; }
    if (type === 'blockSet') { const k = Number(arg), cur = (V.games[k] || {}).block || '';
      const name = prompt(cur ? 'Name des Blocks (leer lassen nimmt den Block weg):' : 'Ab diesem Spiel beginnt ein neuer Block. Davor zeigt der Fernseher den Zwischenstand. Name des Blocks:', cur || 'Neuer Block');
      if (name === null) return; const r = await conn.act('lineupBlock', { k, name }); if (r && r.error) showError(r.error); return; }
    // Eigene Fragen-Sets
    if (type === 'mySetNew' || type === 'mySetRename') { const old = type === 'mySetRename' && (V.mysets || []).find(x => x.id === arg);
      const name = prompt(old ? 'Neuer Name für das Set:' : 'Wie soll das Set heißen? Gespeichert wird der ganze Ablauf mit allen Fragen.', old ? old.name : '');
      if (name === null || !name.trim()) return;
      const r = await conn.act(old ? 'mySetRename' : 'mySetSave', old ? { id: arg, name } : { name }); if (r && r.error) showError(r.error); return; }
    if (type === 'mySetUpdate') { const r = await conn.act('mySetSave', { id: arg }); if (r && r.error) showError(r.error); return; }
    if (type === 'mySetLoad') { const x = (V.mysets || []).find(y => y.id === arg);
      if (!V.length && !(V.myset && !V.myset.dirty) && !confirm(`Ablauf durch das Set „${x ? x.name : ''}“ ersetzen? Nicht gespeicherte Änderungen am Ablauf gehen verloren.`)) return;
      if (V.myset && V.myset.dirty && V.myset.id === arg && !confirm('Deine Änderungen seit dem letzten Speichern verwerfen und das Set neu laden?')) return; }
    if (type === 'mySetDelete') { const x = (V.mysets || []).find(y => y.id === arg); if (!confirm(`Das Set „${x ? x.name : ''}“ löschen? Das gilt für alle Shows.`)) return; }
    if (type === 'mySetExport') { const r = await conn.act('mySetGet', arg); if (!r || r.error) { showError(r ? r.error : 'Keine Verbindung'); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.set, null, 1)], { type: 'application/json' }));
      a.download = (r.set.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'fragen-set') + '.showquiz.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return; }
    if (type === 'mySetImport') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return;
        if (f.size > 400000) { showError('Die Datei ist zu groß'); return; }
        let d; try { d = JSON.parse(await f.text()); } catch { showError('Das ist keine Set-Datei'); return; }
        if (!d || d.format !== 'showquiz-set' || !Array.isArray(d.games)) { showError('Das ist keine Set-Datei'); return; }
        const r = await conn.act('mySetImport', { name: d.name, games: d.games }); if (r && r.error) showError(r.error); };
      inp.click(); return; }
    if (type === 'liveToggle') { const w = L.liveWin || (L.liveWin = []), k = w.indexOf(arg); if (k < 0) w.push(arg); else w.splice(k, 1); render(); return; }
    if (type === 'lineupDefault' && !confirm('Ablauf auf die Standard-Show zurücksetzen? Eigene Änderungen am Ablauf und an Fragen gehen verloren.')) return;
    if (type === 'lineupSet' && !V.length && !confirm('Ablauf für dieses Fragen-Set neu zusammenstellen? Deine eigenen Änderungen am Ablauf gehen verloren.')) return;
    if (type === 'lineupLength' && !V.length && !confirm('Ablauf neu für diese Länge zusammenstellen? Deine eigenen Änderungen am Ablauf gehen verloren.')) return;
    if (type === 'lineupRemove' && !confirm('Dieses Spiel aus dem Ablauf nehmen?')) return;
    if (type === 'liveEval' && V.mode === 'solo') arg = (L.liveWin || []).slice();
    else if (type === 'liveEval') arg = [0, 1].map(t => (document.getElementById('live-' + t) || {}).value || '');
    else if (ARGS[type]) arg = ARGS[type](arg ?? '');
    const r = await conn.act(type, arg);
    if (r && r.error) showError(r.error);
  });
  setInterval(() => { if (V && V.phase === 'play') render(); }, 100);
  // Auf- und Zuklappen merken, damit Bereiche wie „Spiel hinzufügen“ nach einer Aktion offen bleiben
  L.open = {};
  app.addEventListener('toggle', e => { const d = e.target; if (d.tagName === 'DETAILS' && d.dataset.k) L.open[d.dataset.k] = d.open; }, true);

  /* ---------- Baum-Jagd: Druckliste ----------
     Nummer groß für den Baum, Code klein für die Unterseite. Die Codes bleiben gleich, auch nach „Neue Show“. */
  function huntPrint() {
    const list = (V && V.huntList) || []; if (!list.length) return;
    const w = window.open('', '_blank'); if (!w) { showError('Bitte Pop-ups für diese Seite erlauben.'); return; }
    w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Baum-Jagd Druckliste</title><style>
      body{font:14px system-ui,sans-serif;margin:24px;color:#111} h1{font-size:20px;margin:0 0 4px} p{margin:0 0 16px;color:#555}
      .grid{display:grid;grid-template-columns:repeat(6,1fr);gap:8px} .c{border:1px solid #bbb;border-radius:8px;padding:8px;text-align:center;break-inside:avoid}
      .c b{display:block;font-size:28px} .c span{font-size:12px;color:#444} @media print{button{display:none}}
    </style></head><body><h1>Baum-Jagd: Nummern und Codes</h1><p>Nummer groß auf den Baum drucken, den Code klein unter den Fuß. Diese Liste nicht herumliegen lassen.</p>
    <button onclick="print()">Drucken</button><div class="grid" style="margin-top:12px">${list.map(([n, code]) => `<div class="c"><b>${n}</b><span>Code ${code}</span></div>`).join('')}</div></body></html>`);
    w.document.close();
  }

  /* ---------- Fragen-Editor ----------
     Eigenes Fenster außerhalb der Live-Ansicht, damit Server-Updates beim Tippen nichts überschreiben. */
  const MELODY_NAMES = { jingle: 'Jingle Bells', stille: 'Stille Nacht', morgen: 'Morgen kommt der Weihnachtsmann', tanne: 'O Tannenbaum', wish: 'We Wish You a Merry Christmas', deck: 'Deck the Halls' };
  const NO_FIELDS = { stop10: 'Stopp bei 10 braucht keine Fragen. Jede Runde ist ein neuer Versuch.', tap: 'Schnell-Tippen braucht keine Fragen. Jede Runde ist ein neues Rennen.', shake: 'Schütteln braucht keine Fragen. Jede Runde ist ein neuer Durchgang.', search: 'Tannenbaum suchen braucht keine Fragen. Jede Runde wird eine neue Zahl gesucht, die Bäume werden neu gemischt.', react: 'Der Plätzchen-Alarm braucht keine Fragen. Jede Runde kommt das Signal zu einem neuen, zufälligen Zeitpunkt.' };
  const ED = { k: -1, type: '', items: [] };
  const blank = {
    mc: () => ({ q: '', o: ['', '', '', ''], a: 0 }), music: () => ({ yt: '', start: 0, end: 20, o: ['', '', '', ''], a: 0 }), tf: () => ({ q: '', a: true }),
    buzz: () => ({ q: '', a: '' }), reveal: () => ({ img: '', a: '', mode: 'tiles' }), estimate: () => ({ q: '', a: '', unit: '' }), trend: () => ({ q: '', unit: '', x: '', y: '', show: '', src: '' }),
    sort: () => ({ q: '', list: ['', '', '', '', ''], years: ['', '', '', '', ''] }), live: () => ({ unit: 'Punkte', seconds: 60 }),
    hunt: () => ({ trees: 60, perPoint: 3, max: 60, perStar: 10 }), draw: () => ({ a: '', secs: 60 }), who: () => ({ q: '' }),
    act: () => ({ how: 'mime', a: '', hint: '', secs: 60 }), bet: () => ({ q: '', o: ['', '', '', ''], a: 0 }), bluff: () => ({ q: '', a: '', acc: '' }),
    quick: () => ({ secs: 20, qs: Array.from({ length: 5 }, () => ({ q: '', acc: '' })) })
  };
  const inp = (f, v, lbl, attrs = '') => `<label class="ef"><span>${lbl}</span><input data-f="${f}" value="${esc(v ?? '')}" ${attrs}></label>`;
  // maxlength wie die Grenzen im Server (cleanItem), damit nichts still abgeschnitten wird
  const area = (f, v, lbl, max = 200) => `<label class="ef"><span>${lbl}</span><textarea data-f="${f}" rows="2" maxlength="${max}">${esc(v ?? '')}</textarea></label>`;
  const sel = (f, v, lbl, list) => `<label class="ef"><span>${lbl}</span><select data-f="${f}">${list.map(([val, t]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const optBlock = (pre, x) => `<div class="eopts">${[0, 1, 2, 3].map(k => inp(`${pre}o.${k}`, (x.o || [])[k], 'Antwort ' + 'ABCD'[k], (k < 2 ? 'required' : 'placeholder="optional"') + ' maxlength="80"')).join('')}</div>`
    + sel(`${pre}a`, x.a, 'Richtig ist', [0, 1, 2, 3].map(k => [k, 'Antwort ' + 'ABCD'[k]]));
  // YouTube-Ausschnitt: Link, Start, Ende, nur Ton oder mit Bild
  const t2s = v => v === undefined || v === '' ? '' : typeof v === 'number' ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : v;
  const media = (x, hint) => `<div class="esub"><b class="small">YouTube</b>${inp('yt', x.yt ? 'https://youtu.be/' + x.yt : '', 'Link (' + hint + ')', 'placeholder="https://www.youtube.com/watch?v=…" inputmode="url"')}
      <div class="eopts">${inp('start', t2s(x.start), 'Start', 'placeholder="0:00" inputmode="numeric"')}${inp('end', t2s(x.end), 'Ende', 'placeholder="z. B. 0:20"')}${sel('video', x.video ? 'true' : '', 'Auf dem Fernseher', [['', 'Nur Ton'], ['true', 'Mit Bild']])}</div></div>`;
  function itemFields(type, x) {
    if (NO_FIELDS[type]) return '';
    if (type === 'mc') return area('q', x.q, 'Frage oder Filmzitat') + media(x, 'optional, z. B. Filmausschnitt oder Filmmusik') + optBlock('', x) + (x.img ? `<input type="hidden" data-f="img" value="${esc(x.img)}">` : '');
    if (type === 'music' && x.audio) return `<p class="small muted" style="margin:0">Fester Liedermix-Clip (${esc(x.audio.split('/').pop())}, ${esc(x.secs || '')} s). Hier lassen sich nur die Antworten ändern.</p><input type="hidden" data-f="audio" value="${esc(x.audio)}"><input type="hidden" data-f="secs" value="${esc(x.secs || '')}">` + optBlock('', x);
    if (type === 'music') return media(x, 'der Song, der gespielt wird') + sel('melody', x.yt ? '' : x.melody, 'Oder Spieluhr-Melodie (ohne YouTube)', [['', '– keine –'], ...(V.melodies || []).map(m => [m, MELODY_NAMES[m] || m])]) + optBlock('', x);
    if (type === 'tf') return area('q', x.q, 'Behauptung') + sel('a', String(!!x.a), 'Stimmt das?', [['true', 'Wahr'], ['false', 'Gelogen']]);
    if (type === 'buzz') return area('q', x.q, ED.cipher ? 'Verschlüsselter Satz (so wie er klingt, z. B. „Proh Snoy Jahr“)' : x.hints ? 'Erster Hinweis (der schwerste)' : 'Frage oder erster Hinweis') + inp('a', x.a, ED.cipher ? 'Der echte Satz (nur du siehst ihn)' : 'Lösung (nur du siehst sie)', 'maxlength="80"') + (ED.cipher || x.tip ? inp('tip', x.tip, 'Tipp (kommt nach 20 Sekunden)', 'maxlength="120"') : '')
      + (ED.cipher ? '' : area('hints', Array.isArray(x.hints) ? x.hints.join('\n') : x.hints, 'Weitere Hinweise (optional): einer pro Zeile, von schwer zu leicht. Du gibst sie im Spiel einzeln frei.', 740));
    if (type === 'reveal') return `<div class="ef eupl"><span>Bild</span><div class="row">${x.img ? `<img class="ethumb" src="${esc(x.img)}" alt="">` : ''}<input data-f="img" value="${esc(x.img ?? '')}" list="ed-imgs" placeholder="Bild hochladen oder https://… einfügen"><label class="btn sm">${ic('plus')} Hochladen<input type="file" accept="image/*" data-upload hidden></label></div><small class="muted" data-upmsg></small></div>` + inp('a', x.a, 'Lösung', 'maxlength="80"') + sel('mode', x.mode === 'pixel' ? 'pixel' : 'tiles', 'Aufdecken', [['tiles', 'Kacheln verschwinden'], ['pixel', 'Pixel werden feiner']]);
    if (type === 'trend') { const j = v => Array.isArray(v) ? v.join('; ') : (v ?? '');
      return area('q', x.q, 'Was zeigt die Kurve? (z. B. Spotify-Streams von „Last Christmas“ pro Woche)') + `<div class="eopts">${inp('unit', x.unit, 'Einheit der y-Achse', 'maxlength="40" placeholder="z. B. Mio. Streams"')}${inp('show', x.show, 'So viele Werte sind am Anfang zu sehen', 'inputmode="numeric" placeholder="z. B. 5"')}</div>`
        + area('x', j(x.x), 'Beschriftungen der x-Achse, mit ; getrennt (z. B. Jan; Feb; Mär)', 600) + area('y', j(x.y), 'Echte Werte in derselben Reihenfolge, mit ; getrennt', 600)
        + `<div class="eopts">${inp('min', x.min, 'Achse von (optional)', 'inputmode="decimal" placeholder="0"')}${inp('max', x.max, 'Achse bis (optional)', 'inputmode="decimal" placeholder="automatisch"')}${sel('invert', x.invert ? 'true' : '', 'Richtung', [['', 'Große Werte oben'], ['true', 'Platz 1 oben (Charts)']])}</div>`
        + inp('why', x.why, 'Was dahintersteckt (steht bei der Auflösung, optional)', 'maxlength="200"') + inp('src', x.src, 'Quelle (steht bei der Auflösung)', 'maxlength="120"'); }
    if (type === 'estimate') return area('q', x.q, 'Frage') + `<div class="eopts">${inp('a', typeof x.a === 'number' ? String(x.a).replace('.', ',') : x.a, 'Richtige Zahl', 'inputmode="decimal"')}${inp('unit', x.unit, 'Einheit', 'placeholder="optional" maxlength="16"')}</div>`;
    if (type === 'sort') { const n = Math.max(5, (x.list || []).length);
      return area('q', x.q, 'Aufgabe') + `<p class="small muted" style="margin:0">Einträge mit Jahreszahl. Die Reihenfolge ergibt sich aus den Jahren, gemischt wird automatisch.</p>`
        + Array.from({ length: Math.min(6, n + ((x.list || []).length >= 6 ? 0 : 1)) }, (_, k) => `<div class="eopts erow">${inp(`list.${k}`, (x.list || [])[k], 'Eintrag ' + (k + 1), (k < 3 ? '' : 'placeholder="optional"') + ' maxlength="60"')}${inp(`years.${k}`, (x.years || [])[k], 'Jahr', 'inputmode="numeric"')}</div>`).join(''); }
    if (type === 'hunt') return `<div class="eopts">${inp('trees', x.trees, 'Anzahl Bäume im Haus', 'inputmode="numeric"')}${inp('perPoint', x.perPoint, 'Sekunden Wartezeit pro Punkt Rückstand', 'inputmode="decimal"')}${inp('max', x.max, 'Höchstens warten (Sekunden)', 'inputmode="numeric"')}${inp('perStar', x.perStar ?? 10, 'Sekunden weniger pro Stern (Blocksieg)', 'inputmode="numeric"')}</div><p class="small muted" style="margin:0">Jede Runde ist ein Durchgang mit einer neuen Nummer. Die Anzahl Bäume gilt aus der ersten Runde.</p>`;
    if (type === 'act') return `<div class="eopts">${sel('how', x.how, 'So wird vorgemacht', [['mime', 'Pantomime'], ['gurgle', 'Gurgeln'], ['mix', 'Lieder-Mix (Text von Lied 1, Melodie von Lied 2)'], ['emoji', 'Drei Emojis'], ['hum', 'Summen']])}${inp('secs', x.secs || 60, 'Sekunden', 'inputmode="numeric"')}</div>`
      + inp('a', x.a, 'Lied, Film oder Begriff (nur wer vormacht und du sehen ihn)', 'maxlength="60"')
      + inp('b', x.b, 'Nur beim Lieder-Mix: Lied für die Melodie', 'maxlength="60" placeholder="z. B. Jingle Bells"')
      + inp('hint', x.hint, 'Tipp für alle (optional)', 'maxlength="40" placeholder="z. B. Weihnachtsfilm"');
    if (type === 'bet') return area('q', x.q, 'Frage') + optBlock('', x) + '<p class="small muted" style="margin:0">Alle verteilen ihre Plätzchen auf die Antworten, eine bleibt leer. Die Dose wandert von Frage zu Frage mit.</p>';
    if (type === 'bluff') return area('q', x.q, 'Echter Brauch oder Fakt, Lücke mit ___ markieren') + inp('a', x.a, 'Die Wahrheit für die Lücke', 'maxlength="60"')
      + inp('acc', Array.isArray(x.acc) ? x.acc.join(', ') : x.acc, 'Gilt auch als Wahrheit (mit Komma, optional)', 'placeholder="z. B. Spinnweben, Spinnennetz"');
    if (type === 'draw') return `<div class="eopts">${inp('a', x.a, 'Begriff zum Malen (nur Maler und du sehen ihn)', 'maxlength="40"')}${inp('secs', x.secs || 60, 'Sekunden zum Malen', 'inputmode="numeric"')}</div>`;
    if (type === 'who') return area('q', x.q, 'Frage an alle (jeder antwortet heimlich)', 160);
    if (type === 'live') return `<div class="eopts">${inp('unit', x.unit, 'Gemessen in', 'maxlength="16"')}${inp('seconds', x.seconds, 'Sekunden', 'inputmode="numeric"')}</div>`;
    if (type === 'quick') return (x.qs || []).map((y, j) => `<div class="esub"><b class="small">Frage ${j + 1}</b>${inp(`qs.${j}.q`, y.q, 'Frage oder Aufgabe', 'maxlength="160"')}
      <div class="eopts">${sel(`qs.${j}.draw`, y.draw ? 'true' : '', 'Art', [['', 'Antworten (tippen oder auswählen)'], ['true', 'Zeichnen aus dem Kopf']])}</div>
      ${inp(`qs.${j}.img`, y.img, 'Bild (optional)', 'list="ed-imgs" placeholder="/assets/… oder https://…"')}
      ${inp(`qs.${j}.acc`, Array.isArray(y.acc) ? y.acc.join(', ') : y.acc, 'Richtige Antwort (offen, mehrere mit Komma)', 'placeholder="z. B. Fichte, Rotfichte"')}
      <details ${y.o ? 'open' : ''}><summary class="small muted">Schwere Frage? Antwortmöglichkeiten statt offener Antwort</summary>${optBlock(`qs.${j}.`, y.o ? y : { o: ['', '', '', ''], a: 0 })}</details></div>`).join('');
    return '';
  }
  function setPath(o, path, v) {
    const ks = path.split('.'); let cur = o;
    ks.forEach((k, i) => { const last = i === ks.length - 1, key = /^\d+$/.test(k) ? Number(k) : k;
      if (last) cur[key] = v; else { if (cur[key] === undefined) cur[key] = /^\d+$/.test(ks[i + 1]) ? [] : {}; cur = cur[key]; } });
  }
  const trimOpts = o => { const a = (o || []).slice(); while (a.length && !String(a[a.length - 1]).trim()) a.pop(); return a; };
  function readItems() {
    const dlg = document.getElementById('ed');
    ED.items = [...dlg.querySelectorAll('.eitem')].map(fs => {
      const x = {}; fs.querySelectorAll('[data-f]').forEach(el => setPath(x, el.dataset.f, el.value));
      if (ED.type === 'tf') x.a = x.a === 'true'; // sonst wird aus „Gelogen“ beim nächsten Zeichnen „Wahr“
      if (x.o) x.o = trimOpts(x.o);
      if (x.qs) x.qs.forEach(y => { y.o = trimOpts(y.o); });
      if (x.list) { const keep = x.list.map((s, k) => String(s).trim() ? k : -1).filter(k => k >= 0); x.years = keep.map(k => x.years[k]); x.list = keep.map(k => x.list[k]); }
      return x;
    });
  }
  // Textfelder im Editor wachsen mit dem Text (CSS field-sizing, sonst per Hand für Safari & Co.)
  const AUTO_FIT = !(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
  const fitArea = ta => { if (!AUTO_FIT) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + ta.offsetHeight - ta.clientHeight + 'px'; };
  const fitAll = () => document.querySelectorAll('#ed textarea').forEach(fitArea);
  const swapBtn = (i, j) => hasCatalog() ? `<button type="button" class="btn sm ghost" data-ed="swap" data-i="${i}"${j === undefined ? '' : ` data-j="${j}"`}>${ic('reset')} Andere Frage aus dem Katalog</button>` : '';
  function renderItems() {
    const box = document.querySelector('#ed .eitems'), many = ED.items.length > 1;
    box.innerHTML = ED.items.map((x, i) => `<fieldset class="eitem"><legend>Runde ${i + 1}</legend>${itemFields(ED.type, x) || `<p class="small muted" style="margin:0">${esc(NO_FIELDS[ED.type])}</p>`}
      <div class="row">${ED.type === 'quick' ? '' : swapBtn(i)}${i > 0 ? `<button type="button" class="btn sm ghost" data-ed="up" data-i="${i}">${ic('up')} Früher</button>` : ''}${many ? `<button type="button" class="btn sm ghost" data-ed="del" data-i="${i}">${ic('cross')} Runde löschen</button>` : ''}</div></fieldset>`).join('');
    if (ED.type === 'quick') box.querySelectorAll('.eitem').forEach((fs, i) => fs.querySelectorAll('.esub').forEach((el, j) => el.insertAdjacentHTML('beforeend', `<div class="row">${swapBtn(i, j)}</div>`)));
    fitAll();
  }

  /* ---------- Fragenkatalog ----------
     Alle Fragen der Bibliothek, die in dieses Spiel passen, zum Ankreuzen. Ein Haken heißt: ist im Spiel dabei.
     Bei den 5 Leichten sind es einzelne Fragen, die angekreuzten bilden zusammen eine neue Runde. */
  const MAX_ROUNDS = 20, MAX_QUICK = 8;
  const CAT = { groups: null, sel: new Set(), tab: '', find: '', swap: null };
  const hasCatalog = () => SQV.CATALOG_TYPES.includes(ED.type);
  // Woran man dieselbe Frage erkennt, egal ob sie aus dem Katalog oder aus den Feldern des Editors kommt
  const sig = x => JSON.stringify([x.q || '', String(x.yt || '').replace('https://youtu.be/', '') || x.audio || x.melody || '', x.img || '', (x.list || []).filter(Boolean).slice().sort(), ['draw', 'reveal', 'act'].includes(ED.type) ? [x.how || '', x.a || '', x.b || ''] : '']);
  const inGame = () => new Set((ED.type === 'quick' ? ED.items.flatMap(x => x.qs || []) : ED.items).map(sig));
  // Zeile im Katalog: Frage (oder Begriff) und darunter die Lösung
  function catText(x) {
    const right = (x.o || [])[x.a], rest = (x.o || []).filter((_, k) => k !== x.a).join(', '), two = x.b ? `${x.a} + ${x.b}` : x.a;
    switch (ED.type) {
      case 'mc': case 'bet': return [x.q, `${right} (statt ${rest})`];
      case 'music': return [right, `statt ${rest}`];
      case 'tf': return [x.q, x.a ? 'Wahr' : 'Gelogen'];
      case 'estimate': return [x.q, `${String(x.a).replace('.', ',')} ${x.unit || ''}`];
      case 'reveal': case 'draw': return [x.a, ''];
      case 'act': return [two, `${({ mime: 'Pantomime', gurgle: 'Gurgeln', mix: 'Lieder-Mix', emoji: 'Drei Emojis', hum: 'Summen' })[x.how] || ''}${x.hint ? ' · ' + x.hint : ''}`];
      case 'sort': return [x.q, x.list.join(' → ')];
      case 'trend': return [x.q, x.unit];
      case 'quick': return [x.q, x.draw ? 'Zeichnen aus dem Kopf' : x.o ? `${right} (statt ${rest})` : (x.acc || []).join(', ')];
      case 'who': return [x.q, ''];
      default: return [x.q, x.a];
    }
  }
  // Reiter: normale Fragen des Spiels, dann je Fragen-Modus, dann passende Fragen aus anderen Spielen
  function catTabs() {
    const modes = V.qmodes || [], own = CAT.rows.filter(r => r.own), of = m => own.filter(r => r.x.set === m);
    return [{ key: 'own', label: V.show.contentPack || 'Fragen', rows: own.filter(r => !modes.some(m => m.key === r.x.set)) },
      ...modes.map(m => ({ key: m.key, label: m.label, rows: of(m.key) })),
      { key: 'other', label: 'Aus anderen Spielen', rows: CAT.rows.filter(r => !r.own) }].filter(t => t.rows.length);
  }
  async function openCatalog(swap) {
    const err = document.getElementById('ed-err'); err.textContent = '';
    if (!CAT.groups) { const r = await conn.act('catalog', ED.k);
      if (!r || r.error) { err.textContent = r && r.error || 'Der Fragenkatalog lädt gerade nicht. Bitte noch einmal versuchen.'; return; }
      CAT.groups = r.groups; const seen = new Set();
      CAT.rows = r.groups.flatMap(g => g.items.map(x => ({ x, own: g.own, from: g.title, id: sig(x) }))).filter(o => !seen.has(o.id) && seen.add(o.id)); }
    if (!CAT.rows.length) { if (!swap) addOwn(); return; }
    CAT.have = inGame(); CAT.swap = swap || null; CAT.find = '';
    CAT.sel = new Set(ED.type === 'quick' || swap ? [] : CAT.rows.filter(r => CAT.have.has(r.id)).map(r => r.id));
    const tabs = catTabs(); CAT.tab = (tabs.find(t => t.key === V.show.qset) || tabs[0]).key;
    const dlg = document.getElementById('ed'), box = dlg.querySelector('.kat');
    box.innerHTML = `<div class="kat-head"><h2>Fragenkatalog</h2><p class="small muted">${swap ? 'Tippe die Frage an, die stattdessen kommen soll.' : ED.type === 'quick' ? `Kreuze bis zu ${MAX_QUICK} Fragen an. Sie bilden zusammen eine neue Runde.` : 'Kreuze an, was im Spiel vorkommen soll. Haken weg heißt: Runde raus.'}</p>
      <input type="search" id="kat-find" aria-label="Fragenkatalog durchsuchen" placeholder="Suchen, z. B. Grinch" autocomplete="off"><div class="kat-tabs" role="group" aria-label="Fragen filtern"></div></div>
      <ul class="kat-list"></ul>
      <div class="row efoot"><button type="button" class="btn ghost" data-ed="catBack">Zurück</button><button type="button" class="btn" data-ed="catOwn">${ic('edit')} Eigene Frage</button>${swap ? '' : '<button type="button" class="btn primary" data-ed="catApply"></button>'}</div>`;
    dlg.classList.add('picking'); renderCatalog(); dlg.scrollTop = 0;
  }
  const flat = s => String(s ?? '').toLocaleLowerCase('de');
  function renderCatalog() {
    const box = document.querySelector('#ed .kat'), tabs = catTabs(), words = flat(CAT.find).split(/\s+/).filter(Boolean);
    // Die Suche geht über alle Reiter
    const rows = words.length ? CAT.rows.filter(r => { const t = flat([...catText(r.x), r.from].join(' ')); return words.every(w => t.includes(w)); }) : tabs.find(t => t.key === CAT.tab).rows;
    box.querySelector('.kat-tabs').innerHTML = tabs.map(t => { const on = !words.length && t.key === CAT.tab; return `<button type="button" class="btn sm ${on ? 'primary' : 'ghost'}" aria-pressed="${on}" data-ed="catTab" data-tab="${esc(t.key)}">${esc(t.label)} <span class="num">${t.rows.length}</span></button>`; }).join('');
    box.querySelector('.kat-list').innerHTML = rows.map(r => { const [q, a] = catText(r.x), k = CAT.rows.indexOf(r), lock = CAT.have.has(r.id) && (CAT.swap || ED.type === 'quick');
      const mode = (V.qmodes || []).find(m => m.key === r.x.set);
      const meta = [lock ? 'schon im Spiel' : '', r.x.used ? `kommt schon in „${r.x.used}“ vor` : '', !r.own ? r.from : '', mode && (words.length || !r.own) ? mode.label : ''].filter(Boolean).join(' · ');
      const body = `${r.x.img ? `<img class="ethumb" src="${esc(r.x.img)}" alt="" loading="lazy">` : ''}<span class="kat-t"><b>${esc(q)}</b>${a ? `<span class="small">${esc(a)}</span>` : ''}${meta ? `<span class="small muted">${esc(meta)}</span>` : ''}</span>`;
      return `<li>${CAT.swap ? `<button type="button" class="kat-row" data-ed="catSwap" data-r="${k}" ${lock ? 'disabled' : ''}>${body}</button>`
        : `<label class="kat-row${lock ? ' off' : ''}"><input type="checkbox" data-r="${k}" ${lock || CAT.sel.has(r.id) ? 'checked' : ''} ${lock ? 'disabled' : ''}>${body}</label>`}</li>`; }).join('') || '<li class="muted">Dazu gibt es im Katalog nichts. Du kannst eine eigene Frage schreiben.</li>';
    countCatalog();
  }
  // Runden, die nicht aus dem Katalog stammen, bleiben immer drin. Leere, nie ausgefüllte zählen nicht.
  const empty = x => sig(x) === sig(blank[ED.type]());
  const ownRounds = () => { const ids = new Set(CAT.rows.map(r => r.id)); return ED.items.filter(x => !ids.has(sig(x)) && !empty(x)); };
  function countCatalog() {
    const b = document.querySelector('#ed [data-ed="catApply"]'); if (!b) return;
    const n = CAT.sel.size, quick = ED.type === 'quick', total = quick ? n : n + ownRounds().length, max = quick ? MAX_QUICK : MAX_ROUNDS;
    b.disabled = !total || total > max || (quick && ED.items.length >= MAX_ROUNDS);
    b.textContent = total > max ? `${total} gewählt, höchstens ${max}` : quick ? `Neue Runde mit ${n} ${n === 1 ? 'Frage' : 'Fragen'}` : `Übernehmen (${total} ${total === 1 ? 'Runde' : 'Runden'})`;
  }
  function closeCatalog() { const dlg = document.getElementById('ed'); dlg.classList.remove('picking'); dlg.querySelector('.kat').innerHTML = ''; fitAll(); }
  const fromCat = r => { const { set, used, thema, ...x } = JSON.parse(JSON.stringify(r.x)); return x; };
  function showRound(i) { const el = document.querySelectorAll('#ed .eitem')[i]; if (el) el.scrollIntoView({ block: 'start' }); return el; }
  function addOwn() { ED.items.push(blank[ED.type] ? blank[ED.type]() : {}); renderItems(); const last = showRound(ED.items.length - 1), f = last && last.querySelector('input,textarea'); f && f.focus({ preventScroll: true }); }
  function applyCatalog() {
    const picked = CAT.rows.filter(r => CAT.sel.has(r.id)); let first;
    if (ED.type === 'quick') { first = ED.items.length; ED.items.push({ secs: 20, qs: picked.map(fromCat) }); }
    else { const ids = new Set(CAT.rows.map(r => r.id)), kept = ED.items.filter(x => { const s = sig(x); return ids.has(s) ? CAT.sel.has(s) : !empty(x); });
      const add = picked.filter(r => !CAT.have.has(r.id)).map(fromCat); first = add.length ? kept.length : 0; ED.items = [...kept, ...add]; }
    closeCatalog(); renderItems(); showRound(first);
  }
  function openEditor(k, pick) {
    const g = V && V.games[k]; if (!g) return;
    Object.assign(ED, { k, type: g.type, cipher: !!g.cipher, items: JSON.parse(JSON.stringify(g.items)) });
    CAT.groups = null;
    let dlg = document.getElementById('ed');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ed'; dlg.className = 'editor'; document.body.appendChild(dlg); dlg.addEventListener('click', onEditorClick); dlg.addEventListener('input', e => { if (e.target.tagName === 'TEXTAREA') fitArea(e.target); }); dlg.addEventListener('change', onUpload);
      dlg.addEventListener('input', e => { if (e.target.id === 'kat-find') { CAT.find = e.target.value; renderCatalog(); } });
      dlg.addEventListener('change', e => { if (!e.target.matches('.kat [data-r]')) return; const id = CAT.rows[Number(e.target.dataset.r)].id; if (e.target.checked) CAT.sel.add(id); else CAT.sel.delete(id); countCatalog(); });
      // Escape im Katalog geht nur einen Schritt zurück, nicht ganz aus dem Editor
      dlg.addEventListener('cancel', e => { if (e.target === dlg && dlg.classList.contains('picking')) { e.preventDefault(); closeCatalog(); } }); }
    dlg.classList.remove('picking');
    const imgs = [...new Set(V.games.flatMap(x => x.type === 'reveal' ? x.items.map(y => y.img) : x.type === 'quick' ? x.items.flatMap(y => (y.qs || []).map(z => z.img)) : []).filter(Boolean))];
    dlg.innerHTML = `<form method="dialog" class="stack" id="ed-form"><div class="row ehead"><h2>${esc(g.title)}</h2><span class="small muted">${esc(SQV.TYPE_NAMES[g.type])} · Spiel ${k + 1}</span></div>
      <label class="ef"><span>Titel auf dem Fernseher</span><input name="title" maxlength="40" value="${esc(g.title)}"></label>
      <label class="ef"><span>Regeln</span><textarea name="rules" rows="2" maxlength="240">${esc(g.rules)}</textarea></label>
      <datalist id="ed-imgs">${imgs.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="eitems stack"></div>
      <button type="button" class="btn" data-ed="add">${ic('plus')} ${NO_FIELDS[g.type] ? 'Runde hinzufügen' : hasCatalog() ? 'Fragen aus dem Katalog' : 'Frage hinzufügen'}</button>
      <p class="err" role="alert" id="ed-err"></p>
      <div class="row efoot"><button type="button" class="btn ghost" data-ed="close">Abbrechen</button><button type="button" class="btn primary" data-ed="save">Speichern</button></div></form><section class="kat"></section>`;
    if (!dlg.open) dlg.showModal();
    renderItems();
    if (pick && hasCatalog()) { readItems(); openCatalog(); }
  }
  /* Eigene Bilder (z. B. Filmstandbilder) vom Gerät hochladen: im Browser auf höchstens 1600 px verkleinern,
     als JPEG an den Server schicken, der es unter /u/… ablegt. So braucht es keinen fremden Bild-Link. */
  async function onUpload(e) {
    const fi = e.target.closest('[data-upload]'); if (!fi || !fi.files || !fi.files[0]) return;
    const box = fi.closest('.eupl'), msg = box.querySelector('[data-upmsg]'), field = box.querySelector('[data-f="img"]');
    msg.textContent = 'Lädt hoch …';
    try {
      const bmp = await createImageBitmap(fi.files[0]);
      const sc = Math.min(1, 1600 / bmp.width, 1000 / bmp.height), cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .84));
      const res = await fetch(SQ.withRoom('/upload'), { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Pin': store.get('sq-pin') || '' }, body: blob });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) throw new Error(d.error || 'Hochladen hat nicht geklappt');
      field.value = d.url; msg.textContent = 'Hochgeladen. Speichern nicht vergessen.';
      let th = box.querySelector('.ethumb'); if (!th) { th = document.createElement('img'); th.className = 'ethumb'; th.alt = ''; field.before(th); } th.src = d.url;
    } catch (err) { msg.textContent = err.message || 'Hochladen hat nicht geklappt'; }
    fi.value = '';
  }
  async function onEditorClick(e) {
    const b = e.target.closest('[data-ed]'), dlg = document.getElementById('ed'); if (!b) return;
    const what = b.dataset.ed, i = Number(b.dataset.i);
    if (what === 'catBack') { closeCatalog(); return; }
    if (what === 'catTab') { CAT.tab = b.dataset.tab; CAT.find = ''; document.getElementById('kat-find').value = ''; renderCatalog(); return; }
    if (what === 'catApply') { applyCatalog(); return; }
    if (what === 'catOwn') { const s = CAT.swap; closeCatalog();
      if (!s) { addOwn(); return; }
      if (s.j === undefined) ED.items[s.i] = blank[ED.type](); else ED.items[s.i].qs[s.j] = { q: '', acc: '' };
      renderItems(); showRound(s.i); return; }
    if (what === 'catSwap') { const s = CAT.swap, x = fromCat(CAT.rows[Number(b.dataset.r)]); closeCatalog();
      if (s.j === undefined) ED.items[s.i] = x; else ED.items[s.i].qs[s.j] = x;
      renderItems(); showRound(s.i); return; }
    if (what === 'close') { dlg.close(); return; }
    readItems();
    if (what === 'add') { if (hasCatalog()) await openCatalog(); else addOwn(); return; }
    if (what === 'swap') { await openCatalog({ i, ...(b.dataset.j === undefined ? {} : { j: Number(b.dataset.j) }) }); return; }
    if (what === 'del') { ED.items.splice(i, 1); renderItems(); return; }
    if (what === 'up') { [ED.items[i - 1], ED.items[i]] = [ED.items[i], ED.items[i - 1]]; renderItems(); return; }
    if (what === 'save') {
      const f = document.getElementById('ed-form');
      const r = await conn.act('gameSave', { k: ED.k, title: f.elements.title.value, rules: f.elements.rules.value, items: ED.items });
      if (r && r.error) { document.getElementById('ed-err').textContent = r.error; return; }
      dlg.close();
    }
  }

  const saved = store.get('sq-pin');
  if (saved) { layout(); start(saved); } else login();
})();
