'use strict';
// Showquiz-Server: liefert Fernseher (/tv), Spielleiter (/gm) und Handy-Seite (/play) aus und hält den Spielstand.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { Game, MELODIES } = require('./game');
const { createStore } = require('./store');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const SHOW_ID = process.env.SHOW || 'weihnachten';

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return 'localhost';
}
function gmPin() {
  if (process.env.GM_PIN) return String(process.env.GM_PIN);
  const f = path.join(DATA, 'gm-pin.txt');
  try { const p = fs.readFileSync(f, 'utf8').trim(); if (p) return p; } catch {}
  const p = String(crypto.randomInt(1000, 10000));
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(f, p); } catch {}
  return p;
}

function createServer({ port = PORT, dataDir = DATA, showId = SHOW_ID, pin, quiet } = {}) {
  const themes = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/themes.json'), 'utf8'));
  const show = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/shows', showId + '.json'), 'utf8'));
  const store = createStore(path.join(dataDir, 'state.json'));
  const saved = store.load();
  const game = new Game({ show, themes, state: saved && saved.showId === showId ? saved.state : null });
  game.S.players.forEach(p => { p.online = false; });
  const PIN = pin || gmPin();
  const publicUrl = () => process.env.PUBLIC_URL || `http://${lanAddress()}:${port}`;

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { serveClient: true });

  app.disable('x-powered-by');
  const page = f => (req, res) => res.sendFile(path.join(ROOT, 'public', f));
  app.get('/', page('index.html'));
  app.get('/tv', page('tv.html'));
  app.get('/gm', page('gm.html'));
  app.get('/play', page('play.html'));
  app.get('/info.json', (req, res) => res.json({ joinUrl: publicUrl() + '/play', title: show.title }));
  app.get('/qr.svg', async (req, res) => {
    const svg = await QRCode.toString(publicUrl() + '/play', { type: 'svg', margin: 1, color: { dark: '#111111', light: '#ffffff' } });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  });
  app.use(express.static(path.join(ROOT, 'public'), { maxAge: '1h' }));

  // ---------- Verteilung ----------
  let timer = null;
  function broadcast(throttled) {
    if (throttled) { if (!timer) timer = setTimeout(() => { timer = null; send(); }, 120); return; }
    if (timer) { clearTimeout(timer); timer = null; }
    send();
  }
  function send() {
    store.save({ showId, state: game.S });
    const tv = game.view('tv'), gm = game.view('gm');
    io.to('tv').emit('state', tv);
    io.to('gm').emit('state', gm);
    for (const s of io.of('/').sockets.values()) if (s.data.role === 'player') s.emit('state', game.view('player', s.data.pid));
  }
  function setOnline(pid) {
    const p = game.player(pid); if (!p) return;
    p.online = [...io.of('/').sockets.values()].some(s => s.data.role === 'player' && s.data.pid === pid);
  }

  io.on('connection', socket => {
    const { role, token, pin: given } = socket.handshake.auth || {};
    if (role === 'gm') {
      if (String(given || '') !== PIN) { socket.emit('auth', { ok: false, error: 'Falsche PIN' }); socket.disconnect(true); return; }
      socket.data.role = 'gm'; socket.join('gm');
      socket.emit('auth', { ok: true, joinUrl: publicUrl() + '/play' });
      socket.emit('state', game.view('gm'));
    } else if (role === 'tv') {
      socket.data.role = 'tv'; socket.join('tv');
      socket.emit('state', game.view('tv'));
    } else {
      socket.data.role = 'player';
      const p = token && game.S.players.find(x => x.token === token);
      if (p) { socket.data.pid = p.id; setOnline(p.id); socket.emit('auth', { ok: true, id: p.id }); broadcast(); }
      else { socket.emit('auth', { ok: false, needJoin: true }); socket.emit('state', game.view('player', null)); }
    }

    socket.on('join', (d, ack) => {
      if (socket.data.role !== 'player') return;
      const r = game.join(d && d.token, d && d.name, d && d.team);
      if (r.error) return typeof ack === 'function' && ack({ error: r.error });
      socket.data.pid = r.player.id; setOnline(r.player.id);
      if (typeof ack === 'function') ack({ ok: true, token: r.player.token, id: r.player.id });
      broadcast();
    });

    socket.on('act', (d, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (!d || typeof d.type !== 'string') return reply({ error: 'Ungültig' });
      const role = socket.data.role;
      if (role === 'tv') return reply({ error: 'Der Fernseher zeigt nur an' });
      if (role === 'player' && !socket.data.pid) return reply({ error: 'Bitte erst beitreten' });
      const r = game.act(role, socket.data.pid, d.type, d.arg);
      reply(r);
      if (r.error) return;
      if (r.melody) io.to('tv').emit('melody', { key: r.melody, ...MELODIES[r.melody] });
      if (r.kicked) for (const s of io.of('/').sockets.values()) if (s.data.pid === r.kicked) { s.emit('kicked'); s.data.pid = null; }
      broadcast(!!r.quiet);
    });

    socket.on('disconnect', () => { if (socket.data.pid) { setOnline(socket.data.pid); broadcast(true); } });
  });

  return {
    app, server, io, game, pin: PIN,
    listen() {
      return new Promise(res => server.listen(port, () => {
        if (!quiet) {
          const u = publicUrl();
          console.log('\n  Showquiz läuft: ' + show.title);
          console.log('  Fernseher:   ' + u + '/tv');
          console.log('  Spielleiter: ' + u + '/gm   PIN ' + PIN);
          console.log('  Handys:      ' + u + '/play\n');
        }
        res();
      }));
    },
    close() { store.flush(); io.close(); return new Promise(r => server.close(() => r())); }
  };
}

if (require.main === module) {
  const s = createServer();
  s.listen();
  const stop = () => { s.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 1500); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

module.exports = { createServer };
