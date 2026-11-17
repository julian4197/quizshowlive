'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Game, MELODIES } = require('../server/game');

const ROOT = path.join(__dirname, '..');
const themes = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/themes.json'), 'utf8'));
const show = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/shows/weihnachten.json'), 'utf8'));

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, add: ms => { t += ms; } };
  const g = new Game({ show, themes, now: clock.now });
  const a = g.join(null, 'Mia', 0).player;
  const b = g.join(null, 'Ben', 1).player;
  return { g, a, b, clock };
}
const toGame = (g, type) => { const k = g.games.findIndex(x => x.type === type); g.act('gm', null, 'jump', k); g.act('gm', null, 'play'); return g.games[k]; };

test('Inhalte sind vollständig', () => {
  assert.equal(show.games.length, 14);
  for (const k of Object.keys(themes)) for (const f of ['bg', 'accent', 'teamA', 'teamB', 'teams', 'icons', 'img']) assert.ok(themes[k][f], `${k}.${f}`);
  for (const g of [...show.games, ...show.extra].filter(g => g.type === 'music')) for (const it of g.items) assert.ok(MELODIES[it.melody] || /^[\w-]{11}$/.test(it.yt), g.id);
  for (const it of show.games.find(g => g.type === 'reveal').items) assert.ok(fs.existsSync(path.join(ROOT, 'public', it.img)), it.img);
  for (const g of show.games) if (g.img) assert.ok(fs.existsSync(path.join(ROOT, 'public', g.img)), g.img);
});

test('Beitritt: Name nötig, Teams werden ausgeglichen, Token erkennt Spieler wieder', () => {
  const { g, a } = setup();
  assert.ok(g.join(null, '  ', null).error);
  const c = g.join(null, 'Cem', null).player;
  assert.equal(c.team, 0);
  const again = g.join(a.token, 'Mia2', null).player;
  assert.equal(again.id, a.id);
  assert.equal(again.name, 'Mia2');
  assert.equal(g.S.players.length, 3);
});

test('Fernseher und Handys sehen die Lösung erst bei der Auflösung, Tokens nie', () => {
  const { g, a } = setup();
  g.act('gm', null, 'start'); g.act('gm', null, 'play');
  for (const role of ['tv', 'player']) {
    const v = g.view(role, a.id);
    assert.equal(v.games[0].items[0].a, undefined, role);
    assert.ok(!JSON.stringify(v).includes(a.token), role + ' token');
  }
  assert.equal(g.view('gm').games[0].items[0].a, 0);
  g.act('player', a.id, 'mc', 0);
  assert.equal(g.view('player', a.id).ans, undefined, 'Handys sehen fremde Antworten nicht');
  g.act('gm', null, 'reveal');
  assert.equal(g.view('tv').games[0].items[0].a, 0);
});

test('Multiple Choice: richtige Antwort zählt fürs Team, nur eine Antwort pro Spieler', () => {
  const { g, a, b } = setup();
  g.act('gm', null, 'start'); g.act('gm', null, 'play');
  assert.ok(!g.act('player', a.id, 'mc', 0).error);
  assert.ok(g.act('player', a.id, 'mc', 1).error);
  assert.ok(g.act('player', b.id, 'mc', 7).error, 'ungültige Option');
  g.act('player', b.id, 'mc', 2);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
  assert.equal(g.S.res.players[a.id].ok, true);
  assert.equal(g.S.res.players[b.id].text, 'Österreich');
});

test('Wertung: Spiel n bringt n Punkte, nach dem letzten Spiel kommt das Finale', () => {
  const { g } = setup();
  g.act('gm', null, 'start');
  g.act('gm', null, 'skip');
  assert.equal(g.S.g, 1);
  g.act('gm', null, 'play'); g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); g.act('gm', null, 'reveal'); g.act('gm', null, 'next');
  assert.equal(g.S.phase, 'result');
  g.act('gm', null, 'award', 1);
  assert.deepEqual(g.S.scores, [0, 2]);
  for (let k = 2; k < g.games.length; k++) { g.act('gm', null, 'skip'); }
  assert.equal(g.S.phase, 'final');
});

test('Buzzer: erster gewinnt, falsch sperrt, Bild pausiert solange', () => {
  const { g, a, b, clock } = setup();
  toGame(g, 'reveal');
  clock.add(5000);
  assert.ok(!g.act('player', a.id, 'buzz').error);
  assert.ok(g.act('player', b.id, 'buzz').error, 'zweiter Buzz zu spät');
  clock.add(3000);
  g.act('gm', null, 'judge', false);
  assert.equal(g.S.paused, 3000);
  assert.ok(g.act('player', a.id, 'buzz').error, 'gesperrt');
  g.act('player', b.id, 'buzz');
  g.act('gm', null, 'judge', true);
  assert.equal(g.S.phase, 'reveal');
  assert.deepEqual(g.S.res.inc, [0, 1]);
});

test('Falsch von allen löst automatisch auf', () => {
  const { g, a, b } = setup();
  toGame(g, 'buzz');
  g.act('player', a.id, 'buzz'); g.act('gm', null, 'judge', false);
  g.act('player', b.id, 'buzz'); g.act('gm', null, 'judge', false);
  assert.equal(g.S.phase, 'reveal');
  assert.deepEqual(g.S.res.inc, [0, 0]);
});

test('Schätzen: näher dran gewinnt, Komma wird verstanden', () => {
  const { g, a, b } = setup();
  toGame(g, 'estimate');
  g.act('player', a.id, 'est', '1980,5');
  g.act('player', b.id, 'est', 1990);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
});

test('Stopp bei 10: Handy-Zeit zählt, unplausible Werte ersetzt der Server', () => {
  const { g, a, b, clock } = setup();
  toGame(g, 'stop10');
  clock.add(10100);
  g.act('player', a.id, 'stop', 10050);
  g.act('player', b.id, 'stop', 10000 - 5000);
  assert.equal(g.S.ans[a.id], 10050);
  assert.equal(g.S.ans[b.id], 10100);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
});

test('Zeitstrahl: nur gültige Reihenfolgen, mehr richtige Plätze gewinnt', () => {
  const { g, a, b } = setup();
  toGame(g, 'sort');
  assert.ok(g.act('player', a.id, 'sort', [0, 0, 1, 2, 3]).error);
  g.act('player', a.id, 'sort', [0, 1, 2, 3, 4]);
  g.act('player', b.id, 'sort', [4, 3, 2, 1, 0]);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
  assert.match(g.S.res.players[a.id].text, /5 von 5/);
});

test('Schnell-Tippen: Zähler gedeckelt, nach Ablauf zählt nichts mehr', () => {
  const { g, a, b, clock } = setup();
  toGame(g, 'tap');
  clock.add(2000);
  g.act('player', a.id, 'tap', 9999);
  assert.ok(g.S.taps[a.id] <= 52, 'Deckel bei 25 pro Sekunde');
  g.act('player', b.id, 'tap', 20);
  clock.add(10000);
  assert.ok(g.act('player', b.id, 'tap', 80).error);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
});

test('Live-Aufgabe: Spielleiter trägt Werte ein, Gleichstand gibt beiden', () => {
  const { g } = setup();
  toGame(g, 'live');
  g.act('gm', null, 'liveEval', ['23,5', '23.5']);
  assert.deepEqual(g.S.res.inc, [1, 1]);
});

test('Musik: Melodie setzt Spieldauer für die Anzeige', () => {
  const { g, clock } = setup();
  // Spieluhr (Zusatzspiel aus der Bibliothek)
  g.act('gm', null, 'lineupAdd', 'spieluhr');
  g.act('gm', null, 'jump', g.games.length - 1); g.act('gm', null, 'play');
  const r = g.act('gm', null, 'melody');
  assert.equal(r.melody, 'jingle');
  assert.ok(g.S.musicUntil > clock.now() + 5000);
});

test('YouTube: Lieder raten spielt echte Songs, Spieler sehen die Video-ID nicht', () => {
  const { g, a, clock } = setup();
  const game = toGame(g, 'music');
  assert.equal(game.id, 'lieder');
  const r = g.act('gm', null, 'melody');
  assert.equal(r.media.yt, game.items[0].yt);
  assert.equal(r.media.video, false);
  assert.ok(g.S.musicUntil >= clock.now() + 20000);
  const pv = g.view('player', a.id).games[g.S.g].items[0];
  assert.equal(pv.yt, undefined); assert.equal(pv.start, undefined);
  assert.equal(g.view('tv').games[g.S.g].items[0].yt, game.items[0].yt);
  // Filme raten: Filmszene mit Bild, Zitat ohne Video
  const k = g.games.findIndex(x => x.id === 'filme-raten'); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  assert.equal(g.act('gm', null, 'melody').media.video, true);
  g.S.i = 2; assert.match(g.act('gm', null, 'melody').error, /Melodie/);
});

test('YouTube-Links im Editor: Link-Formen, Zeiten und Fehler', () => {
  const { ytId, secs, cleanItems } = require('../server/game');
  for (const u of ['dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtu.be/dQw4w9WgXcQ?si=x', 'https://m.youtube.com/watch?feature=x&v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(ytId(u), 'dQw4w9WgXcQ', u);
  assert.equal(ytId('https://example.com/x'), '');
  assert.equal(secs('1:05'), 65); assert.equal(secs('42'), 42); assert.ok(isNaN(secs('abc')));
  const o = ['A', 'B'];
  const ok = cleanItems('music', [{ yt: 'https://youtu.be/dQw4w9WgXcQ', start: '0:10', end: '0:30', video: 'true', o, a: 0 }]);
  assert.deepEqual(ok[0], { yt: 'dQw4w9WgXcQ', start: 10, end: 30, video: true, o, a: 0 });
  assert.match(cleanItems('music', [{ o, a: 0 }]).error, /YouTube-Link eintragen/);
  assert.match(cleanItems('music', [{ yt: 'quatsch link', o, a: 0 }]).error, /nicht erkannt/);
  assert.match(cleanItems('mc', [{ q: 'Film?', yt: 'dQw4w9WgXcQ', start: 30, end: 10, o, a: 0 }]).error, /Ende/);
  assert.equal(cleanItems('music', [{ melody: 'stille', o, a: 1 }])[0].melody, 'stille');
});

test('Gespeicherter alter Ablauf bekommt echte Songs und Filme raten', () => {
  const oldGames = JSON.parse(JSON.stringify(show.games.filter(x => x.id !== 'filme-raten' && x.id !== 'baumjagd')));
  oldGames.find(x => x.id === 'lieder').items = show.extra.find(x => x.id === 'spieluhr').items;
  const g = new Game({ show, themes, state: { players: [], games: oldGames, phase: 'lobby' } });
  assert.ok(g.games.find(x => x.id === 'lieder').items[0].yt);
  assert.equal(g.games[g.games.findIndex(x => x.id === 'lieder') + 1].id, 'filme-raten');
  assert.equal(g.games.at(-1).id, 'baumjagd');
});

test('Baum-Jagd: Vorsprung nach Punkten, Code prüfen, falscher Code sperrt kurz', () => {
  const { g, a, b, clock } = setup();
  g.S.scores = [10, 4]; // Team 0 (Mia) führt mit 6 Punkten
  const game = toGame(g, 'hunt');
  const H = g.S.hunt;
  assert.ok(H.target >= 1 && H.target <= 60);
  assert.deepEqual(H.delays, { 0: 0, 1: 18 });
  const code = g.huntCode(H.target);
  assert.match(code, /^\d{3}$/);
  assert.equal(g.view('tv').hunt.code, undefined); assert.equal(g.view('player', a.id).hunt.code, undefined); assert.equal(g.view('gm').hunt.code, code);
  assert.equal(g.view('gm').huntList.length, 60);
  // Ben ist noch gesperrt
  assert.match(g.act('player', b.id, 'hunt', code).error, /noch nicht freigegeben/);
  clock.add(2000);
  const wrong = code === '100' ? '101' : '100';
  assert.match(g.act('player', a.id, 'hunt', wrong).error, /Falscher Code/);
  assert.match(g.act('player', a.id, 'hunt', code).error, /warten/);
  clock.add(8000);
  g.act('player', a.id, 'hunt', code);
  assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.res.players[a.id].ok, true);
  assert.equal(g.S.itemWins[0], 1);
  // nächster Durchgang: andere Nummer, Codes bleiben nach Zurücksetzen gleich
  g.act('gm', null, 'next');
  assert.notEqual(g.S.hunt.target, H.target);
  const seed = g.S.huntSeed; g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.huntSeed, seed);
  assert.equal(game.items.length, 3);
});

test('Baum-Jagd Einzelspieler: Wartezeit gedeckelt, Spielleiter kann Fund eintragen', () => {
  const { g, a, b } = setup();
  g.act('gm', null, 'mode', 'solo');
  g.S.pscores = { [a.id]: 40, [b.id]: 0 };
  toGame(g, 'hunt');
  assert.equal(g.S.hunt.delays[b.id], 60);
  assert.equal(g.S.hunt.delays[a.id], 0);
  g.act('gm', null, 'huntFound', b.id);
  assert.equal(g.S.res.players[b.id].ok, true);
});

test('Spieler können keine Spielleiter-Aktionen auslösen', () => {
  const { g, a } = setup();
  assert.ok(g.act('player', a.id, 'start').error);
  assert.ok(g.act('player', a.id, 'award', 0).error);
  assert.ok(g.act('player', 'fremd', 'buzz').error);
});

test('Zurücksetzen mit gleichen Spielern behält die Spieler', () => {
  const { g } = setup();
  g.act('gm', null, 'start'); g.act('gm', null, 'fix', { t: 0, d: 3 });
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.phase, 'lobby');
  assert.deepEqual(g.S.scores, [0, 0]);
  assert.equal(g.S.players.length, 2);
  g.act('gm', null, 'reset');
  assert.equal(g.S.players.length, 0);
});

test('Gespeicherter Zustand wird wieder geladen', () => {
  const { g } = setup();
  g.act('gm', null, 'start'); g.act('gm', null, 'theme', 'winter');
  const copy = JSON.parse(JSON.stringify(g.S));
  const h = new Game({ show, themes, state: copy });
  assert.equal(h.S.phase, 'intro');
  assert.equal(h.S.theme, 'winter');
  assert.equal(h.S.players.length, 2);
});

test('Ablauf: Spiele dazunehmen, sortieren, entfernen, nur vor dem Start', () => {
  const { g } = setup();
  const n = g.games.length;
  assert.ok(g.library.length > n, 'Bibliothek hat mehr Spiele als der Standard-Ablauf');
  assert.ok(g.act('gm', null, 'lineupAdd', 'schneekugel').ok);
  assert.equal(g.games.length, n + 1);
  assert.equal(g.games[n].type, 'shake');
  g.act('gm', null, 'lineupMove', { k: n, d: -1 });
  assert.equal(g.games[n - 1].type, 'shake');
  g.act('gm', null, 'lineupRemove', n - 1);
  assert.equal(g.games.length, n);
  assert.ok(g.act('gm', null, 'lineupAdd', 'gibtsnicht').error);
  assert.equal(g.view('gm').show.total, n);
  g.act('gm', null, 'start');
  assert.ok(g.act('gm', null, 'lineupAdd', 'filme').error);
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.games.length, n, 'Zurücksetzen behält den Ablauf');
});

test('Eigene Fragen: werden geprüft und gespeichert, Lösungen bleiben geheim', () => {
  const { g } = setup();
  const k = g.games.findIndex(x => x.type === 'mc');
  assert.ok(g.act('gm', null, 'gameSave', { k, items: [{ q: 'Frage?', o: ['Ja', ''], a: 0 }] }).error);
  assert.ok(g.act('gm', null, 'gameSave', { k, items: [{ q: '', o: ['Ja', 'Nein'], a: 0 }] }).error);
  assert.ok(g.act('gm', null, 'gameSave', { k, title: 'Unser Quiz', items: [{ q: 'Wer backt?', o: ['Oma', 'Opa', 'Tante'], a: 2 }, { q: 'Wie viele?', o: ['1', '2'], a: 1 }] }).ok);
  assert.equal(g.games[k].title, 'Unser Quiz');
  assert.equal(g.games[k].items.length, 2);
  const s = g.games.findIndex(x => x.type === 'sort');
  assert.ok(g.act('gm', null, 'gameSave', { k: s, items: [{ q: 'Alt nach neu', list: ['C', 'A', 'B'], years: ['2001', '1990', '1995'] }] }).ok);
  assert.deepEqual(g.games[s].items[0].list, ['A', 'B', 'C']);
  assert.ok(g.games[s].items[0].start.some((x, j) => x !== j));
  const q = g.games.findIndex(x => x.type === 'quick');
  g.act('gm', null, 'start'); g.act('gm', null, 'jump', q); g.act('gm', null, 'play');
  const tv = JSON.stringify(g.view('tv').games[q].items);
  assert.ok(!tv.includes('"a":'), 'Fernseher sieht keine Lösungen der Schnellrunde');
  assert.ok(g.act('gm', null, 'gameSave', { k: q, items: [{}] }).error, 'laufendes Spiel ist gesperrt');
});

test('Die 5 Leichten: offene Antworten, Zeichnen, Zeitfenster und Nachwerten', () => {
  const { g, a, b, clock } = setup();
  const G = toGame(g, 'quick'), it = G.items[0], qs = it.qs;
  assert.ok(qs[0].img && qs[0].acc, 'Bildfrage mit offener Antwort');
  assert.ok(qs[1].draw, 'Zeichenaufgabe');
  assert.ok(qs[4].o, 'schwere Frage mit Auswahl');
  const tv = JSON.stringify(g.view('tv').games[g.S.g].items);
  assert.ok(!tv.includes('Nordmann') && !tv.includes('"acc"'), 'Lösungen bleiben geheim');
  clock.add(2000);
  assert.ok(g.act('player', a.id, 'quick', { k: 0, v: 'nordmantanne' }).ok, 'Tippfehler zählt trotzdem');
  assert.ok(g.act('player', b.id, 'quick', { k: 0, v: 'Tanne' }).ok);
  assert.ok(g.act('player', a.id, 'quick', { k: 0, v: 'x' }).error, 'nur einmal pro Frage');
  assert.ok(g.act('player', a.id, 'quick', { k: 1, v: [[1, 2, 3, 4]] }).error, 'nächste Frage noch nicht dran');
  clock.add(20000); // Zeichnen, 45 Sekunden
  assert.ok(g.act('player', a.id, 'quick', { k: 1, v: 'kein Bild' }).error);
  assert.ok(g.act('player', a.id, 'quick', { k: 1, v: [[10, 10, 50, 50, 90, 10]] }).ok);
  assert.ok(g.act('player', b.id, 'quick', { k: 1, v: [[10, 10, 300, -5]] }).ok);
  assert.deepEqual(g.S.ans[b.id][1][0], [[10, 10, 200, 0]], 'Striche werden ins Raster gezwungen');
  clock.add(44000); // Wortsalat, b antwortet nach 1 Sekunde
  g.act('player', b.id, 'quick', { k: 2, v: 'Lebkuchen' });
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.quick[a.id][0].ok, true);
  assert.equal(g.S.res.quick[b.id][0].ok, false);
  assert.equal(g.S.res.quick[a.id][1].ok, false, 'Zeichnung zählt erst, wenn der Spielleiter sie gut findet');
  assert.equal(g.S.res.players[a.id].ok, false, 'Gleichstand 1:1, b war schneller (1 s gegen 2 s)');
  assert.ok(g.act('gm', null, 'quickJudge', { pid: a.id, k: 1, ok: true }).ok);
  assert.match(g.S.res.players[a.id].text, /^2 von 5 richtig/);
  assert.equal(g.S.res.players[a.id].ok, true);
  assert.equal(g.S.res.players[b.id].ok, false);
  assert.equal(g.S.pwins[a.id], 1); assert.ok(!g.S.pwins[b.id], 'Rundensiege werden mit umgerechnet');
});

test('Offene Antworten: Vergleich ist nachsichtig, aber nicht beliebig', () => {
  const { matches } = require('../server/game');
  assert.ok(matches('die Fichte', ['Fichte']));
  assert.ok(matches('Oesterreich', ['Österreich']));
  assert.ok(matches('boxingday', ['Boxing Day']));
  assert.ok(!matches('Tanne', ['Fichte']));
  assert.ok(!matches('8', ['9', 'neun']));
  assert.ok(matches('neun', ['9', 'neun']));
});

test('Eigene Fragen für die 5 Leichten: offen, Auswahl, Zeichnen', () => {
  const { g } = setup();
  const k = g.games.findIndex(x => x.type === 'quick');
  assert.ok(g.act('gm', null, 'gameSave', { k, items: [{ secs: 15, qs: [{ q: 'Hauptstadt?', acc: 'Berlin, berlin' }, { q: 'Male einen Stern', draw: 'true' }, { q: 'Schwer', o: ['a', 'b', '', ''], a: 1 }] }] }).ok);
  const qs = g.games[k].items[0].qs;
  assert.deepEqual(qs[0].acc, ['Berlin', 'berlin']);
  assert.equal(qs[1].draw, true); assert.equal(qs[1].secs, 45);
  assert.deepEqual(qs[2].o, ['a', 'b']);
  assert.ok(g.act('gm', null, 'gameSave', { k, items: [{ qs: [{ q: 'Ohne Lösung' }] }] }).error);
});

test('Plätzchen-Alarm: zu früh verbrennt, schnellste Reaktion gewinnt', () => {
  const { g, a, b, clock } = setup();
  toGame(g, 'react');
  assert.ok(g.S.fireAt >= g.S.playStart + 2500);
  g.act('player', a.id, 'react', -500);
  assert.equal(g.S.ans[a.id], -1);
  clock.add(g.S.fireAt - clock.now() + 300);
  g.act('player', b.id, 'react', 280);
  assert.equal(g.S.ans[b.id], 280);
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.players[b.id].ok, true);
  assert.equal(g.S.res.players[a.id].text, 'zu früh, verbrannt');
});

test('Schneekugel: Schütteln zählt wie Tippen, aber gedeckelt', () => {
  const { g, a, b, clock } = setup();
  g.act('gm', null, 'lineupAdd', 'schneekugel');
  toGame(g, 'shake');
  clock.add(1000);
  g.act('player', a.id, 'tap', 500);
  assert.ok(g.S.taps[a.id] <= 14, 'mehr als 12 pro Sekunde geht nicht');
  g.act('player', b.id, 'tap', 5);
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.players[a.id].ok, true);
  assert.match(g.S.res.players[b.id].text, /geschüttelt/);
});

test('Jeder gegen jeden: Runden zählen pro Person, Punkte gehen an Spieler', () => {
  const { g, a, b } = setup();
  assert.ok(g.act('gm', null, 'mode', 'solo').ok);
  g.act('gm', null, 'start');
  assert.ok(g.act('gm', null, 'mode', 'teams').error, 'nur in der Lobby');
  const k = g.games.findIndex(x => x.type === 'tf');
  g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  const it = g.item;
  g.act('player', a.id, 'tf', it.a); g.act('player', b.id, 'tf', !it.a);
  g.act('gm', null, 'reveal');
  assert.equal(g.S.pwins[a.id], 1);
  assert.equal(g.S.pwins[b.id], undefined);
  while (g.S.phase !== 'result') { g.act('gm', null, 'next'); if (g.S.phase === 'play') g.act('gm', null, 'reveal'); }
  g.act('gm', null, 'award', [a.id]);
  assert.equal(g.S.pscores[a.id], k + 1);
  assert.deepEqual(g.S.scores, [0, 0], 'Teampunkte bleiben unberührt');
  assert.deepEqual(g.S.pwins, {}, 'neues Spiel, neue Rundenzählung');
  g.act('gm', null, 'fix', { pid: b.id, d: 2 });
  assert.equal(g.view('tv').pscores[b.id], 2);
  const live = g.games.findIndex(x => x.type === 'live');
  g.act('gm', null, 'jump', live); g.act('gm', null, 'play');
  g.act('gm', null, 'liveEval', [b.id, 'gibtsnicht']);
  assert.equal(g.S.res.players[b.id].ok, true);
  assert.equal(g.S.res.players[a.id].ok, false);
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.mode, 'solo', 'Modus bleibt nach dem Zurücksetzen');
  assert.deepEqual(g.S.pscores, {});
});

test('Doppelte Namen: online gesperrt, offline übernimmt den alten Platz samt Punkten', () => {
  const { g, a } = setup();
  a.online = true;
  assert.match(g.join(null, ' mia ', 1).error, /spielt schon mit/);
  a.online = false; g.S.pscores[a.id] = 7;
  const r = g.join(null, 'MIA');
  assert.equal(r.player.id, a.id);
  assert.notEqual(r.player.token, undefined);
  assert.equal(g.S.players.length, 2);
  assert.equal(g.S.pscores[a.id], 7);
  assert.match(g.act('player', a.id, 'rename', 'ben').error, /gibt es schon/);
});

test('Offline-Spieler in der Lobby auf einmal entfernen', () => {
  const { g, a, b } = setup();
  a.online = true; b.online = false;
  const r = g.act('gm', null, 'kickOffline');
  assert.deepEqual(r.kickedMany, [b.id]);
  assert.deepEqual(g.S.players.map(p => p.id), [a.id]);
  assert.match(g.act('gm', null, 'kickOffline').error, /verbunden/);
  g.act('gm', null, 'start');
  assert.match(g.act('gm', null, 'kickOffline').error, /vor dem Start/);
});

test('Einzelspieler sehen Regeln ohne Teams, Live-Spiele haben eigene Symbole', () => {
  const { g } = setup();
  const k = g.games.findIndex(x => x.id === 'buzzer');
  assert.match(g.view('tv').games[k].shownRules, /andere Team/);
  g.act('gm', null, 'mode', 'solo');
  for (const v of [g.view('tv'), g.view('player', null), g.view('gm')]) assert.doesNotMatch(v.games[k].shownRules, /Team/);
  // alter gespeicherter Ablauf ohne rulesSolo und mit Turm-Bild für alle Live-Spiele
  g.S.games.push({ ...JSON.parse(JSON.stringify(show.extra.find(x => x.id === 'einpacken'))), id: 'einpacken-abc', img: '/assets/games/live.webp', icon: undefined, rulesSolo: undefined });
  const v = g.view('tv').games.at(-1);
  assert.equal(v.img, null); assert.equal(v.icon, 'gift'); assert.doesNotMatch(v.shownRules, /Team/);
  // eigene Regeln gelten in beiden Modi
  g.act('gm', null, 'gameSave', { k, title: 'X', rules: 'Meine Regeln', items: g.games[k].items });
  assert.equal(g.view('tv').games[k].shownRules, 'Meine Regeln');
  for (const x of [...show.games, ...show.extra]) assert.doesNotMatch(x.rulesSolo || '', /Team/);
});
