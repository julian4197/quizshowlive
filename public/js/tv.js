/* Fernseher: zeigt nur an, spielt Ton und Melodien. */
(function () {
  'use strict';
  const { ic, connect, applyTheme, setHTML, fx, sound, unlockAudio, SFX, playMelody, tvBox, cues } = SQ;
  const stage = document.getElementById('stage');
  stage.innerHTML = tvBox();
  fx.attach(document.getElementById('fx'));
  const region = document.getElementById('r-tv');
  let V = null, joinHost = '';

  fetch('/info.json').then(r => r.json()).then(d => { joinHost = d.joinUrl.replace(/^https?:\/\//, ''); render(); }).catch(() => {});

  function render() {
    if (!V) return;
    applyTheme(V, { fx: true });
    if (setHTML(region, SQV.tvHTML(V, { joinHost }))) SQ.fitTV(region);
  }
  connect({ role: 'tv' }, {
    state(v) {
      V = v; render();
      for (const c of cues(V)) {
        if (c === 'buzz') SFX.buzz();
        else if (c === 'reveal') SFX.reveal();
        else if (c === 'intro') SFX.start();
        else if (c === 'final') { SFX.win(); const t = V.themes[V.theme], w = V.scores[0] === V.scores[1] ? null : (V.scores[0] > V.scores[1] ? 0 : 1); fx.celebrate(w === null ? [t.teamA, t.teamB, t.accent] : [w ? t.teamB : t.teamA, t.accent, t.text]); }
      }
    },
    melody(m) { playMelody(m); }
  });
  setInterval(() => { if (V && V.phase === 'play') render(); }, 50);

  // Ton freischalten und Vollbild
  const soundBtn = document.getElementById('soundBtn'), fsBtn = document.getElementById('fsBtn'), unlock = document.getElementById('unlock');
  const paint = () => { soundBtn.innerHTML = `${ic(sound.on ? 'sound' : 'mute')} Ton ${sound.on ? 'an' : 'aus'}`; fsBtn.innerHTML = `${ic('full')} Vollbild`; };
  const full = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); };
  unlock.addEventListener('click', () => { unlockAudio(); SFX.reveal(); unlock.remove(); paint(); });
  soundBtn.addEventListener('click', () => { if (sound.on) sound.on = false; else { unlockAudio(); SFX.reveal(); } paint(); });
  fsBtn.addEventListener('click', full);
  document.addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') full(); });
  paint();
  // Die Knöpfe erscheinen nur, solange sich die Maus bewegt, und verschwinden mit dem Zeiger nach 2,5 s
  let toolsT = 0;
  const poke = () => { document.body.classList.add('show-tools'); clearTimeout(toolsT); toolsT = setTimeout(() => document.body.classList.remove('show-tools'), 2500); };
  for (const ev of ['mousemove', 'pointerdown', 'keydown']) document.addEventListener(ev, poke, { passive: true });
})();
