/* Handy: beitreten, antworten, buzzern, tippen. Der Server entscheidet, was zählt. */
(function () {
  'use strict';
  const { connect, applyTheme, setHTML, now } = SQ;
  const app = document.getElementById('app');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  let V = null;
  // motion: 'ask' (iPhone fragt erst), 'ok', 'off' (kein Sensor), '' (noch unbekannt)
  const L = { name: store.get('sq-name') || '', team: null, sort: [], sortKey: '', taps: 0, tapKey: '', sentTaps: 0, error: '', quick: {}, motion: '', emo: '', pen: { c: 0, w: 0 } };
  const needsAsk = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
  L.motion = typeof DeviceMotionEvent === 'undefined' ? 'off' : needsAsk ? 'ask' : '';
  // Probelauf an einem Gerät: /play?test=2 ist ein eigener Spieler (eigener Speicherplatz), so lassen sich mehrere Handys in Tabs simulieren
  const slot = (new URLSearchParams(location.search).get('test') || '').replace(/\W/g, '').slice(0, 8);
  // Jede Show (Raum) hat ihren eigenen Platz, damit ein Handy in Show A nicht als Spieler von Show B auftaucht
  const TK = (slot ? 'sq-token-' + slot : 'sq-token') + (SQ.ROOM ? '@' + SQ.ROOM : '');
  let token = store.get(TK);

  function itemKey() { return V ? `${V.g}-${V.i}-${V.playStart}` : ''; }
  function render() {
    if (!V) return;
    applyTheme(V);
    const k = itemKey();
    const it = (V.games[V.g].items || [])[V.i] || {};
    if (L.sortKey !== k) { L.sortKey = k; L.sort = (it.start || []).slice(); }
    if (L.tapKey !== k) { L.tapKey = k; L.taps = 0; L.sentTaps = 0; L.quick = {}; L.emo = ''; L.pen = { c: 0, w: 0 }; L.foundAt = 0; L.trend = it.x && it.show ? Array(it.x.length - it.show).fill(null) : []; }
    if (setHTML(app, SQV.phoneHTML(V, L))) SQ.fitWords(app, '.ph-title');
    // Vormach-Runde: Emoji-Entwurf bleibt erhalten, auch wenn die Ansicht neu aufgebaut wird
    const ei = document.getElementById('emo'); if (ei && ei.value !== L.emo && document.activeElement !== ei) ei.value = L.emo;
    paintPad(); fitPad(); cheer();
  }
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('de', { granularity: 'grapheme' }) : null;
  const graphemes = t => seg ? [...seg.segment(t)].map(x => x.segment) : Array.from(t);
  // Emojis wie auf dem Server: alles von der Emoji-Tastatur, auch Flaggen und 3️⃣, aber keine Buchstaben oder Ziffern
  const EMO = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u, KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u, LETTER = /[\p{L}\p{N}]/u;
  const isEmo = x => KEYCAP.test(x) || (EMO.test(x) && !LETTER.test(x));
  const emos = t => graphemes(String(t).replace(/\s+/g, '')).filter(isEmo);
  const take3 = t => emos(t).slice(0, 3).join('');
  /* Sieger-Funkenregen (Canvas UI Blaze) nur im Finale und nur bei den Gewinnern, für ein paar Sekunden.
     Das Modul wird erst dann geladen, sonst bleibt das Handy so schlank wie vorher. */
  let fire = null, cheered = false;
  function cheer() {
    const p = V.me && V.players.find(x => x.id === V.me);
    let win = false;
    if (V.phase === 'final' && p) {
      const w = SQV.ctx(V);
      if (w.champ) win = V.mode === 'solo' ? w.champ.id === p.id : w.champ.team === p.team;
      else if (V.mode === 'solo') { const sc = V.pscores || {}, best = Math.max(0, ...V.players.filter(x => x.joined).map(x => sc[x.id] || 0)); win = best > 0 && (sc[p.id] || 0) === best; }
      else win = V.scores[p.team] > V.scores[1 - p.team];
    }
    if (!win) { cheered = false; if (fire) fire(); return; }
    if (cheered || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cheered = true;
    const cv = document.createElement('canvas'); cv.className = 'ph-blaze'; cv.setAttribute('aria-hidden', 'true');
    let inst = null, t = 0;
    const stop = () => { if (fire !== stop) return; fire = null; clearTimeout(t); cv.classList.add('out'); setTimeout(() => { if (inst) inst.destroy(); cv.remove(); }, 1200); };
    fire = stop;
    import('/vendor/canvas-ui/blaze.js').then(({ createBlaze }) => {
      if (fire !== stop) return;
      document.body.insertBefore(cv, app);
      inst = createBlaze({ source: document.createElement('canvas'), content: app, output: cv }, { height: .85, sparks: 1.6, sparkDensity: 1.2, layers: 3, smoke: .5, glow: 2.2 });
      if (!inst) { cv.remove(); fire = null; return; }
      haptic([60, 40, 60]);
      t = setTimeout(stop, 9000);
    }).catch(() => { if (fire === stop) fire = null; });
  }
  // Zeichenfläche so weit verkleinern, dass „Abschicken“ ohne Scrollen sichtbar bleibt (auf der Fläche selbst kann man nicht scrollen)
  function fitPad() {
    const cv = document.getElementById('drawpad'); if (!cv) return;
    const box = cv.parentElement, de = document.documentElement;
    box.style.width = '';
    const over = de.scrollHeight - de.clientHeight;
    if (over > 0) box.style.width = Math.max(140, box.getBoundingClientRect().width - over) + 'px';
  }
  addEventListener('resize', () => { fitPad(); SQ.fitWords(app, '.ph-title'); });
  // Erst mit der richtigen Schrift lässt sich messen, ob lange Titel passen
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => SQ.fitWords(app, '.ph-title'));
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => SQ.fitWords(app, '.ph-title'));

  let fireTimer = null;
  const conn = connect({ role: 'player', token }, {
    state(v) { const prev = V; V = v; if (prev && prev.phase !== v.phase) L.error = ''; render();
      // Plätzchen-Alarm: genau zum Signal neu zeichnen, nicht erst beim nächsten Takt
      clearTimeout(fireTimer); if (v.phase === 'play' && v.fireAt && v.fireAt > now()) fireTimer = setTimeout(() => { render(); haptic(60); }, v.fireAt - now()); },
    auth(a) { if (!a.ok && a.needJoin && token) { token = null; store.del(TK); conn.setAuth({ role: 'player' }); } },
    kicked() { token = null; store.del(TK); conn.setAuth({ role: 'player' }); V = V && { ...V, me: null }; L.error = 'Der Spielleiter hat dich entfernt. Du kannst neu beitreten.'; render(); }
  });
  const act = conn.act;
  // Tannenbaum suchen: der 3D-Wald (forest.js) fragt hier nach, welche Zahl unter einem Baum steht
  SQ.forest = {
    flip: k => { haptic(8); return act('flip', k).then(r => { if (r && r.found) { L.foundAt = performance.now(); haptic([40, 30, 90]); } return r; }); },
    mine: () => (V && V.search && V.search.mine) || {},
    done: () => !V || V.phase !== 'play' || V.answered.includes(V.me)
  };

  async function send(type, arg) {
    const r = await act(type, arg);
    if (r && r.error) { L.error = r.error; render(); }
    return r;
  }
  function haptic(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch {} }
  let wake = null;
  async function keepAwake() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

  const A = {
    pickTeam(arg) { L.team = L.team === Number(arg) ? null : Number(arg); render(); },
    join() {
      const el = document.getElementById('name'); const name = (el ? el.value : L.name).trim();
      if (!name) { L.error = 'Bitte gib deinen Namen ein.'; render(); return; }
      L.name = name; store.set('sq-name', name); L.error = '';
      conn.emit('join', { name, team: L.team, token }).then(r => {
        if (!r || r.error) { L.error = (r && r.error) || 'Beitritt hat nicht geklappt'; render(); return; }
        // Nach einem Verbindungsabbruch mit dem gespeicherten Schlüssel zurückkommen
        token = r.token; store.set(TK, token); conn.setAuth({ role: 'player', token });
      });
      keepAwake();
    },
    mc(arg) { haptic(20); send('mc', Number(arg)); },
    tf(arg) { haptic(20); send('tf', arg === '1'); },
    est() { const el = document.getElementById('est'); const v = el ? SQ.numDe(el.value) : NaN; if (isNaN(v)) { L.error = 'Bitte eine Zahl eingeben.'; render(); return; } L.error = ''; send('est', v); },
    stop() { haptic(40); send('stop', Math.round(now() - V.playStart)); },
    move(arg) { const [k, d] = arg.split(':').map(Number); const o = L.sort; const j = k + d; if (j < 0 || j >= o.length) return; [o[k], o[j]] = [o[j], o[k]]; render(); },
    sortSend() { send('sort', L.sort.slice()); },
    buzz() { haptic(80); send('buzz'); },
    tap() { const e = now() - V.playStart; if (e > V.consts.TAP_MS) return;
      // gleicher Riegel wie auf dem Server, damit Handy und Fernseher dieselbe Zahl zeigen
      if (V.consts.TAP_RATE && L.taps >= Math.ceil(Math.max(0, e) / 1000 * V.consts.TAP_RATE) + 2) return;
      L.taps++; haptic(8); render(); },
    quick(arg) { const [k, v] = arg.split(':').map(Number); if (L.quick[k] !== undefined) return; L.quick[k] = v; haptic(20); render(); send('quick', { k, v }); },
    async quickText(arg) { const k = Number(arg), el = document.getElementById('qa-' + k), v = el ? el.value.trim() : '';
      if (!v) { L.error = 'Bitte eine Antwort eintippen.'; render(); return; }
      if (L.quick[k] !== undefined) return; L.quick[k] = v; L.error = ''; haptic(20); render();
      const r = await send('quick', { k, v }); if (r && r.error && r.error !== 'Schon geantwortet') { delete L.quick[k]; render(); } },
    async huntCode() { const el = document.getElementById('hc'), v = el ? el.value.replace(/\D/g, '') : '';
      if (v.length !== 3) { L.error = 'Der Code hat 3 Ziffern.'; render(); return; }
      L.error = ''; haptic(30); const r = await send('hunt', v); if (r && r.error) { const k = document.getElementById('hc'); if (k) { k.value = ''; k.focus(); } } },
    huntClaim() { L.error = ''; haptic(60); send('huntClaim'); },
    react() { const ms = Math.round(now() - V.fireAt); haptic(ms < 0 ? 200 : 40); send('react', ms); },
    motion() { askMotion(); },
    penColor(arg) { L.pen.c = Number(arg); haptic(8); render(); },
    penWidth(arg) { L.pen.w = Number(arg); haptic(8); render(); },
    drawClear() { pad.strokes = []; L.error = ''; paintPad(); if (isPainter()) { pad.dirty = false; act('strokes', []); } },
    async whoWrite() { const el = document.getElementById('wa'), v = el ? el.value.trim() : '';
      if (!v) { L.error = 'Bitte etwas schreiben.'; render(); return; } L.error = ''; haptic(20); send('whoWrite', v); },
    whoPick(arg) { haptic(20); send('whoPick', arg); },
    // Vormach-Runde mit Emojis
    emoAdd(arg) { const full = emos(L.emo).length >= 3; L.emo = take3(L.emo + arg); const el = document.getElementById('emo'); if (el) el.value = L.emo;
      haptic(full ? 60 : 10); const err = full ? 'Höchstens drei Emojis. Mit Löschen machst du Platz.' : ''; if (err !== L.error) { L.error = err; render(); } },
    emoBack() { L.emo = graphemes(L.emo).slice(0, -1).join(''); const el = document.getElementById('emo'); if (el) el.value = L.emo; if (L.error) { L.error = ''; render(); } },
    emoSend() { const el = document.getElementById('emo'); if (el) L.emo = el.value; const v = take3(L.emo);
      if (!v) { L.error = 'Erst Emojis auswählen.'; render(); return; } L.error = ''; haptic(20); send('emoji', v); },
    // Plätzchendose: verteilen, neu anfangen, fertig melden
    betAdd(arg) { const [k, d] = arg.split(':'); L.error = ''; haptic(8); send('betAdd', d === 'all' ? { o: Number(k), all: true } : { o: Number(k), d: Number(d) }); },
    betClear() { L.error = ''; send('betClear'); },
    betLock(arg) { L.error = ''; haptic(20); send('betLock', arg === '1'); },
    // Weihnachtsflunkern
    bluffWrite() { const el = document.getElementById('bl'), v = el ? el.value.trim() : '';
      if (!v) { L.error = 'Bitte eine Flunkerei eintippen.'; render(); return; } L.error = ''; haptic(20); send('bluffWrite', v); },
    bluffPick(arg) { haptic(20); send('bluffPick', Number(arg)); },
    // Krampus-Joker schicken
    krampus(arg) { haptic([40, 30, 80]); send('krampus', arg); },
    // Statistik raten: Linie verwerfen oder abschicken (Lücken werden gerade verbunden, am Ende bleibt der letzte Wert)
    trendClear() { L.trend = L.trend.map(() => null); L.error = ''; render(); },
    trendSend() { const it = V.games[V.g].items[V.i], k = it.show, d = L.trend.slice(), base = it.y[k - 1];
      if (!d.some(v => v !== null)) { L.error = 'Erst die Kurve zeichnen.'; render(); return; }
      const val = j => j < 0 ? base : d[j];
      for (let j = 0; j < d.length; j++) if (d[j] === null) { let a = j - 1; while (a >= 0 && d[a] === null) a--; let b = j + 1; while (b < d.length && d[b] === null) b++;
        d[j] = b >= d.length ? val(a) : val(a) + (d[b] - val(a)) * (j - a) / (b - a); }
      L.error = ''; haptic(20); send('trend', d); },
    async drawSend(arg) { const k = Number(arg);
      if (!painted()) { L.error = 'Erst etwas malen.'; render(); return; }
      if (L.quick[k] !== undefined) return; L.quick[k] = 'draw'; L.error = ''; haptic(20); render();
      const r = await send('quick', { k, v: pad.strokes.slice(-300) }); if (r && r.error && r.error !== 'Schon geantwortet') { delete L.quick[k]; render(); } }
  };

  /* ---------- Zeichnen: Striche im Raster 0 bis 200, Canvas zeigt sie dreifach so groß ---------- */
  const pad = { key: '', strokes: [], cur: null, dirty: false };
  // Radieren allein ist noch kein Bild
  const painted = () => pad.strokes.some(s => s.c !== SQV.PEN.paper && (s.p || s).length >= 4);
  const isPainter = () => V && V.phase === 'play' && V.draw && V.draw.painter === V.me && V.games[V.g].type === 'draw';
  function paintPad() {
    const cv = document.getElementById('drawpad'); if (!cv) return;
    // Montagsmaler: nach dem Neuladen die bisherigen Striche vom Server übernehmen
    const k = isPainter() ? itemKey() + '-d-' + V.draw.painter : itemKey() + '-' + (SQV.ctx(V).quickAt().k);
    if (pad.key !== k) { pad.key = k; pad.strokes = isPainter() ? JSON.parse(JSON.stringify(V.draw.st || [])) : []; }
    const g = cv.getContext('2d'); g.setTransform(3, 0, 0, 3, 0, 0);
    g.fillStyle = '#FFFDF8'; g.fillRect(0, 0, 200, 200);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const x of pad.strokes) { const o = SQV.penOf(x), s = o.p; g.strokeStyle = o.col; g.lineWidth = o.w; g.beginPath(); g.moveTo(s[0], s[1]); for (let i = 2; i < s.length; i += 2) g.lineTo(s[i], s[i + 1]); if (s.length === 2) g.lineTo(s[0] + .1, s[1]); g.stroke(); }
  }
  // Ausmalen braucht viele Punkte, der Server nimmt höchstens 12000 Zahlen je Bild: Punkte auf (fast) gerader Linie fallen nach dem Strich weg
  function thin(p) {
    const keep = p.slice(0, 2); let a = 0;
    // Passt die gerade Strecke von a nach b zu allen Punkten dazwischen?
    const straight = b => { const bx = p[b] - p[a], by = p[b + 1] - p[a + 1], len = Math.hypot(bx, by); if (!len) return false;
      for (let i = a + 2; i < b; i += 2) { const cx = p[i] - p[a], cy = p[i + 1] - p[a + 1], along = (cx * bx + cy * by) / len;
        if (Math.abs(cx * by - cy * bx) / len > .6 || along < 0 || along > len) return false; }
      return true; };
    for (let i = 2; i < p.length - 2; i += 2) if (!straight(i + 2)) { keep.push(p[i], p[i + 1]); a = i; }
    if (p.length > 2) keep.push(p[p.length - 2], p[p.length - 1]);
    p.splice(0, p.length, ...keep);
  }
  function padFull() { if (pad.strokes.reduce((n, s) => n + (s.p || s).length, 0) < 11990) return false; L.error = 'Das Bild ist voll. Schick es ab oder fang neu an.'; render(); return true; }
  const padPt = (cv, e) => { const r = cv.getBoundingClientRect(); return [Math.round(Math.max(0, Math.min(200, (e.clientX - r.left) / r.width * 200))), Math.round(Math.max(0, Math.min(200, (e.clientY - r.top) / r.height * 200)))]; };
  app.addEventListener('pointerdown', e => { if (e.target.id !== 'drawpad') return; e.preventDefault(); e.target.setPointerCapture(e.pointerId); if (padFull()) return; pad.cur = padPt(e.target, e); pad.strokes.push({ c: L.pen.c, w: L.pen.w, p: pad.cur }); paintPad(); });
  app.addEventListener('pointermove', e => { if (!pad.cur || e.target.id !== 'drawpad') return; const [x, y] = padPt(e.target, e), n = pad.cur.length;
    if (Math.abs(x - pad.cur[n - 2]) + Math.abs(y - pad.cur[n - 1]) < Math.max(2, SQV.PEN.widths[L.pen.w][0] / 4)) return; if (padFull()) { endStroke(); return; } pad.cur.push(x, y); pad.dirty = true; paintPad(); });
  const endStroke = () => { if (pad.cur) { thin(pad.cur); pad.dirty = true; } pad.cur = null; flushStrokes(); };
  // Montagsmaler: Striche laufend an den Fernseher schicken, höchstens alle 250 ms
  let lastSend = 0;
  function flushStrokes() { if (!isPainter() || !pad.dirty) return; const t = performance.now(); if (t - lastSend < 250 && pad.cur) return; lastSend = t; pad.dirty = false; act('strokes', pad.strokes.slice(-300)); }
  setInterval(flushStrokes, 250);
  app.addEventListener('pointerup', endStroke); app.addEventListener('pointercancel', endStroke);

  /* ---------- Statistik raten: mit dem Finger über die Kurve wischen ---------- */
  // Jede Spalte rechts der gestrichelten Linie bekommt den Wert unter dem Finger; bei schnellen Wischern werden übersprungene Spalten aufgefüllt
  let tr = null;
  function trendAt(e) {
    const sv = document.getElementById('trendpad'); if (!sv) return null; const D = sv.dataset, m = sv.getScreenCTM(); if (!m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), n = +D.n, k = +D.k, H = +D.h, W = 1000;
    const i = Math.round((pt.x - D.l) / ((W - D.l - D.r) / (n - 1)));
    let f = (H - +D.b - pt.y) / (H - +D.t - +D.b); if (D.inv === '1') f = 1 - f; f = Math.max(0, Math.min(1, f));
    return { j: Math.max(k, Math.min(n - 1, i)) - k, v: +D.lo + f * (D.hi - D.lo), out: i < k - 0.5 };
  }
  function trendPaint(e) { const p = trendAt(e); if (!p || !L.trend.length) return;
    if (tr && tr.j !== null && tr.j !== p.j) { const a = tr.j, step = p.j > a ? 1 : -1; for (let j = a + step; j !== p.j; j += step) L.trend[j] = tr.v + (p.v - tr.v) * (j - a) / (p.j - a); }
    L.trend[p.j] = Math.round(p.v * 1000) / 1000; tr = p; if (L.error) L.error = ''; render(); }
  app.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('#trendpad')) return; if (V.answered.includes(V.me)) return; e.preventDefault(); try { e.target.closest('#trendpad').setPointerCapture(e.pointerId); } catch {} tr = { j: null }; trendPaint(e); });
  app.addEventListener('pointermove', e => { if (!tr) return; e.preventDefault(); trendPaint(e); });
  const trendEnd = () => { tr = null; };
  app.addEventListener('pointerup', trendEnd); app.addEventListener('pointercancel', trendEnd);

  /* ---------- Schütteln ---------- */
  async function askMotion() {
    try { const r = await DeviceMotionEvent.requestPermission(); L.motion = r === 'granted' ? 'ok' : 'off'; grantedAt = performance.now(); }
    catch { L.motion = 'off'; }
    render();
  }
  let lastShake = 0, lastMag = 0, sawMotion = false, grantedAt = 0;
  window.addEventListener('devicemotion', e => {
    const a = e.accelerationIncludingGravity || e.acceleration; if (!a || a.x === null) return;
    if (!sawMotion) { sawMotion = true; if (L.motion !== 'ask') L.motion = 'ok'; }
    if (!V || V.phase !== 'play' || V.games[V.g].type !== 'shake') return;
    const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0), t = performance.now();
    // ein Schüttler = kräftiger Ruck gegenüber dem letzten Messwert, höchstens alle 90 ms
    if (Math.abs(m - lastMag) > 12 && t - lastShake > 90 && now() - V.playStart < V.consts.TAP_MS) { lastShake = t; L.taps++; haptic(6); }
    lastMag = m;
  });
  // Kein Sensor nach dem Start? Dann darf getippt werden.
  // Auch wenn der Sensor erlaubt ist, aber keine Messwerte kommen (manche Handys und Browser), wird auf Tippen umgeschaltet.
  setInterval(() => { if (V && V.phase === 'play' && V.games[V.g].type === 'shake' && !sawMotion && (L.motion === '' || L.motion === 'ok') && now() - V.playStart > 1500 && performance.now() - grantedAt > 1500) { L.motion = 'off'; render(); } }, 500);
  // Tipp-Zähler gebündelt senden, damit das WLAN nicht überläuft
  setInterval(() => { if (V && V.phase === 'play' && L.taps > L.sentTaps) { L.sentTaps = L.taps; act('tap', L.taps); } }, 150);

  // pointerdown statt click: schneller auf dem Handy, wichtig für Buzzer und Tippen
  const fast = new Set(['buzz', 'tap', 'stop', 'quick', 'react']);
  app.addEventListener('pointerdown', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled || !fast.has(b.dataset.act)) return; e.preventDefault(); A[b.dataset.act](b.dataset.arg); });
  app.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled || fast.has(b.dataset.act)) return; const f = A[b.dataset.act]; if (f) f(b.dataset.arg); });
  app.addEventListener('input', e => { if (e.target.id === 'name') L.name = e.target.value; if (e.target.id === 'emo') emoInput(e); });
  // Eigene Emojis über die Handy-Tastatur: Buchstaben, Ziffern und Leerzeichen fliegen gleich raus, mehr als drei auch
  function emoInput(e) {
    if (e.isComposing) return;
    const el = e.target, all = graphemes(el.value.replace(/\s+/g, '')), ok = all.filter(isEmo), v = ok.slice(0, 3).join('');
    L.emo = v; if (el.value !== v) el.value = v;
    const err = ok.length < all.length ? 'Nur Emojis, keine Buchstaben oder Zahlen.' : ok.length > 3 ? 'Höchstens drei Emojis.' : '';
    if (err !== L.error) { L.error = err; render(); }
  }
  app.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'name') A.join(); if (e.target.id === 'est') A.est(); if (e.target.id.startsWith('qa-')) A.quickText(e.target.id.slice(3)); if (e.target.id === 'hc') A.huntCode();
    if (e.target.id === 'bl') A.bluffWrite(); if (e.target.id === 'emo') A.emoSend(); });
  /* „Noch 10 Sekunden“: läuft die Zeit ab, schickt das Handy ab, was schon eingetippt, gezeichnet oder sortiert ist. */
  let autoSent = 0;
  function autoSend() {
    if (!V || V.phase !== 'play' || !V.endAt || autoSent === V.endAt || now() < V.endAt) return;
    autoSent = V.endAt;
    const filled = id => { const el = document.querySelector(id); return !!(el && el.value.trim()); };
    if (filled('#est')) A.est(); else if (filled('#bl')) A.bluffWrite(); else if (filled('#wa')) A.whoWrite();
    else if (filled('[id^="qa-"]')) A.quickText(document.querySelector('[id^="qa-"]').id.slice(3));
    else { const b = document.querySelector('[data-act="drawSend"], [data-act="trendSend"], [data-act="sortSend"]'); if (!b || b.disabled) return;
      if (b.dataset.act === 'drawSend' && !painted()) return;
      A[b.dataset.act](b.dataset.arg); }
  }
  // Baum-Finale: das Handy brummt, sobald man lossuchen darf
  let waited = false;
  function huntGo() {
    const c = SQV.ctx(V), p = V.me && c.player(V.me); if (!p || !c.game.finale) { waited = false; return; }
    const w = c.huntLeft(c.huntKey(p)) > 0; if (waited && !w) haptic([200, 80, 200, 80, 400]); waited = w;
  }
  setInterval(() => { if (V && V.phase === 'play') { render(); autoSend(); huntGo(); } }, 200);
})();
