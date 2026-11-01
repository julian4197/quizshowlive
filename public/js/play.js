/* Handy: beitreten, antworten, buzzern, tippen. Der Server entscheidet, was zählt. */
(function () {
  'use strict';
  const { connect, applyTheme, setHTML, now } = SQ;
  const app = document.getElementById('app');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  let V = null;
  const L = { name: store.get('sq-name') || '', team: null, sort: [], sortKey: '', taps: 0, tapKey: '', sentTaps: 0, error: '' };
  let token = store.get('sq-token');

  function itemKey() { return V ? `${V.g}-${V.i}-${V.playStart}` : ''; }
  function render() {
    if (!V) return;
    applyTheme(V);
    const k = itemKey();
    const it = (V.games[V.g].items || [])[V.i] || {};
    if (L.sortKey !== k) { L.sortKey = k; L.sort = (it.start || []).slice(); }
    if (L.tapKey !== k) { L.tapKey = k; L.taps = 0; L.sentTaps = 0; }
    setHTML(app, SQV.phoneHTML(V, L));
  }

  const { socket, act } = connect({ role: 'player', token }, {
    state(v) { const prev = V; V = v; if (prev && prev.phase !== v.phase) L.error = ''; render(); },
    auth(a) { if (!a.ok && a.needJoin && token) { token = null; store.del('sq-token'); } },
    kicked() { token = null; store.del('sq-token'); V = V && { ...V, me: null }; L.error = 'Der Spielleiter hat dich entfernt. Du kannst neu beitreten.'; render(); }
  });
  // Nach einem Verbindungsabbruch mit dem gespeicherten Schlüssel zurückkommen
  socket.on('connect', () => { socket.auth = { role: 'player', token }; });
  socket.io.on('reconnect_attempt', () => { socket.auth = { role: 'player', token }; });

  async function send(type, arg) {
    const r = await act(type, arg);
    if (r && r.error) { L.error = r.error; render(); }
    return r;
  }
  function haptic(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch {} }
  let wake = null;
  async function keepAwake() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

  const A = {
    pickTeam(arg) { L.team = L.team === Number(arg) ? null : Number(arg); render(); },
    join() {
      const el = document.getElementById('name'); const name = (el ? el.value : L.name).trim();
      if (!name) { L.error = 'Bitte gib deinen Namen ein.'; render(); return; }
      L.name = name; store.set('sq-name', name); L.error = '';
      socket.emit('join', { name, team: L.team, token }, r => {
        if (!r || r.error) { L.error = (r && r.error) || 'Beitritt hat nicht geklappt'; render(); return; }
        token = r.token; store.set('sq-token', token); socket.auth = { role: 'player', token };
      });
      keepAwake();
    },
    mc(arg) { haptic(20); send('mc', Number(arg)); },
    tf(arg) { haptic(20); send('tf', arg === '1'); },
    est() { const el = document.getElementById('est'); const v = el && parseFloat(el.value.replace(',', '.')); if (isNaN(v)) { L.error = 'Bitte eine Zahl eingeben.'; render(); return; } L.error = ''; send('est', v); },
    stop() { haptic(40); send('stop', Math.round(now() - V.playStart)); },
    move(arg) { const [k, d] = arg.split(':').map(Number); const o = L.sort; const j = k + d; if (j < 0 || j >= o.length) return; [o[k], o[j]] = [o[j], o[k]]; render(); },
    sortSend() { send('sort', L.sort.slice()); },
    buzz() { haptic(80); send('buzz'); },
    tap() { if (now() - V.playStart > V.consts.TAP_MS) return; L.taps++; haptic(8); render(); }
  };
  // Tipp-Zähler gebündelt senden, damit das WLAN nicht überläuft
  setInterval(() => { if (V && V.phase === 'play' && L.taps > L.sentTaps) { L.sentTaps = L.taps; act('tap', L.taps); } }, 150);

  // pointerdown statt click: schneller auf dem Handy, wichtig für Buzzer und Tippen
  const fast = new Set(['buzz', 'tap', 'stop']);
  app.addEventListener('pointerdown', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled || !fast.has(b.dataset.act)) return; e.preventDefault(); A[b.dataset.act](b.dataset.arg); });
  app.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled || fast.has(b.dataset.act)) return; const f = A[b.dataset.act]; if (f) f(b.dataset.arg); });
  app.addEventListener('input', e => { if (e.target.id === 'name') L.name = e.target.value; });
  app.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'name') A.join(); if (e.target.id === 'est') A.est(); });
  setInterval(() => { if (V && V.phase === 'play') render(); }, 200);
})();
