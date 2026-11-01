// Cloudflare-Variante: statische Seiten kommen aus public/, die Live-Verbindungen laufen über ein Durable Object.
// Das Durable Object hält den Spielstand wie der Node-Server, mit derselben Spiellogik (server/game.js) und demselben Protokoll (server/hub.js).
import { DurableObject } from 'cloudflare:workers';
import QRCode from 'qrcode';
import gameModule from '../server/game.js';
import hubModule from '../server/hub.js';
import themes from '../content/themes.json';
import weihnachten from '../content/shows/weihnachten.json';

const { Game } = gameModule;
const { createHub } = hubModule;
const SHOWS = { weihnachten };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.origin = '';
    this.saveTimer = null;
    ctx.blockConcurrencyWhile(async () => {
      const showId = env.SHOW && SHOWS[env.SHOW] ? env.SHOW : 'weihnachten';
      const saved = await ctx.storage.get('state');
      this.game = new Game({ show: SHOWS[showId], themes, state: saved && saved.showId === showId ? saved.state : null });
      this.game.S.players.forEach(p => { p.online = false; });
      this.hub = createHub({
        game: this.game,
        pin: env.GM_PIN || '',
        joinUrl: () => this.origin + '/play',
        save: state => {
          if (this.saveTimer) return;
          this.saveTimer = setTimeout(() => { this.saveTimer = null; ctx.storage.put('state', { showId, state: JSON.parse(JSON.stringify(state)) }); }, 300);
        }
      });
    });
  }

  async fetch(request) {
    this.origin = new URL(request.url).origin;
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Erwartet WebSocket', { status: 426 });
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
    const room = () => env.ROOM.get(env.ROOM.idFromName('main'));
    if (url.pathname === '/ws') return room().fetch(request);
    if (url.pathname === '/info.json') {
      const showId = env.SHOW && SHOWS[env.SHOW] ? env.SHOW : 'weihnachten';
      return Response.json({ joinUrl: url.origin + '/play', title: SHOWS[showId].title });
    }
    if (url.pathname === '/qr.svg') {
      const svg = await QRCode.toString(url.origin + '/play', { type: 'svg', margin: 1, color: { dark: '#111111', light: '#ffffff' } });
      return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
    }
    return env.ASSETS.fetch(request);
  }
};
