/* Spielleiter: PIN-Anmeldung, Steuerung der Show und eine Vorschau des Fernsehers. */
(function () {
  'use strict';
  const { esc, connect, applyTheme, setHTML, fx, tvBox } = SQ;
  const app = document.getElementById('app');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  const L = { error: '', joinUrl: '' };
  let V = null, conn = null, rGm = null, rTv = null, errTimer = null;

  function login(msg) {
    app.innerHTML = `<form class="login" id="login"><h1>Spielleiter</h1><p class="muted" style="margin:0">Die PIN steht im Fenster, in dem der Server läuft.</p>
      <label for="pin" class="small">PIN</label><input id="pin" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required autofocus>
      <p class="err" role="alert">${esc(msg || '')}</p><button class="btn primary" type="submit">Anmelden</button></form>`;
    document.getElementById('login').addEventListener('submit', e => { e.preventDefault(); const p = document.getElementById('pin').value.trim(); if (p) start(p); });
  }
  function layout() {
    app.innerHTML = `<header class="top"><div class="brand">Showquiz</div><span class="spacer"></span><a href="/tv" target="_blank" rel="noopener">Fernseher öffnen</a><a href="/play" target="_blank" rel="noopener">Test-Handy öffnen</a><button class="btn sm ghost" id="logout">Abmelden</button></header>
      <div class="v-gm"><div><h2 class="pane-h">Spielleiter</h2><div class="gm" id="r-gm"></div></div><div class="sticky"><h2 class="pane-h">Vorschau Fernseher</h2>${tvBox()}</div></div>`;
    rGm = document.getElementById('r-gm'); rTv = document.getElementById('r-tv'); SQ.resetTheme();
    fx.attach(document.getElementById('fx'));
    document.getElementById('logout').addEventListener('click', () => { store.del('sq-pin'); conn && conn.close(); conn = null; V = null; rGm = null; login(); });
  }
  function render() {
    if (!V || !rGm) return;
    applyTheme(V, { fx: true });
    setHTML(rGm, SQV.gmHTML(V, L));
    setHTML(rTv, SQV.tvHTML(V, { joinHost: L.joinUrl.replace(/^https?:\/\//, '') }));
  }
  function showError(msg) { L.error = msg || ''; render(); clearTimeout(errTimer); if (msg) errTimer = setTimeout(() => { L.error = ''; render(); }, 4000); }

  function start(pin) {
    conn = connect({ role: 'gm', pin }, {
      auth(a) {
        if (!a.ok) { store.del('sq-pin'); conn.close(); conn = null; rGm = null; login(a.error); return; }
        store.set('sq-pin', pin); L.joinUrl = a.joinUrl || '';
        if (!rGm || !document.body.contains(rGm)) layout();
      },
      state(v) { V = v; render(); }
    });
  }

  const ARGS = {
    fix: a => { const [t, d] = a.split(':').map(Number); return { t, d }; },
    award: a => a === '' ? null : Number(a),
    judge: a => a === '1',
    jump: a => Number(a),
    reset: a => ({ keepPlayers: a === 'keep' })
  };
  app.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled || !conn) return;
    const type = b.dataset.act; let arg = b.dataset.arg;
    if (type === 'reset' && !confirm(arg === 'keep' ? 'Show zurücksetzen? Punkte und Fortschritt gehen verloren, die Spieler bleiben.' : 'Neue Show? Alle Spieler müssen neu beitreten.')) return;
    if (type === 'kick' && !confirm('Diesen Spieler entfernen?')) return;
    if (type === 'liveEval') arg = [0, 1].map(t => (document.getElementById('live-' + t) || {}).value || '');
    else if (ARGS[type]) arg = ARGS[type](arg ?? '');
    const r = await conn.act(type, arg);
    if (r && r.error) showError(r.error);
  });
  setInterval(() => { if (V && V.phase === 'play') render(); }, 100);

  const saved = store.get('sq-pin');
  if (saved) { layout(); start(saved); } else login();
})();
