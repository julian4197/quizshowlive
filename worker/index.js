// Cloudflare-Variante: statische Seiten kommen aus public/, die Live-Verbindungen laufen über ein Durable Object.
// Das Durable Object hält den Spielstand wie der Node-Server, mit derselben Spiellogik (server/game.js) und demselben Protokoll (server/hub.js).
import { DurableObject } from 'cloudflare:workers';
import QRCode from 'qrcode';
import gameModule from '../server/game.js';
import hubModule from '../server/hub.js';
import roomModule from '../server/room.js';
import themes from '../content/themes.json';
import weihnachten from '../content/shows/weihnachten.json';

const { Game } = gameModule;
const { createHub } = hubModule;
const { MAIN, roomCode, roomPath } = roomModule;
const SHOWS = { weihnachten };
// Eigene Fragen-Sets gelten in jeder Show: Sie liegen in einem eigenen Durable Object (Name '#sets', kein Show-Code kann so heißen),
// je Set ein Eintrag. Jeder Raum hält eine Kopie der Liste und holt sie neu, wenn sich ein Gerät verbindet.
const SETS_DO = '#sets';
const setsStub = env => env.ROOM.get(env.ROOM.idFromName(SETS_DO));

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.origin = '';
    this.room = MAIN;
    this.saveTimer = null;
    ctx.blockConcurrencyWhile(async () => {
      const showId = env.SHOW && SHOWS[env.SHOW] ? env.SHOW : 'weihnachten';
      const saved = await ctx.storage.get('state');
      this.setList = [];
      this.setsAt = 0;
      const lib = (method, body) => setsStub(env).fetch('https://sets/_sets', { method, body: JSON.stringify(body) }).catch(e => console.error('Fragen-Set nicht gespeichert:', e.message));
      const sets = {
        list: () => this.setList,
        put: x => { const k = this.setList.findIndex(y => y.id === x.id); if (k >= 0) this.setList[k] = x; else this.setList.push(x); lib('PUT', x); },
        del: id => { this.setList = this.setList.filter(y => y.id !== id); lib('DELETE', { id }); }
      };
      this.game = new Game({ show: SHOWS[showId], themes, sets, state: saved && saved.showId === showId ? saved.state : null });
      this.game.S.players.forEach(p => { p.online = false; });
      this.hub = createHub({
        game: this.game,
        pin: env.GM_PIN || '',
        joinUrl: () => roomPath(this.origin + '/play', this.room),
        save: state => {
          if (this.saveTimer) return;
          this.saveTimer = setTimeout(() => { this.saveTimer = null; ctx.storage.put('state', { showId, state: JSON.parse(JSON.stringify(state)) }); }, 300);
        }
      });
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    this.origin = url.origin;
    // Jeder Raum-Code ist ein eigenes Durable Object, der Worker sagt ihm, wie es heißt
    this.room = roomCode(request.headers.get('X-Room'));
    // Eigene Bilder aus dem Spielleiter: im Speicher des Durable Objects, je Bild ein Eintrag
    if (url.pathname === '/upload' && request.method === 'POST') {
      if (!this.env.GM_PIN || request.headers.get('X-Pin') !== String(this.env.GM_PIN)) return Response.json({ error: 'Falsche PIN' }, { status: 403 });
      const b = new Uint8Array(await request.arrayBuffer());
      if (b.length < 100 || b.length > 1900000 || b[0] !== 0xFF || b[1] !== 0xD8) return Response.json({ error: 'Bitte ein Bild wählen (höchstens 1,9 MB)' }, { status: 400 });
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
      await this.ctx.storage.put('img:' + h, b);
      return Response.json({ url: this.room === MAIN ? `/u/${h}.jpg` : `/u/${this.room}/${h}.jpg` });
    }
    const m = url.pathname.match(/^\/u\/(?:[a-z0-9-]{1,24}\/)?([a-f0-9]{16,64})\.jpg$/);
    if (m) {
      const b = await this.ctx.storage.get('img:' + m[1]);
      return b ? new Response(b, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=2592000, immutable' } }) : new Response('Bild nicht gefunden', { status: 404 });
    }
    // Die Ablage der eigenen Fragen-Sets (nur im Durable Object '#sets', nur von anderen Räumen aus erreichbar)
    if (url.pathname === '/_sets') {
      if (request.method === 'GET') return Response.json([...(await this.ctx.storage.list({ prefix: 'set:' })).values()]);
      const x = await request.json().catch(() => null);
      if (!x || typeof x.id !== 'string' || !/^[a-f0-9]{8}$/.test(x.id)) return Response.json({ error: 'Ungültig' }, { status: 400 });
      if (request.method === 'PUT' && x.name && Array.isArray(x.games)) await this.ctx.storage.put('set:' + x.id, x);
      else if (request.method === 'DELETE') await this.ctx.storage.delete('set:' + x.id);
      else return Response.json({ error: 'Ungültig' }, { status: 400 });
      return Response.json({ ok: true });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Erwartet WebSocket', { status: 426 });
    // Eigene Fragen-Sets aus der gemeinsamen Ablage holen (höchstens alle paar Sekunden), damit ein Set aus einer anderen Show hier auftaucht
    if (Date.now() - this.setsAt > 3000) {
      try { const r = await setsStub(this.env).fetch('https://sets/_sets'); if (r.ok) { this.setList = await r.json(); this.setsAt = Date.now(); } }
      catch (e) { console.error('Fragen-Sets nicht geladen:', e.message); }
    }
    if (!this.env.GM_PIN) console.warn('GM_PIN ist nicht gesetzt: npx wrangler secret put GM_PIN');
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const conn = { send: t => { try { server.send(t); } catch {} }, close: () => { try { server.close(1000, 'bye'); } catch {} } };
    this.hub.open(conn);
    server.addEventListener('message', ev => this.hub.message(conn, typeof ev.data === 'string' ? ev.data : ''));
    const done = () => this.hub.close(conn);
    server.addEventListener('close', done);
    server.addEventListener('error', done);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Raum-Code aus ?r=CODE (Bilder: /u/CODE/bild.jpg); ohne Code der Hauptraum wie bisher
    const up = url.pathname.match(/^\/u\/([a-z0-9-]{1,24})\/[a-f0-9]{16,64}\.jpg$/);
    const code = roomCode(up ? up[1] : url.searchParams.get('r'));
    const room = () => {
      const h = new Headers(request.headers); h.set('X-Room', code);
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request(request, { headers: h }));
    };
    if (url.pathname === '/ws' || url.pathname === '/upload' || url.pathname.startsWith('/u/')) return room();
    const join = roomPath(url.origin + '/play', code);
    if (url.pathname === '/info.json') {
      const showId = env.SHOW && SHOWS[env.SHOW] ? env.SHOW : 'weihnachten';
      return Response.json({ room: code, joinUrl: join, title: SHOWS[showId].title });
    }
    if (url.pathname === '/qr.svg') {
      const svg = await QRCode.toString(join, { type: 'svg', margin: 1, color: { dark: '#111111', light: '#ffffff' } });
      return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
    }
    return env.ASSETS.fetch(request);
  }
};
