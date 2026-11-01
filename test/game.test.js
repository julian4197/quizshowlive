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
const toGame = (g, type) => { const k = g.show.games.findIndex(x => x.type === type); g.act('gm', null, 'jump', k); g.act('gm', null, 'play'); return g.show.games[k]; };

test('Inhalte sind vollständig', () => {
  assert.equal(show.games.length, 10);
  for (const k of Object.keys(themes)) for (const f of ['bg', 'accent', 'teamA', 'teamB', 'teams', 'icons', 'img']) assert.ok(themes[k][f], `${k}.${f}`);
  for (const it of show.games.find(g => g.type === 'music').items) assert.ok(MELODIES[it.melody], it.melody);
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
  for (let k = 2; k < 10; k++) { g.act('gm', null, 'skip'); }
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
  toGame(g, 'music');
  const r = g.act('gm', null, 'melody');
  assert.equal(r.melody, 'jingle');
  assert.ok(g.S.musicUntil > clock.now() + 5000);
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
