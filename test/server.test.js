'use strict';
// Ende-zu-Ende über echte Sockets: Spielleiter, Fernseher und viele Handys gleichzeitig.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');
const { createServer } = require('../server/index');

const once = (s, ev) => new Promise(r => s.once(ev, r));
const emit = (s, ev, d) => new Promise(r => s.emit(ev, d, r));
const wait = ms => new Promise(r => setTimeout(r, ms));

test('Spielleiter, Fernseher und 12 Handys spielen zusammen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showquiz-'));
  const port = 3200 + Math.floor(Math.random() * 500);
  const srv = createServer({ port, dataDir: dir, pin: '4242', quiet: true });
  await srv.listen();
  const url = `http://localhost:${port}`;
  const socks = [];
  const conn = auth => { const s = io(url, { auth, transports: ['websocket'], forceNew: true }); socks.push(s); return s; };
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
    await emit(gm, 'act', { type: 'start' });
    await emit(gm, 'act', { type: 'jump', arg: 3 });
    await emit(gm, 'act', { type: 'play' });
    const results = await Promise.all(players.map(p => emit(p.s, 'act', { type: 'buzz' })));
    assert.equal(results.filter(r => r.ok).length, 1, 'genau ein Buzz zählt');
    await wait(200);
    assert.ok(tvState.buzz);

    // Handy verliert die Verbindung und kommt mit Token zurück
    const p0 = players[0];
    p0.s.disconnect();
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
