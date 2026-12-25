'use strict';
// Verbindungs-Logik unabhängig vom Transport: läuft im Node-Server (ws) und im Cloudflare Durable Object.
// Protokoll (JSON): Client → {e:'hello'|'join'|'act', d, id?}; Server → {e:'auth'|'state'|'melody'|'kicked', d} und Antworten {ack:id, d}.
const { MELODIES } = require('./game');

function createHub({ game, pin, joinUrl, save }) {
  const conns = new Set();
  let timer = null, endTimer = null, armed = 0;

  const send = (c, e, d) => { try { c.send(JSON.stringify({ e, d })); } catch {} };
  // „Noch 10 Sekunden“: ist die Zeit um, schaltet der Server weiter. Kurze Gnadenfrist für Antworten, die gerade unterwegs sind.
  function arm() {
    const at = game.S.endAt || 0; if (at === armed) return;
    clearTimeout(endTimer); armed = at; if (!at) return;
    endTimer = setTimeout(() => { armed = 0; game.act('gm', null, 'timeUp', at); broadcast(); }, Math.max(0, at - game.now()) + 900);
  }
  function flush() {
    arm();
    if (save) save(game.S);
    let tv = null, gm = null;
    for (const c of conns) {
      if (c.role === 'tv') send(c, 'state', tv || (tv = game.view('tv')));
      else if (c.role === 'gm') send(c, 'state', gm || (gm = game.view('gm')));
      else if (c.role === 'player') send(c, 'state', game.view('player', c.pid));
    }
  }
  function broadcast(throttled) {
    if (throttled) { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 120); return; }
    if (timer) { clearTimeout(timer); timer = null; }
    flush();
  }
  function setOnline(pid) {
    const p = game.player(pid); if (!p) return;
    p.online = [...conns].some(c => c.role === 'player' && c.pid === pid);
  }

  function hello(c, auth) {
    const { role, token, pin: given } = auth || {};
    if (role === 'gm') {
      if (String(given || '') !== String(pin)) { send(c, 'auth', { ok: false, error: 'Falsche PIN' }); c.role = null; setTimeout(() => c.close(), 50); return; }
      c.role = 'gm';
      send(c, 'auth', { ok: true, joinUrl: joinUrl() });
      send(c, 'state', game.view('gm'));
    } else if (role === 'tv') {
      c.role = 'tv';
      send(c, 'state', game.view('tv'));
    } else {
      c.role = 'player';
      const p = token && game.S.players.find(x => x.token === token);
      if (p) { c.pid = p.id; setOnline(p.id); send(c, 'auth', { ok: true, id: p.id }); broadcast(); }
      else { send(c, 'auth', { ok: false, needJoin: true }); send(c, 'state', game.view('player', null)); }
    }
  }

  function handle(c, e, d) {
    if (e === 'hello') { hello(c, d); return null; }
    if (!c.role) return { error: 'Nicht angemeldet' };
    // Herzschlag der Geräte: zeigt, dass die Verbindung lebt, und welcher Stand aktuell ist
    if (e === 'ping') return { ok: true, rev: game.S.rev };
    // Gerät hat einen älteren Stand: nur ihm den aktuellen schicken
    if (e === 'sync') { send(c, 'state', c.role === 'player' ? game.view('player', c.pid) : game.view(c.role)); return { ok: true }; }
    // Der Fernseher meldet, wenn ein Video nicht abgespielt werden kann; der Spielleiter sieht den Hinweis
    if (e === 'tvError') {
      if (c.role !== 'tv') return { error: 'Nur der Fernseher' };
      const text = String((d && d.text) || '').slice(0, 200);
      for (const x of conns) if (x.role === 'gm') send(x, 'notice', { text });
      return { ok: true };
    }
    if (e === 'join') {
      if (c.role !== 'player') return { error: 'Nur Handys treten bei' };
      const r = game.join(d && d.token, d && d.name, d && d.team);
      if (r.error) return { error: r.error };
      c.pid = r.player.id; setOnline(r.player.id);
      setTimeout(() => broadcast(), 0);
      return { ok: true, token: r.player.token, id: r.player.id };
    }
    if (e === 'act') {
      if (!d || typeof d.type !== 'string') return { error: 'Ungültig' };
      if (c.role === 'tv') return { error: 'Der Fernseher zeigt nur an' };
      if (c.role === 'player' && !c.pid) return { error: 'Bitte erst beitreten' };
      const r = game.act(c.role, c.pid, d.type, d.arg);
      if (r.error) return r;
      if (r.melody) for (const x of conns) if (x.role === 'tv') send(x, 'melody', { key: r.melody, ...MELODIES[r.melody] });
      if (r.media) for (const x of conns) if (x.role === 'tv') send(x, 'media', r.media);
      for (const id of r.kickedMany || (r.kicked ? [r.kicked] : [])) for (const x of conns) if (x.pid === id) { send(x, 'kicked'); x.pid = null; }
      // silent: nur die eigene Antwort zählt (Tannenbaum suchen: Zahl unter einem Baum), niemand sonst muss neu zeichnen
      if (!r.silent) setTimeout(() => broadcast(!!r.quiet), 0);
      return r;
    }
    return { error: 'Unbekannt' };
  }

  return {
    // conn: { send(text), close() } – der Hub merkt sich darauf role und pid
    open(conn) { conns.add(conn); },
    message(conn, raw) {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m.e !== 'string') return;
      const r = handle(conn, m.e, m.d);
      if (m.id !== undefined && r) try { conn.send(JSON.stringify({ ack: m.id, d: r })); } catch {}
    },
    close(conn) { conns.delete(conn); if (conn.pid) { setOnline(conn.pid); broadcast(true); } },
    size: () => conns.size
  };
}

module.exports = { createHub };
