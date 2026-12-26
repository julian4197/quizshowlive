'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Game, MELODIES, BET_JAR, cleanEmoji, itemKey, topicOf, topicsOf } = require('../server/game');

const ROOT = path.join(__dirname, '..');
const themes = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/themes.json'), 'utf8'));
const full = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/shows/weihnachten.json'), 'utf8'));
// Das Baum-Finale hängt sich beim Start an den Ablauf an. Die Tests der übrigen Spiele laufen ohne, das Finale hat eigene Tests.
const show = { ...full, finale: null };

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, add: ms => { t += ms; } };
  // Die älteren Tests prüfen die Spiele mit der früheren Wertung (Spiel n = n Punkte) und allen Spieltypen im Ablauf
  const g = new Game({ show: { ...show, scoring: 'position' }, themes, now: clock.now });
  g.act('gm', null, 'lineupLength', 'alles');
  for (const id of ['buzzer', 'turm', 'baumjagd']) g.act('gm', null, 'lineupAdd', id);
  g.act('gm', null, 'lineupBlock', { k: g.games.length - 1, name: 'Finale' });
  const a = g.join(null, 'Mia', 0).player;
  const b = g.join(null, 'Ben', 1).player;
  return { g, a, b, clock };
}
// Spiele ziehen ihre Runden zufällig. Tests, die bestimmte Runden erwarten, nehmen die ersten n aus dem Inhaltspaket.
const pin = (g, id, n) => { const x = g.games.find(y => y.id.replace(/-[0-9a-f]{8}$/, '') === id); x.items = JSON.parse(JSON.stringify([...show.games, ...show.extra].find(y => y.id === id).items.slice(0, n))); return x; };
const start = g => { g.act('gm', null, 'start'); if (g.S.phase === 'break') g.act('gm', null, 'go'); };
const toGame = (g, type) => { const k = g.games.findIndex(x => x.type === type); g.act('gm', null, 'jump', k); g.act('gm', null, 'play'); return g.games[k]; };

test('Inhalte sind vollständig', () => {
  assert.equal(show.games.length, 19);
  for (const k of Object.keys(themes)) for (const f of ['bg', 'accent', 'teamA', 'teamB', 'teams', 'icons', 'img']) assert.ok(themes[k][f], `${k}.${f}`);
  for (const g of [...show.games, ...show.extra].filter(g => g.type === 'music')) for (const it of g.items) assert.ok(MELODIES[it.melody] || /^[\w-]{11}$/.test(it.yt) || (it.audio && fs.existsSync(path.join(ROOT, 'public', it.audio))), g.id);
  for (const it of show.games.find(g => g.type === 'reveal').items) assert.ok(fs.existsSync(path.join(ROOT, 'public', it.img)), it.img);
  // Jedes Spiel der Bibliothek hat ein eigenes Bild, und alle Bilder liegen wirklich im Projekt
  for (const g of [...show.games, ...show.extra]) { assert.ok(g.img, `${g.id} ohne Bild`); assert.ok(fs.existsSync(path.join(ROOT, 'public', g.img)), g.img); }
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
  pin(g, 'welt', 2); start(g); g.act('gm', null, 'play');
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
  pin(g, 'welt', 2); start(g); g.act('gm', null, 'play');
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
  start(g);
  g.act('gm', null, 'skip');
  assert.equal(g.S.g, 1);
  g.act('gm', null, 'play'); g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); g.act('gm', null, 'reveal'); g.act('gm', null, 'next');
  assert.equal(g.S.phase, 'result');
  g.act('gm', null, 'award', 1);
  assert.deepEqual(g.S.scores, [0, 2]);
  let breaks = 0;
  for (let k = 2; k < g.games.length; k++) { if (g.S.phase === 'break') { breaks++; assert.ok(g.games[g.S.g].block); g.act('gm', null, 'go'); } assert.equal(g.S.phase, 'intro'); g.act('gm', null, 'skip'); }
  assert.equal(g.S.phase, 'final');
  assert.equal(breaks, g.games.filter((x, k) => k >= 3 && x.block).length);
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
  g.games.find(x => x.type === 'estimate').items = [JSON.parse(JSON.stringify(show.games.find(x => x.id === 'schaetzen').items[0]))]; // Last Christmas, 1984
  toGame(g, 'estimate');
  g.act('player', a.id, 'est', '1980,5');
  g.act('player', b.id, 'est', 1990);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
});

test('Statistik raten: Handys sehen nur den Anfang, wer näher an der echten Kurve liegt, gewinnt', () => {
  const { trendRange, cleanItems } = require('../server/game');
  const { g, a, b } = setup();
  const it = { q: 'Testkurve', unit: 'Stück', x: ['A', 'B', 'C', 'D', 'E', 'F'], y: [10, 20, 30, 40, 50, 100], show: 3, why: 'Am Ende geht es steil hoch.' };
  g.games.find(x => x.type === 'trend').items = [it];
  toGame(g, 'trend');
  for (const role of ['tv', 'player']) { const v = g.view(role, a.id), c = v.games[v.g].items[0];
    assert.deepEqual(c.y, [10, 20, 30], role + ' sieht nur den Anfang'); assert.equal(c.why, undefined, 'die Erklärung verrät den Verlauf'); assert.equal(c.lo, 0); assert.ok(c.hi >= 100, 'Achse reicht über den Höchstwert'); }
  assert.ok(g.act('player', a.id, 'trend', [40, 50]).error, 'zu wenige Werte');
  assert.ok(g.act('player', a.id, 'trend', [40, 'x', 60]).error, 'keine Zahl');
  assert.ok(!g.act('player', a.id, 'trend', [40, 50, 90]).error);
  assert.ok(!g.act('player', b.id, 'trend', [30, 30, 9999]).error);
  assert.equal(g.S.ans[b.id][2], trendRange(it).hi, 'auf die Achse begrenzt');
  assert.ok(g.act('player', a.id, 'trend', [1, 2, 3]).error, 'nur einmal');
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
  assert.ok(g.S.res.players[a.id].ok && !g.S.res.players[b.id].ok);
  assert.match(g.S.res.players[a.id].text, /Ø 3,3 daneben/);
  assert.match(g.S.res.answer, /^Mia/);
  const v = g.view('player', b.id); assert.deepEqual(v.games[v.g].items[0].y, it.y, 'bei der Auflösung die ganze Kurve'); assert.equal(v.games[v.g].items[0].why, it.why);
  // Eigene Kurven im Editor: Werte mit ; getrennt, zu sehen höchstens n-2 Werte
  const ok = cleanItems('trend', [{ q: 'Q', x: 'a; b; c; d; e', y: '1; 2,5; 3; 4; 5', show: 2, invert: 'true' }]);
  assert.deepEqual(ok[0].y, [1, 2.5, 3, 4, 5]); assert.equal(ok[0].invert, true);
  assert.ok(cleanItems('trend', [{ q: 'Q', x: 'a;b;c;d', y: '1;2;3;4', show: 3 }]).error);
  assert.ok(cleanItems('trend', [{ q: 'Q', x: 'a;b;c;d', y: '1;2;x;4', show: 2 }]).error);
  // Alle mitgelieferten Kurven sind gültig, und jeder Modus hat eigene
  const lib = show.games.find(x => x.id === 'statistik');
  for (const x of lib.items) { const c = cleanItems('trend', [x]); assert.ok(!c.error, x.q + ': ' + c.error); assert.ok(x.src, x.q + ' ohne Quelle'); assert.ok(trendRange(x).hi >= Math.max(...x.y), x.q); }
  for (const m of show.modes) assert.ok(lib.items.filter(x => x.set === m.key).length >= 3, m.key);
  assert.ok(lib.items.filter(x => !x.set).length >= 3);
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
  // Die Handys brauchen die Startreihenfolge, sonst ist die Liste leer
  const pv = g.view('player', a.id).games[g.S.g].items[0];
  assert.deepEqual(pv.start, g.item.start); assert.equal(pv.list.length, 5); assert.equal(pv.years, undefined);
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
  assert.ok(g.S.taps[a.id] <= 122, 'Deckel bei 60 pro Sekunde');
  g.act('player', b.id, 'tap', 20);
  clock.add(10000);
  assert.ok(g.act('player', b.id, 'tap', 80).error);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [1, 0]);
  // Die Auflösung nennt den Sieger mit Anzahl statt einer allgemeinen Regel
  assert.equal(g.S.res.answer, `Mia · ${g.S.taps[a.id]}× getippt`);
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
  g.act('gm', null, 'lineupAdd', 'spieluhr'); pin(g, 'spieluhr', 3);
  g.act('gm', null, 'jump', g.games.length - 1); g.act('gm', null, 'play');
  const r = g.act('gm', null, 'melody');
  assert.equal(r.melody, 'jingle');
  assert.ok(g.S.musicUntil > clock.now() + 5000);
});

test('YouTube: Lieder raten spielt echte Songs, Spieler sehen die Video-ID nicht', () => {
  const { g, a, b, clock } = setup();
  const game = toGame(g, 'music');
  assert.equal(game.id, 'lieder');
  // Vor dem ersten Ausschnitt kann niemand tippen
  assert.match(g.act('player', a.id, 'mc', 0).error, /Erst hören/);
  const r = g.act('gm', null, 'melody');
  assert.equal(r.media.yt, game.items[0].yt);
  assert.equal(r.media.video, false);
  // Erst 3 Sekunden, dann 5, dann 10, jedes Mal von vorn
  assert.equal(r.media.end - r.media.start, 3);
  assert.ok(g.S.musicUntil >= clock.now() + 3000 && g.S.musicUntil < clock.now() + 5000);
  assert.equal(g.act('gm', null, 'melody', 1).media.end - r.media.start, 5);
  assert.equal(g.act('gm', null, 'melody', '2').media.end - r.media.start, 10);
  assert.equal(g.S.mstage, 3);
  assert.deepEqual(g.view('player', a.id).stages, [3, 5, 10]);
  const pv = g.view('player', a.id).games[g.S.g].items[0];
  assert.equal(pv.yt, undefined); assert.equal(pv.start, undefined);
  assert.equal(g.view('tv').games[g.S.g].items[0].yt, game.items[0].yt);
  // Filme raten: Filmszene mit Bild, Zitat ohne Video
  const k = g.games.findIndex(x => x.id === 'filme-raten'); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  g.game.items = JSON.parse(JSON.stringify(show.games.find(x => x.id === 'filme-raten').items));
  g.S.i = g.game.items.findIndex(x => x.video); assert.ok(g.S.i >= 0);
  assert.equal(g.act('gm', null, 'melody').media.video, true);
  // Filmszenen laufen in Häppchen von 5, 10 und 20 Sekunden, jedes Mal von vorn, gewertet wie bei den Liedern
  const len = x => { const m = g.act('gm', null, 'melody', x).media; assert.equal(m.start, g.item.start); return m.end - m.start; };
  assert.deepEqual([len(0), len(1), len(2)], [5, 10, 20]); assert.deepEqual(g.view('player', a.id).stages, [5, 10, 20]);
  g.S.mstage = 0; assert.match(g.act('player', a.id, 'mc', g.item.a).error, /Erst ansehen/);
  g.act('gm', null, 'melody'); g.act('player', a.id, 'mc', g.item.a); clock.add(500); g.act('player', b.id, 'mc', g.item.a);
  g.act('gm', null, 'reveal'); assert.deepEqual(g.S.res.inc, [3, 2]); g.S.phase = 'play'; g.S.res = null;
  g.S.i = g.game.items.findIndex(x => !x.yt); assert.match(g.act('gm', null, 'melody').error, /Melodie/);
});

test('Liedermix: Fernseher spielt den Clip, alle raten Text und Melodie gleichzeitig', () => {
  const { g, a, b, clock } = setup();
  g.act('gm', null, 'lineupAdd', 'liedermix');
  g.act('gm', null, 'jump', g.games.length - 1); g.act('gm', null, 'play');
  const game = g.games[g.S.g], it = game.items[0];
  assert.equal(game.items.length, 6);
  const r = g.act('gm', null, 'melody');
  assert.equal(r.media.audio, it.audio);
  assert.equal(r.media.secs, 3);
  assert.ok(g.S.musicUntil >= clock.now() + 3000);
  g.act('player', a.id, 'mc', it.a); g.act('player', b.id, 'mc', (it.a + 1) % 4);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [3, 0]);
  assert.match(g.S.res.answer, /^Text: .+ · Melodie: .+$/);
  // Editor behält den Clip, eigene Pfade nur aus /assets
  const { cleanItems } = require('../server/game');
  const ok = cleanItems('music', [{ audio: it.audio, secs: '16.9', o: ['A', 'B'], a: 1 }]);
  assert.equal(ok[0].audio, it.audio); assert.equal(ok[0].secs, 16.9);
  assert.match(cleanItems('music', [{ audio: 'https://evil.example/x.mp3', o: ['A', 'B'], a: 0 }]).error, /YouTube-Link eintragen/);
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

test('Gespeicherter alter Ablauf bekommt echte Songs, Filme raten, neue Spiele und Blöcke', () => {
  const OLD = 'welt leichte5 lieder wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm'.split(' ');
  const oldGames = OLD.map(id => { const x = JSON.parse(JSON.stringify([...show.games, ...show.extra].find(y => y.id === id))); delete x.block; return x; });
  oldGames.find(x => x.id === 'lieder').items = show.extra.find(x => x.id === 'spieluhr').items.slice(0, 3); // die drei Melodien von damals
  oldGames.find(x => x.id === 'welt').items[0].q = 'Eigene Frage';
  const g = new Game({ show, themes, state: { players: [], games: oldGames, phase: 'lobby' } });
  assert.ok(g.games.find(x => x.id === 'lieder').items[0].yt);
  assert.deepEqual(g.games.map(x => x.id), show.games.map(x => x.id));
  assert.deepEqual(g.games.map(x => x.block || ''), show.games.map(x => x.block || ''));
  assert.equal(g.games[0].items[0].q, 'Eigene Frage');
  assert.equal(g.games.at(-1).id, show.games.at(-1).id);
  // Selbst umgestellter Ablauf bleibt, wie er ist
  const mine = [oldGames[2], oldGames[0]].map(x => JSON.parse(JSON.stringify(x)));
  assert.deepEqual(new Game({ show, themes, state: { players: [], games: mine, phase: 'lobby' } }).games.map(x => x.id), ['lieder', 'welt']);
});

test('Gespeicherter Ablauf: doppelte Rentier-Frage beim Schätzen wird ersetzt, eigene Fragen bleiben', () => {
  const games = JSON.parse(JSON.stringify(show.games));
  const est = games.find(x => x.id === 'schaetzen');
  est.items = [{ q: 'Eigene Schätzfrage', a: 5, unit: '' }, { q: 'Wie viele Rentiere ziehen den Schlitten, Rudolph mitgezählt?', a: 9, unit: 'Rentiere' }];
  const line = games.find(x => x.id === 'zeitstrahl'); line.items = line.items.slice(0, 1); line.items[0].q = 'Welches Lied ist am ältesten?';
  const g = new Game({ show, themes, state: { players: [], games, phase: 'lobby' } });
  const items = g.games.find(x => x.id === 'schaetzen').items;
  assert.equal(items[0].q, 'Eigene Schätzfrage');
  assert.equal(items[1].a, 1990);
  assert.match(g.games.find(x => x.id === 'zeitstrahl').items[0].q, /älteste nach oben/);
  // Keine Frage kommt an einem Abend doppelt vor (Clips teilen sich die Frage „Aus welchem Film …?“)
  const qs = show.games.flatMap(x => x.items.filter(it => !it.yt).flatMap(it => it.qs ? it.qs.map(y => y.q) : [it.q]).filter(Boolean));
  assert.equal(new Set(qs.map(q => q.replace(/[^a-zäöüß]/gi, '').toLowerCase())).size, qs.length);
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
  start(g); g.act('gm', null, 'fix', { t: 0, d: 3 });
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.phase, 'lobby');
  assert.deepEqual(g.S.scores, [0, 0]);
  assert.equal(g.S.players.length, 2);
  g.act('gm', null, 'reset');
  assert.equal(g.S.players.length, 0);
});

test('Gespeicherter Zustand wird wieder geladen', () => {
  const { g } = setup();
  start(g); g.act('gm', null, 'theme', 'winter');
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
  start(g);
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
  start(g); g.act('gm', null, 'jump', q); g.act('gm', null, 'play');
  const tv = JSON.stringify(g.view('tv').games[q].items);
  assert.ok(!tv.includes('"a":'), 'Fernseher sieht keine Lösungen der Schnellrunde');
  assert.ok(g.act('gm', null, 'gameSave', { k: q, items: [{}] }).error, 'laufendes Spiel ist gesperrt');
});

test('Fragenkatalog: jedes Spiel mit Fragen bekommt passende Fragen, unveränderte behalten Set und Thema', () => {
  const { g } = setup();
  for (const lib of g.library) {
    g.games[0] = { ...lib, id: lib.id + '-1a2b3c4d', items: lib.items.slice(0, 1) };
    const r = g.act('gm', null, 'catalog', 0);
    assert.ok(r.silent && r.groups[0].own, lib.id);
    assert.equal(r.groups[0].id, lib.id);
    assert.equal(r.groups[0].items.length, lib.type === 'quick' ? lib.items.reduce((a, it) => a + it.qs.length, 0) : lib.items.length);
    // Alle Katalogfragen lassen sich speichern und kommen im Original zurück
    for (let k = 0; k < lib.items.length; k += 20) {
      const part = JSON.parse(JSON.stringify(lib.items.slice(k, k + 20)));
      assert.ok(g.act('gm', null, 'gameSave', { k: 0, items: part.map(({ set, thema, ...x }) => x) }).ok, lib.id);
      if (!['stop10', 'react', 'tap', 'shake', 'search'].includes(lib.type)) assert.deepEqual(g.games[0].items, part, lib.id);
    }
  }
  const cipher = g.library.find(x => x.id === 'verschluesselt');
  g.games[0] = { ...cipher, items: cipher.items.slice(0, 1) };
  assert.deepEqual(g.act('gm', null, 'catalog', 0).groups.map(x => x.id), ['verschluesselt'], 'normale Buzzer-Fragen passen nicht zu Verschlüsselt');
  assert.ok(g.act('gm', null, 'catalog', 999).error);
  assert.ok(g.act('player', g.S.players[0].id, 'catalog', 0).error, 'Handys bekommen den Katalog nicht');
});

test('Von Hand ausgewählte Fragen bleiben beim Start und bei „Neue Show“', () => {
  const { g } = setup();
  g.act('gm', null, 'lineupLength', 'alles');
  assert.ok(g.S.length);
  const k = g.games.findIndex(x => x.id === 'emoji-filme'), f = g.games.findIndex(x => x.id === 'filmszenen');
  const film = g.games[f].items.find(it => g.library.find(x => x.id === 'emoji-filme').items.some(y => topicOf({ type: 'act' }, y) === topicOf({ type: 'reveal' }, it)));
  const lib = g.library.find(x => x.id === 'emoji-filme').items, same = film && lib.find(y => topicOf({ type: 'act' }, y) === topicOf({ type: 'reveal' }, film));
  const items = [same || lib[0], ...lib.filter(x => x !== same).slice(1, 3)];
  assert.ok(g.act('gm', null, 'gameSave', { k, items }).ok);
  assert.equal(g.S.length, null);
  const want = JSON.stringify(g.games[k].items);
  start(g);
  assert.equal(JSON.stringify(g.games[k].items), want);
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(JSON.stringify(g.games[k].items), want);
});

test('Die 5 Leichten: offene Antworten, Zeichnen, Spielleiter schaltet weiter, Nachwerten', () => {
  const { g, a, b, clock } = setup();
  const k5 = g.games.findIndex(x => x.type === 'quick');
  g.games[k5].items = JSON.parse(JSON.stringify(show.games.find(x => x.id === 'leichte5').items.slice(0, 1)));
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
  assert.deepEqual(g.view('tv').qAnswered.sort(), [a.id, b.id].sort());
  // Die Zeit läuft nicht ab: auch nach 5 Minuten bleibt Frage 1 offen, bis der Spielleiter weiterschaltet
  clock.add(300000);
  assert.equal(g.view('tv').qk, 0);
  assert.ok(g.act('gm', null, 'quickNext').ok);
  assert.equal(g.view('tv').qk, 1);
  assert.deepEqual(g.view('tv').qAnswered, [], 'neue Frage, noch niemand geantwortet');
  clock.add(20000);
  assert.ok(g.act('player', a.id, 'quick', { k: 1, v: 'kein Bild' }).error);
  assert.ok(g.act('player', a.id, 'quick', { k: 1, v: [[10, 10, 50, 50, 90, 10]] }).ok);
  assert.ok(g.act('player', b.id, 'quick', { k: 1, v: [[10, 10, 300, -5]] }).ok);
  assert.deepEqual(g.S.ans[b.id][1][0], [[10, 10, 200, 0]], 'Striche werden ins Raster gezwungen');
  g.act('gm', null, 'quickNext');
  clock.add(1000); // Wortsalat: b antwortet nach 1 Sekunde, a nach 10 Minuten (falsch)
  g.act('player', b.id, 'quick', { k: 2, v: 'Lebkuchen' });
  clock.add(600000);
  assert.ok(g.act('player', a.id, 'quick', { k: 2, v: 'Plätzchen' }).ok, 'kein Zeitlimit');
  g.act('gm', null, 'quickNext'); clock.add(500);
  assert.ok(g.act('player', a.id, 'quick', { k: 1, v: [[1, 1, 2, 2]] }).error, 'alte Fragen sind zu');
  g.act('gm', null, 'quickNext');
  assert.equal(g.S.phase, 'play');
  g.act('gm', null, 'quickNext'); // nach der letzten Frage wird aufgelöst
  assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.res.quick[a.id][0].ok, true);
  assert.equal(g.S.res.quick[b.id][0].ok, false);
  assert.equal(g.S.res.quick[a.id][1].ok, false, 'Zeichnung zählt erst, wenn der Spielleiter sie gut findet');
  // Jede Frage gibt einen Punkt: a hat Frage 1, b Frage 3 richtig
  assert.deepEqual(g.S.res.award, { [a.id]: 1, [b.id]: 1 });
  assert.deepEqual(g.S.res.inc, [1, 1], 'pro Frage ein Punkt für das bessere Team');
  assert.ok(g.act('gm', null, 'quickJudge', { pid: a.id, k: 1, ok: true }).ok);
  assert.match(g.S.res.players[a.id].text, /^2 von 5 richtig/);
  assert.deepEqual(g.S.res.award, { [a.id]: 2, [b.id]: 1 });
  assert.deepEqual(g.S.res.inc, [2, 1], 'Nachwerten rechnet die Fragepunkte neu');
  assert.equal(g.S.pwins[a.id], 1); assert.equal(g.S.pwins[b.id], 1, 'Rundensiege werden mit umgerechnet');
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
  assert.equal(g.S.res.players[a.id].text, 'zu früh');
  assert.equal(g.S.res.answer, 'Ben · 280 ms');
});

test('Plätzchen-Alarm: alle zu früh, dann gewinnt niemand', () => {
  const { g, a, b } = setup();
  toGame(g, 'react');
  g.act('player', a.id, 'react', -500);
  g.act('player', b.id, 'react', -20);
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [0, 0]);
  assert.equal(g.S.res.answer, 'niemand');
});

test('Schlitten anschieben: wer mit mehreren Fingern über 25 pro Sekunde trommelt, wird voll gezählt (nicht bei 252 stehen)', () => {
  const { g, a, b, clock } = setup();
  toGame(g, 'tap');
  // 40 Tipper pro Sekunde, alle 150 ms meldet das Handy den Zwischenstand
  for (let t = 150; t <= 10000; t += 150) { clock.add(150); g.act('player', a.id, 'tap', Math.floor(t / 1000 * 40)); }
  clock.add(300); g.act('player', a.id, 'tap', 400);
  assert.equal(g.S.taps[a.id], 400);
  g.act('player', b.id, 'tap', 0);
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.answer, 'Mia · 400× getippt');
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
  assert.match(g.S.res.answer, /^Mia · \d+× geschüttelt$/);
});

test('Jeder gegen jeden: Runden zählen pro Person, Punkte gehen an Spieler', () => {
  const { g, a, b } = setup();
  assert.ok(g.act('gm', null, 'mode', 'solo').ok);
  start(g);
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
  start(g);
  assert.match(g.act('gm', null, 'kickOffline').error, /vor dem Start/);
});

test('Einzelspieler sehen Regeln ohne Teams, Live-Spiele haben eigene Symbole', () => {
  const { g } = setup();
  const k = g.games.findIndex(x => x.id.startsWith('buzzer'));
  assert.match(g.view('tv').games[k].shownRules, /andere Team/);
  g.act('gm', null, 'mode', 'solo');
  for (const v of [g.view('tv'), g.view('player', null), g.view('gm')]) assert.doesNotMatch(v.games[k].shownRules, /Team/);
  // alter gespeicherter Ablauf ohne rulesSolo und mit Turm-Bild für alle Live-Spiele
  g.S.games.push({ ...JSON.parse(JSON.stringify(show.extra.find(x => x.id === 'einpacken'))), id: 'einpacken-abc', img: '/assets/games/live.webp', icon: undefined, rulesSolo: undefined });
  const v = g.view('tv').games.at(-1);
  assert.equal(v.img, show.extra.find(x => x.id === 'einpacken').img); assert.equal(v.icon, 'gift'); assert.doesNotMatch(v.shownRules, /Team/);
  // alter gespeicherter Ablauf ohne Spielbild: das Bild kommt aus der Bibliothek
  const songs = g.S.games.find(x => x.id === 'lieder'); delete songs.img;
  assert.equal(g.view('tv').games[g.S.games.indexOf(songs)].img, show.games.find(x => x.id === 'lieder').img);
  // eigene Regeln gelten in beiden Modi
  g.act('gm', null, 'gameSave', { k, title: 'X', rules: 'Meine Regeln', items: g.games[k].items });
  assert.equal(g.view('tv').games[k].shownRules, 'Meine Regeln');
  for (const x of [...show.games, ...show.extra]) assert.doesNotMatch(x.rulesSolo || '', /Team/);
});

test('Blöcke: Pause mit Zwischenstand vor jedem Block, Spielleiter legt Blöcke fest', () => {
  const { g } = setup();
  assert.ok(g.games[0].block);
  g.act('gm', null, 'lineupBlock', { k: 1, name: 'Extra' });
  assert.equal(g.games[1].block, 'Extra');
  g.act('gm', null, 'lineupBlock', { k: 1, name: '' });
  assert.equal(g.games[1].block, undefined);
  g.act('gm', null, 'start');
  assert.equal(g.S.phase, 'break');
  assert.equal(g.view('tv').games[0].block, g.games[0].block);
  assert.ok(g.act('gm', null, 'play').error);
  g.act('gm', null, 'go');
  assert.equal(g.S.phase, 'intro');
  assert.ok(g.act('gm', null, 'lineupBlock', { k: 2, name: 'x' }).error);
  // Punkte bleiben Spiel n = n Punkte, auch mit Pausen
  const k = g.games.findIndex((x, j) => j > 0 && x.block);
  g.act('gm', null, 'jump', k - 1); g.act('gm', null, 'award', 0);
  assert.equal(g.S.scores[0], k);
  assert.equal(g.S.phase, 'break');
  // Vor dem Finale: Vorschau auf die Wartezeiten
  const f = g.games.findIndex(x => x.type === 'hunt');
  g.S.scores = [5, 1]; g.act('gm', null, 'jump', f - 1); g.act('gm', null, 'award', null);
  assert.equal(g.S.phase, 'break');
  assert.deepEqual(g.view('tv').huntPreview, { 0: 0, 1: 12 });
});

test('Malen: Farbe und Pinseldicke kommen am Fernseher an, Unsinn wird zu dünn und schwarz', () => {
  const { g } = setup(); g.join(null, 'Cem', 0);
  pin(g, 'montagsmaler', 6); toGame(g, 'draw');
  const pid = g.S.draw.painter, put = st => g.act('player', pid, 'strokes', st);
  put([{ c: 9, w: 3, p: [1, 2, 300, 4] }, [5, 6]]);
  assert.deepEqual(g.view('tv').draw.st, [{ c: 9, w: 3, p: [1, 2, 200, 4] }, [5, 6]]);
  put([{ c: '"><script>', w: 99, p: [1, 2], x: 1 }]);
  assert.deepEqual(g.view('tv').draw.st, [{ c: 0, w: 0, p: [1, 2] }]);
  for (const bad of [[null], [{ c: 1 }], [{ p: [1] }], [{ p: Array(12002).fill(1) }]]) assert.ok(put(bad).error);
});

test('Montagsmaler: Maler sieht den Begriff, malt live, andere buzzern', () => {
  const { g, a, b } = setup();
  const c = g.join(null, 'Cem', 0).player, d = g.join(null, 'Dana', 1).player;
  pin(g, 'montagsmaler', 6); toGame(g, 'draw');
  const D = g.S.draw, painter = g.player(D.painter), word = g.item.a;
  assert.equal(painter.team, 0); // Runde 1: Team 0 malt
  const other = [a, b, c, d].find(p => p.id !== painter.id && p.team === 0);
  assert.equal(g.view('player', painter.id).draw.word, word);
  assert.equal(g.view('player', other.id).draw.word, undefined);
  assert.equal(g.view('tv').draw.word, undefined);
  assert.ok(!JSON.stringify(g.view('tv')).includes(word));
  assert.ok(!JSON.stringify(g.view('player', b.id)).includes(word));
  assert.equal(g.view('gm').draw.word, word);
  assert.ok(g.act('player', other.id, 'strokes', [[1, 2, 3, 4]]).error);
  assert.ok(g.act('player', painter.id, 'strokes', [[1, 2, 3, 4]]).quiet);
  assert.deepEqual(g.view('tv').draw.st, [[1, 2, 3, 4]]);
  assert.ok(g.act('player', painter.id, 'buzz').error);
  g.act('player', b.id, 'buzz'); g.act('gm', null, 'judge', false);
  g.act('player', other.id, 'buzz'); g.act('gm', null, 'judge', true);
  assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.res.answer, word);
  assert.deepEqual(g.S.itemWins, [1, 0]);
  assert.equal(g.S.res.players[painter.id].ok, false);
  // Runde 2: das andere Team malt
  g.act('gm', null, 'next');
  assert.equal(g.player(g.S.draw.painter).team, 1);
  const p2 = g.S.draw.painter; g.act('gm', null, 'drawSwap');
  assert.notEqual(g.S.draw.painter, p2);
  assert.equal(g.player(g.S.draw.painter).team, 1);
});

test('Montagsmaler Einzelspieler: Maler und Rater bekommen die Runde, alle falsch löst auf', () => {
  const { g, a, b } = setup();
  g.act('gm', null, 'mode', 'solo');
  const c = g.join(null, 'Cem', null).player;
  toGame(g, 'draw');
  const pa = g.S.draw.painter, rest = [a, b, c].filter(p => p.id !== pa);
  g.act('player', rest[0].id, 'buzz'); g.act('gm', null, 'judge', true);
  assert.equal(g.S.res.players[pa].ok, true);
  assert.equal(g.S.res.players[rest[0].id].ok, true);
  g.act('gm', null, 'next');
  const pb = g.S.draw.painter; assert.notEqual(pb, pa);
  const r2 = [a, b, c].filter(p => p.id !== pb);
  for (const p of r2) { g.act('player', p.id, 'buzz'); g.act('gm', null, 'judge', false); }
  assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.res.players[pb].ok, false);
});

test('Wer war\'s?: schreiben, eine Antwort raten, Autor bleibt geheim bis zur Auflösung', () => {
  const { g, a, b } = setup();
  const c = g.join(null, 'Cem', 0).player;
  g.act('gm', null, 'lineupAdd', 'werwars'); // nicht mehr im Standard, aber in der Bibliothek
  toGame(g, 'who');
  assert.equal(g.S.who.stage, 'write');
  assert.ok(g.act('gm', null, 'reveal').error);
  assert.ok(g.act('player', a.id, 'whoWrite', '  ').error);
  g.act('player', a.id, 'whoWrite', 'Socken mit Rentieren');
  assert.ok(g.act('player', a.id, 'whoWrite', 'nochmal').error);
  assert.deepEqual(g.view('tv').who.wrote, [a.id]);
  assert.ok(!JSON.stringify(g.view('tv')).includes('Socken'));
  g.act('player', b.id, 'whoWrite', 'Ein Bügeleisen');
  g.act('player', c.id, 'whoWrite', 'Gar nichts');
  // alle haben geschrieben: es geht automatisch weiter
  const W = g.S.who; assert.equal(W.stage, 'guess');
  const au = W.author, text = W.texts[au];
  assert.equal(g.view('tv').who.text, text);
  assert.equal(g.view('tv').who.author, undefined);
  assert.equal(g.view('player', au).who.isAuthor, true);
  assert.equal(g.view('player', [a, b, c].find(p => p.id !== au).id).who.isAuthor, false);
  assert.equal(g.view('player', b.id).who.author, undefined);
  assert.equal(g.view('player', b.id).who.texts, undefined);
  assert.ok(g.act('player', au, 'whoPick', a.id).error);
  const others = [a, b, c].filter(p => p.id !== au);
  assert.ok(g.act('player', others[0].id, 'whoPick', others[0].id).error);
  g.act('player', others[0].id, 'whoPick', au);
  g.act('player', others[1].id, 'whoPick', others[0].id);
  g.act('gm', null, 'reveal');
  const R = g.S.res;
  assert.equal(R.players[others[0].id].ok, true);
  assert.equal(R.players[others[1].id].ok, false);
  assert.equal(R.players[au].ok, false);
  assert.equal(g.view('tv').who.author, au);
  // Nächste Runde: jemand anderes ist dran, wenn möglich
  g.act('gm', null, 'next');
  [a, b, c].forEach(p => g.act('player', p.id, 'whoWrite', 'x' + p.name));
  assert.notEqual(g.S.who.author, au);
  // Niemand erkennt den Autor: Runde für den Autor
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.players[g.S.who.author].ok, true);
});

test('Editor: Montagsmaler und Wer war\'s? prüfen ihre Felder', () => {
  const { g } = setup();
  g.act('gm', null, 'lineupAdd', 'werwars');
  const k = g.games.findIndex(x => x.type === 'draw'), w = g.games.findIndex(x => x.type === 'who');
  assert.ok(g.act('gm', null, 'gameSave', { k, items: [{ a: '' }] }).error);
  g.act('gm', null, 'gameSave', { k, items: [{ a: 'Kerze', secs: 500 }] });
  assert.deepEqual(g.games[k].items, [{ a: 'Kerze', secs: 180 }]);
  assert.ok(g.act('gm', null, 'gameSave', { k: w, items: [{ q: '' }] }).error);
  g.act('gm', null, 'gameSave', { k: w, items: [{ q: 'Lieblingsplätzchen?' }] });
  assert.deepEqual(g.games[w].items, [{ q: 'Lieblingsplätzchen?' }]);
});

test('Gespeicherter Standard-Ablauf mit 16 Spielen bekommt die neuen Spiele, eigene Fragen bleiben', () => {
  const OLD = 'welt wahr leichte5 lieder filme-raten figuren montagsmaler werwars schaetzen zeitstrahl stopp10 plaetzchen buzzer schlitten turm baumjagd'.split(' ');
  const oldGames = OLD.map(id => JSON.parse(JSON.stringify([...show.games, ...show.extra].find(y => y.id === id))));
  oldGames[0].items[0].q = 'Eigene Frage';
  const g = new Game({ show, themes, state: { players: [], games: oldGames, phase: 'lobby' } });
  assert.deepEqual(g.games.map(x => x.id), show.games.map(x => x.id));
  assert.equal(g.games[0].items[0].q, 'Eigene Frage');
  assert.equal(g.games.find(x => x.id === 'plaetzchendose').block, 'Zum Schluss');
});

test('Emoji-Filme und Vormach-Runde: nur wer vormacht kennt den Begriff, nur das eigene Team rät', () => {
  const { g, a, b } = setup();
  const c = g.join(null, 'Cem', 0).player, d = g.join(null, 'Dana', 1).player;
  const G = toGame(g, 'act');
  assert.equal(G.id, 'emoji-filme'); assert.equal(G.items.length, 6); assert.ok(G.items.every(x => x.how === 'emoji'));
  const D = g.S.draw, pa = g.player(D.painter), it = g.item, mate = [a, b, c, d].find(p => p.id !== pa.id && p.team === pa.team), others = [mate, ...[a, b, c, d].filter(p => p.team !== pa.team)];
  assert.equal(g.act('player', others[1].id, 'buzz').error, 'Jetzt rät das andere Team');
  assert.equal(it.how, 'emoji');
  assert.equal(g.view('player', pa.id).draw.word, it.a);
  for (const p of others) assert.ok(!JSON.stringify(g.view('player', p.id)).includes(it.a));
  assert.ok(!JSON.stringify(g.view('tv')).includes(it.a));
  assert.equal(g.view('tv').games[g.S.g].items[g.S.i].how, 'emoji');
  assert.ok(g.act('player', others[0].id, 'emoji', '🎄').error);
  assert.ok(g.act('player', pa.id, 'emoji', 'Kevin').error);
  assert.ok(g.act('player', pa.id, 'emoji', '🎄🎅🦌🎁').error);
  assert.ok(!g.act('player', pa.id, 'emoji', '👦 🏠 😱').error);
  assert.equal(g.view('tv').draw.emo, '👦🏠😱');
  assert.equal(g.act('player', pa.id, 'buzz').error, 'Du machst gerade vor');
  g.act('player', others[0].id, 'buzz'); g.act('gm', null, 'judge', true);
  assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.res.answer, it.a);
  assert.equal(g.S.res.emo, '👦🏠😱');
  assert.equal(g.S.res.players[pa.id].text, 'hat vorgemacht');
  assert.equal(g.S.res.players[others[1].id].watch, true, 'das andere Team hat zugeschaut');
  // Vormach-Runde ohne Summen und Emojis; Lieder-Mix: die Melodie (b) bleibt geheim, die Lösung nennt beide Lieder
  const V = g.games.find(x => x.id === 'vormachen'); assert.ok(V.items.every(x => x.how !== 'hum' && x.how !== 'emoji'));
  g.act('gm', null, 'jump', g.games.indexOf(V)); g.act('gm', null, 'play');
  const m = V.items.findIndex(x => x.how === 'mix'); while (g.S.i < m) { g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); }
  assert.equal(g.item.how, 'mix');
  const pm = g.S.draw.painter;
  assert.equal(g.view('player', pm).draw.word2, g.item.b);
  assert.ok(!JSON.stringify(g.view('tv')).includes(g.item.b));
  g.act('gm', null, 'drawSwap');
  assert.notEqual(g.S.draw.painter, pm);
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.answer, `Text: ${g.item.a} · Melodie: ${g.item.b}`);
});

test('Emojis: höchstens drei, alles von der Emoji-Tastatur, aber keine Buchstaben oder Ziffern', () => {
  assert.equal(cleanEmoji('🎄'), '🎄');
  assert.equal(cleanEmoji('👨‍👩‍👧 🇩🇪 ❄️'), '👨‍👩‍👧🇩🇪❄️');
  assert.equal(cleanEmoji('🎄🎄🎄🎄'), null);
  // Zahlen-Emojis (Tastenkappen), Hauttöne, Flaggen mit Tags und lange Familien kommen von der Tastatur und zählen je als eins
  assert.equal(cleanEmoji('3️⃣🌰👸'), '3️⃣🌰👸');
  assert.equal(cleanEmoji('#️⃣👍🏽❤️‍🔥'), '#️⃣👍🏽❤️‍🔥');
  assert.equal(cleanEmoji('👨‍👩‍👧‍👦👨‍👩‍👧‍👦🏴󠁧󠁢󠁳󠁣󠁴󠁿'), '👨‍👩‍👧‍👦👨‍👩‍👧‍👦🏴󠁧󠁢󠁳󠁣󠁴󠁿');
  assert.equal(cleanEmoji('3'), null);
  assert.equal(cleanEmoji('A🎄'), null);
  assert.equal(cleanEmoji(''), null);
});

test('Plätzchendose: verteilen, eine Antwort bleibt leer, nur die richtige Antwort rettet Plätzchen', () => {
  const { g, a, b } = setup();
  const c = g.join(null, 'Cem', 0).player;
  pin(g, 'plaetzchendose', 4); const G = toGame(g, 'bet');
  const it = g.item, right = it.a, wrong = (right + 1) % it.o.length, other = (right + 2) % it.o.length;
  assert.equal(g.S.bet.jar[0], BET_JAR);
  g.act('player', a.id, 'betAdd', { o: right, d: 10 });
  g.act('player', c.id, 'betAdd', { o: wrong, d: 4 });
  // Team teilt sich die Dose: Cem sieht, was Mia gesetzt hat
  assert.deepEqual(g.view('player', c.id).bet.mine.slice(0, 4).filter(Boolean).sort(), [10, 4].sort());
  assert.equal(g.view('player', b.id).bet.mine.reduce((x, y) => x + y, 0), 0);
  assert.equal(g.view('tv').bet.alloc, undefined);
  assert.equal(g.view('tv').bet.placed[0], 14);
  assert.ok(!JSON.stringify(g.view('player', b.id).bet).includes('"alloc"'));
  assert.ok(g.act('player', a.id, 'betLock', true).error);
  g.act('player', a.id, 'betAdd', { o: other, all: true });
  assert.equal(g.S.bet.alloc[0][other], 6);
  if (it.o.length === 4) assert.equal(g.act('player', a.id, 'betAdd', { o: [0, 1, 2, 3].find(x => ![right, wrong, other].includes(x)), d: 1 }).error, 'Alle Plätzchen sind verteilt');
  g.act('player', a.id, 'betAdd', { o: other, d: -1 });
  if (it.o.length === 4) assert.equal(g.act('player', a.id, 'betAdd', { o: [0, 1, 2, 3].find(x => ![right, wrong, other].includes(x)), d: 1 }).error, 'Eine Antwort muss leer bleiben');
  g.act('player', a.id, 'betAdd', { o: other, d: 1 });
  assert.ok(!g.act('player', a.id, 'betLock', true).error);
  assert.ok(g.act('player', c.id, 'betAdd', { o: right, d: -1 }).error);
  assert.equal(g.view('tv').bet.locked[0], true);
  // Team 2 setzt alles auf eine falsche Antwort
  g.act('player', b.id, 'betAdd', { o: wrong, all: true });
  g.act('gm', null, 'reveal');
  assert.equal(g.S.res.bet[0].kept, 10);
  assert.equal(g.S.res.bet[1].kept, 0);
  assert.deepEqual(g.S.bet.jar, { 0: 10, 1: 0 });
  assert.deepEqual(g.S.itemWins, [0, 0]);
  // Nächste Frage: Dose wandert mit, leere Dose ist raus
  g.act('gm', null, 'next');
  assert.equal(g.S.bet.jar[0], 10);
  assert.equal(g.S.bet.locked[1], true);
  assert.ok(g.act('player', b.id, 'betAdd', { o: 0, d: 1 }).error);
  // Bis zur letzten Frage: Team 1 setzt immer alles auf die richtige Antwort
  while (g.S.phase === 'play') { g.act('player', a.id, 'betAdd', { o: g.item.a, all: true }); g.act('gm', null, 'reveal'); if (g.S.i < G.items.length - 1) g.act('gm', null, 'next'); else break; }
  assert.equal(g.S.res.last, true);
  assert.deepEqual(g.S.itemWins, [1, 0]);
  assert.equal(g.S.bet.jar[0], 10);
  g.act('gm', null, 'next');
  assert.equal(g.S.phase, 'result');
});

test('Plätzchendose Einzelspieler: jede Person hat eine eigene Dose, die vollste gewinnt', () => {
  const { g, a, b } = setup();
  g.act('gm', null, 'mode', 'solo');
  const G = toGame(g, 'bet');
  for (let k = 0; k < G.items.length; k++) {
    g.act('player', a.id, 'betAdd', { o: g.item.a, all: true });
    g.act('player', b.id, 'betAdd', { o: g.item.a, d: 5 });
    g.act('gm', null, 'reveal'); g.act('gm', null, 'next');
  }
  assert.equal(g.S.phase, 'result');
  assert.equal(g.S.bet.jar[a.id], BET_JAR);
  assert.equal(g.S.pwins[a.id], 1);
  assert.equal(g.S.pwins[b.id] || 0, 0);
});

test('Weihnachtsflunkern: Wahrheit ist tabu, gleiche Flunkereien zählen doppelt, Punkte nur vom anderen Team', () => {
  const { g, a, b } = setup();
  const c = g.join(null, 'Cem', 0).player, d = g.join(null, 'Dana', 1).player;
  toGame(g, 'bluff');
  const it = g.item;
  assert.ok(!JSON.stringify(g.view('tv')).includes(it.a));
  assert.ok(!JSON.stringify(g.view('player', a.id)).includes(it.acc[0]));
  assert.ok(g.act('gm', null, 'reveal').error);
  assert.equal(g.act('player', a.id, 'bluffWrite', it.a.toLowerCase()).error, 'Das ist zu nah an der Wahrheit! Denk dir etwas anderes aus.');
  g.act('player', a.id, 'bluffWrite', 'Lametta');
  g.act('player', b.id, 'bluffWrite', 'lametta.');
  g.act('player', c.id, 'bluffWrite', 'Zuckerwatte');
  assert.equal(g.S.bluff.stage, 'write');
  assert.ok(!JSON.stringify(g.view('tv')).includes('Lametta'));
  g.act('player', d.id, 'bluffWrite', 'Goldfolie');
  const Bl = g.S.bluff; assert.equal(Bl.stage, 'vote');
  assert.equal(Bl.opts.length, 4);
  const idx = t => Bl.opts.findIndex(o => o.t === t), truth = Bl.opts.findIndex(o => o.truth);
  assert.deepEqual(Bl.opts[idx('Lametta')].by.sort(), [a.id, b.id].sort());
  // Fernseher und Handys sehen nicht, was wahr ist und von wem was stammt
  assert.ok(!JSON.stringify(g.view('tv').bluff).includes('truth'));
  assert.ok(!JSON.stringify(g.view('tv').bluff.opts).includes(a.id));
  assert.ok(!JSON.stringify(g.view('player', b.id).bluff.opts).includes(a.id));
  assert.deepEqual(g.view('player', a.id).bluff.own, [idx('Lametta')]);
  assert.equal(g.act('player', a.id, 'bluffPick', idx('Lametta')).error, 'Das ist deine eigene Flunkerei');
  g.act('player', a.id, 'bluffPick', truth);              // Mia (Team 0): Wahrheit +2
  g.act('player', b.id, 'bluffPick', idx('Zuckerwatte')); // Ben (Team 1) fällt auf Cem rein: Cem +1
  g.act('player', c.id, 'bluffPick', idx('Lametta'));     // Cem fällt auf Mia (eigenes Team, zählt nicht) und Ben (+1) rein
  g.act('player', d.id, 'bluffPick', idx('Lametta'));     // Dana (Team 1) fällt auf Mia (+1) rein, Ben ist eigenes Team
  g.act('gm', null, 'reveal');
  const R = g.S.res;
  assert.equal(R.pts[a.id], 3);
  assert.equal(R.pts[b.id], 1);
  assert.equal(R.pts[c.id], 1);
  assert.equal(R.pts[d.id], 0);
  assert.deepEqual(R.team.raw, [4, 1]);
  assert.deepEqual(R.inc, [1, 0], 'im Teammodus zählt der Rundensieg nach Punkten pro Kopf');
  assert.ok(R.players[a.id].text.startsWith('Wahrheit erkannt · 1 reingelegt'));
  assert.ok(R.opts.find(o => o.truth));
});

test('Krampus-Joker: nur wer hinten liegt, einmal pro Block, trifft das führende Team', () => {
  const { g, a, b } = setup();
  const c = g.join(null, 'Cem', 0).player;
  start(g);
  assert.equal(g.view('player', b.id).krampusOffer, undefined); // 0 : 0, niemand führt
  g.act('gm', null, 'award', 0);                              // Team 0 führt
  if (g.S.phase === 'break') g.act('gm', null, 'go');
  assert.equal(g.view('player', a.id).krampusOffer, undefined);
  const kinds = g.view('player', b.id).krampusOffer;
  assert.deepEqual(kinds, ['mirror', 'hop'], 'keine Ofenhandschuhe mehr');
  assert.deepEqual(g.view('tv').krampusFree.leaders, ['0']);
  assert.ok(g.act('player', a.id, 'krampus', 'mirror').error);
  assert.ok(g.act('player', b.id, 'krampus', 'mitts').error);
  assert.ok(g.act('player', b.id, 'krampus', 'quatsch').error);
  g.act('player', b.id, 'krampus', kinds[kinds.length - 1]);
  assert.equal(g.view('player', a.id).krampus.me, true);
  assert.equal(g.view('player', c.id).krampus.me, true);
  assert.equal(g.view('player', b.id).krampus.me, false);
  assert.equal(g.view('tv').krampus.by, b.id);
  assert.equal(g.view('tv').krampusFree, null);
  // Spielleiter nimmt ihn zurück: wieder frei
  g.act('gm', null, 'krampusClear');
  assert.equal(g.view('tv').krampus, null);
  g.act('player', b.id, 'krampus', 'mirror');
  // Nächstes Spiel im selben Block: schon verbraucht
  g.act('gm', null, 'play'); g.act('gm', null, 'award', null);
  if (g.S.phase === 'intro') { assert.equal(g.view('player', b.id).krampusOffer, undefined); assert.equal(g.view('tv').krampus, null); }
  // Spielleiter schaltet den Krampus ab
  g.act('gm', null, 'krampusToggle');
  assert.equal(g.view('tv').krampusOff, true);
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.noKrampus, true);
  // Finale: kein Krampus
  g.act('gm', null, 'krampusToggle');
  g.S.phase = 'intro'; g.S.g = g.games.findIndex(x => x.type === 'hunt'); g.S.scores = [3, 0];
  assert.equal(g.view('player', b.id).krampusOffer, undefined);
});

test('Der Stern wandert: Blocksieger bekommen Sterne, Sterne verkürzen die Wartezeit, Sieger übernehmen die Show', () => {
  const { g, a, b } = setup();
  start(g);
  const blocks = g.games.map((x, k) => k === 0 || x.block ? k : -1).filter(k => k >= 0);
  // Block 1: Team 1 holt das letzte Spiel, Block 2: Team 0
  g.act('gm', null, 'jump', blocks[1] - 1); g.act('gm', null, 'award', 1);
  assert.equal(g.S.phase, 'break');
  assert.deepEqual(g.view('tv').stars.n, { 1: 1 });
  g.act('gm', null, 'go'); g.act('gm', null, 'jump', blocks[2] - 1); g.act('gm', null, 'award', 0);
  assert.deepEqual(g.view('tv').stars.n, { 0: 1, 1: 1 });
  assert.equal(g.view('tv').stars.list[1].name, g.games[blocks[1]].block);
  // Vor dem Finale: Team 1 liegt 10 Punkte zurück, hat aber 2 Sterne
  g.S.gameWinners = []; g.S.gameWinners[blocks[1] - 1] = 1; g.S.gameWinners[blocks[2] - 1] = 1;
  const f = g.games.findIndex(x => x.type === 'hunt');
  g.S.scores = [20, 10]; g.act('gm', null, 'jump', f - 1); g.act('gm', null, 'award', null);
  assert.equal(g.S.phase, 'break');
  assert.deepEqual(g.view('tv').huntPreview, { 0: 0, 1: 10 }); // 10 × 3 s = 30 s, minus 2 × 10 s
  // Finale vorbei: Show übernehmen
  assert.ok(g.act('gm', null, 'titleTake').error);
  g.S.phase = 'final';
  g.act('gm', null, 'titleTake');
  assert.equal(g.view('tv').show.title, 'Die große Weihnachtsshow von Team Zimtstern');
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.view('player', a.id).show.title, 'Die große Weihnachtsshow von Team Zimtstern');
  g.act('gm', null, 'titleReset');
  assert.equal(g.view('tv').show.title, 'Die große Weihnachtsshow');
  // Einzelspieler: „Mias große Weihnachtsshow“, bei s am Ende mit Apostroph
  g.act('gm', null, 'mode', 'solo'); g.S.phase = 'final'; g.S.pscores = { [a.id]: 5, [b.id]: 2 };
  g.act('gm', null, 'titleTake');
  assert.equal(g.S.title, 'Mias große Weihnachtsshow');
  g.act('player', a.id, 'rename', 'Klaus'); g.act('gm', null, 'titleTake');
  assert.equal(g.S.title, 'Klaus’ große Weihnachtsshow');
});

test('Editor: Vormachen, Plätzchendose und Flunkern prüfen ihre Felder', () => {
  const { g } = setup();
  const k = t => g.games.findIndex(x => x.type === t);
  assert.ok(g.act('gm', null, 'gameSave', { k: k('act'), items: [{ how: 'mix', a: 'Stille Nacht' }] }).error);
  g.act('gm', null, 'gameSave', { k: k('act'), items: [{ how: 'quatsch', a: 'Kerze', secs: 999, hint: 'Ding' }] });
  assert.deepEqual(g.games[k('act')].items, [{ how: 'mime', a: 'Kerze', hint: 'Ding', secs: 180 }]);
  assert.ok(g.act('gm', null, 'gameSave', { k: k('bet'), items: [{ q: 'Frage?', o: ['Ja', 'Nein'], a: 3 }] }).error);
  g.act('gm', null, 'gameSave', { k: k('bet'), items: [{ q: 'Frage?', o: ['Ja', 'Nein'], a: 1 }] });
  assert.deepEqual(g.games[k('bet')].items, [{ q: 'Frage?', o: ['Ja', 'Nein'], a: 1 }]);
  assert.ok(g.act('gm', null, 'gameSave', { k: k('bluff'), items: [{ q: 'In ___ isst man Fisch.', a: '' }] }).error);
  g.act('gm', null, 'gameSave', { k: k('bluff'), items: [{ q: 'In ___ isst man Fisch.', a: 'Polen', acc: 'Polska, Polenland' }] });
  assert.deepEqual(g.games[k('bluff')].items, [{ q: 'In ___ isst man Fisch.', a: 'Polen', acc: ['Polska', 'Polenland'] }]);
});

test('Bilderrätsel: Figuren im gespeicherten Ablauf werden zu Filmszenen, Zoom wird zu Kacheln, Pixel bleibt', () => {
  const { cleanItems } = require('../server/game');
  const games = JSON.parse(JSON.stringify(show.games));
  const at = games.findIndex(x => x.id === 'filmszenen');
  const fig = JSON.parse(JSON.stringify(show.extra.find(x => x.id === 'figuren')));
  fig.items[1].mode = 'zoom'; fig.items[1].focus = '50% 38%'; fig.block = games[at].block;
  games[at] = fig;
  const own = { ...JSON.parse(JSON.stringify(fig)), id: 'figuren-2', items: [{ img: '/u/0123456789abcdef0123.jpg', a: 'Eigenes Bild', mode: 'zoom', focus: '1% 1%' }] };
  games.push(own);
  const g = new Game({ show, themes, state: { players: [], games, phase: 'lobby' } });
  assert.equal(g.games[at].id, 'filmszenen');
  assert.equal(g.games[at].block, show.games[at].block);
  const mine = g.games.find(x => x.id === 'figuren-2');
  assert.equal(mine.items[0].mode, 'tiles'); assert.equal(mine.items[0].focus, undefined);
  assert.equal(cleanItems('reveal', [{ img: '/u/0123456789abcdef0123.jpg', a: 'X', mode: 'pixel' }])[0].mode, 'pixel');
  assert.equal(cleanItems('reveal', [{ img: '/assets/a.webp', a: 'X', mode: 'zoom' }])[0].mode, 'tiles');
  assert.ok(cleanItems('reveal', [{ img: '/u/../x.jpg', a: 'X' }]).error);
});

test('Showlänge: 30, 45, 60, 90 Minuten oder alles, geschätzte Zeit passt, Fragen werden gezogen', () => {
  const { estimateMin } = require('../server/game');
  const g = new Game({ show, themes });
  assert.equal(g.S.length, show.defaultLength, 'neue Show startet mit der Standard-Länge');
  for (const L of show.lengths) {
    assert.ok(g.act('gm', null, 'lineupLength', L.key).ok, L.key);
    assert.equal(g.S.length, L.key);
    // Optionale Spiele (Verschlüsselt mit 5 Runden) nimmt der Spielleiter bei Bedarf raus, sie zählen nicht zur Länge
    const opt = (L.games || []).filter(x => x.optional).map(x => x.id);
    assert.ok(opt.every(id => g.games.some(y => y.id === id)), `${L.key}: optionale Spiele sind im Ablauf`);
    const est = estimateMin(g.games.filter(y => !opt.includes(y.id)), 8);
    if (L.min) assert.ok(est <= L.min + 6 && est >= L.min - 8, `${L.key}: geschätzt ${est} Minuten`);
    assert.ok(g.games[0].block, 'jede Länge beginnt mit einem Block');
    assert.ok(!g.games.some(x => ['hunt', 'buzz', 'live', 'who'].includes(x.type) && !x.cipher), 'kein Finale, kein Schnell-Buzzer, kein Turm, kein Wer war\'s');
    assert.equal(g.games.find(x => x.type === 'quick').items.length, 1, 'die 5 Leichten nur eine Runde');
    for (const x of L.games || []) { const got = g.games.find(y => y.id === x.id); assert.ok(got, x.id); if (x.n) assert.equal(got.items.length, x.n, x.id); }
  }
  assert.ok(g.act('gm', null, 'lineupLength', 'quatsch').error);
  const v = g.view('gm');
  assert.equal(v.lengths.length, show.lengths.length); assert.ok(v.estimate > 0);
  // Ablauf von Hand ändern: dann ist es keine feste Länge mehr
  g.act('gm', null, 'lineupMove', { k: 0, d: 1 }); assert.equal(g.S.length, null);
  // Zufällig gezogen: über viele Versuche kommen verschiedene Runden der 5 Leichten dran
  const seen = new Set(); for (let k = 0; k < 40; k++) { g.act('gm', null, 'lineupLength', '30'); seen.add(g.games.find(x => x.type === 'quick').items[0].qs[0].q); }
  assert.ok(seen.size > 1);
  g.act('gm', null, 'start'); assert.ok(g.act('gm', null, 'lineupLength', '60').error, 'nach dem Start nicht mehr');
});

test('Gespeicherter Standard-Ablauf ohne Änderungen wird zur Standard-Länge, mit eigenen Fragen bleibt er (5 Leichte nur 1 Runde)', () => {
  const plain = new Game({ show, themes, state: { players: [], games: JSON.parse(JSON.stringify(show.games)), phase: 'lobby' } });
  assert.equal(plain.S.length, show.defaultLength);
  assert.ok(plain.games.length < show.games.length);
  const games = JSON.parse(JSON.stringify(show.games)); games[0].items[0].q = 'Eigene Frage';
  const own = new Game({ show, themes, state: { players: [], games, phase: 'lobby' } });
  assert.equal(own.games.length, show.games.length);
  assert.equal(own.games[0].items[0].q, 'Eigene Frage');
  assert.equal(own.games.find(x => x.id === 'leichte5').items.length, 1);
});

test('Krampus-Joker wirkt nur bei einer Frage, danach ist er weg', () => {
  const { g, a, b } = setup();
  start(g);
  const k = g.games.findIndex(x => x.type === 'mc' && x.items.length > 1);
  g.S.scores = [5, 0]; g.act('gm', null, 'jump', k);
  assert.ok(g.act('player', b.id, 'krampus', 'mirror').ok);
  g.act('gm', null, 'play');
  assert.equal(g.view('player', a.id).krampus.me, true, 'erste Frage: Krampus wirkt');
  g.act('gm', null, 'reveal'); assert.ok(g.view('tv').krampus, 'bei der Auflösung noch sichtbar');
  g.act('gm', null, 'next');
  assert.equal(g.view('player', a.id).krampus, null, 'zweite Frage: weg');
  assert.equal(g.view('tv').krampus, null);
  assert.equal(g.view('player', b.id).krampusOffer, undefined, 'im selben Block nicht nochmal');
});

test('Teams mit 7 gegen 8: es zählt der Anteil richtiger Antworten, nicht die Zahl', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupLength', 'alles');
  const P = Array.from({ length: 15 }, (_, k) => g.join(null, 'P' + k, k < 7 ? 0 : 1).player);
  start(g); const G = toGame(g, 'mc'), right = G.items[0].a, wrong = (right + 1) % G.items[0].o.length;
  // Team 0: 4 von 7 richtig (57 %), Team 1: 4 von 8 (50 %). Früher hätte es 4 : 4 gestanden.
  P.forEach((p, k) => g.act('player', p.id, 'mc', (k < 7 ? k < 4 : k < 11) ? right : wrong));
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.team.raw, [4, 4]);
  assert.deepEqual(g.S.res.team.size, [7, 8]);
  assert.deepEqual(g.S.res.inc, [1, 0]);
});

test('Flunkern mit 15 Leuten: alle Flunkereien kommen auf Fernseher und Handys, erst bei sehr vielen wird rotiert', () => {
  const { BLUFF_MAX } = require('../server/game');
  let t = 1; let g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupLength', 'alles');
  let P = Array.from({ length: 15 }, (_, k) => g.join(null, 'P' + k, k % 2).player);
  start(g); toGame(g, 'bluff');
  P.forEach((p, k) => g.act('player', p.id, 'bluffWrite', 'Flunkerei Nummer ' + k));
  let Bl = g.S.bluff;
  assert.equal(Bl.stage, 'vote');
  assert.equal(Bl.opts.length, 16, 'Wahrheit plus 15 Flunkereien');
  assert.ok(Bl.opts.some(o => o.truth));
  assert.ok(!(Bl.hidden || []).length);
  assert.equal(g.view('player', P[0].id).bluff.opts.length, 16);
  // Sehr viele Leute: höchstens BLUFF_MAX Antworten, wer nicht dran war, kommt nächste Runde zuerst
  t = 1; g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupLength', 'alles');
  const N = BLUFF_MAX + 4;
  P = Array.from({ length: N }, (_, k) => g.join(null, 'P' + k, k % 2).player);
  start(g); toGame(g, 'bluff');
  P.forEach((p, k) => g.act('player', p.id, 'bluffWrite', 'Flunkerei Nummer ' + k));
  Bl = g.S.bluff;
  assert.equal(Bl.opts.length, BLUFF_MAX);
  assert.equal(Bl.hidden.length, N - (BLUFF_MAX - 1));
  // Teams bekommen beim Weglassen gleich viele Plätze (13 gegen 12 Leute: 10 gegen 10 Flunkereien)
  const per = B => [0, 1].map(t => B.opts.filter(o => !o.truth && o.by.some(id => g.player(id).team === t)).length);
  assert.deepEqual(per(Bl), [10, 10]);
  const hidden = Bl.hidden.slice();
  g.act('gm', null, 'reveal'); g.act('gm', null, 'next');
  P.forEach((p, k) => g.act('player', p.id, 'bluffWrite', 'Andere Flunkerei ' + k));
  assert.ok(hidden.every(id => g.S.bluff.opts.some(o => o.by.includes(id))));
  assert.deepEqual(per(g.S.bluff), [10, 10]);
  // Ein Team schreibt lauter gleiche Flunkereien: das andere Team bekommt trotzdem nicht mehr als seinen Anteil
  t = 1; g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupLength', 'alles');
  P = Array.from({ length: 40 }, (_, k) => g.join(null, 'P' + k, k % 2).player);
  start(g); toGame(g, 'bluff');
  P.forEach((p, k) => g.act('player', p.id, 'bluffWrite', p.team === 0 ? 'Flunkerei Nummer ' + k : 'Alle gleich'));
  assert.deepEqual(per(g.S.bluff), [10, 1]);
  assert.equal(g.S.bluff.hidden.length, 10);
});

test('Wechsel-Spiele: mit 15 Leuten kommt über Malen, Emojis und Vormachen jede Person dran, die Teams gleich oft', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupLength', '90');
  const P = Array.from({ length: 15 }, (_, k) => g.join(null, 'P' + k, k < 7 ? 0 : 1).player);
  start(g);
  const turns = { 0: 0, 1: 0 };
  for (const id of ['montagsmaler', 'emoji-filme', 'vormachen']) {
    const k = g.games.findIndex(x => x.id === id), n = g.games[k].items.length; assert.equal(n, id === 'vormachen' ? 8 : 6, id);
    g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
    for (let r = 0; r < n; r++) { turns[g.player(g.S.draw.painter).team]++; g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); }
  }
  const drawn = new Set(g.S.drawn);
  assert.deepEqual(P.filter(p => !drawn.has(p.id)).map(p => p.name), [], 'alle waren mindestens einmal dran');
  assert.deepEqual(turns, { 0: 10, 1: 10 });
});

test('Wertung neu: jede gewonnene Runde gibt sofort 1 Punkt, Nachwerten rechnet mit, kein Finale', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  assert.equal(g.view('tv').scoring, 'round');
  g.act('gm', null, 'lineupLength', 'alles');
  const a = g.join(null, 'Mia', 0).player, b = g.join(null, 'Ben', 1).player;
  start(g);
  // Wahr oder gelogen, 3 Runden: Team 0 gewinnt zwei, Team 1 eine
  const G = toGame(g, 'tf');
  const right = () => g.item.a, wrong = () => !g.item.a;
  g.act('player', a.id, 'tf', right()); g.act('player', b.id, 'tf', wrong()); g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.scores, [1, 0], 'Punkt sofort bei der Auflösung');
  g.act('gm', null, 'next'); g.act('player', a.id, 'tf', right()); g.act('player', b.id, 'tf', right()); g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.scores, [2, 1], 'beide richtig: beide einen Punkt');
  g.act('gm', null, 'next'); g.act('player', a.id, 'tf', wrong()); g.act('player', b.id, 'tf', wrong()); g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.scores, [2, 1]);
  g.act('gm', null, 'next'); assert.equal(g.S.phase, 'result');
  g.act('gm', null, 'award', null);
  assert.deepEqual(g.S.scores, [2, 1], 'am Spielende gibt es keine Extrapunkte');
  assert.equal(g.S.gameWinners[g.games.indexOf(G)], 0);
  // 5 Leichte: Nachwerten nimmt den Punkt zurück und vergibt ihn neu
  const k = g.games.findIndex(x => x.type === 'quick'); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  const qs = g.item.qs; t += 1000; g.act('player', a.id, 'quick', { k: 0, v: 'falsch' }); t += 1000; g.act('player', b.id, 'quick', { k: 0, v: (qs[0].acc || [])[0] || 'x' });
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.scores, [2, 2]);
  g.act('gm', null, 'quickJudge', { pid: a.id, k: 0, ok: true }); // jetzt haben beide Frage 1 richtig: beide Teams einen Punkt
  assert.deepEqual(g.S.scores, [3, 2]);
  // Einzelmodus: Punkte gehen an die Personen
  const h = new Game({ show, themes, now: () => t }); h.act('gm', null, 'mode', 'solo');
  const c = h.join(null, 'Cem').player, d = h.join(null, 'Dana').player;
  start(h); toGame(h, 'tf'); h.act('player', c.id, 'tf', h.item.a); h.act('player', d.id, 'tf', !h.item.a); h.act('gm', null, 'reveal');
  assert.deepEqual(h.S.pscores, { [c.id]: 1 });
  assert.ok(!show.games.some(x => ['hunt', 'buzz', 'live'].includes(x.type) && !x.cipher), 'Turm, Schnell-Buzzer und Baum-Jagd sind raus');
});

test('Lieder: wer zuerst richtig tippt, bekommt 3 Punkte, dann 2, dann 1; spät oder falsch gibt nichts', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'mode', 'solo');
  const P = ['Anna', 'Ben', 'Cem', 'Dora', 'Emil'].map(n => g.join(null, n).player);
  start(g);
  const k = g.games.findIndex(x => x.id === 'lieder'); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  const a = g.item.a;
  assert.match(g.act('player', P[0].id, 'mc', a).error, /Erst hören/);
  g.act('gm', null, 'melody', 0);
  t += 500; g.act('player', P[3].id, 'mc', (a + 1) % 4); // falsch, aber schnell
  t += 500; g.act('player', P[2].id, 'mc', a);
  t += 900; g.act('gm', null, 'melody', 1);
  t += 300; g.act('player', P[0].id, 'mc', a);
  t += 400; g.act('player', P[4].id, 'mc', a);
  t += 400; g.act('player', P[1].id, 'mc', a); // auch richtig, aber Vierter
  assert.match(g.act('player', P[1].id, 'mc', a).error, /Schon/);
  g.act('gm', null, 'reveal');
  const R = g.S.res;
  assert.deepEqual(R.rank.map(id => g.player(id).name), ['Cem', 'Anna', 'Emil']);
  assert.deepEqual([P[2], P[0], P[4], P[1], P[3]].map(p => g.S.pscores[p.id] || 0), [3, 2, 1, 0, 0]);
  assert.equal(R.players[P[1].id].right, true); assert.equal(R.players[P[1].id].pts, 0);
  // Die Auflösung zeigt, wer was getippt hat
  assert.equal(g.view('tv').res.players[P[3].id].pick, (a + 1) % 4);
  // Nach der Auflösung darf das ganze Stück laufen
  const full = g.act('gm', null, 'melody');
  assert.ok(full.media.end - full.media.start > 10);
});

test('Lieder im Teammodus: die Punkte der drei Schnellsten gehen an ihre Teams', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  const A = g.join(null, 'A1', 0).player, A2 = g.join(null, 'A2', 0).player, B = g.join(null, 'B1', 1).player, B2 = g.join(null, 'B2', 1).player;
  start(g);
  const k = g.games.findIndex(x => x.id === 'lieder'); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  const a = g.item.a; g.act('gm', null, 'melody');
  for (const p of [B, A, B2, A2]) { t += 100; g.act('player', p.id, 'mc', a); }
  g.act('gm', null, 'reveal');
  assert.deepEqual(g.S.res.inc, [2, 4]);
  assert.deepEqual(g.S.scores, [2, 4]);
});

test('Abwechslung: kein Film doppelt in einer Show, die nächste Show nimmt zuerst, was noch nicht lief', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  const topics = () => { const all = []; g.games.forEach(x => x.items.forEach(it => { const s = topicOf(x, it); if (s && ['lieder', 'filme-raten', 'emoji-filme', 'filmszenen'].includes(x.id.replace(/-[0-9a-f]{8}$/, ''))) all.push(s); })); return all; };
  for (let n = 0; n < 20; n++) { g.act('gm', null, 'lineupLength', '90'); const T = topics(); assert.equal(new Set(T).size, T.length, T.join(', ')); }
  // Vormach-Runde: 8 Runden, davon 4 Gurgeln, 3 Pantomime, 1 Lieder-Mix
  const V = g.games.find(x => x.id === 'vormachen');
  assert.deepEqual(['gurgle', 'mime', 'mix'].map(h => V.items.filter(it => it.how === h).length), [4, 3, 1]);
  assert.ok(V.items.filter(it => it.how === 'mime').every(it => it.secs >= 90));
  // Eine Show spielen: alle Runden von „Emoji-Filme“ laufen
  const p = g.join(null, 'Mia', 0).player; g.join(null, 'Ben', 1);
  start(g);
  const k = g.games.findIndex(x => x.id === 'emoji-filme'); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  const played = new Set(g.game.items.map(itemKey));
  for (let r = 0; r < g.game.items.length; r++) { g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); }
  assert.equal(g.S.seen['emoji-filme'].length, played.size);
  // Neue Show: frisch gemischt, keine der eben gespielten Emoji-Runden (18 im Topf, 6 gespielt)
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.phase, 'lobby'); assert.ok(g.player(p.id));
  const again = g.games.find(x => x.id === 'emoji-filme').items.map(itemKey);
  assert.equal(again.filter(x => played.has(x)).length, 0);
  assert.equal(g.S.seen['emoji-filme'].length, played.size, 'was lief, bleibt gemerkt');
});

test('Abwechslung: von Hand dazugeholtes Spiel tauscht doppelte Filme beim Start aus', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupLength', '90');
  g.act('gm', null, 'lineupAdd', 'filmszenen');
  const F = g.games.find(x => x.id.startsWith('filmszenen')), libF = show.games.find(x => x.id === 'filmszenen');
  assert.equal(F.items.length, libF.rounds, 'dazugeholt: so viele Runden wie vorgesehen, nicht alle Bilder');
  const T0 = []; g.games.forEach(x => { if (/^(emoji-filme|filmszenen|filme-raten)/.test(x.id)) x.items.forEach(it => T0.push(topicOf(x, it))); });
  assert.equal(new Set(T0).size, T0.length, 'schon beim Dazuholen kein Film doppelt: ' + T0.join(', '));
  // Emoji-Filme bekommt absichtlich einen Film, den es auch als Filmszene gibt
  const E = g.games.find(x => x.id === 'emoji-filme'), lib = show.games.find(x => x.id === 'emoji-filme');
  E.items[0] = JSON.parse(JSON.stringify(lib.items.find(it => it.a === 'Der Grinch')));
  F.items[0] = JSON.parse(JSON.stringify(libF.items.find(it => it.a === 'Der Grinch')));
  g.join(null, 'Mia', 0); start(g);
  const T = []; g.games.forEach(x => { if (/^(emoji-filme|filmszenen|filme-raten)/.test(x.id)) x.items.forEach(it => T.push(topicOf(x, it))); });
  assert.equal(new Set(T).size, T.length, T.join(', '));
  assert.equal(T.filter(x => x === topicOf(F, { a: 'Der Grinch' })).length, 1, 'der Grinch kommt nur noch einmal vor');
});

test('Fragen-Sets: jedes Set hat pro Fragespiel 5 Runden, Wechselspiele 6, die 5 Leichten 1, und kein Thema doppelt', () => {
  assert.equal(show.sets, 5);
  const want = { 'leichte5': 1, 'montagsmaler': 6, 'emoji-filme': 6, 'vormachen': 6 };
  const setGames = show.games.filter(g => g.items.some(it => typeof it.set === 'number'));
  assert.deepEqual(setGames.map(g => g.id).sort(), ['emoji-filme', 'filme-raten', 'flunkern', 'leichte5', 'lieder', 'montagsmaler', 'schaetzen', 'verschluesselt', 'vormachen', 'wahr']);
  for (let k = 1; k <= show.sets; k++) {
    const T = [];
    for (const g of setGames) {
      const own = g.items.filter(it => it.set === k);
      assert.equal(own.length, want[g.id] || 5, `${g.id} in Set ${k}`);
      own.forEach(it => { const t = topicOf(g, it); if (t) T.push(t); });
      if (g.id === 'vormachen') assert.deepEqual(['gurgle', 'mime', 'mix'].map(h => own.filter(it => it.how === h).length), [3, 2, 1], `Vormachen in Set ${k}: 3 Gurgeln, 2 Pantomime, 1 Lieder-Mix`);
      if (g.id === 'wahr') assert.ok(own.some(it => it.a) && own.some(it => !it.a), `Wahr oder gelogen in Set ${k}: beides dabei`);
    }
    const dup = T.filter((t, i) => T.indexOf(t) !== i);
    assert.deepEqual(dup, [], `Set ${k}: Film, Lied oder Begriff doppelt`);
  }
  // Lieder brauchen einen YouTube-Link, Schätzfragen eine Zahl, Flunkern eine Lücke
  show.games.find(g => g.id === 'lieder').items.forEach(it => assert.match(it.yt, /^[\w-]{11}$/));
  show.games.find(g => g.id === 'schaetzen').items.forEach(it => assert.equal(typeof it.a, 'number'));
  show.games.find(g => g.id === 'flunkern').items.forEach(it => assert.match(it.q, /___/));
});

test('Fragen-Set wählen: jedes Spiel spielt seine Set-Runden, bleibt bei neuer Show, zurück auf gemischt', () => {
  let t = 1; const g = new Game({ show: { ...show, always: null }, themes, now: () => t });
  assert.equal(g.view('gm').qsets, 5);
  g.act('gm', null, 'lineupLength', '90');
  assert.equal(g.games.find(x => x.id === 'flunkern').items.length, 1, 'gemischt: wie die Länge es vorsieht');
  assert.ok(g.act('gm', null, 'lineupSet', '3').ok);
  assert.equal(g.view('tv').show.qset, 3);
  assert.equal(g.S.length, '90', 'die Länge bleibt');
  const lib = id => show.games.find(x => x.id === id);
  const check = () => g.games.forEach(x => { const own = lib(x.id).items.filter(it => it.set === 3);
    if (!own.length) return;
    assert.deepEqual(x.items.map(itemKey).sort(), own.map(itemKey).sort(), x.id); });
  check();
  assert.equal(g.games.find(x => x.id === 'flunkern').items.length, 5);
  assert.equal(g.games.find(x => x.id === 'leichte5').items.length, 1);
  assert.equal(g.games.find(x => x.id === 'plaetzchen').items.length, 2, 'Spiele ohne Fragen wie bisher');
  // Beim Start wird im Set nichts ausgetauscht
  g.join(null, 'Mia', 0); g.join(null, 'Ben', 1); start(g); check();
  assert.ok(g.act('gm', null, 'lineupSet', '2').error, 'nach dem Start nicht mehr');
  // Neue Show: Set und Länge bleiben
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.qset, 3); check();
  assert.ok(g.act('gm', null, 'lineupSet', '9').error);
  assert.ok(g.act('gm', null, 'lineupSet', 'mix').ok);
  assert.equal(g.S.qset, null);
  assert.equal(g.games.find(x => x.id === 'flunkern').items.length, 1);
  // Von Hand dazugeholt: im Set die Set-Runden, sonst so viele wie vorgesehen
  g.act('gm', null, 'lineupSet', '5'); g.act('gm', null, 'lineupAdd', 'wahr');
  assert.equal(g.games[g.games.length - 1].items.filter(it => it.set === 5).length, 5);
  g.act('gm', null, 'lineupAdd', 'filmszenen');
  assert.equal(g.games[g.games.length - 1].items.length, lib('filmszenen').rounds);
});

test('Die 5 Leichten im Einzelmodus: jede richtige Antwort gibt einen Punkt', () => {
  let t = 1; const g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'mode', 'solo');
  const [a, b, c] = ['Anna', 'Ben', 'Cem'].map(n => g.join(null, n).player);
  start(g); toGame(g, 'quick');
  const qs = g.item.qs, right = x => x.o ? x.a : (x.acc || [])[0];
  qs.forEach((x, k) => { if (k) g.act('gm', null, 'quickNext');
    if (x.draw) return;
    t += 500; g.act('player', a.id, 'quick', { k, v: right(x) });
    if (k < 2) { t += 500; g.act('player', b.id, 'quick', { k, v: x.o ? (x.a + 1) % x.o.length : 'ganz falsch' }); } });
  g.act('gm', null, 'quickNext');
  assert.equal(g.S.phase, 'reveal');
  const n = qs.filter(x => !x.draw).length;
  assert.equal(g.S.pscores[a.id], n, 'Anna: ein Punkt pro richtiger Antwort');
  assert.ok(!g.S.pscores[b.id] && !g.S.pscores[c.id]);
  assert.equal(g.S.res.award[a.id], n);
});

test('Tannenbaum suchen: jedes Handy hat eigene Bäume, Pause zwischen zwei Bäumen, Schnellster gewinnt', () => {
  const { g, a, b, clock } = setup();
  start(g); const G = toGame(g, 'search');
  assert.equal(G.id, 'tannenbaum');
  const Se = g.S.search; assert.ok(Se && Se.target >= 1 && Se.target <= 100 && Se.n === 100);
  // Handys kennen die Verteilung nicht, nur die Zahl
  const pv = g.view('player', a.id); assert.equal(pv.search.target, Se.target); assert.equal(JSON.stringify(pv).includes(Se.seed), false);
  // Jede Verteilung ist eine Mischung von 1 bis 100, und Mia hat eine andere als Ben
  const la = g.searchLayout(a.id).slice(), lb = g.searchLayout(b.id).slice();
  assert.deepEqual(la.slice().sort((x, y) => x - y), Array.from({ length: 100 }, (_, k) => k + 1));
  assert.notDeepEqual(la, lb);
  const wrongA = la.findIndex(n => n !== Se.target), rightA = la.indexOf(Se.target), rightB = lb.indexOf(Se.target);
  clock.add(1000);
  const r1 = g.act('player', a.id, 'flip', wrongA); assert.equal(r1.n, la[wrongA]); assert.ok(r1.silent, 'falscher Baum: kein Neuzeichnen für alle');
  // Zu schnell hintereinander: abgelehnt
  clock.add(20); assert.ok(g.act('player', a.id, 'flip', rightA).error);
  assert.ok(g.act('player', a.id, 'flip', 100).error, 'Baum 101 gibt es nicht');
  clock.add(100);
  const r2 = g.act('player', a.id, 'flip', rightA); assert.equal(r2.n, Se.target); assert.ok(r2.found);
  assert.equal(g.S.phase, 'play', 'Ben sucht noch');
  assert.ok(g.act('player', a.id, 'flip', 5).error, 'wer gefunden hat, ist fertig');
  assert.deepEqual(g.view('player', a.id).search.mine, { [wrongA]: la[wrongA], [rightA]: Se.target });
  clock.add(2000);
  g.act('player', b.id, 'flip', rightB);
  // Alle haben gefunden: Auflösung, Mia war schneller
  assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.res.players[a.id].ok, true); assert.equal(g.S.res.players[b.id].ok, false);
  assert.match(g.S.res.answer, /^Mia · 1,1 s$/);
  assert.match(g.S.res.players[a.id].text, /2 Bäume gedreht/);
  // Nächste Runde: neue Zahl, neue Mischung
  const seed = Se.seed; g.act('gm', null, 'next');
  assert.ok(g.S.search && g.S.search.seed !== seed && g.S.search.target !== Se.target);
});

test('Eigene Fragen-Sets: speichern, benennen, laden, ändern, löschen, Datei', () => {
  let t = 1_000_000;
  const g = new Game({ show, themes, now: () => t });
  const gm = (type, arg) => g.act('gm', null, type, arg);
  // Ablauf anpassen und eigene Frage eintragen
  gm('lineupSet', 2);
  const k = g.games.findIndex(x => x.type === 'tf');
  assert.ok(gm('gameSave', { k, items: [{ q: 'Unser Hund heißt Krümel.', a: true }] }).ok);
  assert.ok(gm('mySetSave', { name: '' }).error, 'Name nötig');
  const r = gm('mySetSave', { name: 'Omas Fragen' }); assert.ok(r.ok);
  assert.ok(gm('mySetSave', { name: 'omas fragen' }).error, 'Name doppelt');
  let v = g.view('gm');
  assert.equal(v.mysets.length, 1); assert.equal(v.mysets[0].name, 'Omas Fragen');
  assert.deepEqual(v.myset, { id: r.id, name: 'Omas Fragen', dirty: false });
  // Anderes Set wählen, dann eigenes wieder laden: Fragen sind wieder da, Länge und Set gelten nicht mehr
  gm('lineupSet', 3); assert.equal(g.view('gm').myset, null);
  assert.ok(gm('mySetLoad', r.id).ok);
  assert.equal(g.S.qset, null); assert.equal(g.S.length, null);
  assert.equal(g.games[k].items[0].q, 'Unser Hund heißt Krümel.');
  // Ändern zeigt „geändert“, Speichern überschreibt dasselbe Set
  gm('lineupRemove', g.games.length - 1); assert.equal(g.view('gm').myset.dirty, true);
  t += 5000; assert.ok(gm('mySetSave', { id: r.id }).ok);
  v = g.view('gm'); assert.equal(v.mysets.length, 1); assert.equal(v.myset.dirty, false); assert.equal(v.mysets[0].at, t);
  // Neue Show behält das geladene Set
  gm('reset', { keepPlayers: true }); assert.equal(g.S.myset, r.id); assert.equal(g.games[k].items[0].q, 'Unser Hund heißt Krümel.');
  // Umbenennen, Datei herunterladen und wieder einlesen
  assert.ok(gm('mySetRename', { id: r.id, name: 'Familie 2026' }).ok);
  const file = gm('mySetGet', r.id); assert.ok(file.silent); assert.equal(file.set.format, 'showquiz-set'); assert.equal(file.set.name, 'Familie 2026');
  const imp = gm('mySetImport', JSON.parse(JSON.stringify(file.set))); assert.ok(imp.ok); assert.equal(imp.name, 'Familie 2026 (2)');
  assert.equal(g.sets.list().find(x => x.id === imp.id).games[k].items[0].q, 'Unser Hund heißt Krümel.');
  assert.ok(gm('mySetImport', { name: 'X', games: [{ id: 'gibtsnicht', type: 'tf', items: [] }] }).error);
  assert.ok(gm('mySetImport', { name: 'X', games: [{ ...file.set.games[k], items: [{ q: '' }] }] }).error, 'Fragen werden geprüft');
  // Laden nur in der Lobby, Löschen nimmt die Markierung weg
  assert.ok(gm('mySetDelete', r.id).ok); assert.equal(g.S.myset, null); assert.equal(g.view('gm').mysets.length, 1);
  g.join(null, 'Mia', 0); g.join(null, 'Ben', 1); gm('start');
  assert.ok(gm('mySetLoad', imp.id).error);
});

test('Eigene Bilder aus anderen Shows (/u/CODE/…) gelten im Editor', () => {
  const { cleanItems } = require('../server/game');
  assert.equal(cleanItems('reveal', [{ img: '/u/stern1/0123456789abcdef0123.jpg', a: 'X' }])[0].img, '/u/stern1/0123456789abcdef0123.jpg');
  assert.ok(cleanItems('reveal', [{ img: '/u/Stern 1/0123456789abcdef0123.jpg', a: 'X' }]).error);
});

test('Fragen-Modi Silvester und Memes: eigene Fragen für die bestehenden Spiele, eigenes Theme, Gemischt bleibt weihnachtlich', () => {
  const keys = show.modes.map(m => m.key);
  assert.deepEqual(keys, ['silvester', 'memes']);
  const modeItems = (g, k) => g.items.filter(it => it.set === k);
  for (const m of show.modes) {
    assert.ok(themes[m.theme], `${m.key}: Theme ${m.theme}`);
    for (const id of Object.keys(m.games)) assert.ok(show.games.some(g => g.id === id), `${m.key}: unbekanntes Spiel ${id}`);
    // Jede Länge hat für jedes Fragespiel genug eigene Runden
    for (const L of show.lengths.filter(L => L.games)) for (const x of L.games) {
      const g = show.games.find(g => g.id === x.id), own = modeItems(g, m.key), plain = g.items.filter(it => !it.set || typeof it.set === 'number');
      if (plain.some(it => Object.keys(it).length)) assert.ok(own.length >= (x.n || g.rounds || 1), `${m.key}: ${x.id} hat nur ${own.length} Runden für ${L.key}`);
    }
    const act = show.games.find(g => g.id === 'vormachen');
    for (const [how, q] of Object.entries(act.quota['8'])) assert.ok(modeItems(act, m.key).filter(it => it.how === how).length >= q, `${m.key}: Vormachen ${how}`);
    modeItems(show.games.find(g => g.id === 'lieder'), m.key).forEach(it => { assert.match(it.yt, /^[\w-]{11}$/); assert.equal(it.o.length, 4); assert.ok(it.o[it.a]); });
    modeItems(show.games.find(g => g.id === 'flunkern'), m.key).forEach(it => assert.match(it.q, /___/));
    modeItems(show.games.find(g => g.id === 'schaetzen'), m.key).forEach(it => assert.equal(typeof it.a, 'number'));
  }
  let t = 1; const g = new Game({ show: { ...show, always: null }, themes, now: () => t });
  assert.deepEqual(g.view('gm').qmodes.map(m => m.key), keys);
  g.act('gm', null, 'lineupLength', '90');
  const anyMode = () => g.games.some(x => x.items.some(it => keys.includes(it.set)));
  assert.ok(!anyMode(), 'gemischt: keine Silvester- oder Meme-Fragen');
  for (const k of keys) {
    const m = show.modes.find(m => m.key === k);
    assert.ok(g.act('gm', null, 'lineupSet', k).ok, k);
    assert.equal(g.S.qset, k); assert.equal(g.S.theme, m.theme, 'Designmodus: Theme wechselt mit');
    assert.equal(g.S.length, '90');
    assert.equal(g.view('tv').show.title, m.title);
    for (const x of g.games) {
      const lib = show.games.find(s => s.id === x.id), own = modeItems(lib, k);
      if (own.length) assert.ok(x.items.every(it => it.set === k), `${k}: ${x.id} nur eigene Fragen`);
      if (m.games[x.id] && m.games[x.id].title) assert.equal(x.title, m.games[x.id].title);
    }
    assert.ok(!g.games.some(x => m.skip.includes(x.id)));
    assert.equal(g.games.find(x => x.id === 'vormachen').items.length, 8);
    // Ein Topf, kein festes Set: beim Start wird nicht auf Weihnachtsfragen getauscht
    g.act('gm', null, 'lineupAdd', 'flunkern');
    assert.ok(g.games[g.games.length - 1].items.every(it => it.set === k), 'von Hand dazugeholt: auch aus dem Modus');
    g.act('gm', null, 'lineupLength', '90');
  }
  g.join(null, 'Mia', 0); g.join(null, 'Ben', 1); start(g);
  assert.ok(g.games.every(x => { const own = modeItems(show.games.find(s => s.id === x.id), 'memes'); return !own.length || x.items.every(it => it.set === 'memes'); }), 'nach dem Start noch Meme-Fragen');
  assert.ok(g.act('gm', null, 'lineupSet', 'silvester').error, 'nach dem Start nicht mehr');
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.S.qset, 'memes'); assert.equal(g.S.theme, 'memes');
  assert.ok(g.act('gm', null, 'lineupSet', 'mix').ok);
  assert.equal(g.S.theme, show.theme, 'zurück auf gemischt: Weihnachts-Theme');
  assert.ok(!anyMode());
  assert.ok(g.act('gm', null, 'lineupSet', 'ostern').error);
});

test('Verschlüsselt: 5 Sätze pro Fragen-Set und Modus, Tipp nach 20 Sekunden, Buzzer und Wertung wie Buzzer-Fragen', () => {
  const { TIP_MS, cleanItems } = require('../server/game');
  const lib = show.games.find(g => g.id === 'verschluesselt');
  assert.equal(lib.type, 'buzz'); assert.ok(lib.cipher);
  for (const k of [1, 2, 3, 4, 5, ...show.modes.map(m => m.key)]) {
    const own = lib.items.filter(it => it.set === k);
    if (typeof k === 'number') assert.equal(own.length, 5, `Verschlüsselt in ${k}`); else assert.ok(own.length >= 5, `Verschlüsselt in ${k}`);
    own.forEach(it => { assert.ok(it.q && it.a && it.tip, it.a); assert.notEqual(it.q.toLowerCase(), it.a.toLowerCase()); });
  }
  assert.equal(new Set(lib.items.map(it => it.a)).size, lib.items.length, 'kein Satz doppelt');
  assert.equal(TIP_MS, 20000);
  let t = 1; const g = new Game({ show, themes, now: () => t });
  g.act('gm', null, 'lineupSet', 'memes'); g.act('gm', null, 'lineupLength', '45');
  const x = g.games.find(y => y.id === 'verschluesselt');
  assert.equal(x.items.length, 5); assert.ok(x.items.every(it => it.set === 'memes')); assert.equal(x.title, 'Meme-Kauderwelsch');
  // Tipp lässt sich im Editor pflegen, fehlt er, bleibt die Frage gültig
  assert.equal(cleanItems('buzz', [{ q: 'Proh Snoy Jahr', a: 'Prost Neujahr', tip: ' Um Mitternacht ' }])[0].tip, 'Um Mitternacht');
  assert.equal(cleanItems('buzz', [{ q: 'Wer?', a: 'Ich' }])[0].tip, undefined);
  // Fernseher und Handy sehen den verschlüsselten Satz, aber nicht die Lösung
  g.act('gm', null, 'lineupLength', '45');
  const k = g.games.findIndex(y => y.id === 'verschluesselt');
  const pv = g.publicGame(g.games[k], g.S.g, 'player');
  assert.ok(pv.cipher);
});

test('Gesamttest Dezember 2026: Zahlen, Doppeltipp, Titel im Modus, Springen und Entfernen mitten in der Runde', () => {
  const { cleanItems } = require('../server/game');
  // Deutsche Tausenderpunkte beim Schätzen
  { const { g, a, b } = setup(); start(g); toGame(g, 'estimate');
    g.act('player', a.id, 'est', '1.984'); g.act('player', b.id, 'est', '1,5');
    assert.equal(g.S.ans[a.id], 1984); assert.equal(g.S.ans[b.id], 1.5);
    assert.equal(cleanItems('estimate', [{ q: 'Meter?', a: '12.350' }])[0].a, 12350);
    assert.equal(cleanItems('estimate', [{ q: 'Meter?', a: 2.5 }])[0].a, 2.5); }
  // Die 5 Leichten: ein Doppeltipp auf „weiter“ überspringt keine Frage
  { const { g } = setup(); start(g); toGame(g, 'quick');
    g.act('gm', null, 'quickNext', '0'); g.act('gm', null, 'quickNext', '0');
    assert.equal(g.S.qk, 1); }
  // Springen: gewonnene Runden aus dem abgebrochenen Spiel zählen nicht im nächsten
  { const { g, a } = setup(); start(g); g.S.pwins = { [a.id]: 3 }; g.act('gm', null, 'jump', 2);
    assert.deepEqual(g.S.pwins, {}); }
  // Showtitel: Grundlage ist der Titel des Modus, beim Wechsel fällt der alte Gewinnername weg
  { const { g, a } = setup(); g.act('gm', null, 'mode', 'solo'); g.act('gm', null, 'lineupSet', 'memes');
    const base = show.modes.find(m => m.key === 'memes').title;
    g.S.phase = 'final'; g.S.pscores = { [a.id]: 5 };
    assert.ok(g.act('gm', null, 'titleTake').ok);
    assert.ok(g.S.title.includes(base.replace(/^(die|der|das)\s+/i, '')), g.S.title);
    g.S.phase = 'lobby'; g.act('gm', null, 'lineupSet', 'mix'); assert.equal(g.S.title, undefined); }
  // Fehlgeschlagene Änderungen am Ablauf lassen die gewählte Länge stehen
  { const { g } = setup(); g.act('gm', null, 'lineupLength', '45');
    assert.ok(g.act('gm', null, 'lineupMove', { k: 0, d: -1 }).error); assert.equal(g.S.length, '45');
    start(g); assert.ok(g.act('gm', null, 'lineupRemove', 0).error); assert.equal(g.S.length, '45'); }
  // Wer gebuzzert hat, wird entfernt: Buzzer wieder frei, Zeit läuft weiter
  { const { g, a, clock } = setup(); start(g); toGame(g, 'reveal'); clock.add(1000);
    g.act('player', a.id, 'buzz'); clock.add(2000); g.act('gm', null, 'kick', a.id);
    assert.equal(g.S.buzz, null); assert.equal(g.S.pauseAt, null); assert.equal(g.S.paused, 2000); }
  // Wer malt, wird entfernt: jemand anderes übernimmt
  { const { g, a } = setup(); g.join(null, 'Cem', 0); start(g); toGame(g, 'draw');
    const was = g.S.draw.painter; g.act('gm', null, 'kick', was);
    assert.ok(g.S.draw.painter && g.S.draw.painter !== was); assert.ok(a); }
});

test('Wer offline ist, hält die Runde nicht auf', () => {
  const { g, a, b } = setup(); const c = g.join(null, 'Cem', 0).player; start(g); toGame(g, 'bluff');
  g.act('player', a.id, 'bluffWrite', 'Ein Hering'); c.online = false;
  g.act('player', b.id, 'bluffWrite', 'Ein Kaktus');
  assert.equal(g.S.bluff.stage, 'vote');
});

test('Wem das Spiel gehört: bei Punkten pro Frage zählt, wer mehr geholt hat, nicht wer überhaupt etwas hatte', () => {
  const g = new Game({ show, themes }); g.act('gm', null, 'mode', 'solo');
  const a = g.join(null, 'Mia').player, b = g.join(null, 'Ben').player;
  const res = { players: { [a.id]: { ok: true }, [b.id]: { ok: true } }, award: { [a.id]: 4, [b.id]: 1 } };
  g.countWins(res, 1); assert.deepEqual(g.S.pwins, { [a.id]: 4, [b.id]: 1 });
  g.S.phase = 'result'; g.act('gm', null, 'award', null);
  assert.deepEqual(g.S.gameWinners[0], [a.id], 'nur Mia, nicht beide');
});

test('Keine Frage verrät die Lösung einer anderen: jedes "thema" kommt pro Show nur einmal vor', () => {
  for (const qset of [null, 1, 2, 3, 4, 5, 'silvester', 'memes']) for (const len of ['90', 'alles']) for (let n = 0; n < 15; n++) {
    const g = new Game({ show, themes }); g.act('gm', null, 'lineupSet', qset); g.act('gm', null, 'lineupLength', len);
    g.join(null, 'Mia', 0); g.join(null, 'Ben', 1); start(g);
    const T = g.games.flatMap(x => x.items.flatMap(it => topicsOf(x, it).filter(t => t[0] === '#')));
    assert.equal(new Set(T).size, T.length, `${qset}/${len}: ${T.join(', ')}`);
    if (n === 0) assert.ok(!JSON.stringify(g.view('player', null).games).includes('"thema"'), 'thema bleibt geheim');
  }
});

test('Gespeicherte Abläufe bekommen korrigierte Fragen, eigene Fragen bleiben', () => {
  const g = new Game({ show, themes }); const S = JSON.parse(JSON.stringify(g.S)), est = S.games.find(x => x.id === 'schaetzen');
  const alt = { q: 'Wie viele Stunden liegen zwischen dem ersten und dem letzten Ort der Welt, der Neujahr feiert?', a: 26, unit: 'Std.', set: 'silvester' };
  est.items = [alt, { ...alt, a: 24 }, { q: 'Wie alt ist Oma?', a: 81, unit: '' }];
  const it = new Game({ show, themes, state: S }).games.find(x => x.id === 'schaetzen').items;
  assert.equal(it[0].a, 25); assert.match(it[0].q, /bewohnten/); assert.equal(it[1].a, 24); assert.equal(it[2].a, 81);
});

test('Wer bin ich?: Hinweise kommen nur vom Spielleiter, einer nach dem anderen, und die Handys kennen sie nicht', () => {
  const { g, a, b, clock } = setup();
  g.act('gm', null, 'lineupAdd', 'wer-bin-ich');
  const k = g.games.findIndex(x => x.id.startsWith('wer-bin-ich'));
  start(g); g.act('gm', null, 'jump', k); g.act('gm', null, 'play');
  const hints = g.item.hints;
  assert.ok(g.games[k].items.every(it => it.hints.length >= 3 && !/wer bin ich/i.test(it.q)));
  const shown = () => 1 + g.view('tv').hintN;
  const phone = JSON.stringify(g.view('player', a.id));
  for (const h of [g.item.q, ...hints]) assert.ok(!phone.includes(h), h);
  assert.ok(!JSON.stringify(g.view('tv').games[k]).includes(`"a":"${g.item.a}"`));
  assert.equal(shown(), 1);
  g.act('gm', null, 'hintNext', '1'); assert.equal(shown(), 2);
  g.act('gm', null, 'hintNext', '1'); assert.equal(shown(), 2, 'Doppeltipp überspringt nichts');
  clock.add(60000); assert.equal(shown(), 2, 'von selbst kommt keiner');
  assert.ok(g.act('player', a.id, 'hintNext').error, 'nur der Spielleiter');
  g.act('gm', null, 'hintNext', '2'); assert.equal(shown(), 3);
  g.act('player', a.id, 'buzz');
  assert.ok(g.act('gm', null, 'hintNext').error);
  g.act('gm', null, 'judge', false); assert.equal(shown(), 3);
  for (let n = 3; n <= hints.length; n++) g.act('gm', null, 'hintNext', String(n));
  assert.equal(shown(), hints.length + 1);
  assert.ok(g.act('gm', null, 'hintNext').error, 'mehr gibt es nicht');
  g.act('player', b.id, 'buzz'); g.act('gm', null, 'judge', true); assert.equal(g.S.phase, 'reveal');
  g.act('gm', null, 'next'); assert.equal(shown(), 1, 'neue Runde fängt beim ersten Hinweis an');
});

test('Wer bin ich?: gespeicherte Abläufe bekommen die neuen Hinweise, eigene Fragen bleiben', () => {
  const { g } = setup();
  g.act('gm', null, 'lineupAdd', 'wer-bin-ich');
  const x = g.games.find(y => y.id.startsWith('wer-bin-ich'));
  x.items = [{ q: 'Ich habe eine rote Nase und führe den Schlitten an. Wer bin ich?', a: 'Rudolph' }, { q: 'Ich bin selbst erfunden.', a: 'Oma' }];
  const h = new Game({ show, themes, state: JSON.parse(JSON.stringify(g.S)) }).games.find(y => y.id === x.id);
  assert.equal(h.items[0].a, 'Rudolph'); assert.ok(h.items[0].hints.length >= 3);
  assert.deepEqual(h.items[1], { q: 'Ich bin selbst erfunden.', a: 'Oma' });
  const { cleanItems } = require('../server/game');
  assert.deepEqual(cleanItems('buzz', [{ q: 'Schwer', a: 'X', hints: ' mittel \n\nleicht' }])[0].hints, ['mittel', 'leicht']);
});

test('Fragenkataloge: jede Runde ist gültig, nichts doppelt, und jeder Topf hat mehr als eine Show braucht', () => {
  const { cleanItems } = require('../server/game');
  for (const g of [...show.games, ...show.extra]) {
    if (!g.items.some(it => Object.keys(it).length)) continue;
    const keys = g.items.map(it => JSON.stringify([it.q, it.a, it.b, it.how, it.yt, it.audio, it.melody, it.img, it.qs, it.list, it.set]));
    if (g.type !== 'hunt') assert.equal(new Set(keys).size, keys.length, `${g.id}: Runde doppelt`);
    g.items.forEach(it => {
      const c = cleanItems(g.type, [JSON.parse(JSON.stringify(it))]); assert.ok(Array.isArray(c), `${g.id}: ${c.error}`);
      // Nichts wird beim Speichern im Editor abgeschnitten (Längengrenzen)
      for (const f of ['q', 'a', 'b', 'tip', 'hint', 'why', 'src', 'unit', 'hints', 'o', 'acc']) if (it[f] !== undefined && it[f] !== '' && f !== 'start') assert.deepEqual(c[0][f], it[f].length === 0 ? undefined : it[f], `${g.id}: ${f} zu lang bei „${it.q || it.a}“`);
      if (it.o) assert.equal(new Set(it.o).size, it.o.length, `${g.id}: Antwort doppelt bei „${it.q}“`);
    });
  }
  for (const set of [undefined, 'silvester', 'memes']) assert.ok(show.games.find(g => g.id === 'filme-raten').items.filter(it => it.video && (set ? it.set === set : it.set !== 'silvester' && it.set !== 'memes')).length >= 10, `Filmszenen ${set}`);
  const lib = id => [...show.games, ...show.extra].find(g => g.id === id);
  for (const set of [undefined, ...show.modes.map(m => m.key)]) for (const id of ['wer-bin-ich', 'buzzer', 'werwars', 'statistik', 'zeitstrahl', 'plaetzchendose', 'flunkern', 'wahr']) {
    const g = lib(id), own = g.items.filter(it => it.set === set || (!set && typeof it.set === 'number'));
    assert.ok(own.length > (g.rounds || 1), `${id}/${set || 'gemischt'}: nur ${own.length} Runden`);
  }
});

test('Rückgängig: falsch gewerteter Buzzer lässt sich zurücknehmen, Punkte und Uhr stimmen wieder', () => {
  const { g, a, b, clock } = setup();
  start(g); toGame(g, 'buzz');
  clock.add(3000); g.act('player', a.id, 'buzz'); clock.add(1000);
  const before = g.elapsed();
  g.act('gm', null, 'judge', false);
  assert.deepEqual(g.S.locked, [a.id]);
  clock.add(5000);
  const u = g.view('gm').undo; assert.equal(u.label, 'Buzzer werten');
  assert.ok(g.act('gm', null, 'undo', u.n).ok);
  assert.equal(g.S.buzz, a.id); assert.deepEqual(g.S.locked, []); assert.equal(g.elapsed(), before);
  // Doppeltipp auf denselben Knopf geht nicht zwei Schritte zurück
  g.act('gm', null, 'undo', u.n); assert.equal(g.S.buzz, a.id);
  g.act('gm', null, 'judge', true); assert.equal(g.S.phase, 'reveal');
  assert.equal(g.S.stats[a.id].buzz, 1); assert.equal(g.S.stats[a.id].brave, undefined);
  assert.equal(g.act('player', b.id, 'undo').error, 'Unbekannte Aktion');
  assert.equal(g.view('tv').undo, undefined);
});

test('Rückgängig: Spieler und Punktkorrekturen bleiben, nach Neue Show ist nichts mehr gemerkt', () => {
  const g = new Game({ show, themes }); const a = g.join(null, 'Mia', 0).player; g.join(null, 'Ben', 1);
  start(g); g.act('gm', null, 'play');
  const right = g.item.a; g.act('player', a.id, 'tf', right);
  g.act('gm', null, 'reveal'); assert.deepEqual(g.S.scores, [1, 0]);
  g.act('gm', null, 'fix', { t: 1, d: 2 }); g.join(null, 'Lea', 1);
  g.act('gm', null, 'undo'); assert.equal(g.S.phase, 'play'); assert.deepEqual(g.S.scores, [0, 2]); assert.equal(g.S.players.length, 3);
  assert.equal(g.S.ans[a.id], right, 'Antworten sind noch da');
  g.act('gm', null, 'reveal'); assert.deepEqual(g.S.scores, [1, 2]); assert.equal(g.S.stats[a.id].know, 1);
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.view('gm').undo, null); assert.ok(g.act('gm', null, 'undo').error);
});

test('Noch 10 Sekunden: danach geht es von selbst weiter, stoppen geht, bei Liedern erst nach dem Ausschnitt', () => {
  const { g, a, clock } = setup();
  start(g); toGame(g, 'estimate');
  assert.ok(g.act('gm', null, 'countdown').ok);
  const at = g.S.endAt; assert.equal(g.view('player', a.id).endAt, at);
  assert.ok(g.act('gm', null, 'timeUp', at).error, 'nicht vor der Zeit');
  g.act('player', a.id, 'est', '5');
  clock.add(10900); g.act('gm', null, 'timeUp', at);
  assert.equal(g.S.phase, 'reveal'); assert.equal(g.S.endAt, 0);
  assert.ok(g.act('gm', null, 'timeUp', at).error, 'nur einmal');
  toGame(g, 'estimate'); g.act('gm', null, 'countdown'); g.act('gm', null, 'countdown'); assert.equal(g.S.endAt, 0);
  toGame(g, 'music'); assert.ok(g.act('gm', null, 'countdown').error);
  g.act('gm', null, 'melody', 0); assert.ok(g.act('gm', null, 'countdown').ok);
  // Die 5 Leichten: der Countdown schließt nur die laufende Frage
  toGame(g, 'quick'); g.act('gm', null, 'countdown'); clock.add(11000); g.act('gm', null, 'timeUp', g.S.endAt);
  assert.equal(g.S.phase, 'play'); assert.equal(g.S.qk, 1); assert.equal(g.S.endAt, 0);
  // Flunkern ohne eine einzige Flunkerei: die Runde wartet weiter
  toGame(g, 'bluff'); g.act('gm', null, 'countdown'); clock.add(11000); g.act('gm', null, 'timeUp', g.S.endAt);
  assert.equal(g.S.phase, 'play'); assert.equal(g.S.bluff.stage, 'write'); assert.equal(g.S.endAt, 0);
});

test('Auszeichnungen: beste Person je Fähigkeit, Gleichstand zusammen, erst im Finale sichtbar', () => {
  const g = new Game({ show, themes }); const [a, b, c, d] = ['Mia', 'Ben', 'Lea', 'Tom'].map((n, k) => g.join(null, n, k % 2).player);
  g.S.stats = { [a.id]: { won: 9, buzz: 3, react: 300 }, [b.id]: { won: 4, buzz: 3, react: 250 }, [c.id]: { fooled: 2, won: 1 }, [d.id]: { fooled: 1, trend: 40 }, weg: { won: 99 } };
  const by = Object.fromEntries(g.awards().map(x => [x.key, x.who]));
  assert.deepEqual(by.mvp, [a.id]); assert.deepEqual(by.buzz, [a.id, b.id]); assert.deepEqual(by.react, [b.id]); assert.deepEqual(by.fool, [c.id]);
  assert.equal(by.trend, undefined, 'unter 50 % gibt es keine Auszeichnung');
  assert.ok(g.act('gm', null, 'awardsToggle').error); assert.equal(g.view('tv').awards, null);
  g.S.phase = 'final'; assert.equal(g.view('tv').awards, null);
  assert.ok(g.act('gm', null, 'awardsToggle').ok); assert.equal(g.view('tv').awards.length, 4);
  assert.deepEqual(g.view('player', c.id).myStats, ['2 Leute reingelegt']);
  g.S.mode = 'solo'; assert.ok(!g.awards().some(x => x.key === 'mvp'), 'im Einzelmodus steht das schon auf dem Podest');
});

test('Feste Runden: Eisbär kommt in „Wahr oder gelogen“ und beim Montagsmaler genau einmal vor, bis zum Ablauf', () => {
  const A = show.always, name = it => it.q || it.a, hits = (g, id) => g.games.filter(x => x.id === id).map(x => x.items.filter(it => A.games[id].includes(name(it))).length);
  for (const [id, list] of Object.entries(A.games)) for (const n of list) assert.ok(show.games.find(g => g.id === id).items.some(it => name(it) === n), n);
  for (const qset of [null, 1, 2, 3, 4, 5, 'silvester', 'memes']) for (const L of ['30', '45', '60', '90', 'alles']) {
    const g = new Game({ show, themes, now: () => 1 }); g.S.games = g.lineup(L, qset); g.S.qset = qset;
    const n = g.games.map(x => x.items.length);
    assert.deepEqual(hits(g, 'wahr'), [1], qset + ' ' + L); hits(g, 'montagsmaler').forEach(x => assert.equal(x, 1, qset + ' ' + L));
    g.S.players = [{ id: 'a', name: 'A', team: 0, joined: true }]; g.start ? g.start() : g.act('gm', null, 'start');
    assert.deepEqual(hits(g, 'wahr'), [1]); assert.deepEqual(g.games.map(x => x.items.length), n);
  }
  // Ein vorher gespeicherter Ablauf bekommt die Runde beim Start, von Hand ausgewählte Fragen bleiben
  const old = () => show.games.filter(x => x.id === 'wahr').map(x => ({ ...x, items: x.items.slice(0, 3) }));
  let g = new Game({ show, themes, now: () => 1 }); g.S.games = old(); g.act('gm', null, 'start'); assert.deepEqual(hits(g, 'wahr'), [1]);
  g = new Game({ show, themes, now: () => 1 }); g.S.games = old(); g.games[0].picked = true; g.act('gm', null, 'start'); assert.deepEqual(hits(g, 'wahr'), [0]);
  g = new Game({ show, themes, now: () => Date.parse(A.until) }); g.S.games = old(); g.act('gm', null, 'start'); assert.deepEqual(hits(g, 'wahr'), [0]);
});

test('Anstoßen: genau einmal, beim ersten Spiel, das nach der Mitte zu Ende geht', () => {
  for (const total of [1, 2, 5, 13]) {
    const g = new Game({ show, themes, now: () => 1 }); g.S.games = Array.from({ length: total }, () => ({ ...show.games.find(x => x.id === 'wahr'), items: [{ q: 'Ja?', a: true }] }));
    g.act('gm', null, 'start'); const at = [];
    for (let k = 0; k < total; k++) { if (g.S.phase === 'break') g.act('gm', null, 'go'); g.S.phase = 'reveal'; g.act('gm', null, 'next'); assert.equal(g.S.phase, 'result'); if (g.view('tv').toast) at.push(k); g.act('gm', null, 'award', ''); assert.equal(g.view('tv').toast, false); }
    assert.deepEqual(at, [Math.floor(total / 2)], 'Spiele: ' + total);
  }
});

// ---------- Baum-Finale und Siegerehrung ----------
function finaleGame(mode, names) {
  let t = 1_000_000; const g = new Game({ show: full, themes, now: () => t });
  g.act('gm', null, 'mode', mode); const P = names.map((n, k) => g.join(null, n, k % 2).player);
  const toFinale = () => { const k = g.finaleAt; g.act('gm', null, 'jump', k); assert.equal(g.S.phase, 'intro'); g.act('gm', null, 'play'); };
  return { g, P, toFinale, add: ms => { t += ms; } };
}

test('Baum-Finale: hängt ab dem Start hinten am Ablauf, lässt sich abschalten und bleibt aus Sets und neuer Show draußen', () => {
  const { g } = finaleGame('solo', ['Mia', 'Ben']);
  assert.equal(g.finaleAt, -1); const n = g.games.length, est = g.view('gm').estimate;
  g.act('gm', null, 'finale', { on: false }); assert.ok(g.view('gm').estimate < est);
  g.act('gm', null, 'start'); assert.equal(g.finaleAt, -1);
  // Mitten in der Show einschalten und einstellen
  g.act('gm', null, 'finale', { on: true, trees: '80', perPoint: '2,5' });
  assert.equal(g.finaleAt, n); assert.equal(g.games[n].items[0].trees, 80); assert.equal(g.games[n].items[0].perPoint, 2.5); assert.match(g.games[n].rules, /80 Bäume/);
  assert.ok(g.act('gm', null, 'finale', { trees: 'viele' }).error); assert.ok(g.act('gm', null, 'finale', { max: 999 }).error);
  const id = g.act('gm', null, 'mySetSave', { name: 'Test' }).id; assert.ok(!g.mySet(id).games.some(x => x.finale)); assert.equal(g.view('gm').myset.dirty, false);
  g.act('gm', null, 'reset', { keepPlayers: true });
  assert.equal(g.finaleAt, -1); assert.equal(g.finaleCfg.trees, 80);
  g.act('gm', null, 'start'); assert.equal(g.games.filter(x => x.finale).length, 1);
});

test('Baum-Finale: Punkte sind Vorsprung, der Letzte wartet höchstens max, dazwischen anteilig', () => {
  const { g, P, toFinale } = finaleGame('solo', ['Mia', 'Ben', 'Lea']), [a, b, c] = P;
  g.act('gm', null, 'start');
  g.S.pscores = { [a.id]: 10, [b.id]: 6, [c.id]: 4 };
  assert.deepEqual(g.view('tv').finale.delays, { [a.id]: 0, [b.id]: 12, [c.id]: 18 });
  g.S.pscores = { [a.id]: 40, [b.id]: 20, [c.id]: 0 };
  toFinale(); assert.deepEqual(g.S.hunt.delays, { [a.id]: 0, [b.id]: 23, [c.id]: 45 });
  const T = finaleGame('teams', ['Mia', 'Ben']); T.g.act('gm', null, 'start'); T.g.S.scores = [3, 8]; T.toFinale();
  assert.deepEqual(T.g.S.hunt.delays, { 0: 15, 1: 0 });
});

test('Baum-Finale: Gefunden rufen, Spielleiter prüft, Finder gewinnt die Show auch mit weniger Punkten', () => {
  const { g, P, toFinale, add } = finaleGame('solo', ['Mia', 'Ben']), [a, b] = P;
  g.act('gm', null, 'start'); g.S.pscores = { [a.id]: 5, [b.id]: 1 }; toFinale();
  const n = g.S.hunt.target; assert.ok(n >= 1 && n <= 100);
  assert.ok(g.act('player', a.id, 'huntClaim').error, 'erst zählt der Fernseher herunter');
  assert.ok(g.act('gm', null, 'huntFound', a.id).error);
  add(5000); assert.ok(!g.act('player', a.id, 'huntClaim').error);
  assert.ok(g.act('player', b.id, 'huntClaim').error, 'Ben wartet noch');
  g.act('gm', null, 'huntNo', a.id); assert.deepEqual(g.view('tv').hunt.claims, []);
  assert.match(g.act('player', a.id, 'huntClaim').error, /warten/);
  add(12000); g.act('player', b.id, 'huntClaim'); add(3000); g.act('player', a.id, 'huntClaim');
  assert.deepEqual(g.view('tv').hunt.claims, [b.id, a.id]);
  g.act('gm', null, 'huntFound', b.id);
  assert.deepEqual(g.S.champ, { id: b.id, n, ms: 12000 });
  assert.deepEqual(g.S.pscores, { [a.id]: 5, [b.id]: 1 }, 'das Finale gibt keine Punkte');
  g.act('gm', null, 'next'); assert.equal(g.S.phase, 'final'); assert.equal(g.view('tv').champ.name, 'Ben');
  assert.deepEqual(g.S.gameWinners[g.finaleAt], [b.id]);
  g.act('gm', null, 'titleTake'); assert.match(g.S.title, /^Bens /);
  g.act('gm', null, 'undo'); g.act('gm', null, 'undo'); assert.equal(g.S.phase, 'play'); assert.equal(g.S.champ, null);
  g.act('gm', null, 'huntRedraw'); assert.notEqual(g.S.hunt.target, n);
  // Niemand findet ihn: die Punkte entscheiden
  g.act('gm', null, 'reveal'); g.act('gm', null, 'next'); assert.equal(g.view('tv').champ, null);
});

test('Baum-Finale: nach dem letzten Spiel noch anhängen, Anstoßen bleibt nach der Mitte der übrigen Spiele', () => {
  const { g } = finaleGame('teams', ['Mia', 'Ben']); g.act('gm', null, 'finale', { on: false }); g.act('gm', null, 'start');
  g.act('gm', null, 'jump', g.games.length - 1); g.act('gm', null, 'skip'); assert.equal(g.S.phase, 'final');
  g.act('gm', null, 'finale', { on: true }); assert.equal(g.S.phase, 'break'); assert.ok(g.game.finale);
  g.act('gm', null, 'go'); g.act('gm', null, 'skip'); assert.equal(g.S.phase, 'final');
  const h = finaleGame('teams', ['Mia', 'Ben']).g; h.S.games = h.games.slice(0, 4); h.S.length = null; h.act('gm', null, 'start');
  h.act('gm', null, 'jump', 2); h.S.phase = 'reveal'; h.S.i = h.game.items.length - 1; h.act('gm', null, 'next'); assert.equal(h.S.toastG, 2);
});

test('Finale Siegerehrung: alle kommen einzeln dran, vom letzten Platz bis zum Finalsieg', () => {
  const { g, P, toFinale, add } = finaleGame('solo', ['Mia', 'Ben', 'Lea']), [a, b, c] = P;
  g.act('gm', null, 'start'); g.S.pscores = { [a.id]: 5, [b.id]: 1 }; g.S.stats = { [a.id]: { buzz: 2, won: 4 }, [b.id]: { won: 1 } };
  assert.ok(g.act('gm', null, 'ceremony', 0).error);
  c.online = true; toFinale(); add(60000); g.act('gm', null, 'huntFound', b.id); g.act('gm', null, 'next');
  const page = k => { g.act('gm', null, 'ceremony', k); return g.view('tv').ceremony; };
  assert.deepEqual([0, 1, 2].map(k => page(k).cur.id), [c.id, a.id, b.id]);
  assert.deepEqual([0, 1, 2].map(k => page(k).cur.place), [3, 2, 1]);
  assert.ok(page(1).cur.items.some(x => x.title === 'Buzzer-Blitz')); assert.equal(page(0).cur.items.length, 1);
  assert.equal(page(2).cur.items[0].title, 'Finalsieg'); assert.equal(page(2).cur.win, true);
  assert.equal(page(3), null); assert.ok(g.view('tv').awards);
});
