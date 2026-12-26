/* Gemeinsame Bausteine für alle Seiten: Icons, Verbindung, Uhrabgleich, Theme, DOM-Abgleich, Effekte und Ton. */
(function (W) {
  'use strict';

  /* ---------- Icons (eigene SVGs, eine Strichstärke) ---------- */
  const P = {
    star:'<path class="f" d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9L3.4 9.5l6-.8z"/>',
    tree:'<path class="f" d="M12 2.5l5 6.5h-2.6l4.1 5.5h-3.1L20 20H4l4.6-5.5H5.5l4.1-5.5H7z"/><path d="M12 20v2"/>',
    glass:'<path d="M8 3h8l-.6 6.2A3.4 3.4 0 0 1 12 12.4a3.4 3.4 0 0 1-3.4-3.2z"/><path d="M12 12.4V20M8.5 21h7M8.4 6.5h7.2"/>',
    spark:'<path d="M12 2v5M12 17v5M2 12h5M17 12h5M4.9 4.9l3.5 3.5M15.6 15.6l3.5 3.5M4.9 19.1l3.5-3.5M15.6 8.4l3.5-3.5"/>',
    flake:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9.5 3.8L12 6l2.5-2.2M9.5 20.2L12 18l2.5 2.2M3.7 10.2L6.8 9.4 6 6.3M20.3 13.8l-3.1.8.8 3.1M3.7 13.8l3.1.8-.8 3.1M20.3 10.2l-3.1-.8.8-3.1"/>',
    peak:'<path class="f" d="M2.5 20L9 8l3.5 6 2.5-4L21.5 20z"/>',
    check:'<path d="M4.5 12.5l5 5 10-11"/>',
    cross:'<path d="M6 6l12 12M18 6L6 18"/>',
    up:'<path d="M12 19V5M6 11l6-6 6 6"/>',
    down:'<path d="M12 5v14M6 13l6 6 6-6"/>',
    flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    sound:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    full:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    tf:'<rect x="2.5" y="5" width="8.5" height="14" rx="2"/><rect x="13" y="5" width="8.5" height="14" rx="2"/><path d="M4.6 12.2l1.7 1.7 3-3.4M15.2 10l4 4M19.2 10l-4 4"/>',
    buzz:'<ellipse cx="12" cy="17" rx="8.5" ry="3"/><path d="M3.5 17v-2.5c0-1.7 3.8-3 8.5-3s8.5 1.3 8.5 3V17"/><path d="M12 8V3M7.5 9.5L5.5 6M16.5 9.5L18.5 6"/>',
    stop10:'<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 2.5h4M12 2.5V6M18.5 6.5l1.5-1.5"/>',
    tap:'<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11l3.3.7a2 2 0 0 1 1.6 2.2l-.6 4.8a2 2 0 0 1-2 1.8H10a2 2 0 0 1-1.7-1l-2.6-4.6a1.3 1.3 0 0 1 2.1-1.4L9 15"/><path d="M5.5 5.5a5 5 0 0 1 10 0"/>',
    music:'<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    reveal:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h6v10M9 4v6h12M15 10v10"/><circle cx="15.5" cy="7" r="1.2"/>',
    play:'<path class="f" d="M7 4.5v15l12.5-7.5z"/>',
    live:'<ellipse cx="12" cy="19" rx="6.5" ry="2"/><ellipse cx="12" cy="14.5" rx="5.5" ry="1.8"/><ellipse cx="12" cy="10.2" rx="4.6" ry="1.6"/><ellipse cx="12" cy="6.2" rx="3.6" ry="1.4"/>',
    tv:'<rect x="2.5" y="4.5" width="19" height="13" rx="2"/><path d="M8 21h8M12 17.5V21"/>',
    phone:'<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    gm:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eraser:'<path d="M9 20h11M4.5 14.5l9-9a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L11 20H8.5l-4-3.2a1.7 1.7 0 0 1 0-2.3zM9.5 9.5l6 6"/>',
    reset:'<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/>',
    edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    save:'<path d="M5 3.5h11l3.5 3.5v13.5H5z"/><path d="M8 3.5v5h7v-5M8 20.5v-6h8v6"/>',
    download:'<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M4.5 19.5h15"/>',
    upload:'<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/>',
    quick:'<path class="f" d="M13.5 2.5L5 13.5h5.5l-1.5 8 8.5-11h-5.5z"/>',
    shake:'<circle cx="12" cy="10" r="6.5"/><path d="M8 20.5h8M9.5 16.5l-1 4M14.5 16.5l1 4M9.5 8.5h.01M13 7h.01M14.5 11h.01M11 12h.01"/><path d="M2.5 7.5c-.8 1.6-.8 3.4 0 5M21.5 7.5c.8 1.6.8 3.4 0 5"/>',
    react:'<circle cx="12" cy="12" r="8.5"/><path d="M8.5 9h.01M14.5 8h.01M15.5 13.5h.01M9.5 15h.01M12 11.5h.01"/>',
    mc:'<rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/>',
    estimate:'<path d="M3 17h18M6 17v-3M10 17v-6M14 17v-4M18 17V8"/>',
    trend:'<path d="M3 20h18M4 16l4-5 4 3 3-6"/><path d="M15 8l5-3" stroke-dasharray="2 2.4"/>',
    sort:'<path d="M4 6h10M4 12h7M4 18h4M17 4v16M14 17l3 3 3-3"/>',
    film:'<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 9h19M7 5l-2 4M12 5l-2 4M17 5l-2 4M10 12.5v4l3.5-2z"/>',
    draw:'<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 1.6-2.1-.5-1.3.3-2.4 1.7-2.4H18a3 3 0 0 0 2.5-3C20.5 7 16.7 3.5 12 3.5z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7.5" r="1.2"/><circle cx="15" cy="7.8" r="1.2"/>',
    who:'<path d="M3 7c3-1.5 6-1.5 9 0 3-1.5 6-1.5 9 0v3c0 5-4 8.5-9 9.5C7 18.5 3 15 3 10z"/><path d="M6.5 10.5c1-.8 2.3-.8 3.3 0M14.2 10.5c1-.8 2.3-.8 3.3 0M9 15c1.8 1.2 4.2 1.2 6 0"/>',
    gift:'<rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M2.5 9h19v-3.5h-19zM12 5.5v15"/><path d="M12 5.5C10.5 2.5 7 2.5 7 4.3S10 5.5 12 5.5zM12 5.5c1.5-3 5-3 5-1.2S14 5.5 12 5.5z"/>',
    ornament:'<circle cx="12" cy="14" r="7"/><path d="M10 4.5h4v2.6h-4zM12 2.5v2M5.3 12.5c3.2 1.6 10.2 1.6 13.4 0M6 17.2c3 1.4 9 1.4 12 0"/>',
    act:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    bet:'<path d="M5.5 4h13v3h-13z"/><path d="M7 7v1.6a3 3 0 0 0-1.5 2.6V18a2.5 2.5 0 0 0 2.5 2.5h8a2.5 2.5 0 0 0 2.5-2.5v-6.8A3 3 0 0 0 17 8.6V7"/><circle cx="12" cy="14.5" r="3.2"/><path d="M11 13.6h.01M13.2 14.2h.01M11.8 15.8h.01"/>',
    bluff:'<path d="M4 4.5h16v11H11l-4.5 4v-4H4z"/><path d="M9.8 8.4a2.2 2.2 0 1 1 3.1 2c-.6.3-.9.7-.9 1.3M12 13.4h.01"/>',
    krampus:'<path d="M6.3 9.6C4.6 8.3 4 6.2 4.6 3.5c1.2 2 2.6 3 4.6 3.3M17.7 9.6c1.7-1.3 2.3-3.4 1.7-6.1-1.2 2-2.6 3-4.6 3.3"/><circle cx="12" cy="13.5" r="6.5"/><path d="M8.6 12l2 1M15.4 12l-2 1M9.4 16.8c1.7-1.2 3.5-1.2 5.2 0"/>',
    mitts:'<path d="M8 21h8.5v-3.2l2.6-5.3a1.9 1.9 0 0 0-3.3-1.9l-1.3 2V6.5a3.2 3.2 0 0 0-6.4 0V16z"/><path d="M8 17.6h8.5"/>',
    mirror:'<path d="M12 3v18"/><path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5"/>',
    hop:'<path d="M3.5 17c1.6-5.5 5.4-5.5 7 0M13.5 17c1.6-5.5 5.4-5.5 7 0"/><path d="M2.5 20.5h19"/>'
  };
  const ic = (n, cls = '') => { const p = P[n] || ''; const filled = p.includes('class="f"'); return `<svg class="ic ${filled ? 'fill' : ''} ${cls}" viewBox="0 0 24 24" aria-hidden="true">${p.replace(/ class="f"/g, '')}</svg>`; };

  // Bilder, die nicht laden, merken wir uns und zeigen sie nicht mehr an
  const badImg = new Set();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => { n = Number(n); return Math.abs(n) < 10000 ? String(Math.round(n * 100) / 100).replace('.', ',') : n.toLocaleString('de-DE'); };
  const pts = n => n + ' ' + (n === 1 ? 'Punkt' : 'Punkte');

  /* ---------- Uhr: Server-Zeit, damit Countdowns auf allen Geräten gleich laufen ---------- */
  const samples = [];
  let offset = 0;
  function syncClock(serverNow) { samples.push(serverNow - Date.now()); if (samples.length > 12) samples.shift(); offset = Math.max(...samples); }
  const now = () => Date.now() + offset;

  /* ---------- Raum: mehrere Shows gleichzeitig ----------
     ?r=CODE in der Adresse wählt die Show (gleiche Regel wie server/room.js). Ohne Code bleibt alles wie bisher. */
  const ROOM = (() => { let r = ''; try { r = new URLSearchParams(location.search).get('r') || ''; } catch {} r = r.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24); return r === 'main' ? '' : r; })();
  const withRoom = p => ROOM ? p + (p.includes('?') ? '&' : '?') + 'r=' + ROOM : p;

  /* ---------- Verbindung ---------- */
  // Eigene kleine WebSocket-Verbindung mit automatischem Wiederverbinden. Läuft gleich mit dem Node-Server und auf Cloudflare.
  function connect(auth, handlers) {
    let ws = null, closed = false, tries = 0, seq = 0, banner = null, everOpen = false, lastRev = -1, beat = 0;
    const pending = new Map();
    const showOffline = on => {
      if (on && !banner) { banner = document.createElement('div'); banner.className = 'offline'; banner.setAttribute('role', 'status'); banner.textContent = 'Verbindung weg, verbinde neu …'; document.body.appendChild(banner); }
      if (!on && banner) { banner.remove(); banner = null; }
    };
    function open() {
      const me = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + withRoom('/ws'));
      me.onopen = () => { if (ws !== me) return; tries = 0; everOpen = true; showOffline(false); me.send(JSON.stringify({ e: 'hello', d: auth })); };
      me.onmessage = ev => {
        if (ws !== me) return;
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.ack !== undefined) { const f = pending.get(m.ack); if (f) { pending.delete(m.ack); f(m.d); } return; }
        if (m.e === 'state') { syncClock(m.d.serverNow); lastRev = m.d.rev; }
        if (m.e === 'auth' && m.d && !m.d.ok && m.d.error) closed = true;
        const h = handlers[m.e]; if (h) h(m.d);
      };
      me.onclose = () => {
        if (ws !== me) return;
        for (const f of pending.values()) f({ error: 'Verbindung unterbrochen' });
        pending.clear();
        if (closed) return;
        if (everOpen) showOffline(true);
        setTimeout(open, Math.min(5000, 400 * 2 ** tries++));
      };
    }
    // Eine Verbindung, die nur noch so aussieht, als wäre sie offen (Handy war im Standby, WLAN gewechselt), sofort ersetzen
    function renew() { const old = ws; if (!old || closed) return; ws = null; try { old.close(); } catch {} for (const f of pending.values()) f({ error: 'Verbindung unterbrochen' }); pending.clear(); tries = 0; open(); }
    function emit(e, d, wait = 5000) {
      return new Promise(res => {
        if (!ws || ws.readyState !== 1) return res({ error: 'Keine Verbindung' });
        const id = ++seq; pending.set(id, res);
        ws.send(JSON.stringify({ e, d, id }));
        // Keine Antwort: Verbindung gleich prüfen (beim Herzschlag selbst übernimmt check das)
        setTimeout(() => { if (pending.has(id)) { pending.delete(id); res({ error: 'Keine Antwort vom Server' }); if (e !== 'ping') check(2500); } }, wait);
      });
    }
    /* Herzschlag: Kommt auf ein kurzes Ping keine Antwort, ist die Verbindung tot, auch wenn der Browser sie noch für offen hält.
       Antwortet der Server mit einem neueren Stand als dem, den wir zuletzt bekommen haben, holen wir ihn sofort.
       So zeigt kein Handy mehr den Begriff oder die Frage von vorhin. */
    async function check(wait) {
      if (closed || !ws) return;
      if (ws.readyState > 1) { renew(); return; }
      if (ws.readyState !== 1) return;
      const r = await emit('ping', null, wait);
      if (r && r.error) { if (r.error !== 'Keine Verbindung') renew(); return; }
      if (r && typeof r.rev === 'number' && r.rev !== lastRev) emit('sync');
    }
    beat = setInterval(() => check(3000), 5000);
    // Handy im Standby: beim Zurückkommen sofort prüfen und neu verbinden statt auf den Timer zu warten
    const wake = () => { if (document.visibilityState === 'visible') check(2500); };
    document.addEventListener('visibilitychange', wake);
    addEventListener('pageshow', wake); addEventListener('online', () => check(2500)); addEventListener('focus', wake);
    open();
    return {
      act: (type, arg) => emit('act', { type, arg }),
      emit,
      setAuth(a) { auth = a; },
      close() { closed = true; clearInterval(beat); showOffline(false); if (ws) ws.close(); }
    };
  }

  /* ---------- Theme ---------- */
  let appliedTheme = null;
  function applyTheme(V, opts = {}) {
    const t = V.themes[V.theme]; if (!t) return;
    const lobby = V.phase === 'lobby', key = V.theme + (lobby ? ':l' : '') + (V.mode === 'solo' ? ':s' : '');
    if (appliedTheme === key) return;
    const themeChanged = !appliedTheme || appliedTheme.split(':')[0] !== V.theme;
    appliedTheme = key;
    const st = document.documentElement.style;
    const map = {bg:t.bg, surface:t.surface, surface2:t.surface2, text:t.text, muted:t.muted, accent:t.accent, onAccent:t.onAccent, teamA:t.teamA, teamB:t.teamB, onTeam:t.onTeam, ok:t.ok, bad:t.bad, line:t.line, 'font-display':t.display, 'font-body':t.body, radius:t.radius};
    // Einzelspieler: bunte Spielerfarben brauchen dunkle Schrift
    if (V.mode === 'solo') map.onTeam = '#14110F';
    for (const k in map) st.setProperty('--' + k, map[k]);
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = t.bg;
    const bg = document.getElementById('tvbg'); if (bg) bg.style.backgroundImage = `url('${lobby ? t.img.lobby : t.img.tv}')`;
    const box = document.getElementById('tvbox'); if (box) { box.classList.toggle('lobbymode', lobby); box.classList.toggle('xmas', !!t.garland); }
    document.querySelectorAll('.ph-bg').forEach(e => e.style.backgroundImage = `url('${t.img.phone}')`);
    if (themeChanged && opts.fx) fx.setTheme(t);
  }

  /* ---------- DOM-Abgleich: ändert nur, was sich ändert. So laufen Animationen weiter und Eingabefelder behalten den Fokus. ---------- */
  function morph(a, b) {
    const an = [...a.childNodes], bn = [...b.childNodes];
    bn.forEach((y, i) => { const x = an[i];
      if (!x) { a.appendChild(y.cloneNode(true)); return; }
      if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.nodeType === 1 && x.getAttribute('data-k') !== y.getAttribute('data-k'))) { a.replaceChild(y.cloneNode(true), x); return; }
      if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
      if (x.nodeType !== 1) return;
      [...x.attributes].forEach(at => { if (!y.hasAttribute(at.name)) x.removeAttribute(at.name); });
      [...y.attributes].forEach(at => { if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value); });
      if (x.tagName !== 'INPUT') morph(x, y);
    });
    while (a.childNodes.length > bn.length) a.removeChild(a.lastChild);
  }
  const tpl = document.createElement('template');
  const cache = new WeakMap();
  function setHTML(el, html) {
    if (!el || cache.get(el) === html) return false;
    if (!cache.has(el)) el.innerHTML = html; else { tpl.innerHTML = html; morph(el, tpl.content); }
    cache.set(el, html);
    return true;
  }
  /* Lange Wörter in großen Titeln (z. B. „Weihnachtsfilme“ in der breiten Schrift des Winter-Themes): Schrift so weit
     verkleinern, dass das längste Wort in seinen Kasten passt, statt am Rand abgeschnitten oder mitten im Wort umbrochen zu werden. */
  function fitWords(root, sel, min = .55) {
    if (!root) return;
    root.querySelectorAll(sel).forEach(h => {
      const box = h.parentElement; if (!box) return;
      h.style.removeProperty('font-size'); h.style.overflowWrap = 'normal';
      const fs0 = parseFloat(getComputedStyle(h).fontSize); let fs = fs0;
      const over = () => h.scrollWidth > h.clientWidth + 1 || h.offsetWidth > box.clientWidth + 1;
      for (let k = 0; k < 16 && fs > fs0 * min && over(); k++) { fs *= .94; h.style.fontSize = fs.toFixed(1) + 'px'; }
      h.style.removeProperty('overflow-wrap');
    });
  }
  /* Fernseher: Passt der Inhalt nicht zwischen Kopfzeile und Punktestand (viele Spieler, lange Fragen),
     wird die Mitte als Ganzes verkleinert (--fit, CSS zoom), statt unten abgeschnitten zu werden.
     Innerhalb eines Bildschirms (gleiches data-k) wird nur verkleinert, nie wieder vergrößert, damit nichts springt. */
  function fitTV(region, force) {
    const m = region && region.querySelector(':scope > .tv-main'); if (!m) return;
    if (!region.__fitRO && 'ResizeObserver' in window) {
      let w = 0; region.__fitRO = new ResizeObserver(() => { if (region.clientWidth !== w) { w = region.clientWidth; fitTV(region, true); } });
      region.__fitRO.observe(region);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitTV(region, true));
      // Nach einem Theme-Wechsel kommt die neue Schrift später: dann noch einmal messen
      if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => fitTV(region, true));
    }
    fitWords(m, '.h-xl');
    const key = m.getAttribute('data-k');
    let z = !force && region.__fitKey === key ? region.__fit : 1;
    if (z === 1) region.style.removeProperty('--fit');
    // benötigte Höhe in den Einheiten der Mitte: Summe der Kinder plus Abstände (ohne Einblend-Verschiebung)
    const need = () => { const cs = getComputedStyle(m), gap = parseFloat(cs.rowGap) || 0; let h = 0, n = 0;
      for (const c of m.children) { if (!c.getClientRects().length) continue; const s = getComputedStyle(c); h += c.offsetHeight + (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0); n++; }
      return h + gap * Math.max(0, n - 1) + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0); };
    const set = v => { z = v; if (v >= 1) region.style.removeProperty('--fit'); else region.style.setProperty('--fit', v); };
    const fits = () => { const avail = m.clientHeight; return !avail || need() <= avail + 1; };
    if (!fits()) {
      // Schätzung aus dem Verhältnis, dann per Halbierung so groß wie möglich (Text bricht beim Verkleinern anders um)
      let hi = z, lo = Math.max(0.6, Math.floor(z * m.clientHeight / need() * 100) / 100);
      set(lo);
      if (!fits()) lo = 0.6, set(0.6);
      for (let k = 0; k < 4 && hi - lo > 0.015; k++) { const mid = Math.round((lo + hi) * 50) / 100; set(mid); if (fits()) lo = mid; else hi = mid; }
      set(lo);
    }
    region.__fitKey = key; region.__fit = z;
  }

  /* ---------- Effekte: Glut, Funken, Schnee ---------- */
  const fx = (() => {
    let cv = null, ctx = null, w = 0, h = 0, parts = [], conf = [], kind = ['snow'], colors = ['#fff'], emo = ['😂'], ro = null;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const counts = {snow:60, embers:34, sparkle:40, emoji:16};
    function attach(c){ cv = c; ctx = c ? c.getContext('2d') : null; if (ro) ro.disconnect(); if (c && 'ResizeObserver' in window) { ro = new ResizeObserver(resize); ro.observe(c); } resize(); }
    function resize(){ if (!cv) return; const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); w = r.width; h = r.height; cv.width = Math.max(1, w * d); cv.height = Math.max(1, h * d); ctx.setTransform(d, 0, 0, d, 0, 0); }
    function setTheme(t){ kind = [].concat(t.fx); colors = t.fxColors; emo = t.fxEmoji && t.fxEmoji.length ? t.fxEmoji : emo; parts = []; }
    const pick = () => colors[Math.random() * colors.length | 0];
    function spawn(init, kd){ kd = kd || kind[parts.length % kind.length]; return {kd, x:Math.random() * w, y:init ? Math.random() * h : (kd === 'embers' || kd === 'emoji' ? h + 24 : -10), r:.8 + Math.random() * 2.4, c:pick(), e:emo[Math.random() * emo.length | 0], ph:Math.random() * 6.28, v:.3 + Math.random() * .8}; }
    function celebrate(cols){ if (reduce) return; for (let k = 0; k < 170; k++) conf.push({x:Math.random() * w, y:-20 - Math.random() * h * .7, vx:(Math.random() - .5) * 1.4, vy:1.4 + Math.random() * 2.4, rot:Math.random() * 6, vr:(Math.random() - .5) * .3, c:cols[k % cols.length], s:5 + Math.random() * 6}); }
    function frame(t){
      requestAnimationFrame(frame);
      if (!ctx || !w) return;
      ctx.clearRect(0, 0, w, h);
      const k = h / 400, want = reduce ? 0 : kind.reduce((a, x) => a + (counts[x] || 0), 0) / (kind.length > 1 ? 1.4 : 1);
      while (parts.length < want) parts.push(spawn(true));
      if (parts.length > want) parts.length = Math.floor(want);
      parts.forEach((p, i) => {
        if (p.kd === 'snow') { p.y += p.v * k; p.x += Math.sin(t / 1400 + p.ph) * .35; if (p.y > h + 6) parts[i] = spawn(false, 'snow'); ctx.globalAlpha = .7; }
        else if (p.kd === 'embers') { p.y -= p.v * .7 * k; p.x += Math.sin(t / 900 + p.ph) * .3; if (p.y < -6) parts[i] = spawn(false, 'embers'); ctx.globalAlpha = Math.max(0, Math.min(1, p.y / h)) * .8; }
        // Meme-Theme: Emojis steigen langsam auf und wackeln
        else if (p.kd === 'emoji') { p.y -= p.v * .45 * k; p.x += Math.sin(t / 1100 + p.ph) * .25; if (p.y < -30) parts[i] = spawn(false, 'emoji'); ctx.globalAlpha = Math.max(0, Math.min(1, p.y / h * 1.4)) * .55;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(t / 700 + p.ph) * .25); ctx.font = `${Math.round((14 + p.r * 7) * Math.max(1, k * .6))}px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`; ctx.textAlign = 'center'; ctx.fillText(p.e, 0, 0); ctx.restore(); return; }
        else { ctx.globalAlpha = (.5 + .5 * Math.sin(t / 520 + p.ph * 3)) * .85; }
        ctx.fillStyle = p.kd === 'snow' && kind.length > 1 ? '#F6EBDD' : p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.kd === 'snow' ? p.r : p.r * .7, 0, 6.28); ctx.fill();
      });
      ctx.globalAlpha = 1;
      conf = conf.filter(c => c.y < h + 20);
      conf.forEach(c => { c.x += c.vx; c.y += c.vy * k; c.rot += c.vr; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.fillStyle = c.c; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); ctx.restore(); });
    }
    requestAnimationFrame(frame);
    return {attach, setTheme, celebrate};
  })();

  /* ---------- Ton (Browser erlauben ihn erst nach einem Klick) ---------- */
  let AC = null;
  const sound = { on: false };
  function unlockAudio() { try { AC = AC || new (W.AudioContext || W.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); sound.on = true; } catch (e) {} }
  function tone(f, d = .15, type = 'sine', delay = 0) {
    if (!sound.on || !AC) return;
    try { const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + delay;
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.18, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + d); o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + d + .05); } catch (e) {}
  }
  const SFX = { buzz:() => tone(196, .4, 'square'), reveal:() => { tone(784, .18); tone(1046, .3, 'sine', .12); }, clink:() => [0, .14, .55].forEach(d => { tone(2093, .5, 'sine', d); tone(3136, .35, 'triangle', d + .02); }), win:() => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, .35, 'triangle', i * .13)), start:() => [392, 523].forEach((f, i) => tone(f, .2, 'triangle', i * .1)), tick:() => tone(880, .05, 'sine'),
    steal:() => [659, 784, 988, 1318].forEach((f, i) => tone(f, .28, 'triangle', i * .09)), krampus:() => { tone(110, .5, 'sawtooth'); tone(104, .6, 'square', .18); } };
  function freq(n){ const m = n.match(/^([A-G])(#?)(\d)$/); const idx = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]] + (m[2] ? 1 : 0); return 440 * Math.pow(2, (12 * (Number(m[3]) + 1) + idx - 69) / 12); }
  function playMelody(M) {
    if (!M || !M.n) return; let t = 0;
    M.n.split(' ').forEach(tok => { const [n, b] = tok.split(':'); const d = Number(b) * M.beat, f = freq(n);
      tone(f, Math.max(.5, d * 1.6), 'triangle', t); tone(f * 2, .35, 'sine', t); t += d; });
  }

  function tileOrder(seed){ let s = seed * 7919 + 13; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280; const a = Array.from({length:40}, (_, k) => k);
    for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }
  /* Bilderrätsel „Pixel“: Spaltenzahl des Mosaiks je Fortschritt (0..1). Erst grobe Quadrate, zum Schluss fast scharf. */
  const PX_STEPS = [6, 8, 11, 15, 20, 27, 36, 48, 64, 90, 130];
  function pixelCols(pr) { return PX_STEPS[Math.min(PX_STEPS.length - 1, Math.floor(Math.max(0, pr) * PX_STEPS.length))]; }
  const pxImgs = new Map();
  function pixelate(root) {
    if (!root) return;
    root.querySelectorAll('canvas.px').forEach(cv => {
      const src = cv.dataset.src, cols = +cv.dataset.cols, w = cv.clientWidth, h = cv.clientHeight;
      if (!src || !cols || !w || !h) return;
      // Die Live-Ansicht gleicht Attribute ab und nimmt dabei width/height weg (das leert die Leinwand): dann neu malen
      const d = Math.min(2, window.devicePixelRatio || 1), W2 = Math.round(w * d), H2 = Math.round(h * d);
      const key = `${src}|${cols}|${W2}x${H2}`; if (cv._px === key && cv.width === W2 && cv.height === H2) return;
      let im = pxImgs.get(src);
      if (!im) { im = new Image(); im.src = src; pxImgs.set(src, im); }
      if (!im.complete || !im.naturalWidth) { im.addEventListener('load', () => pixelate(root), { once: true }); return; }
      cv._px = key;
      const rows = Math.max(1, Math.round(cols * h / w)), sm = document.createElement('canvas'); sm.width = cols; sm.height = rows;
      // wie object-fit:cover zuschneiden
      const s = Math.max(cols / im.naturalWidth, rows / im.naturalHeight), sw = cols / s, sh = rows / s;
      const sx = sm.getContext('2d'); sx.imageSmoothingQuality = 'high';
      sx.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, 0, 0, cols, rows);
      cv.width = W2; cv.height = H2;
      const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(sm, 0, 0, cv.width, cv.height);
      // feine Fugen zwischen den Quadraten, damit es nach Mosaik aussieht
      if (cols <= 48) { x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = Math.max(1, d); x.beginPath();
        for (let k = 1; k < cols; k++) { const xx = Math.round(k * cv.width / cols) + .5; x.moveTo(xx, 0); x.lineTo(xx, cv.height); }
        for (let k = 1; k < rows; k++) { const yy = Math.round(k * cv.height / rows) + .5; x.moveTo(0, yy); x.lineTo(cv.width, yy); }
        x.stroke(); }
    });
  }
  const GARLAND = (() => { const cols = ['#E8B04B','#C8372D','#7BC77A','#F6EBDD','#4FB3FF']; let b = '';
    for (let k = 0; k <= 18; k++) { const x = 20 + k * 53.3, y = 18 + Math.sin(k / 18 * Math.PI * 3) * 9 + 10; const c = cols[k % cols.length];
      b += `<line x1="${x}" y1="${y - 7}" x2="${x}" y2="${y - 2}" stroke="#2a2a2a" stroke-width="3"/><ellipse class="bulb" cx="${x}" cy="${y + 6}" rx="6" ry="9" fill="${c}" style="color:${c}"/>`; }
    return `<svg class="garland" viewBox="0 0 1000 52" preserveAspectRatio="none" aria-hidden="true"><path d="M0 18 ${Array.from({length:41}, (_, k) => `L${k * 25} ${(18 + Math.sin(k / 40 * Math.PI * 3) * 9 + 4).toFixed(1)}`).join(' ')}" fill="none" stroke="#2a2420" stroke-width="2.5"/>${b}</svg>`; })();
  const tvBox = () => `<div class="tv" id="tvbox"><div class="tv-bg" id="tvbg"></div><canvas class="fx" id="fx" aria-hidden="true"></canvas>${GARLAND}<div class="tv-content" id="r-tv"></div></div>`;

  /* Ereignisse, die einen Ton oder Effekt auslösen, aus zwei Zuständen ableiten */
  let seen = null;
  const calls = V => ((V.hunt && V.hunt.claims) || []).length, cer = V => V.ceremony ? V.ceremony.k : -1;
  function cues(V) {
    const out = [];
    if (seen) {
      if (V.buzz && V.buzz !== seen.buzz) out.push('buzz');
      if (V.phase !== seen.phase) out.push(V.phase);
      if (V.awards && !seen.awards) out.push('awards');
      if (V.toast && !seen.toast) out.push('toast');
      if (calls(V) > seen.calls) out.push('claim');
      if (V.ceremony && cer(V) !== seen.cer) out.push('ceremony');
    }
    seen = { phase: V.phase, buzz: V.buzz, awards: !!V.awards, toast: !!V.toast, calls: calls(V), cer: cer(V) };
    return out;
  }

  // Zahl so, wie man sie auf Deutsch tippt: „1.984“ ist eintausendneunhundertvierundachtzig (wie numDe im Server)
  const numDe = v => { const s = String(v ?? '').replace(/[\s\u00a0\u202f]/g, ''); return parseFloat((/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, '') : s).replace(',', '.')); };
  W.SQ = { numDe, ROOM, withRoom, resetTheme: () => { appliedTheme = null; }, P, ic, esc, badImg, fmt, pts, now, connect, applyTheme, setHTML, fitTV, fitWords, morph, fx, sound, unlockAudio, tone, SFX, playMelody, tileOrder, pixelCols, pixelate, GARLAND, tvBox, cues };
})(window);
