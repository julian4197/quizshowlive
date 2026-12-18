'use strict';
// Showquiz-Server: liefert Fernseher (/tv), Spielleiter (/gm) und Handy-Seite (/play) aus und hält den Spielstand.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { Game } = require('./game');
const { createHub } = require('./hub');
const { createStore } = require('./store');
const { createSetLib } = require('./sets');
const { MAIN, roomCode, roomPath } = require('./room');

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
  const PIN = pin || gmPin();
  const publicUrl = () => process.env.PUBLIC_URL || `http://${lanAddress()}:${port}`;
  const joinUrl = room => roomPath(publicUrl() + '/play', room);

  // Jeder Raum ist eine eigene Show mit eigenem Spielstand und eigenen Bildern.
  // Der Hauptraum liegt wie bisher direkt in data/, weitere Räume unter data/rooms/<code>/.
  const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 50;
  const rooms = new Map();
  // Eigene Fragen-Sets gelten in jeder Show, darum eine gemeinsame Ablage (data/sets.json)
  const sets = createSetLib(path.join(dataDir, 'sets.json'));
  const roomDir = room => room === MAIN ? dataDir : path.join(dataDir, 'rooms', room);
  function getRoom(room) {
    let R = rooms.get(room);
    if (R) return R;
    if (rooms.size >= MAX_ROOMS) return null;
    const store = createStore(path.join(roomDir(room), 'state.json'));
    const saved = store.load();
    const game = new Game({ show, themes, sets, state: saved && saved.showId === showId ? saved.state : null });
    game.S.players.forEach(p => { p.online = false; });
    const hub = createHub({ game, pin: PIN, joinUrl: () => joinUrl(room), save: state => store.save({ showId, state }) });
    R = { room, game, hub, store };
    rooms.set(room, R);
    return R;
  }
  const main = getRoom(MAIN);

  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.disable('x-powered-by');
  const page = f => (req, res) => res.sendFile(path.join(ROOT, 'public', f));
  app.get('/', page('index.html'));
  app.get('/tv', page('tv.html'));
  app.get('/gm', page('gm.html'));
  app.get('/play', page('play.html'));
  app.get('/info.json', (req, res) => { const room = roomCode(req.query.r); res.json({ room, joinUrl: joinUrl(room), title: show.title }); });
  app.get('/qr.svg', async (req, res) => {
    const svg = await QRCode.toString(joinUrl(roomCode(req.query.r)), { type: 'svg', margin: 1, color: { dark: '#111111', light: '#ffffff' } });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  });
  // Eigene Bilder aus dem Spielleiter (z. B. Filmstandbilder): nur mit PIN, nur JPEG, abgelegt unter data/uploads
  // (weitere Räume: data/rooms/<code>/uploads, Adresse /u/<code>/<bild>.jpg)
  app.post('/upload', express.raw({ type: 'image/jpeg', limit: '2mb' }), (req, res) => {
    if (String(req.get('X-Pin') || '') !== String(PIN)) return res.status(403).json({ error: 'Falsche PIN' });
    const b = req.body;
    if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xFF || b[1] !== 0xD8) return res.status(400).json({ error: 'Bitte ein Bild wählen' });
    const room = roomCode(req.query.r), UP = path.join(roomDir(room), 'uploads');
    const h = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32);
    try { fs.mkdirSync(UP, { recursive: true }); fs.writeFileSync(path.join(UP, h + '.jpg'), b); } catch { return res.status(500).json({ error: 'Speichern fehlgeschlagen' }); }
    res.json({ url: room === MAIN ? `/u/${h}.jpg` : `/u/${room}/${h}.jpg` });
  });
  const sendUpload = (room, file, res) => res.sendFile(path.join(roomDir(room), 'uploads', file), { maxAge: '30d', immutable: true }, err => { if (err && !res.headersSent) res.status(404).send('Bild nicht gefunden'); });
  app.get(/^\/u\/([a-f0-9]{16,64}\.jpg)$/, (req, res) => sendUpload(MAIN, req.params[0], res));
  app.get(/^\/u\/([a-z0-9-]{1,24})\/([a-f0-9]{16,64}\.jpg)$/, (req, res) => sendUpload(roomCode(req.params[0]), req.params[1], res));
  app.use(express.static(path.join(ROOT, 'public'), { maxAge: '1h' }));

  // Live-Verbindungen: einfache WebSockets, dieselbe Logik wie in der Cloudflare-Variante
  wss.on('connection', (ws, req) => {
    const R = getRoom(roomCode(new URL(req.url, 'http://x').searchParams.get('r')));
    if (!R) { ws.close(1013, 'Zu viele Shows gleichzeitig'); return; }
    const { hub } = R;
    const conn = { send: t => { if (ws.readyState === 1) ws.send(t); }, close: () => ws.close() };
    hub.open(conn);
    ws.on('message', data => hub.message(conn, String(data)));
    ws.on('close', () => hub.close(conn));
  });
  // Tote Verbindungen (Handy im Standby) erkennen
  const ping = setInterval(() => wss.clients.forEach(ws => { if (ws.alive === false) return ws.terminate(); ws.alive = false; ws.ping(); }), 15000);
  wss.on('connection', ws => { ws.alive = true; ws.on('pong', () => { ws.alive = true; }); });

  return {
    app, server, game: main.game, pin: PIN, room: getRoom,
    listen() {
      return new Promise(res => server.listen(port, () => {
        if (!quiet) {
          const u = publicUrl();
          console.log('\n  Showquiz läuft: ' + show.title);
          console.log('  Fernseher:   ' + u + '/tv');
          console.log('  Spielleiter: ' + u + '/gm   PIN ' + PIN);
          console.log('  Handys:      ' + u + '/play');
          console.log('  Weitere Shows gleichzeitig: hinten ?r=CODE anhängen, z. B. ' + u + '/tv?r=stern\n');
        }
        res();
      }));
    },
    close() { clearInterval(ping); rooms.forEach(R => R.store.flush()); sets.flush(); wss.clients.forEach(ws => ws.terminate()); wss.close(); return new Promise(r => server.close(() => r())); }
  };
}

if (require.main === module) {
  const s = createServer();
  s.listen();
  const stop = () => { s.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 1500); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

module.exports = { createServer };
