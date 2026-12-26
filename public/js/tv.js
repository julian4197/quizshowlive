/* Fernseher: zeigt nur an, spielt Ton und Melodien. */
(function () {
  'use strict';
  const { ic, connect, applyTheme, setHTML, fx, sound, unlockAudio, SFX, playMelody, tvBox, cues } = SQ;
  const stage = document.getElementById('stage');
  stage.innerHTML = tvBox();
  fx.attach(document.getElementById('fx'));
  const region = document.getElementById('r-tv');
  let V = null, joinHost = '';

  fetch(SQ.withRoom('/info.json')).then(r => r.json()).then(d => { joinHost = d.joinUrl.replace(/^https?:\/\//, ''); render(); }).catch(() => {});

  function render() {
    if (!V) return;
    applyTheme(V, { fx: true });
    if (setHTML(region, SQV.tvHTML(V, { joinHost }))) SQ.fitTV(region);
    SQ.pixelate(region);
    // Show-Effekte (showfx.js) erfahren so von jedem neuen Bild
    SQ.lastTV = V; document.dispatchEvent(new CustomEvent('sq:tv', { detail: V }));
  }
  /* ---------- YouTube: Songs und Filmausschnitte ----------
     Der Player liegt außerhalb der Live-Ansicht im Fernseher-Rahmen, damit Updates ihn nicht neu aufbauen.
     Nur Ton: unsichtbar hinter der Anzeige. Mit Bild: groß über der Frage, danach verschwindet er wieder. */
  const box = document.getElementById('tvbox');
  const yt = { el: null, player: null, ready: null, key: '', stopT: 0 };
  function ytApi() {
    if (yt.ready) return yt.ready;
    yt.ready = new Promise((res, rej) => {
      if (window.YT && YT.Player) return res();
      window.onYouTubeIframeAPIReady = res;
      const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { yt.ready = null; rej(new Error('YouTube nicht erreichbar')); };
      document.head.appendChild(s);
    });
    return yt.ready;
  }
  // „Ton aus“ gilt auch für YouTube
  function ytSound(p) { try { sound.on ? p.unMute() : p.mute(); } catch {} }
  function stopMedia() { clearTimeout(yt.stopT); yt.key = ''; if (yt.el) yt.el.className = 'ytwrap'; try { yt.player && yt.player.pauseVideo(); } catch {} }
  const ERR = { 2: 'Ungültige Video-ID', 5: 'Video lässt sich hier nicht abspielen', 100: 'Video gibt es nicht mehr oder es ist privat', 101: 'Der Rechteinhaber erlaubt kein Einbetten', 150: 'Der Rechteinhaber erlaubt kein Einbetten' };
  const MUTED = 'Der Ton am Fernseher ist aus. Dort die Maus bewegen und unten rechts auf „Ton“ klicken.';
  async function playMedia(m) {
    if (!sound.on) conn.emit('tvError', { text: MUTED });
    try { await ytApi(); } catch (e) { conn.emit('tvError', { text: 'YouTube ist am Fernseher nicht erreichbar. Läuft der Fernseher-Browser mit Internet?' }); return; }
    if (!yt.el) { yt.el = document.createElement('div'); yt.el.className = 'ytwrap'; yt.el.innerHTML = '<div class="ytbox"><div id="ytp"></div></div>'; box.appendChild(yt.el); }
    clearTimeout(yt.stopT); yt.key = m.key;
    yt.el.className = 'ytwrap on ' + (m.video ? 'video' : 'audio');
    const opts = { videoId: m.yt, startSeconds: m.start || 0, endSeconds: m.end || undefined };
    if (!yt.player) {
      await new Promise(res => { yt.player = new YT.Player('ytp', { width: '100%', height: '100%', videoId: m.yt,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, start: m.start || 0, end: m.end || undefined },
        events: { onReady: e => { try { ytSound(e.target); e.target.setVolume(100); e.target.loadVideoById(opts); } catch {} res(); },
          onStateChange: e => { const P = YT.PlayerState;
            // Vorhang erst weg, wenn das Bild läuft; bei Pause, Ende oder neuem Video sofort wieder davor (da zeigt YouTube Titel und Vorschläge).
            // Kurzes Nachladen mitten im Clip lässt den Vorhang, wie er ist.
            if (yt.el && e.data !== P.BUFFERING) yt.el.classList.toggle('playing', e.data === P.PLAYING && !!yt.key);
            if (e.data === P.ENDED) stopMedia(); },
          onError: e => { stopMedia(); conn.emit('tvError', { text: 'YouTube: ' + (ERR[e.data] || 'Fehler ' + e.data) + '. Bitte im Editor einen anderen Link eintragen.' }); } } }); });
    } else { try { ytSound(yt.player); yt.player.loadVideoById(opts); } catch {} }
    const ms = ((m.end || (m.start || 0) + 20) - (m.start || 0)) * 1000 + 2500;
    yt.stopT = setTimeout(stopMedia, ms);
  }

  /* ---------- Liedermix: fertige Audiodatei direkt im Fernseher-Browser ---------- */
  const au = { el: null, key: '', limit: 0 };
  function stopAudio() { au.key = ''; au.limit = 0; if (au.el) { au.el.pause(); au.el.removeAttribute('src'); au.el.load(); } }
  function playAudio(m) {
    if (!au.el) { au.el = new Audio(); au.el.preload = 'auto'; au.el.addEventListener('error', () => { if (au.key) conn.emit('tvError', { text: 'Der Liedermix ließ sich nicht laden.' }); });
      // Lieder in Häppchen (3, 5, 10 Sekunden): nach der Länge anhalten
      au.el.addEventListener('timeupdate', () => { if (au.limit && au.el.currentTime >= au.limit) { au.el.pause(); au.limit = 0; } }); }
    stopMedia(); au.key = m.key; au.limit = Number(m.secs) > 0 && Number(m.secs) < 60 ? Number(m.secs) : 0; au.el.src = m.audio; au.el.currentTime = 0;
    au.el.muted = !sound.on; if (!sound.on) conn.emit('tvError', { text: MUTED });
    au.el.play().catch(() => conn.emit('tvError', { text: 'Ton am Fernseher ist noch gesperrt. Einmal auf „Ton an“ klicken.' }));
  }

  /* ---------- Der Stern wandert: Führungswechsel als Einblendung ----------
     Liegt jemand Neues vorne, fliegt der Stern hinüber: kurze Einblendung, Ton und Konfetti in der Farbe der neuen Spitze. */
  const stealEl = document.createElement('div'); stealEl.className = 'steal'; stealEl.setAttribute('role', 'status'); box.appendChild(stealEl);
  let lastUndo = 0, lastLead, stealT = 0, stealIn = 0, lastKr = '';
  const STEAL_MS = 3000; // wie die Animation stealfade in app.css
  function starCheck(v) {
    // Geht es schon weiter, liegt nichts mehr über der nächsten Frage
    if (['intro', 'play', 'lobby'].includes(v.phase)) { clearTimeout(stealIn); stealEl.classList.remove('on'); }
    if (v.phase === 'lobby') { lastLead = null; return; }
    const L = SQV.ctx(v).standing().lead, key = L ? (L.id || 't' + L.team) : null;
    // Der Spielleiter hat etwas zurückgenommen: kein „Stern geklaut!“ für eine Führung, die nur korrigiert wurde
    if (v.undoRev && v.undoRev !== lastUndo) { lastUndo = v.undoRev; clearTimeout(stealIn); stealEl.classList.remove('on'); lastLead = key; return; }
    if (lastLead === undefined) { lastLead = key; return; } // erster Stand nach dem Laden: keine Einblendung
    if (key && key !== lastLead) {
      const stolen = lastLead !== null;
      // Bei der Auflösung erst die Lösung lesen lassen, dann fliegt der Stern
      const show = () => {
        stealEl.innerHTML = `<div class="st-in" style="--c:${L.color}">${ic('star')}<b class="disp">${stolen ? 'Stern geklaut!' : 'Der Stern wandert!'}</b><span>${SQ.esc(L.name)} ${stolen ? 'liegt jetzt vorne' : 'geht in Führung'}</span></div>`;
        stealEl.classList.remove('on'); void stealEl.offsetWidth; stealEl.classList.add('on');
        clearTimeout(stealT); stealT = setTimeout(() => stealEl.classList.remove('on'), STEAL_MS);
        SFX.steal(); const t = v.themes[v.theme]; fx.celebrate([L.color, t.accent, t.text]);
      };
      clearTimeout(stealIn); stealIn = setTimeout(show, v.phase === 'reveal' ? 2200 : 300);
    }
    lastLead = key;
  }

  const conn = connect({ role: 'tv' }, {
    state(v) {
      V = v; render();
      starCheck(v);
      // Krampus-Joker: tiefer Brummton, sobald er geschickt wird
      const kr = v.krampus ? v.g + ':' + v.krampus.kind : '';
      if (kr && kr !== lastKr && lastKr !== null) SFX.krampus();
      lastKr = kr;
      // Neue Runde oder Spiel vorbei: laufenden Ausschnitt anhalten
      // Schlüssel der Ausschnitte: „Spiel-Runde“, bei Liedern mit angehängtem Häppchen („Spiel-Runde-Häppchen-…“)
      const here = k => String(k).split('-').slice(0, 2).join('-') === `${v.g}-${v.i}`;
      if (yt.key && (!here(yt.key) || (v.phase !== 'play' && v.phase !== 'reveal'))) stopMedia();
      // Bei der Auflösung den Filmausschnitt wegnehmen, damit die Lösung sichtbar ist (Ton läuft bei Songs weiter)
      else if (yt.key && v.phase === 'reveal' && yt.phase === 'play' && yt.el && yt.el.classList.contains('video')) stopMedia();
      yt.phase = v.phase;
      if (au.key && (!here(au.key) || (v.phase !== 'play' && v.phase !== 'reveal'))) stopAudio();
      for (const c of cues(V)) {
        if (c === 'buzz') SFX.buzz();
        else if (c === 'reveal') SFX.reveal();
        else if (c === 'intro') SFX.start();
        else if (c === 'toast') SFX.clink();
        else if (c === 'claim') SFX.buzz();
        else if (c === 'ceremony') { const t = V.themes[V.theme], win = V.ceremony.cur.win; win ? SFX.win() : SFX.steal(); if (win) fx.celebrate([t.teamA, t.teamB, t.accent]); }
        else if (c === 'awards') { SFX.win(); const t = V.themes[V.theme]; fx.celebrate([t.teamA, t.teamB, t.accent]); }
        else if (c === 'final') { SFX.win(); const t = V.themes[V.theme], w = SQV.ctx(V).winner(); fx.celebrate(w === null ? [t.teamA, t.teamB, t.accent] : [w ? t.teamB : t.teamA, t.accent, t.text]); }
      }
    },
    melody(m) { playMelody(m); },
    media(m) { if (m.audio) playAudio(m); else playMedia(m); }
  });
  // Countdown: ein Tick pro Sekunde, ein Ton am Ende
  let lastTick = null;
  function tick() { const n = SQV.ctx(V).countdown(); if (n === lastTick) return; lastTick = n; if (n === 0) SFX.buzz(); else if (n) SFX.tick(); }
  // Baum-Finale: Ticken beim Herunterzählen, ein Ton, wenn die Zahl kommt und jedes Mal, wenn wieder jemand lossuchen darf
  let huntSec = null, huntOn = null;
  function huntTick() {
    const c = SQV.ctx(V); if (!c.game.finale || !V.hunt) { huntSec = huntOn = null; return; }
    const e = c.elapsed(), s = e < 0 ? Math.ceil(-e / 1000) : 0, on = Object.values(V.hunt.delays).filter(d => e >= d * 1000).length;
    if (huntSec !== null && s !== huntSec && s) SFX.tick();
    if (huntOn !== null && on > huntOn) { if (huntOn) SFX.reveal(); else SFX.start(); }
    huntSec = s; huntOn = on;
  }
  setInterval(() => { if (V && V.phase === 'play') { render(); tick(); huntTick(); } }, 50);

  // Ton freischalten und Vollbild
  const soundBtn = document.getElementById('soundBtn'), fsBtn = document.getElementById('fsBtn'), unlock = document.getElementById('unlock');
  const paint = () => { soundBtn.innerHTML = `${ic(sound.on ? 'sound' : 'mute')} Ton ${sound.on ? 'an' : 'aus'}`; fsBtn.innerHTML = `${ic('full')} Vollbild`; };
  const full = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); };
  unlock.addEventListener('click', () => { unlockAudio(); SFX.reveal(); unlock.remove(); paint(); });
  soundBtn.addEventListener('click', () => { if (sound.on) sound.on = false; else { unlockAudio(); SFX.reveal(); } ytSound(yt.player); if (au.el) au.el.muted = !sound.on; paint(); });
  fsBtn.addEventListener('click', full);
  document.addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') full(); });
  paint();
  // Die Knöpfe erscheinen nur, solange sich die Maus bewegt, und verschwinden mit dem Zeiger nach 2,5 s
  let toolsT = 0;
  const poke = () => { document.body.classList.add('show-tools'); clearTimeout(toolsT); toolsT = setTimeout(() => document.body.classList.remove('show-tools'), 2500); };
  for (const ev of ['mousemove', 'pointerdown', 'keydown']) document.addEventListener(ev, poke, { passive: true });
})();
