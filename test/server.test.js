'use strict';
// Ende-zu-Ende über echte Sockets: Spielleiter, Fernseher und viele Handys gleichzeitig.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { createServer } = require('../server/index');
const show = require('../content/shows/weihnachten.json');

// Kleiner Test-Client für das WebSocket-Protokoll des Servers
function client(url, auth) {
  const ws = new WebSocket(url);
  const waiters = [], acks = new Map(), handlers = {};
  let seq = 0;
  ws.on('open', () => ws.send(JSON.stringify({ e: 'hello', d: auth })));
  ws.on('message', raw => {
    const m = JSON.parse(String(raw));
    if (m.ack !== undefined) { const f = acks.get(m.ack); acks.delete(m.ack); return f && f(m.d); }
    (handlers[m.e] || []).forEach(f => f(m.d));
    for (let k = waiters.length - 1; k >= 0; k--) if (waiters[k].e === m.e) { waiters[k].r(m.d); waiters.splice(k, 1); }
  });
  const opened = new Promise(r => ws.once('open', r));
  return {
    once: e => new Promise(r => waiters.push({ e, r })),
    on: (e, f) => { (handlers[e] = handlers[e] || []).push(f); },
    emit: async (e, d) => { await opened; return new Promise(r => { const id = ++seq; acks.set(id, r); ws.send(JSON.stringify({ e, d, id })); }); },
    close: () => ws.close()
  };
}
const once = (s, ev) => s.once(ev);
const emit = (s, ev, d) => s.emit(ev, d);
const wait = ms => new Promise(r => setTimeout(r, ms));

test('Spielleiter, Fernseher und 12 Handys spielen zusammen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showquiz-'));
  const port = 3200 + Math.floor(Math.random() * 500);
  const srv = createServer({ port, dataDir: dir, pin: '4242', quiet: true });
  await srv.listen();
  const url = `http://localhost:${port}`;
  const socks = [];
  const conn = auth => { const s = client(url.replace('http', 'ws') + '/ws', auth); socks.push(s); return s; };
  try {
    const bad = conn({ role: 'gm', pin: '0000' });
    assert.equal((await once(bad, 'auth')).ok, false);

    const gm = conn({ role: 'gm', pin: '4242' });
    assert.equal((await once(gm, 'auth')).ok, true);
    const tv = conn({ role: 'tv' });
    let tvState = await once(tv, 'state');
    tv.on('state', v => { tvState = v; });

    const players = [];
    for (let k = 0; k < 12; k++) {
      const s = conn({ role: 'player' });
      await once(s, 'auth');
      const r = await emit(s, 'join', { name: 'Spieler ' + k });
      assert.ok(r.ok, r.error);
      players.push({ s, token: r.token, id: r.id });
    }
    await wait(200);
    assert.equal(tvState.players.length, 12);
    assert.deepEqual([0, 1].map(t => tvState.players.filter(p => p.team === t).length), [6, 6], 'Teams ausgeglichen');
    assert.ok(!JSON.stringify(tvState).includes(players[0].token), 'Fernseher sieht keine Tokens');

    // Spieler dürfen nicht steuern, der Fernseher auch nicht
    assert.ok((await emit(players[0].s, 'act', { type: 'start' })).error);
    assert.ok((await emit(tv, 'act', { type: 'start' })).error);

    // Zum Buzzer-Spiel springen, alle buzzern gleichzeitig: genau einer gewinnt
    await emit(gm, 'act', { type: 'lineupLength', arg: 'alles' });
    await emit(gm, 'act', { type: 'lineupAdd', arg: 'buzzer' }); // Schnell-Buzzer ist nicht mehr im Standard, aber in der Bibliothek
    await emit(gm, 'act', { type: 'start' });
    await emit(gm, 'act', { type: 'jump', arg: show.games.length });
    await emit(gm, 'act', { type: 'play' });
    const results = await Promise.all(players.map(p => emit(p.s, 'act', { type: 'buzz' })));
    assert.equal(results.filter(r => r.ok).length, 1, 'genau ein Buzz zählt');
    await wait(200);
    assert.ok(tvState.buzz);

    // Handy verliert die Verbindung und kommt mit Token zurück
    const p0 = players[0];
    p0.s.close();
    const back = conn({ role: 'player', token: p0.token });
    const [a, mine] = await Promise.all([once(back, 'auth'), once(back, 'state')]);
    assert.equal(a.id, p0.id);
    assert.equal(mine.me, p0.id);

    // Spielstand wird gespeichert
    await wait(500);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    assert.equal(saved.state.players.length, 12);
  } finally {
    socks.forEach(s => s.close());
    await srv.close();
  }
});

test('Spielleiter lädt eigene Bilder hoch, nur mit PIN und nur JPEG', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showquiz-'));
  const port = 3800 + Math.floor(Math.random() * 200); // ohne 4045 und 4190: die sperrt fetch
  const srv = createServer({ port, dataDir: dir, pin: '4242', quiet: true });
  await srv.listen();
  const base = `http://localhost:${port}`;
  const jpg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(400, 7)]);
  const up = (body, pin) => fetch(base + '/upload', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Pin': pin }, body });
  assert.equal((await up(jpg, '0000')).status, 403);
  assert.equal((await up(Buffer.from('<svg/>'.padEnd(200)), '4242')).status, 400);
  const r = await up(jpg, '4242'); assert.equal(r.status, 200);
  const { url } = await r.json(); assert.match(url, /^\/u\/[a-f0-9]{32}\.jpg$/);
  const got = await fetch(base + url); assert.equal(got.status, 200);
  assert.equal(Buffer.compare(Buffer.from(await got.arrayBuffer()), jpg), 0);
  await srv.close();
});

test('Mehrere Shows laufen gleichzeitig und unabhängig (?r=CODE)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showquiz-'));
  const port = 4400 + Math.floor(Math.random() * 500);
  const srv = createServer({ port, dataDir: dir, pin: '4242', quiet: true });
  await srv.listen();
  const base = `http://localhost:${port}`;
  const conn = (room, auth) => client(`ws://localhost:${port}/ws${room ? '?r=' + room : ''}`, auth);

  // Zwei Spielleiter in zwei Räumen, dazu der alte Hauptraum ohne Code
  const gmA = conn('stern1', { role: 'gm', pin: '4242' }), gmB = conn('Tanne-2', { role: 'gm', pin: '4242' }), gmMain = conn('', { role: 'gm', pin: '4242' });
  const [authA] = await Promise.all([once(gmA, 'auth'), once(gmB, 'auth'), once(gmMain, 'auth')]);
  assert.match(authA.joinUrl, /\/play\?r=stern1$/);

  const pa = conn('stern1', { role: 'player' }); await once(pa, 'auth');
  assert.ok((await emit(pa, 'join', { name: 'Anna' })).ok);
  const pb = conn('tanne-2', { role: 'player' }); await once(pb, 'auth');
  const rb = await emit(pb, 'join', { name: 'Ben' }); assert.ok(rb.ok);

  // Show A startet, Show B und der Hauptraum bleiben in der Lobby
  assert.ok((await emit(gmA, 'act', { type: 'start' })).ok);
  await wait(200);
  assert.notEqual(srv.room('stern1').game.S.phase, 'lobby');
  assert.equal(srv.room('tanne-2').game.S.phase, 'lobby');
  assert.equal(srv.game.S.phase, 'lobby');
  assert.deepEqual(srv.room('stern1').game.S.players.map(p => p.name), ['Anna']);
  assert.deepEqual(srv.room('tanne-2').game.S.players.map(p => p.name), ['Ben']);
  assert.equal(srv.game.S.players.length, 0);

  // Ein Token aus Show B gilt in Show A nicht
  const wrong = conn('stern1', { role: 'player', token: rb.token });
  assert.equal((await once(wrong, 'auth')).ok, false);

  // QR-Code, Info und Bilder je Raum
  const info = await (await fetch(base + '/info.json?r=stern1')).json();
  assert.equal(info.room, 'stern1'); assert.match(info.joinUrl, /\/play\?r=stern1$/);
  assert.match((await (await fetch(base + '/info.json')).json()).joinUrl, /\/play$/);
  const jpg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(400, 9)]);
  const up = await (await fetch(base + '/upload?r=stern1', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Pin': '4242' }, body: jpg })).json();
  assert.match(up.url, /^\/u\/stern1\/[a-f0-9]{32}\.jpg$/);
  assert.equal((await fetch(base + up.url)).status, 200);
  assert.equal((await fetch(base + up.url.replace('/stern1', ''))).status, 404, 'Bild liegt nicht im Hauptraum');

  // Eigene Fragen-Sets gelten in jeder Show: in Show A speichern, in Show B laden
  const saved = await emit(gmA, 'act', { type: 'mySetSave', arg: { name: 'Unser Set' } });
  assert.ok(saved.ok);
  assert.ok((await emit(gmB, 'act', { type: 'mySetLoad', arg: saved.id })).ok);
  assert.equal(srv.room('tanne-2').game.S.myset, saved.id);
  assert.equal(JSON.stringify(srv.room('tanne-2').game.games), JSON.stringify(srv.room('stern1').game.games.filter(g => !g.finale)));

  // Spielstand je Raum in eigenem Ordner
  await srv.close();
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'sets.json'), 'utf8'))[0].name, 'Unser Set');
  const again = createServer({ port: port + 1, dataDir: dir, pin: '4242', quiet: true });
  assert.equal(again.room('neu').game.view('gm').mysets[0].name, 'Unser Set', 'Sets überstehen einen Neustart');
  await again.close();
  assert.ok(fs.existsSync(path.join(dir, 'rooms', 'stern1', 'state.json')));
  assert.ok(fs.existsSync(path.join(dir, 'rooms', 'tanne-2', 'state.json')));
  [gmA, gmB, gmMain, pa, pb, wrong].forEach(c => c.close());
});
