'use strict';
// Spiellogik: reine Zustandsmaschine ohne Netzwerk. Der Server ruft act() auf und verteilt danach view() an alle Rollen.
const crypto = require('crypto');

const ANSWER_TYPES = ['mc', 'music', 'tf', 'estimate', 'stop10', 'sort', 'react'];
const PUSH_TYPES = ['tap', 'shake'];
const BUZZ_TYPES = ['buzz', 'reveal', 'draw'];
const REVEAL_MS = 24000;
const TAP_MS = 10000;
const QUICK_SECS = 20; // Standard-Zeit pro Frage bei den 5 Leichten (zum Eintippen)
const MAX_SHAKES_PER_SEC = 12;
const MAX_GAMES = 20;
const TAP_GRACE_MS = 800;
const MAX_TAPS_PER_SEC = 25;
const MAX_PLAYERS = 40;
// Baum-Jagd: Mini-Bäume mit Nummer und geheimem Code unter dem Fuß
const HUNT_LOCK_MS = 8000; // nach falschem Code kurz warten, damit niemand Codes durchprobiert
const DRAW_SECS = 60; // Montagsmaler: Standardzeit pro Begriff
// Frühere Standard-Abläufe. Ist der gespeicherte Ablauf einer davon, bekommt er die neue Reihenfolge mit Blöcken.
const OLD_DEFAULTS = ['welt leichte5 lieder filme-raten wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm baumjagd'];

// Spieluhr-Melodien: gemeinfreie Lieder, selbst notiert. Der Server kennt sie, damit er die Spieldauer für die TV-Anzeige berechnen kann.
const MELODIES = {
  jingle: { beat: .26, n: 'E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4 F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 E5:1 D5:1 D5:1 E5:1 D5:2 G5:2' },
  stille: { beat: .34, n: 'G5:1.5 A5:.5 G5:1 E5:3 G5:1.5 A5:.5 G5:1 E5:3 D6:2 D6:1 B5:3 C6:2 C6:1 G5:3 A5:2 A5:1 C6:1.5 B5:.5 A5:1 G5:1.5 A5:.5 G5:1 E5:3' },
  morgen: { beat: .36, n: 'C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2' }
};
const melodyMs = key => { const M = MELODIES[key]; if (!M) return 0; return M.n.split(' ').reduce((a, t) => a + Number(t.split(':')[1]) * M.beat, 0) * 1000 + 600; };

// Jahreszahlen und kleine Zahlen ohne Tausenderpunkt (1984 statt 1.984)
const fmt = n => { n = Number(n); return Math.abs(n) < 10000 ? String(Math.round(n * 100) / 100).replace('.', ',') : n.toLocaleString('de-DE'); };
const clone = x => JSON.parse(JSON.stringify(x));
const uid = () => crypto.randomBytes(4).toString('hex');
// Offene Antworten vergleichen: Groß/klein, Umlaute, Satzzeichen und Artikel egal, kleine Tippfehler erlaubt
const norm = v => String(v ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/^\s*(der|die|das|den|dem|ein|eine|einen|the)\s+/, '').replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
const matches = (v, acc) => { const x = norm(v); if (!x) return false;
  return (acc || []).some(a => { const y = norm(a); if (!y) return false; if (x === y) return true; if (/^\d+$/.test(y)) return false; return lev(x, y) <= (y.length >= 10 ? 2 : y.length >= 5 ? 1 : 0); }); };
const quickMs = it => Math.max(5, Math.min(90, Number(it && it.secs) || QUICK_SECS)) * 1000;
// Jede Frage kann eigene Zeit haben (Zeichnen dauert länger). Liefert Start und Dauer jeder Frage.
function quickPlan(it) { let t = 0; return (it.qs || []).map(x => { const d = x.secs ? Math.max(5, Math.min(120, Number(x.secs))) * 1000 : quickMs(it); const r = { start: t, ms: d }; t += d; return r; }); }
function quickIndex(it, e) { const P = quickPlan(it); let k = P.findIndex(p => e < p.start + p.ms); if (k < 0) k = P.length; return { k, P }; }
// Zeichnung: Striche als Zahlenlisten [x, y, x, y, …] im Raster 0 bis 200
function cleanDrawing(v) {
  if (!Array.isArray(v) || !v.length || v.length > 300) return null;
  let total = 0; const out = [];
  for (const s of v) { if (!Array.isArray(s) || s.length < 2 || s.length % 2) return null; total += s.length; if (total > 12000) return null;
    const pts = s.map(n => Math.max(0, Math.min(200, Math.round(Number(n) || 0)))); out.push(pts); }
  return out;
}
const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : NaN; };

// mode: 'teams' (zwei Teams) oder 'solo' (jeder gegen jeden, Punkte pro Spieler in pscores)
function fresh(themeKey, mode) {
  return { theme: themeKey, mode: mode === 'solo' ? 'solo' : 'teams', phase: 'lobby', g: 0, i: 0, scores: [0, 0], pscores: {}, pwins: {}, players: [],
    ans: {}, buzz: null, locked: [], itemWins: [0, 0], playStart: 0, pauseAt: null, paused: 0,
    taps: {}, live: ['', ''], res: null, gameWinners: [], musicUntil: 0, fireAt: 0, rev: 0, hunt: null, huntUsed: [], draw: null, drawn: [], who: null, whoUsed: [] };
}

class Game {
  constructor({ show, themes, state, now }) {
    this.show = show;
    this.themes = themes;
    this.now = now || Date.now;
    const def = themes[show.theme] ? show.theme : Object.keys(themes)[0];
    this.S = state && state.players ? { ...fresh(def, show.mode), ...state } : fresh(def, show.mode);
    if (!this.themes[this.S.theme]) this.S.theme = def;
    // Bibliothek: alle Spiele des Inhaltspakets. Der Ablauf der Show (S.games) ist eine bearbeitbare Kopie davon.
    const seen = new Set();
    this.library = [...show.games, ...(show.extra || [])].filter(g => { const ok = g.id && !seen.has(g.id); if (ok) seen.add(g.id); return ok; });
    if (!Array.isArray(this.S.games) || !this.S.games.length) this.S.games = clone(show.games);
    // Alte Fassung der 5 Leichten (Multiple Choice ohne Zeitangabe) durch die neue ersetzen
    const q5 = this.library.find(g => g.id === 'leichte5');
    if (q5) this.S.games.forEach((g, k) => { if (g.type === 'quick' && /^leichte5/.test(g.id || '') && g.items.every(it => !it.secs)) this.S.games[k] = { ...clone(q5), id: g.id }; });
    // Lieder raten lief früher nur mit der Spieluhr: Ablauf auf echte Songs umstellen, solange nichts selbst eingetragen wurde.
    // Ein unveränderter Standard-Ablauf bekommt außerdem „Weihnachtsfilme raten“ dahinter.
    const songs = this.library.find(g => g.id === 'lieder'), films = this.library.find(g => g.id === 'filme-raten');
    if (songs && songs.items.some(it => it.yt)) {
      const OLD_MELODIES = ['jingle', 'stille', 'morgen'];
      this.S.games.forEach((g, k) => { if (g.id === 'lieder' && g.items.every(it => !it.yt && OLD_MELODIES.includes(it.melody))) this.S.games[k] = clone(songs); });
      const OLD_DEFAULT = 'welt leichte5 lieder wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm';
      const at = this.S.games.findIndex(g => g.id === 'lieder');
      if (films && this.S.phase === 'lobby' && this.S.games.map(g => g.id).join(' ') === OLD_DEFAULT) this.S.games.splice(at + 1, 0, clone(films));
    }
    // Unveränderter Standard-Ablauf: Baum-Jagd als Finale anhängen
    const hunt = this.library.find(g => g.id === 'baumjagd');
    if (hunt && this.S.phase === 'lobby' && this.S.games.map(g => g.id).join(' ') === 'welt leichte5 lieder filme-raten wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm') this.S.games.push(clone(hunt));
    // Standard-Ablauf von gestern: neue Reihenfolge in Blöcken, neue Spiele dazu. Eigene Fragen in vorhandenen Spielen bleiben.
    if (this.S.phase === 'lobby' && OLD_DEFAULTS.includes(this.S.games.map(g => g.id).join(' '))) {
      const old = this.S.games;
      this.S.games = show.games.map(g => { const o = old.find(x => x.id === g.id); const n = o ? { ...o } : clone(g); if (g.block) n.block = g.block; else delete n.block; return n; });
    }
    // Gespeicherte Abläufe: doppelte Rentier-Frage beim Schätzen (steht schon in den 5 Leichten) und missverständliche Zeitstrahl-Frage ersetzen
    const est = this.library.find(g => g.id === 'schaetzen'), line = this.library.find(g => g.id === 'zeitstrahl');
    this.S.games.forEach(g => {
      if (g.id === 'schaetzen' && est) g.items = g.items.map((it, k) => it.q === 'Wie viele Rentiere ziehen den Schlitten, Rudolph mitgezählt?' && est.items[k] ? clone(est.items[k]) : it);
      if (g.id === 'zeitstrahl' && line) g.items.forEach(it => { if (it.q === 'Welches Lied ist am ältesten?') it.q = line.items[0].q; });
    });
    if (this.S.g >= this.S.games.length) this.S.g = 0;
    // Der Schlüssel für die Baum-Codes bleibt über Neustarts gleich, damit gedruckte Bäume gültig bleiben
    if (!this.S.huntSeed) this.S.huntSeed = crypto.randomBytes(8).toString('hex');
  }

  get games() { return this.S.games; }

  get T() { return this.themes[this.S.theme]; }
  get game() { return this.games[this.S.g]; }
  get item() { return this.game.items[this.S.i] || this.game.items[0]; }
  player(id) { return this.S.players.find(p => p.id === id); }
  joined() { return this.S.players.filter(p => p.joined); }
  teamName(t) { return this.T.teams[t]; }
  elapsed() { return this.now() - this.S.playStart; }
  get solo() { return this.S.mode === 'solo'; }

  // Code unter dem Baum: dreistellig, aus Nummer und Schlüssel berechnet
  huntCode(n) { const h = crypto.createHash('sha256').update(this.S.huntSeed + ':' + n).digest(); return String(100 + (h.readUInt32BE(0) % 900)); }
  huntTrees() { const it = this.games.find(g => g.type === 'hunt'); return Math.max(10, Math.min(200, Number(it && it.items[0] && it.items[0].trees) || 60)); }
  // Wartezeit je Team oder Spieler: Rückstand auf den Ersten mal Sekunden pro Punkt, gedeckelt
  huntDelays(it) {
    const per = Math.max(0, Number(it.perPoint ?? 3)), max = Math.max(0, Number(it.max ?? 60)), d = {};
    if (this.solo) { const J = this.joined(), top = Math.max(0, ...J.map(p => this.S.pscores[p.id] || 0)); J.forEach(p => { d[p.id] = Math.min(max, (top - (this.S.pscores[p.id] || 0)) * per); }); }
    else { const top = Math.max(...this.S.scores); [0, 1].forEach(t => { d[t] = Math.min(max, (top - this.S.scores[t]) * per); }); }
    return d;
  }
  huntDelay(pid) { const H = this.S.hunt, p = this.player(pid); if (!H || !p) return 0; return (this.solo ? H.delays[pid] : H.delays[p.team]) || 0; }

  resetItem() {
    const t = this.now();
    // Plätzchen-Alarm: der Moment, in dem die Plätzchen fertig sind, ist zufällig
    const fireAt = this.game && this.game.type === 'react' ? t + 2500 + Math.round(Math.random() * 5000) : 0;
    Object.assign(this.S, { qfix: {}, pauseAt: null, paused: 0, ans: {}, buzz: null, locked: [], playStart: t, taps: {}, live: ['', ''], res: null, musicUntil: 0, fireAt, hunt: null, draw: null, who: null });
    if (this.game && this.game.type === 'hunt' && this.S.phase === 'play') {
      const it = this.item, n = this.huntTrees(), used = this.S.huntUsed || (this.S.huntUsed = []);
      let free = Array.from({ length: n }, (_, k) => k + 1).filter(x => !used.includes(x)); if (!free.length) { used.length = 0; free = Array.from({ length: n }, (_, k) => k + 1); }
      const target = free[crypto.randomInt(free.length)]; used.push(target);
      this.S.hunt = { target, delays: this.huntDelays(it), locks: {} };
    }
    if (this.game && this.game.type === 'draw' && this.S.phase === 'play') this.S.draw = { painter: this.pickPainter(), st: [] };
    if (this.game && this.game.type === 'who' && this.S.phase === 'play') this.S.who = { stage: 'write', texts: {}, author: null };
  }

  // Montagsmaler: wer malt? Im Teammodus abwechselnd die Teams, sonst reihum. Wer am seltensten dran war, kommt zuerst.
  pickPainter(skip) {
    const J = this.joined().filter(p => p.online !== false || !this.joined().some(x => x.online));
    let pool = this.solo ? J : J.filter(p => p.team === this.S.i % 2);
    if (!pool.length) pool = J;
    if (pool.length > 1 && skip) pool = pool.filter(p => p.id !== skip);
    if (!pool.length) return null;
    const used = this.S.drawn || (this.S.drawn = []), cnt = p => used.filter(x => x === p.id).length;
    const least = Math.min(...pool.map(cnt)), cand = pool.filter(p => cnt(p) === least);
    const pick = cand[crypto.randomInt(cand.length)];
    used.push(pick.id);
    return pick.id;
  }
  drawSecs() { return Math.max(15, Math.min(180, Number(this.item.secs) || DRAW_SECS)); }
  // Spiel k beginnt einen neuen Block (Name) oder nicht (null)
  blockAt(k) { const g = this.games[k]; return g && g.block ? g.block : null; }

  // ---------- Spieler ----------
  // Gleicher Name? Groß/klein und Leerzeichen zählen nicht
  sameName(name, except) { const k = norm(name); return this.S.players.find(p => p !== except && norm(p.name) === k); }

  join(token, name, team) {
    let p = token && this.S.players.find(p => p.token === token);
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
    if (!p && name) {
      // Gleicher Name wie ein Spieler, der gerade offline ist: Das ist vermutlich dieselbe Person auf neuem Handy oder nach gelöschtem Browser. Sie bekommt ihren Platz samt Punkten zurück.
      const twin = this.sameName(name);
      if (twin && twin.online) return { error: `„${twin.name}“ spielt schon mit. Bitte nimm einen anderen Namen, zum Beispiel mit Initiale.` };
      if (twin) { twin.token = crypto.randomBytes(16).toString('hex'); p = twin; }
    }
    if (p && name && name !== p.name) { const twin = this.sameName(name, p); if (twin) return { error: `„${twin.name}“ gibt es schon. Bitte nimm einen anderen Namen.` }; }
    if (!p) {
      if (!name) return { error: 'Bitte gib einen Namen ein.' };
      if (this.S.players.length >= MAX_PLAYERS) return { error: 'Die Show ist voll.' };
      const counts = [0, 1].map(t => this.S.players.filter(x => x.team === t).length);
      const tm = team === 0 || team === 1 ? team : (counts[0] <= counts[1] ? 0 : 1);
      p = { id: 'p' + crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), name, team: tm, joined: true };
      this.S.players.push(p);
    } else {
      if (name) p.name = name;
      if (team === 0 || team === 1) p.team = team;
      p.joined = true;
    }
    this.S.rev++;
    return { player: p };
  }

  // ---------- Aktionen ----------
  // role: 'gm' | 'player'; pid: Spieler-ID bei role 'player'
  act(role, pid, type, arg) {
    const fn = role === 'gm' ? GM[type] : PL[type];
    if (!fn) return { error: 'Unbekannte Aktion' };
    if (role === 'player' && !this.player(pid)) return { error: 'Unbekannter Spieler' };
    const out = fn.call(this, pid, arg);
    if (out && out.error) return out;
    this.S.rev++;
    return out || { ok: true };
  }

  answer(pid, v) {
    if (this.S.phase !== 'play' || !ANSWER_TYPES.includes(this.game.type)) return { error: 'Gerade keine Antwort möglich' };
    if (this.S.ans[pid] !== undefined) return { error: 'Schon geantwortet' };
    this.S.ans[pid] = v;
  }

  reveal() {
    if (this.S.phase !== 'play') return { error: 'Nichts aufzulösen' };
    const S = this.S;
    if (S.pauseAt) { S.paused += this.now() - S.pauseAt; S.pauseAt = null; }
    S.buzz = null;
    S.res = this.evaluate();
    S.itemWins[0] += S.res.inc[0]; S.itemWins[1] += S.res.inc[1];
    for (const [pid, r] of Object.entries(S.res.players)) if (r.ok) S.pwins[pid] = (S.pwins[pid] || 0) + 1;
    S.phase = 'reveal';
  }

  award(t) {
    const S = this.S;
    if (S.phase !== 'result' && S.phase !== 'intro') return { error: 'Gerade keine Wertung' };
    if (this.solo) {
      // Einzelspieler: Punkte an einen oder mehrere Spieler (bei Gleichstand)
      const ids = (Array.isArray(t) ? t : t ? [t] : []).filter(id => this.player(id));
      ids.forEach(id => { S.pscores[id] = (S.pscores[id] || 0) + S.g + 1; });
      S.gameWinners[S.g] = ids.length ? ids : null;
    } else {
      t = t === 0 || t === 1 ? t : null;
      if (t !== null) S.scores[t] += S.g + 1;
      S.gameWinners[S.g] = t;
    }
    if (S.g < this.games.length - 1) { S.g++; S.i = 0; S.itemWins = [0, 0]; S.pwins = {}; S.phase = this.blockAt(S.g) ? 'break' : 'intro'; this.resetItem(); }
    else S.phase = 'final';
  }

  // Wer war's?: eine Antwort zufällig auswählen (bevorzugt von jemandem, der noch nicht dran war) und zum Raten zeigen
  whoShow() {
    const S = this.S, Wh = S.who;
    if (S.phase !== 'play' || this.game.type !== 'who' || !Wh || Wh.stage !== 'write') return { error: 'Gerade nichts zu zeigen' };
    const ids = Object.keys(Wh.texts).filter(id => this.player(id)); if (!ids.length) return { error: 'Noch hat niemand geschrieben' };
    const used = S.whoUsed || (S.whoUsed = []), fresh = ids.filter(id => !used.includes(id)), pool = fresh.length ? fresh : ids;
    Wh.author = pool[crypto.randomInt(pool.length)]; used.push(Wh.author);
    Wh.stage = 'guess'; S.ans = {}; S.playStart = this.now();
  }

  evaluate() {
    const S = this.S, g = this.game, it = this.item, res = { players: {}, inc: [0, 0], answer: '' };
    const PLs = this.joined();
    const mark = (p, ok, text) => { res.players[p.id] = { ok, text }; if (ok) res.inc[p.team]++; };
    if (g.type === 'mc' || g.type === 'music') {
      res.answer = it.o[it.a];
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === it.a, v === undefined ? 'keine Antwort' : it.o[v]); });
    } else if (g.type === 'tf') {
      res.answer = it.a ? 'Wahr' : 'Gelogen';
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === it.a, v === undefined ? 'keine Antwort' : (v ? 'Wahr' : 'Gelogen')); });
    } else if (g.type === 'draw') {
      const D = S.draw || {}, pa = this.player(D.painter), got = PLs.some(p => S.ans[p.id] === true);
      res.answer = it.a; res.painter = D.painter || null;
      PLs.forEach(p => { if (p.id === D.painter) { if (this.solo) mark(p, got, got ? 'hat gemalt, wurde erraten' : 'hat gemalt, keiner kam drauf'); else res.players[p.id] = { ok: false, text: 'hat gemalt' }; return; }
        const v = S.ans[p.id]; mark(p, v === true, v === undefined ? 'nicht gebuzzert' : v ? 'richtig geraten' : 'falsch geraten'); });
      if (pa && !this.solo && !got) res.players[pa.id].text = 'hat gemalt, keiner kam drauf';
    } else if (g.type === 'who') {
      const Wh = S.who || {}, au = this.player(Wh.author);
      res.answer = au ? `Das war ${au.name}` : 'Niemand hat etwas geschrieben';
      res.text = Wh.author ? Wh.texts[Wh.author] : ''; res.author = Wh.author || null;
      const right = PLs.filter(p => p.id !== Wh.author && S.ans[p.id] === Wh.author);
      PLs.forEach(p => { if (p.id === Wh.author) { mark(p, !right.length, right.length ? `wurde von ${right.length} erkannt` : 'hat alle reingelegt'); return; }
        const v = S.ans[p.id], q = v && this.player(v); mark(p, v === Wh.author, v === undefined ? 'keine Antwort' : 'getippt: ' + (q ? q.name : '?')); });
    } else if (BUZZ_TYPES.includes(g.type)) {
      res.answer = it.a;
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === true, v === undefined ? 'nicht gebuzzert' : (v ? 'richtig beantwortet' : 'falsch beantwortet')); });
    } else if (g.type === 'quick') {
      const qs = it.qs || [];
      res.answer = qs.map((x, k) => `${k + 1}. ${quickAnswer(x)}`).join(' · ');
      // Pro Spieler und Frage: richtig? Der Spielleiter kann das bei offenen Antworten umstellen (S.qfix)
      res.quick = {};
      const sc = PLs.map(p => { const a = S.ans[p.id]; if (!a) return null; let n = 0, ms = 0; const row = res.quick[p.id] = {};
        qs.forEach((x, k) => { const v = a[k]; if (!v) return;
          const fix = (S.qfix || {})[p.id + ':' + k], ok = fix !== undefined ? fix : quickRight(x, v[0]);
          row[k] = { v: x.o ? x.o[v[0]] : v[0], ok, draw: !!x.draw };
          if (ok) { n++; ms += v[1]; } }); return { n, ms }; });
      const valid = sc.filter(Boolean), bestN = valid.length ? Math.max(...valid.map(x => x.n)) : 0;
      const bestMs = Math.min(...valid.filter(x => x.n === bestN).map(x => x.ms));
      // Zeit mit zwei Nachkommastellen, damit ein Gleichstand bei 0,1 s nicht wie ein Fehler aussieht
      PLs.forEach((p, k) => { const x = sc[k];
        mark(p, !!x && bestN > 0 && x.n === bestN && x.ms === bestMs, x ? `${x.n} von ${qs.length} richtig${x.n ? ' · ' + (x.ms / 1000).toFixed(2).replace('.', ',') + ' s' : ''}` : 'keine Antwort'); });
    } else if (g.type === 'hunt') {
      const H = S.hunt || {}, tm = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
      res.answer = `Baum ${H.target} · Code ${H.target ? this.huntCode(H.target) : '–'}`;
      PLs.forEach(p => mark(p, H.winner === p.id, H.winner === p.id ? `gefunden nach ${tm(S.ans[p.id] || 0)}` : '–'));
    } else if (g.type === 'react') {
      const ok = PLs.map(p => S.ans[p.id]).filter(v => typeof v === 'number' && v >= 0), best = ok.length ? Math.min(...ok) : null;
      PLs.forEach(p => { const v = S.ans[p.id];
        mark(p, best !== null && v === best, v === undefined ? 'nicht gedrückt' : v < 0 ? 'zu früh, verbrannt' : `${v} ms`); });
      // Der Fernseher zeigt „Gewonnen hat: …“, also den Namen statt einer allgemeinen Regel
      const W = best === null ? [] : PLs.filter(p => S.ans[p.id] === best);
      res.answer = W.length ? `${W.map(p => p.name).join(', ')} · ${best} ms` : 'niemand';
    } else if (g.type === 'live' && this.solo) {
      // Einzelspieler: der Spielleiter tippt an, wer die Live-Aufgabe gewonnen hat
      const win = Array.isArray(S.live) ? S.live : [];
      res.answer = win.length ? 'Gewonnen: ' + PLs.filter(p => win.includes(p.id)).map(p => p.name).join(', ') : 'Niemand gewinnt';
      PLs.forEach(p => mark(p, win.includes(p.id), win.includes(p.id) ? 'gewonnen' : '–'));
      res.live = true;
    } else if (g.type === 'live') {
      const v = S.live.map(num);
      res.answer = 'Gemessen: ' + [0, 1].map(t => `${this.teamName(t)} ${S.live[t] || '–'} ${it.unit}`).join(' · ');
      if (!isNaN(v[0]) && !isNaN(v[1])) { if (v[0] >= v[1]) res.inc[0]++; if (v[1] >= v[0]) res.inc[1]++; }
      else if (!isNaN(v[0])) res.inc[0]++; else if (!isNaN(v[1])) res.inc[1]++;
      res.live = true;
    } else {
      const push = PUSH_TYPES.includes(g.type);
      const raw = p => push ? (S.taps[p.id] || 0) : S.ans[p.id];
      const score = p => {
        const v = raw(p); if (v === undefined) return null;
        if (g.type === 'estimate') return -Math.abs(v - it.a);
        if (g.type === 'stop10') return -Math.abs(v - 10000);
        if (push) return v > 0 ? v : null;
        return v.filter((x, k) => x === k).length;
      };
      const sc = PLs.map(score), valid = sc.filter(x => x !== null), best = valid.length ? Math.max(...valid) : null;
      // Schlitten und Schneekugel: wer vorne liegt, mit Anzahl
      const pushWinner = () => { const W = best === null ? [] : PLs.filter((p, k) => sc[k] === best);
        return W.length ? `${W.map(p => p.name).join(', ')} · ${best}× ${g.type === 'shake' ? 'geschüttelt' : 'getippt'}` : 'niemand'; };
      PLs.forEach((p, k) => {
        const v = raw(p); let text;
        if (v === undefined) text = 'keine Antwort';
        else if (g.type === 'estimate') text = `${fmt(v)} ${it.unit || ''} · ${fmt(Math.abs(v - it.a))} daneben`.replace('  ', ' ');
        else if (g.type === 'stop10') text = `${(v / 1000).toFixed(2).replace('.', ',')} s`;
        else if (push) text = g.type === 'shake' ? `${v}× geschüttelt` : `${v}× getippt`;
        else text = `${sc[k]} von ${it.list.length} richtig platziert`;
        mark(p, best !== null && sc[k] === best, text);
      });
      res.answer = g.type === 'estimate' ? `${fmt(it.a)} ${it.unit || ''}`.trim() : g.type === 'stop10' ? '10,00 Sekunden'
        : push ? pushWinner() : it.list.map((s, k) => `${it.years[k]}\u00a0${s}`).join('\u00a0· ');
    }
    return res;
  }

  // ---------- Sichten je Rolle ----------
  // Lösungen bleiben auf dem Server, bis aufgelöst wird. Fernseher und Handys sehen nur, was sie anzeigen.
  // Angaben aus der Bibliothek ergänzen (Regeln für Einzelspieler, Symbol statt Bild), auch für Abläufe, die vor dieser Fassung gespeichert wurden
  look(g) {
    const lib = this.library.find(x => g.id === x.id || String(g.id || '').startsWith(x.id + '-')) || {};
    const same = lib.rules === g.rules;
    const rulesSolo = g.rulesSolo || (same ? lib.rulesSolo : '') || '';
    // Früher teilten sich alle Live-Spiele das Turm-Bild; jetzt haben sie eigene Symbole
    const oldImg = lib.icon && g.img === '/assets/games/live.webp';
    return { shownRules: this.solo && rulesSolo ? rulesSolo : g.rules, icon: g.icon || (oldImg ? lib.icon : null), img: oldImg ? null : g.img || null };
  }

  publicGame(g, k, role) {
    const cur = k === this.S.g;
    const out = { type: g.type, title: g.title, cat: g.cat, rules: g.rules, n: g.items.length, block: g.block || null, ...this.look(g) };
    if (cur) out.items = g.items.map(it => {
      const c = { ...it }; delete c.a; delete c.years;
      if (c.qs) c.qs = c.qs.map(({ a, acc, ...x }) => x);
      // start/end sind bei YouTube die Ausschnittzeiten (geheim), beim Zeitstrahl aber die Startreihenfolge (brauchen die Handys)
      if (role === 'player') { delete c.img; delete c.melody; if (g.type !== 'sort') { delete c.start; delete c.end; } delete c.yt; }
      return c;
    });
    return out;
  }

  view(role, pid) {
    const S = this.S;
    const players = S.players.map(({ id, name, team, joined, online }) => ({ id, name, team, joined, online: !!online }));
    const v = {
      role, serverNow: this.now(), rev: S.rev, mode: S.mode, pscores: S.pscores, pwins: S.pwins,
      show: { title: this.show.title, contentPack: this.show.contentPack, total: this.games.length },
      theme: S.theme, themes: this.themes,
      phase: S.phase, g: S.g, i: S.i, scores: S.scores, players, buzz: S.buzz, locked: S.locked,
      itemWins: S.itemWins, playStart: S.playStart, pauseAt: S.pauseAt, paused: S.paused,
      taps: S.taps, res: S.res, gameWinners: S.gameWinners, musicUntil: S.musicUntil, fireAt: S.fireAt,
      answered: Object.keys(S.ans).filter(k => S.ans[k] !== undefined),
      consts: { REVEAL_MS, TAP_MS, QUICK_SECS },
      hunt: S.hunt ? { target: S.hunt.target, delays: S.hunt.delays, winner: S.hunt.winner || null } : null,
      draw: S.draw ? { painter: S.draw.painter, st: S.draw.st, secs: this.drawSecs() } : null,
      who: S.who ? { stage: S.who.stage, wrote: Object.keys(S.who.texts), text: S.who.author ? S.who.texts[S.who.author] : '' } : null
    };
    // Pause vor einem Block mit Baum-Jagd: schon mal zeigen, wer wie lange warten müsste
    if (S.phase === 'break') { for (let k = S.g; k < this.games.length && (k === S.g || !this.blockAt(k)); k++) if (this.games[k].type === 'hunt') { v.huntPreview = this.huntDelays(this.games[k].items[0] || {}); break; } }
    if (role === 'gm') {
      v.games = this.games.map(g => ({ ...g, n: g.items.length, ...this.look(g) }));
      v.library = this.library.map(g => ({ id: g.id, type: g.type, title: g.title, cat: g.cat, rules: g.rules, n: g.items.length, ...this.look(g) }));
      v.melodies = Object.keys(MELODIES);
      v.ans = S.ans;
      v.live = S.live;
      if (S.hunt) v.hunt.code = this.huntCode(S.hunt.target);
      if (S.draw) v.draw.word = this.item.a;
      if (S.who) { v.who.author = S.who.author; v.who.texts = S.who.texts; }
      // Druckliste für die Bäume, nur wenn eine Baum-Jagd im Ablauf ist
      if (this.games.some(g => g.type === 'hunt')) v.huntList = Array.from({ length: this.huntTrees() }, (_, k) => [k + 1, this.huntCode(k + 1)]);
    } else {
      v.games = this.games.map((g, k) => this.publicGame(g, k, role));
      if (S.phase === 'reveal' || S.phase === 'result' || S.phase === 'final') v.games[S.g] = { ...v.games[S.g], items: this.games[S.g].items.map(it => { const c = { ...it }; if (role === 'player') delete c.img; return c; }) };
      if (role === 'player') { v.me = pid; v.myAns = S.ans[pid];
        // Nur der Maler sieht den Begriff, nur der Autor weiß, dass es seine Antwort ist
        if (S.draw && S.draw.painter === pid && S.phase === 'play') v.draw.word = this.item.a;
        if (S.who) { v.who.mine = S.who.texts[pid] || ''; v.who.isAuthor = S.who.author === pid; } }
      if (S.who && (S.phase === 'reveal' || S.phase === 'result')) v.who.author = S.who.author;
    }
    return v;
  }
}

// ---------- Spieler-Aktionen ----------
const PL = {
  mc(pid, v) { const it = this.item; v = Number(v); if (!Number.isInteger(v) || v < 0 || v >= (it.o || []).length) return { error: 'Ungültige Antwort' }; return this.answer(pid, v); },
  tf(pid, v) { return this.game.type === 'tf' ? this.answer(pid, v === true || v === 1 || v === '1') : { error: 'Falsches Spiel' }; },
  est(pid, v) { if (this.game.type !== 'estimate') return { error: 'Falsches Spiel' }; v = num(v); if (isNaN(v)) return { error: 'Bitte eine Zahl eingeben' }; return this.answer(pid, v); },
  stop(pid, v) {
    if (this.game.type !== 'stop10') return { error: 'Falsches Spiel' };
    // Das Handy misst selbst (mit Server-Uhrabgleich), damit WLAN-Verzögerung nicht zählt. Unplausible Werte nimmt der Server selbst.
    const server = this.elapsed(); v = num(v);
    if (isNaN(v) || v < 0 || Math.abs(v - server) > 1500) v = server;
    return this.answer(pid, Math.round(v));
  },
  sort(pid, order) {
    const it = this.item; if (this.game.type !== 'sort') return { error: 'Falsches Spiel' };
    const n = it.list.length;
    if (!Array.isArray(order) || order.length !== n || new Set(order).size !== n || order.some(x => !Number.isInteger(x) || x < 0 || x >= n)) return { error: 'Ungültige Reihenfolge' };
    return this.answer(pid, order.slice());
  },
  buzz(pid) {
    const S = this.S;
    if (S.phase !== 'play' || !BUZZ_TYPES.includes(this.game.type)) return { error: 'Gerade kein Buzzer' };
    if (S.buzz || S.locked.includes(pid)) return { error: 'Zu spät' };
    if (S.draw && S.draw.painter === pid) return { error: 'Du malst gerade' };
    S.buzz = pid; S.pauseAt = this.now();
    return { ok: true, buzzed: true };
  },
  tap(pid, count) {
    const S = this.S, type = this.game.type;
    if (S.phase !== 'play' || !PUSH_TYPES.includes(type)) return { error: 'Gerade kein Tippen' };
    const e = this.elapsed(); if (e < 0 || e > TAP_MS + TAP_GRACE_MS) return { error: 'Zeit um' };
    const cap = Math.ceil(Math.min(e, TAP_MS) / 1000 * (type === 'shake' ? MAX_SHAKES_PER_SEC : MAX_TAPS_PER_SEC)) + 2;
    const n = Math.min(Math.max(0, Math.floor(num(count) || 0)), cap);
    if (n > (S.taps[pid] || 0)) S.taps[pid] = n;
    return { ok: true, quiet: true };
  },
  // Die 5 Leichten: pro Frage ein Zeitfenster, Antwort zählt nur im eigenen Fenster
  quick(pid, arg) {
    const S = this.S, it = this.item;
    if (S.phase !== 'play' || this.game.type !== 'quick') return { error: 'Gerade keine Schnellrunde' };
    const e = this.elapsed(), { k, P } = quickIndex(it, e), qs = it.qs || [];
    const want = Number(arg && arg.k);
    // kleine Gnadenfrist, falls die Antwort genau beim Wechsel ankommt (Zeichnungen etwas länger)
    const grace = qs[want] && qs[want].draw ? 2500 : 600;
    const kk = want === k || (want === k - 1 && P[k] && e - P[k].start < grace) || (want === qs.length - 1 && k === qs.length && e - P[want].start - P[want].ms < grace) ? want : -1;
    if (e < 0 || kk < 0 || kk >= qs.length) return { error: k >= qs.length ? 'Zeit um' : 'Diese Frage ist schon vorbei' };
    const x = qs[kk]; let v;
    if (x.draw) { v = cleanDrawing(arg && arg.v); if (!v) return { error: 'Zeichnung fehlt oder ist zu groß' }; }
    else if (x.o) { v = Number(arg && arg.v); if (!Number.isInteger(v) || v < 0 || v >= x.o.length) return { error: 'Ungültige Antwort' }; }
    else { v = str(arg && arg.v, 60); if (!v) return { error: 'Bitte eine Antwort eintippen' }; }
    const a = S.ans[pid] || (S.ans[pid] = {});
    if (a[kk]) return { error: 'Schon geantwortet' };
    a[kk] = [v, Math.max(0, Math.min(P[kk].ms, e - P[kk].start))];
    return { ok: true, quiet: true };
  },
  // Plätzchen-Alarm: das Handy misst die Reaktionszeit selbst, der Server prüft grob nach
  react(pid, ms) {
    const S = this.S;
    if (S.phase !== 'play' || this.game.type !== 'react') return { error: 'Gerade kein Plätzchen-Alarm' };
    if (S.ans[pid] !== undefined) return { error: 'Schon gedrückt' };
    const server = this.now() - S.fireAt; let v = num(ms);
    if (server < -300) v = -1;
    else if (isNaN(v) || Math.abs(v - server) > 1500) v = server;
    S.ans[pid] = v < 0 ? -1 : Math.round(v);
  },
  // Baum-Jagd: Code vom gefundenen Baum eingeben. Der Erste mit dem richtigen Code gewinnt den Durchgang.
  hunt(pid, code) {
    const S = this.S, H = S.hunt;
    if (S.phase !== 'play' || this.game.type !== 'hunt' || !H) return { error: 'Gerade keine Baum-Jagd' };
    const e = this.elapsed();
    if (e < this.huntDelay(pid) * 1000 - 500) return { error: 'Du bist noch nicht freigegeben' };
    if ((H.locks[pid] || 0) > this.now()) return { error: 'Kurz warten, dann nochmal versuchen' };
    code = String(code ?? '').replace(/\D/g, '');
    if (code !== this.huntCode(H.target)) { H.locks[pid] = this.now() + HUNT_LOCK_MS; return { error: `Falscher Code. Das ist nicht Baum ${H.target}.` }; }
    S.ans[pid] = Math.round(e); H.winner = pid;
    return this.reveal();
  },
  // Montagsmaler: der Maler schickt seine Striche, der Fernseher zeigt sie live
  strokes(pid, st) {
    const S = this.S, D = S.draw;
    if (S.phase !== 'play' || this.game.type !== 'draw' || !D) return { error: 'Gerade nichts zu malen' };
    if (D.painter !== pid) return { error: 'Du malst gerade nicht' };
    const c = Array.isArray(st) && !st.length ? [] : cleanDrawing(st); if (!c) return { error: 'Zeichnung ist zu groß' };
    D.st = c; return { ok: true, quiet: true };
  },
  // Wer war's?: erst schreibt jeder eine Antwort, dann raten alle, von wem die gezeigte stammt
  whoWrite(pid, text) {
    const S = this.S, Wh = S.who;
    if (S.phase !== 'play' || this.game.type !== 'who' || !Wh || Wh.stage !== 'write') return { error: 'Gerade nichts zu schreiben' };
    text = String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, 80); if (!text) return { error: 'Bitte etwas schreiben' };
    if (Wh.texts[pid]) return { error: 'Schon abgegeben' };
    Wh.texts[pid] = text;
    // Alle haben geschrieben: gleich weiter zum Raten
    const J = this.joined(); if (J.length >= 2 && J.every(p => Wh.texts[p.id])) return this.whoShow();
  },
  whoPick(pid, target) {
    const S = this.S, Wh = S.who;
    if (S.phase !== 'play' || this.game.type !== 'who' || !Wh || Wh.stage !== 'guess') return { error: 'Gerade nichts zu raten' };
    if (pid === Wh.author) return { error: 'Das ist deine Antwort' };
    if (!this.player(target) || target === pid) return { error: 'Bitte jemand anderen wählen' };
    if (S.ans[pid] !== undefined) return { error: 'Schon geantwortet' };
    S.ans[pid] = target;
  },
  rename(pid, name) { const p = this.player(pid); name = String(name || '').trim().slice(0, 16); if (!name) return { error: 'Name fehlt' }; if (this.sameName(name, p)) return { error: 'Den Namen gibt es schon' }; p.name = name; }
};

// ---------- Spielleiter-Aktionen ----------
const GM = {
  start() { if (this.S.phase !== 'lobby') return { error: 'Läuft schon' }; Object.assign(this.S, { phase: this.blockAt(0) ? 'break' : 'intro', g: 0, i: 0, itemWins: [0, 0] }); },
  // Pause mit Zwischenstand vor einem neuen Block beenden: weiter zur Spielkarte
  go() { if (this.S.phase !== 'break') return { error: 'Gerade keine Pause' }; this.S.phase = 'intro'; },
  // Montagsmaler: jemand anderes malt (Handy leer, Kind will nicht …). Zeit startet neu.
  drawSwap() {
    const S = this.S; if (S.phase !== 'play' || this.game.type !== 'draw' || !S.draw) return { error: 'Gerade kein Montagsmaler' };
    if (S.buzz) return { error: 'Erst die Antwort werten' };
    S.draw = { painter: this.pickPainter(S.draw.painter), st: [] }; S.playStart = this.now(); S.paused = 0; S.pauseAt = null; S.locked = []; S.ans = {};
  },
  whoShow() { return this.whoShow(); },
  play() { if (this.S.phase !== 'intro') return { error: 'Erst die Spielkarte zeigen' }; this.S.i = 0; this.S.phase = 'play'; this.resetItem(); },
  // Abspielen auf dem Fernseher: YouTube-Ausschnitt (Song, Filmszene, Filmmusik) oder die Spieluhr-Melodie
  melody() {
    const it = this.item, type = this.game.type;
    if (this.S.phase !== 'play' && this.S.phase !== 'reveal') return { error: 'Gerade nichts abzuspielen' };
    if (it.yt && (type === 'music' || type === 'mc')) {
      const start = Number(it.start) || 0, end = Number(it.end) > start ? Number(it.end) : start + 20;
      this.S.musicUntil = this.now() + (end - start) * 1000 + 1500;
      return { ok: true, media: { yt: it.yt, start, end, video: !!it.video, key: `${this.S.g}-${this.S.i}` } };
    }
    if (type !== 'music' || !MELODIES[it.melody]) return { error: 'Keine Melodie' };
    this.S.musicUntil = this.now() + melodyMs(it.melody);
    return { ok: true, melody: it.melody };
  },
  judge(_, ok) {
    const S = this.S, pid = S.buzz; if (!pid) return { error: 'Niemand hat gebuzzert' };
    ok = ok === true || ok === 1 || ok === '1';
    S.ans[pid] = ok;
    if (ok) return this.reveal();
    S.locked.push(pid); S.buzz = null;
    if (S.pauseAt) { S.paused += this.now() - S.pauseAt; S.pauseAt = null; }
    if (this.joined().every(p => S.locked.includes(p.id) || (S.draw && S.draw.painter === p.id))) return this.reveal();
  },
  reveal() { if (this.S.who && this.S.who.stage === 'write') return { error: 'Erst eine Antwort zum Raten zeigen' }; return this.reveal(); },
  // Die 5 Leichten: offene Antwort von Hand als richtig oder falsch werten, Ergebnis wird neu berechnet
  quickJudge(_, arg) {
    const S = this.S;
    if (S.phase !== 'reveal' || this.game.type !== 'quick' || !S.res) return { error: 'Gerade nichts zu werten' };
    const pid = arg && arg.pid, k = Number(arg && arg.k);
    if (!this.player(pid) || !(S.ans[pid] || {})[k]) return { error: 'Keine Antwort' };
    (S.qfix || (S.qfix = {}))[pid + ':' + k] = !!(arg.ok === true || arg.ok === '1' || arg.ok === 1);
    const old = S.res;
    S.itemWins[0] -= old.inc[0]; S.itemWins[1] -= old.inc[1];
    for (const [id, r] of Object.entries(old.players)) if (r.ok && S.pwins[id]) S.pwins[id]--;
    S.res = this.evaluate();
    S.itemWins[0] += S.res.inc[0]; S.itemWins[1] += S.res.inc[1];
    for (const [id, r] of Object.entries(S.res.players)) if (r.ok) S.pwins[id] = (S.pwins[id] || 0) + 1;
  },
  huntFound(_, pid) {
    const S = this.S; if (S.phase !== 'play' || this.game.type !== 'hunt' || !S.hunt) return { error: 'Gerade keine Baum-Jagd' };
    if (!this.player(pid)) return { error: 'Unbekannter Spieler' };
    S.ans[pid] = Math.round(this.elapsed()); S.hunt.winner = pid;
    return this.reveal();
  },
  liveEval(_, vals) {
    if (this.game.type !== 'live') return { error: 'Falsches Spiel' };
    if (this.solo) this.S.live = (Array.isArray(vals) ? vals : []).filter(id => this.player(id));
    else this.S.live = [0, 1].map(t => String((vals || [])[t] ?? '').slice(0, 12));
    return this.reveal();
  },
  next() {
    const S = this.S; if (S.phase !== 'reveal') return { error: 'Erst auflösen' };
    if (S.i < this.game.items.length - 1) { S.i++; S.phase = 'play'; this.resetItem(); } else S.phase = 'result';
  },
  award(_, t) { return this.award(t); },
  skip() { return this.award(null); },
  fix(_, arg) {
    const { t, d, pid } = arg || {};
    if (pid) { if (!this.player(pid)) return { error: 'Unbekannter Spieler' }; this.S.pscores[pid] = Math.max(0, (this.S.pscores[pid] || 0) + (Number(d) || 0)); return; }
    if (t !== 0 && t !== 1) return { error: 'Team fehlt' }; this.S.scores[t] = Math.max(0, this.S.scores[t] + (Number(d) || 0));
  },
  mode(_, m) {
    if (this.S.phase !== 'lobby') return { error: 'Der Modus lässt sich nur vor dem Start ändern' };
    if (m !== 'solo' && m !== 'teams') return { error: 'Unbekannter Modus' };
    this.S.mode = m;
  },
  theme(_, k) { if (!this.themes[k]) return { error: 'Unbekanntes Theme' }; this.S.theme = k; },
  swapTeam(_, pid) { const p = this.player(pid); if (!p) return { error: 'Unbekannter Spieler' }; p.team = 1 - p.team; },
  kick(_, pid) { const k = this.S.players.findIndex(p => p.id === pid); if (k < 0) return { error: 'Unbekannter Spieler' }; this.S.players.splice(k, 1); delete this.S.ans[pid]; delete this.S.taps[pid]; delete this.S.pscores[pid]; delete this.S.pwins[pid]; return { ok: true, kicked: pid }; },
  // Lobby aufräumen: alle entfernen, die gerade nicht verbunden sind (alte Test-Handys, Gäste von gestern)
  kickOffline() {
    if (this.S.phase !== 'lobby') return { error: 'Nur vor dem Start möglich' };
    const gone = this.S.players.filter(p => !p.online).map(p => p.id);
    if (!gone.length) return { error: 'Alle sind verbunden' };
    gone.forEach(id => GM.kick.call(this, null, id));
    return { ok: true, kickedMany: gone };
  },
  reset(_, arg) {
    const keep = arg && arg.keepPlayers;
    const players = keep ? this.S.players : [];
    const rev = this.S.rev;
    this.S = { ...fresh(this.S.theme, this.S.mode), players, rev, games: this.S.games, huntSeed: this.S.huntSeed };
  },
  // ---------- Show zusammenstellen (nur vor dem Start) ----------
  lineupAdd(_, id) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    const src = this.library.find(g => g.id === id); if (!src) return { error: 'Unbekanntes Spiel' };
    if (this.games.length >= MAX_GAMES) return { error: `Höchstens ${MAX_GAMES} Spiele` };
    this.games.push({ ...clone(src), id: src.id + '-' + uid() });
  },
  lineupRemove(_, k) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    k = Number(k); if (!this.games[k]) return { error: 'Unbekanntes Spiel' };
    if (this.games.length <= 1) return { error: 'Ein Spiel muss bleiben' };
    this.games.splice(k, 1);
  },
  lineupMove(_, arg) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    const k = Number(arg && arg.k), j = k + Number(arg && arg.d);
    if (!this.games[k] || !this.games[j]) return { error: 'Geht nicht weiter' };
    [this.games[k], this.games[j]] = [this.games[j], this.games[k]];
  },
  // Ab diesem Spiel beginnt ein neuer Block (mit Pause und Zwischenstand davor). Leerer Name nimmt den Block weg.
  lineupBlock(_, arg) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    const g = this.games[Number(arg && arg.k)]; if (!g) return { error: 'Unbekanntes Spiel' };
    const name = str(arg.name, 30); if (name) g.block = name; else delete g.block;
  },
  lineupDefault() {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    this.S.games = clone(this.show.games);
  },
  // Fragen eines Spiels ansehen und bearbeiten. Laufende oder gespielte Spiele bleiben unangetastet.
  gameSave(_, arg) {
    const S = this.S, k = Number(arg && arg.k), g = this.games[k];
    if (!g) return { error: 'Unbekanntes Spiel' };
    if (S.phase !== 'lobby' && (k < S.g || (k === S.g && S.phase !== 'intro'))) return { error: 'Dieses Spiel läuft schon oder ist vorbei' };
    const items = cleanItems(g.type, arg.items);
    if (items.error) return items;
    const title = str(arg.title, 40) || g.title, rules = str(arg.rules, 240) || g.rules;
    this.games[k] = { ...g, title, rules, items };
    // Eigene Regeln gelten für beide Modi
    if (rules !== g.rules) delete this.games[k].rulesSolo;
  },
  jump(_, g) { g = Number(g); if (!Number.isInteger(g) || g < 0 || g >= this.games.length) return { error: 'Unbekanntes Spiel' }; Object.assign(this.S, { g, i: 0, itemWins: [0, 0], phase: 'intro' }); this.resetItem(); }
};

// ---------- Eigene Fragen prüfen ----------
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const opts = (o, need) => {
  const list = (Array.isArray(o) ? o : []).map(x => str(x, 80));
  if (list.length < 2 || list.length > 4 || list.some(x => !x)) return { error: need + ': 2 bis 4 Antworten ausfüllen' };
  return list;
};
// YouTube: Link oder ID annehmen (watch?v=, youtu.be/, embed/, shorts/), Zeiten als Sekunden oder m:ss
const ytId = v => { v = str(v, 300); if (/^[\w-]{11}$/.test(v)) return v;
  const m = v.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/); return m ? m[1] : ''; };
const secs = v => { if (typeof v === 'number') return Math.max(0, Math.round(v)); v = str(v, 12); if (!v) return NaN;
  const m = v.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/); if (m) return (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  const n = Number(v.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN; };
function cleanMedia(it, out, need) {
  const yt = ytId(it.yt); if (!yt) { if (str(it.yt, 300)) return need(false, 'YouTube-Link nicht erkannt'); return null; }
  out.yt = yt; const st = secs(it.start), en = secs(it.end);
  out.start = isNaN(st) ? 0 : st;
  if (!isNaN(en)) { const e = need(en > out.start, 'Ende muss nach dem Start liegen') || need(en - out.start <= 600, 'Ausschnitt höchstens 10 Minuten'); if (e) return e; out.end = en; }
  if (it.video === true || it.video === 'true' || it.video === '1') out.video = true;
  return null;
}
const imgPath = v => { v = str(v, 300); return /^\/assets\/[\w\-/.]+$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v) ? v : ''; };
function cleanItem(type, it, n) {
  it = it && typeof it === 'object' ? it : {};
  const lbl = `Runde ${n}`, out = {};
  const need = (cond, msg) => cond ? null : { error: `${lbl}: ${msg}` };
  if (type === 'mc' || type === 'music') {
    const me = cleanMedia(it, out, need); if (me) return me;
    if (type === 'mc') { out.q = str(it.q, 200); const e = need(out.q, 'Frage fehlt'); if (e) return e; const img = imgPath(it.img); if (img) out.img = img; }
    else if (!out.yt) { out.melody = String(it.melody || ''); const e = need(MELODIES[out.melody], 'YouTube-Link eintragen oder Spieluhr-Melodie auswählen'); if (e) return e; }
    const o = opts(it.o, lbl); if (o.error) return o; out.o = o;
    out.a = Number(it.a); const e = need(Number.isInteger(out.a) && out.a >= 0 && out.a < o.length, 'richtige Antwort wählen'); if (e) return e;
  } else if (type === 'tf') {
    out.q = str(it.q, 200); const e = need(out.q, 'Behauptung fehlt'); if (e) return e;
    out.a = it.a === true || it.a === 'true' || it.a === 1 || it.a === '1';
  } else if (type === 'buzz' || type === 'reveal') {
    if (type === 'buzz') { out.q = str(it.q, 200); const e = need(out.q, 'Frage fehlt'); if (e) return e; }
    else { out.img = imgPath(it.img); const e = need(out.img, 'Bild fehlt'); if (e) return e; out.mode = it.mode === 'zoom' ? 'zoom' : 'tiles'; if (it.focus) out.focus = str(it.focus, 20); }
    out.a = str(it.a, 80); const e = need(out.a, 'Lösung fehlt'); if (e) return e;
  } else if (type === 'estimate') {
    out.q = str(it.q, 200); out.a = num(it.a); out.unit = str(it.unit, 16);
    const e = need(out.q, 'Frage fehlt') || need(!isNaN(out.a), 'Lösung muss eine Zahl sein'); if (e) return e;
  } else if (type === 'sort') {
    out.q = str(it.q, 200);
    const rows = (Array.isArray(it.list) ? it.list : []).map((x, k) => ({ s: str(x, 60), y: num((it.years || [])[k]) })).filter(r => r.s);
    const e = need(out.q, 'Frage fehlt') || need(rows.length >= 3 && rows.length <= 6, '3 bis 6 Einträge') || need(rows.every(r => !isNaN(r.y)), 'jeder Eintrag braucht eine Jahreszahl'); if (e) return e;
    rows.sort((a, b) => a.y - b.y);
    out.list = rows.map(r => r.s); out.years = rows.map(r => r.y);
    // Startreihenfolge mischen, aber nie schon richtig
    let st; do { st = out.list.map((_, k) => k).sort(() => Math.random() - .5); } while (st.every((x, k) => x === k));
    out.start = st;
  } else if (type === 'hunt') {
    out.trees = Math.max(10, Math.min(200, Math.round(num(it.trees)) || 60));
    const per = num(it.perPoint), max = num(it.max);
    out.perPoint = isNaN(per) ? 3 : Math.max(0, Math.min(20, per));
    out.max = isNaN(max) ? 60 : Math.max(0, Math.min(300, Math.round(max)));
  } else if (type === 'draw') {
    out.a = str(it.a, 40); const e = need(out.a, 'Begriff zum Malen fehlt'); if (e) return e;
    const sc = Math.round(num(it.secs)); out.secs = isNaN(sc) ? DRAW_SECS : Math.max(15, Math.min(180, sc));
  } else if (type === 'who') {
    out.q = str(it.q, 160); const e = need(out.q, 'Frage fehlt'); if (e) return e;
  } else if (type === 'live') {
    out.unit = str(it.unit, 16) || 'Punkte'; out.seconds = Math.max(10, Math.min(600, Math.round(num(it.seconds)) || 60));
  } else if (type === 'quick') {
    const qs = Array.isArray(it.qs) ? it.qs : [];
    if (qs.length < 1 || qs.length > 8) return { error: `${lbl}: 1 bis 8 Fragen` };
    out.secs = Math.max(5, Math.min(90, Math.round(num(it.secs)) || QUICK_SECS));
    out.qs = [];
    for (const [j, x] of qs.entries()) {
      const ql = `${lbl}, Frage ${j + 1}`;
      const q = str(x && x.q, 160); if (!q) return { error: `${ql}: Text fehlt` };
      const y = { q }; const img = imgPath(x.img); if (img) y.img = img;
      const own = Math.round(num(x.secs)); if (own >= 5) y.secs = Math.min(120, own);
      if (x.draw === true || x.draw === 'true' || x.draw === '1' || x.kind === 'draw') { y.draw = true; if (!y.secs) y.secs = 45; out.qs.push(y); continue; }
      const filled = (Array.isArray(x.o) ? x.o : []).map(o => str(o, 80)).filter(Boolean);
      if (filled.length >= 2) {
        // schwere Frage: mit Antwortmöglichkeiten
        const raw = (Array.isArray(x.o) ? x.o : []).slice(); while (raw.length && !str(raw[raw.length - 1], 80)) raw.pop();
        const o = opts(raw, ql); if (o.error) return o; y.o = o;
        y.a = Number(x.a); if (!Number.isInteger(y.a) || y.a < 0 || y.a >= o.length) return { error: `${ql}: richtige Antwort wählen` };
      } else {
        // offene Frage: eine oder mehrere erlaubte Antworten, mit Komma getrennt
        const acc = (Array.isArray(x.acc) ? x.acc : String(x.acc ?? '').split(/[,;\n]/)).map(a => str(a, 60)).filter(Boolean).slice(0, 10);
        if (!acc.length) return { error: `${ql}: richtige Antwort eintragen` };
        y.acc = acc;
      }
      out.qs.push(y);
    }
  }
  return out;
}
const quickAnswer = x => x.draw ? 'Zeichnung' : x.o ? x.o[x.a] : (x.acc || [])[0] || '';
const quickRight = (x, v) => x.draw ? false : x.o ? v === x.a : matches(v, x.acc);
function cleanItems(type, items) {
  if (!Array.isArray(items) || !items.length) return { error: 'Mindestens eine Runde' };
  if (items.length > 20) return { error: 'Höchstens 20 Runden' };
  const out = [];
  for (const [k, it] of items.entries()) { const c = cleanItem(type, it, k + 1); if (c.error) return c; out.push(c); }
  return out;
}

module.exports = { Game, MELODIES, ytId, secs, ANSWER_TYPES, BUZZ_TYPES, PUSH_TYPES, REVEAL_MS, TAP_MS, QUICK_SECS, melodyMs, cleanItems, matches };
