'use strict';
// Spiellogik: reine Zustandsmaschine ohne Netzwerk. Der Server ruft act() auf und verteilt danach view() an alle Rollen.
const crypto = require('crypto');

const ANSWER_TYPES = ['mc', 'music', 'tf', 'estimate', 'stop10', 'sort'];
const BUZZ_TYPES = ['buzz', 'reveal'];
const REVEAL_MS = 24000;
const TAP_MS = 10000;
const TAP_GRACE_MS = 800;
const MAX_TAPS_PER_SEC = 25;
const MAX_PLAYERS = 40;

// Spieluhr-Melodien: gemeinfreie Lieder, selbst notiert. Der Server kennt sie, damit er die Spieldauer für die TV-Anzeige berechnen kann.
const MELODIES = {
  jingle: { beat: .26, n: 'E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4 F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 E5:1 D5:1 D5:1 E5:1 D5:2 G5:2' },
  stille: { beat: .34, n: 'G5:1.5 A5:.5 G5:1 E5:3 G5:1.5 A5:.5 G5:1 E5:3 D6:2 D6:1 B5:3 C6:2 C6:1 G5:3 A5:2 A5:1 C6:1.5 B5:.5 A5:1 G5:1.5 A5:.5 G5:1 E5:3' },
  morgen: { beat: .36, n: 'C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2' }
};
const melodyMs = key => { const M = MELODIES[key]; if (!M) return 0; return M.n.split(' ').reduce((a, t) => a + Number(t.split(':')[1]) * M.beat, 0) * 1000 + 600; };

// Jahreszahlen und kleine Zahlen ohne Tausenderpunkt (1984 statt 1.984)
const fmt = n => { n = Number(n); return Math.abs(n) < 10000 ? String(Math.round(n * 100) / 100).replace('.', ',') : n.toLocaleString('de-DE'); };
const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : NaN; };

function fresh(themeKey) {
  return { theme: themeKey, phase: 'lobby', g: 0, i: 0, scores: [0, 0], players: [],
    ans: {}, buzz: null, locked: [], itemWins: [0, 0], playStart: 0, pauseAt: null, paused: 0,
    taps: {}, live: ['', ''], res: null, gameWinners: [], musicUntil: 0, rev: 0 };
}

class Game {
  constructor({ show, themes, state, now }) {
    this.show = show;
    this.themes = themes;
    this.now = now || Date.now;
    const def = themes[show.theme] ? show.theme : Object.keys(themes)[0];
    this.S = state && state.players ? { ...fresh(def), ...state } : fresh(def);
    if (!this.themes[this.S.theme]) this.S.theme = def;
    if (this.S.g >= show.games.length) this.S.g = 0;
  }

  get T() { return this.themes[this.S.theme]; }
  get game() { return this.show.games[this.S.g]; }
  get item() { return this.game.items[this.S.i] || this.game.items[0]; }
  player(id) { return this.S.players.find(p => p.id === id); }
  joined() { return this.S.players.filter(p => p.joined); }
  teamName(t) { return this.T.teams[t]; }
  elapsed() { return this.now() - this.S.playStart; }

  resetItem() {
    Object.assign(this.S, { pauseAt: null, paused: 0, ans: {}, buzz: null, locked: [], playStart: this.now(), taps: {}, live: ['', ''], res: null, musicUntil: 0 });
  }

  // ---------- Spieler ----------
  join(token, name, team) {
    let p = token && this.S.players.find(p => p.token === token);
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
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
    S.phase = 'reveal';
  }

  award(t) {
    const S = this.S;
    if (S.phase !== 'result' && S.phase !== 'intro') return { error: 'Gerade keine Wertung' };
    t = t === 0 || t === 1 ? t : null;
    if (t !== null) S.scores[t] += S.g + 1;
    S.gameWinners[S.g] = t;
    if (S.g < this.show.games.length - 1) { S.g++; S.i = 0; S.itemWins = [0, 0]; S.phase = 'intro'; this.resetItem(); }
    else S.phase = 'final';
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
    } else if (BUZZ_TYPES.includes(g.type)) {
      res.answer = it.a;
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === true, v === undefined ? 'nicht gebuzzert' : (v ? 'richtig beantwortet' : 'falsch beantwortet')); });
    } else if (g.type === 'live') {
      const v = S.live.map(num);
      res.answer = 'Gemessen: ' + [0, 1].map(t => `${this.teamName(t)} ${S.live[t] || '–'} ${it.unit}`).join(' · ');
      if (!isNaN(v[0]) && !isNaN(v[1])) { if (v[0] >= v[1]) res.inc[0]++; if (v[1] >= v[0]) res.inc[1]++; }
      else if (!isNaN(v[0])) res.inc[0]++; else if (!isNaN(v[1])) res.inc[1]++;
      res.live = true;
    } else {
      const raw = p => g.type === 'tap' ? (S.taps[p.id] || 0) : S.ans[p.id];
      const score = p => {
        const v = raw(p); if (v === undefined) return null;
        if (g.type === 'estimate') return -Math.abs(v - it.a);
        if (g.type === 'stop10') return -Math.abs(v - 10000);
        if (g.type === 'tap') return v > 0 ? v : null;
        return v.filter((x, k) => x === k).length;
      };
      const sc = PLs.map(score), valid = sc.filter(x => x !== null), best = valid.length ? Math.max(...valid) : null;
      PLs.forEach((p, k) => {
        const v = raw(p); let text;
        if (v === undefined) text = 'keine Antwort';
        else if (g.type === 'estimate') text = `${fmt(v)} ${it.unit || ''} · ${fmt(Math.abs(v - it.a))} daneben`.replace('  ', ' ');
        else if (g.type === 'stop10') text = `${(v / 1000).toFixed(2).replace('.', ',')} s`;
        else if (g.type === 'tap') text = `${v}× getippt`;
        else text = `${sc[k]} von ${it.list.length} richtig platziert`;
        mark(p, best !== null && sc[k] === best, text);
      });
      res.answer = g.type === 'estimate' ? `${fmt(it.a)} ${it.unit || ''}`.trim() : g.type === 'stop10' ? '10,00 Sekunden'
        : g.type === 'tap' ? 'Wer öfter tippt, schiebt weiter' : it.list.map((s, k) => `${it.years[k]} ${s}`).join(' · ');
    }
    return res;
  }

  // ---------- Sichten je Rolle ----------
  // Lösungen bleiben auf dem Server, bis aufgelöst wird. Fernseher und Handys sehen nur, was sie anzeigen.
  publicGame(g, k, role) {
    const cur = k === this.S.g;
    const out = { type: g.type, title: g.title, cat: g.cat, rules: g.rules, img: g.img || null, n: g.items.length };
    if (cur) out.items = g.items.map(it => {
      const c = { ...it }; delete c.a; delete c.years;
      if (role === 'player') { delete c.img; delete c.melody; }
      return c;
    });
    return out;
  }

  view(role, pid) {
    const S = this.S;
    const players = S.players.map(({ id, name, team, joined, online }) => ({ id, name, team, joined, online: !!online }));
    const v = {
      role, serverNow: this.now(), rev: S.rev,
      show: { title: this.show.title, contentPack: this.show.contentPack, total: this.show.games.length },
      theme: S.theme, themes: this.themes,
      phase: S.phase, g: S.g, i: S.i, scores: S.scores, players, buzz: S.buzz, locked: S.locked,
      itemWins: S.itemWins, playStart: S.playStart, pauseAt: S.pauseAt, paused: S.paused,
      taps: S.taps, res: S.res, gameWinners: S.gameWinners, musicUntil: S.musicUntil,
      answered: Object.keys(S.ans).filter(k => S.ans[k] !== undefined),
      consts: { REVEAL_MS, TAP_MS }
    };
    if (role === 'gm') {
      v.games = this.show.games.map(g => ({ ...g, n: g.items.length }));
      v.ans = S.ans;
      v.live = S.live;
    } else {
      v.games = this.show.games.map((g, k) => this.publicGame(g, k, role));
      if (S.phase === 'reveal' || S.phase === 'result' || S.phase === 'final') v.games[S.g] = { ...v.games[S.g], items: this.show.games[S.g].items.map(it => { const c = { ...it }; if (role === 'player') delete c.img; return c; }) };
      if (role === 'player') { v.me = pid; v.myAns = S.ans[pid]; }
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
    S.buzz = pid; S.pauseAt = this.now();
    return { ok: true, buzzed: true };
  },
  tap(pid, count) {
    const S = this.S;
    if (S.phase !== 'play' || this.game.type !== 'tap') return { error: 'Gerade kein Tippen' };
    const e = this.elapsed(); if (e < 0 || e > TAP_MS + TAP_GRACE_MS) return { error: 'Zeit um' };
    const cap = Math.ceil(Math.min(e, TAP_MS) / 1000 * MAX_TAPS_PER_SEC) + 2;
    const n = Math.min(Math.max(0, Math.floor(num(count) || 0)), cap);
    if (n > (S.taps[pid] || 0)) S.taps[pid] = n;
    return { ok: true, quiet: true };
  },
  rename(pid, name) { const p = this.player(pid); name = String(name || '').trim().slice(0, 16); if (!name) return { error: 'Name fehlt' }; p.name = name; }
};

// ---------- Spielleiter-Aktionen ----------
const GM = {
  start() { if (this.S.phase !== 'lobby') return { error: 'Läuft schon' }; Object.assign(this.S, { phase: 'intro', g: 0, i: 0, itemWins: [0, 0] }); },
  play() { if (this.S.phase !== 'intro') return { error: 'Erst die Spielkarte zeigen' }; this.S.i = 0; this.S.phase = 'play'; this.resetItem(); },
  melody() {
    if (this.S.phase !== 'play' || this.game.type !== 'music') return { error: 'Keine Melodie' };
    this.S.musicUntil = this.now() + melodyMs(this.item.melody);
    return { ok: true, melody: this.item.melody };
  },
  judge(_, ok) {
    const S = this.S, pid = S.buzz; if (!pid) return { error: 'Niemand hat gebuzzert' };
    ok = ok === true || ok === 1 || ok === '1';
    S.ans[pid] = ok;
    if (ok) return this.reveal();
    S.locked.push(pid); S.buzz = null;
    if (S.pauseAt) { S.paused += this.now() - S.pauseAt; S.pauseAt = null; }
    if (this.joined().every(p => S.locked.includes(p.id))) return this.reveal();
  },
  reveal() { return this.reveal(); },
  liveEval(_, vals) { if (this.game.type !== 'live') return { error: 'Falsches Spiel' }; this.S.live = [0, 1].map(t => String((vals || [])[t] ?? '').slice(0, 12)); return this.reveal(); },
  next() {
    const S = this.S; if (S.phase !== 'reveal') return { error: 'Erst auflösen' };
    if (S.i < this.game.items.length - 1) { S.i++; S.phase = 'play'; this.resetItem(); } else S.phase = 'result';
  },
  award(_, t) { return this.award(t); },
  skip() { return this.award(null); },
  fix(_, arg) { const { t, d } = arg || {}; if (t !== 0 && t !== 1) return { error: 'Team fehlt' }; this.S.scores[t] = Math.max(0, this.S.scores[t] + (Number(d) || 0)); },
  theme(_, k) { if (!this.themes[k]) return { error: 'Unbekanntes Theme' }; this.S.theme = k; },
  swapTeam(_, pid) { const p = this.player(pid); if (!p) return { error: 'Unbekannter Spieler' }; p.team = 1 - p.team; },
  kick(_, pid) { const k = this.S.players.findIndex(p => p.id === pid); if (k < 0) return { error: 'Unbekannter Spieler' }; this.S.players.splice(k, 1); delete this.S.ans[pid]; delete this.S.taps[pid]; return { ok: true, kicked: pid }; },
  reset(_, arg) {
    const keep = arg && arg.keepPlayers;
    const players = keep ? this.S.players : [];
    const rev = this.S.rev;
    this.S = { ...fresh(this.S.theme), players, rev };
  },
  jump(_, g) { g = Number(g); if (!Number.isInteger(g) || g < 0 || g >= this.show.games.length) return { error: 'Unbekanntes Spiel' }; Object.assign(this.S, { g, i: 0, itemWins: [0, 0], phase: 'intro' }); this.resetItem(); }
};

module.exports = { Game, MELODIES, ANSWER_TYPES, BUZZ_TYPES, REVEAL_MS, TAP_MS, melodyMs };
