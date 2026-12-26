/* Bildschirm-Inhalte für Fernseher, Handy und Spielleiter. Alles wird aus dem Zustand V berechnet, den der Server schickt. */
(function (W) {
  'use strict';
  const { ic, esc, fmt, pts, now } = W.SQ;
  const ANSWER_TYPES = ['mc', 'music', 'tf', 'estimate', 'stop10', 'sort', 'react', 'trend'];
  const PUSH_TYPES = ['tap', 'shake'];
  const BUZZ_TYPES = ['buzz', 'reveal', 'draw', 'act'];
  const TYPE_NAMES = {act:'Vormachen',bet:'Plätzchen setzen',bluff:'Flunkern',draw:'Montagsmaler',who:'Wer war\'s?',hunt:'Baum-Jagd',music:'Musik erraten',reveal:'Bilderrätsel',mc:'Multiple Choice',tf:'Wahr oder gelogen',buzz:'Buzzer-Frage',estimate:'Schätzfrage',stop10:'Stopp bei 10',sort:'Zeitstrahl',tap:'Schnell-Tippen',live:'Live-Aufgabe',quick:'Schnellrunde',react:'Reaktion',search:'Tannenbaum suchen',shake:'Schütteln',trend:'Statistik raten'};
  // Spiele mit Fragenkatalog: Fragen lassen sich ankreuzen, statt sie selbst zu schreiben
  const CATALOG_TYPES = ['mc','music','tf','buzz','reveal','estimate','trend','sort','draw','act','bet','bluff','who','quick'];
  const PHASES = {break:'Pause',lobby:'Lobby',intro:'Spielkarte',play:'Spielphase',reveal:'Auflösung',result:'Wertung',final:'Finale'};
  // Vormach-Runde: Name, Symbol, was die Person tut, was die anderen raten, Anleitung fürs Handy
  const HOW = {
    gurgle: { label: 'Gurgeln', icon: 'glass', verb: 'gurgelt', ask: n => `Welches Lied gurgelt ${n}?`, task: (a) => `Gurgle das Lied <b>${a}</b>. Vorher einen Schluck Wasser nehmen!`, rule: 'Nicht singen, nur gurgeln. Kein Wort verraten.' },
    hum: { label: 'Summen', icon: 'music', verb: 'summt', ask: n => `Welches Lied summt ${n}?`, task: (a) => `Summe <b>${a}</b>.`, rule: 'Nur summen: kein Text, keine Wörter.' },
    mix: { label: 'Lieder-Mix', icon: 'music', verb: 'singt zwei Lieder durcheinander', ask: n => `Welche zwei Lieder singt ${n}?`, task: (a, b) => `Sing den Text von <b>${a}</b> zur Melodie von <b>${b}</b>.`, rule: 'Die anderen müssen beide Lieder erraten.' },
    mime: { label: 'Pantomime', icon: 'who', verb: 'spielt etwas vor', ask: n => `Was spielt ${n} vor?`, task: (a) => `Spiel <b>${a}</b> vor.`, rule: 'Kein Wort und keine Geräusche.' },
    emoji: { label: 'Drei Emojis', icon: 'bluff', verb: 'schickt Emojis', ask: n => `Was meint ${n} mit den Emojis?`, task: (a) => `Beschreibe <b>${a}</b> mit höchstens drei Emojis.`, rule: 'Keine Buchstaben, keine Zahlen.' }
  };
  const howOf = it => HOW[it && it.how] || HOW.mime;
  // Emojis zum Antippen (eigene gehen auch über die Handy-Tastatur)
  const EMOJIS = '🎄 🎅 🤶 ⛄ ❄️ 🦌 🎁 🔔 ⭐ 🕯️ 🍪 🥛 🍷 🔥 🏠 🏰 👦 👧 👨 👩 👴 👵 👶 👼 👑 💰 🐑 🐴 🐟 🦃 🍗 🥔 🍫 🚂 ✈️ 🛷 ⛸️ 🎿 🎶 🎤 📺 🎬 📖 ✉️ 💚 💔 😱 😂 😍 😴 😡 🤢 🙈 🏃 💤 🕰️ 🗽 🌍 🎆 🧦 🧤 🦴 🪵 🍭'.split(' ');
  // Krampus-Joker: was die führende Seite erwartet
  const KR = {
    mirror: { label: 'Spiegelschrift', icon: 'mirror', tv: 'sieht bei der ersten Frage auf dem Handy alles spiegelverkehrt.', tvN: 'sehen bei der ersten Frage auf dem Handy alles spiegelverkehrt.',
      me: 'Bei der ersten Frage steht auf euren Handys alles spiegelverkehrt.', me1: 'Bei der ersten Frage steht auf deinem Handy alles spiegelverkehrt.' },
    hop: { label: 'Hüpfende Knöpfe', icon: 'hop', tv: 'muss bei der ersten Frage Knöpfe treffen, die ständig die Plätze tauschen.', tvN: 'müssen bei der ersten Frage Knöpfe treffen, die ständig die Plätze tauschen.',
      me: 'Bei der ersten Frage tauschen eure Antwortknöpfe ständig die Plätze. Genau hinschauen!', me1: 'Bei der ersten Frage tauschen deine Antwortknöpfe ständig die Plätze. Genau hinschauen!' }
  };
  // Lücke im Flunker-Satz hervorheben, bei der Auflösung mit der Wahrheit gefüllt
  // Flunkern mit vielen Leuten: mehr Spalten und kleinere Schrift, damit alle Antworten auf den Fernseher passen
  const bsize = (n, rev) => n > (rev ? 9 : 12) ? ' xl' : n > (rev ? 6 : 8) ? ' lg' : '';
  const gapHTML = (q, fill) => esc(q).replace(/_{2,}/, fill ? `<span class="gap fill">${esc(fill)}</span>` : '<span class="gap">?</span>')
    // Satzzeichen direkt nach der Lücke bleibt an ihr hängen, statt allein in die nächste Zeile zu rutschen
    .replace(/(<span class="gap">\?<\/span>)([.,!?;:“”]+)/, '<span class="nw">$1$2</span>');
  // Wen der Krampus trifft: ab vier Führenden (Einzelmodus mit Gleichstand) nur die Zahl, sonst wird die Zeile endlos
  const krWho = (c, list) => list.length > 3 ? list.length + ' Führende' : c.sidesName(list);
  const krBehind = (c, list) => list.length > 3 ? `den ${list.length} Führenden` : c.sidesName(list);
  const krTv = (kind, list) => KR[kind][list.length > 1 ? 'tvN' : 'tv'];
  // Liedermix-Antworten „Text: … · Melodie: …“ in zwei Zeilen, damit sie nicht mitten im Titel umbrechen
  const mixHTML = o => esc(o).split(' · ').map(x => `<span class="mixl">${x}</span>`).join('');
  const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // Hüpfende Knöpfe (Krampus): Reihenfolge wechselt alle 1,8 s, gleich auf allen Handys eines Teams
  function hopOrder(n, on) {
    const idx = Array.from({ length: n }, (_, k) => k); if (!on || n < 2) return idx;
    let s = Math.floor(now() / 1800) * 7919 + n; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let k = n - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [idx[k], idx[j]] = [idx[j], idx[k]]; }
    return idx;
  }

  function ctx(V) {
    const T = V.themes[V.theme];
    const game = V.games[V.g] || V.games[0];
    const item = (game.items || [])[V.i] || {};
    const player = id => V.players.find(p => p.id === id);
    const joined = V.players.filter(p => p.joined);
    const teamName = t => T.teams[t];
    const tic = t => ic(T.icons[t]);
    const tcol = t => t === 0 ? 'var(--teamA)' : 'var(--teamB)';
    const elapsed = () => now() - V.playStart;
    const revealProgress = () => V.phase === 'reveal' ? 1 : Math.max(0, Math.min(1, ((V.pauseAt || now()) - V.playStart - (V.paused || 0)) / V.consts.REVEAL_MS));
    const answered = id => V.answered.includes(id);
    const icn = g => W.SQ.P[g.icon] ? g.icon : W.SQ.P[g.type] ? g.type : 'star';
    const art = g => g.img ? `<img src="${esc(g.img)}" alt="">` : `<div class="fallback">${ic(icn(g))}</div>`;
    const thumb = g => g.img ? `<img src="${esc(g.img)}" alt="">` : ic(icn(g));
    const answeredCount = () => `${joined.filter(p => answered(p.id)).length} von ${joined.length} haben geantwortet`;
    // Baum-Finale: wer den Baum gefunden hat, gewinnt die Show, egal wie es nach Punkten steht
    const champ = V.champ && V.phase === 'final' ? player(V.champ.id) : null;
    const winner = () => champ ? champ.team : V.scores[0] === V.scores[1] ? null : (V.scores[0] > V.scores[1] ? 0 : 1);
    // Die 5 Leichten: welche Frage gerade läuft und wie viel Zeit noch bleibt
    // Die 5 Leichten: welche Frage gerade läuft. Der Spielleiter schaltet weiter, die Zeit läuft nicht ab.
    const quickAt = () => { const qs = item.qs || [], k = Math.min(V.qk || 0, Math.max(0, qs.length - 1));
      return { k, n: qs.length, over: false, n1: (V.qAnswered || []).length }; };
    const fired = () => V.fireAt && now() >= V.fireAt;
    // Einzelspieler-Modus: jede Person hat eigene Farbe und eigene Punkte
    const solo = V.mode === 'solo';
    // 16 gut unterscheidbare Farben (hell genug für dunkle Schrift auf dunklem Grund). Ab Spieler 17 wiederholt sich
    // die Farbe, dafür wechselt das Zeichen im Punkt (Stern, Schneeflocke, Funke), so bleibt jede Person eindeutig.
    const PAL = ['#E4572E', '#3D8BD4', '#F2C14E', '#5DB85C', '#B370C9', '#F08CAE', '#3FC1C9', '#E8913D', '#9BC53D', '#8C7CF0', '#C9A27E', '#4FD1A5', '#D9489B', '#8EC5F5', '#B8B8B8', '#E8E07A'];
    const PIC = ['star', 'flake', 'spark'];
    const pidx = p => Math.max(0, V.players.findIndex(x => x.id === p.id));
    const pc = p => !p ? 'var(--muted)' : solo ? PAL[pidx(p) % PAL.length] : tcol(p.team);
    // Dieselbe Farbe als Schrift, Symbol oder Linie: aufgehellt, damit auch dunkle Teamfarben auf dem Bild lesbar sind
    const ink = p => `color-mix(in srgb, ${pc(p)} 55%, var(--text))`;
    const pi = p => !p ? '' : solo ? ic(PIC[Math.floor(pidx(p) / PAL.length) % PIC.length]) : tic(p.team);
    const ps = p => (V.pscores || {})[p.id] || 0;
    const isCh = p => champ && p.id === champ.id ? 1 : 0;
    const ranking = () => joined.slice().sort((a, b) => isCh(b) - isCh(a) || ps(b) - ps(a) || a.name.localeCompare(b.name));
    const top = (val, list = joined) => { const best = Math.max(0, ...list.map(val)); return best > 0 ? list.filter(p => val(p) === best) : []; };
    const names = list => list.map(p => p.name).join(', ').replace(/, ([^,]*)$/, ' und $1');
    const gameLeaders = () => top(p => (V.pwins || {})[p.id] || 0);
    const soloWinners = () => champ ? [champ] : top(ps);
    // Baum-Jagd: Wartezeit (s) für ein Team oder einen Spieler und wie lange es noch dauert
    const huntWait = key => (V.hunt && V.hunt.delays && V.hunt.delays[key]) || 0;
    const huntLeft = key => Math.max(0, huntWait(key) * 1000 - elapsed());
    const huntKey = p => solo ? p.id : p.team;
    // Vorsprung im Baum-Finale nach jetzigem Stand: so viele Sekunden früher als die Letzten geht es los (null ohne Finale)
    const FD = V.finale && V.finale.delays, headMax = FD ? Math.max(0, ...Object.values(FD)) : 0;
    const head = key => FD && FD[key] !== undefined ? headMax - FD[key] : null;
    const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
    // Blöcke: ein Block beginnt bei einem Spiel mit Blocknamen (das erste Spiel immer)
    const blocks = () => { const out = []; V.games.forEach((x, k) => { if (k === 0 || x.block) out.push({ name: x.block || 'Los geht\'s', start: k, games: [] }); out[out.length - 1].games.push(x); }); return out; };
    const blockOf = k => { const B = blocks(); let j = 0; B.forEach((b, n) => { if (b.start <= k) j = n; }); return { ...B[j], n: j, total: B.length, all: B }; };
    // Montagsmaler: Restzeit, steht still, solange jemand gebuzzert hat
    // Wer bin ich?: der erste Hinweis (q) steht sofort da, die weiteren gibt der Spielleiter frei
    const hintInfo = () => { const all = [item.q, ...(item.hints || [])], n = V.phase === 'play' ? Math.min(all.length, 1 + (V.hintN || 0)) : all.length;
      return { all, n, more: n < all.length }; };
    const drawLeft = () => Math.max(0, ((V.draw && V.draw.secs) || 60) * 1000 - (((V.pauseAt || now()) - V.playStart) - (V.paused || 0)));
    const painter = () => V.draw && player(V.draw.painter);
    /* Spannung für die Show-Effekte am Fernseher: wer vorne liegt (Farbe für den Flammenrahmen),
       Abstand zum Zweiten und ob das anstehende Spiel (g + 1 Punkte) noch alles drehen kann */
    // Punkte: pro Runde 1 Punkt (neu) oder Spiel n bringt n Punkte (früher)
    const round = V.scoring === 'round';
    const gp = () => game.finale ? 'Wer findet, gewinnt' : round ? (V.stages ? '3, 2, 1 Punkte für die Schnellsten' : game.type === 'quick' ? '1 Punkt pro Frage' : '1 Punkt pro Runde') : pts(V.g + 1);
    const standing = () => {
      let lead = null, gap = 0, any = false;
      if (solo) { const R = ranking(), a = R[0] ? ps(R[0]) : 0, b = R[1] ? ps(R[1]) : 0; any = a > 0; gap = a - b; if (a > b) lead = { color: pc(R[0]), name: R[0].name, id: R[0].id }; }
      else { const [a, b] = V.scores; any = a + b > 0; gap = Math.abs(a - b); if (a !== b) { const t = a > b ? 0 : 1; lead = { color: tcol(t), name: teamName(t), team: t }; } }
      return { lead, gap, any, tie: any && gap === 0, close: any && gap <= (round ? 2 : V.g + 1) };
    };
    // Seiten: im Teammodus '0'/'1', sonst Spieler-IDs (Plätzchendose, Krampus, Sterne)
    const sideKeys = () => solo ? joined.map(p => p.id) : ['0', '1'];
    const sideName = k => solo ? ((player(k) || {}).name || '?') : teamName(Number(k));
    const sideCol = k => solo ? pc(player(k)) : tcol(Number(k));
    const sideIcon = k => solo ? pi(player(k)) : tic(Number(k));
    // Auf wen wird angestoßen? Bei Gleichstand auf alle, die vorne liegen, sonst auf die ganze Runde
    const toastTo = () => { const J = game.type === 'bet' && V.bet ? V.bet.jar || {} : null;
      if (J) { const best = Math.max(0, ...sideKeys().map(k => J[k] || 0)), top = sideKeys().filter(k => best && J[k] === best); return `Wir stoßen an auf ${top.length && top.length < 4 ? sidesName(top) : 'uns alle'}.`; }
      if (V.mode === 'solo') { const L = gameLeaders(); return `Wir stoßen an auf ${L.length && L.length < 4 ? names(L) : 'uns alle'}.`; }
      const [a, b] = V.itemWins; return a === b ? 'Gleichstand, also stoßen wir auf beide Teams an.' : `Wir stoßen an auf ${teamName(a > b ? 0 : 1)}.`; };
    const sidesName = list => (list || []).map(sideName).join(', ').replace(/, ([^,]*)$/, ' und $1');
    const starsOf = k => (V.stars && V.stars.n && V.stars.n[k]) || 0;
    const mySide = p => !p ? null : solo ? p.id : String(p.team);
    // „Noch 10 Sekunden“: verbleibende Sekunden, null ohne Countdown
    const countdown = () => V.endAt && V.phase === 'play' ? Math.max(0, Math.ceil((V.endAt - now()) / 1000)) : null;
    return { champ, head, headMax, clock, countdown, round, gp, standing, blocks, blockOf, drawLeft, hintInfo, painter, huntWait, huntLeft, huntKey, T, game, item, player, joined, teamName, tic, tcol, elapsed, revealProgress, answered, art, thumb, icn, ink, answeredCount, winner, quickAt, fired, solo, pc, pi, ps, ranking, names, gameLeaders, soloWinners,
      toastTo, sideKeys, sideName, sideCol, sideIcon, sidesName, starsOf, mySide };
  }
  // Sterne (Blocksiege) als kleine Plakette
  const starBadge = n => n ? `<span class="stars" aria-label="${n} ${n === 1 ? 'Stern' : 'Sterne'}">${ic('star')}${n > 1 ? `<b class="num">${n}</b>` : ''}</span>` : '';

  // Teammodus: Anteil richtig je Team (bei unterschiedlich großen Teams zählt der Anteil, nicht die Zahl)
  function shareLine(R, c) { const T = R.team;
    const one = t => T.pts ? `${esc(c.teamName(t))} ${String(T.share[t]).replace('.', ',')} ${T.share[t] === 1 ? 'Punkt' : 'Punkte'} pro Kopf` : `${esc(c.teamName(t))} ${T.raw[t]} von ${T.size[t]} richtig`;
    const w = R.inc[0] && !R.inc[1] ? 0 : R.inc[1] && !R.inc[0] ? 1 : null;
    return `<span class="nw">${one(0)}</span> · <span class="nw">${one(1)}</span>${w !== null ? ` · <span class="nw">Runde an ${esc(c.teamName(w))}</span>` : R.inc[0] ? ' · Gleichstand' : ''}`; }
  // Beschriftung vor dem Ergebnis: bei Geschick-Spielen der Name des Siegers, sonst die Lösung
  const solLabel = t => t === 'live' || t === 'who' ? '' : t === 'trend' ? 'Am nächsten dran: ' : ['react', 'search', 'tap', 'shake'].includes(t) ? 'Rundensieg: ' : t === 'stop10' ? 'Ziel: ' : t === 'bluff' ? 'Die Wahrheit: ' : 'Lösung: ';
  // Spiele, bei denen man nicht falsch liegt, sondern nur langsamer oder weniger genau war: kein rotes „Daneben“
  const SOFT = ['react', 'stop10', 'sort', 'search', 'hunt', 'quick', 'estimate', 'trend', 'tap', 'shake'];
  // Zeichnung aus Strichen (Raster 0 bis 200) als SVG
  /* Statistik raten: Kurve als SVG. Links der gestrichelten Linie der bekannte Verlauf, rechts wird gezeichnet.
     o.lines: weitere Linien für die verdeckten Punkte ({ v, col, w, op, k }), o.draft: eigener Entwurf (Handy), o.real: echte Kurve zeigen.
     Das Handy liest Raster und Wertebereich aus den data-Attributen (play.js), um Fingerbewegungen in Werte umzurechnen. */
  const TG = { W: 1000, L: 96, R: 34, T: 50, B: 66 };
  function trendSVG(it, o = {}) {
    const H = o.h || 560, n = (it.x || []).length, k = it.show, lo = Number(it.lo) || 0, hi = Number(it.hi) || 1, inv = !!it.invert, ys = it.y || [];
    const X = i => TG.L + i * (TG.W - TG.L - TG.R) / Math.max(1, n - 1), Y = v => { const f = (v - lo) / (hi - lo); return inv ? TG.T + f * (H - TG.T - TG.B) : H - TG.B - f * (H - TG.T - TG.B); };
    const P = (vals, from) => vals.map((v, j) => v === null || v === undefined ? null : `${X(from + j).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean).join(' ');
    const dec = Number(it.dec) || 0, lbl = v => fmt(Math.round(v * Math.pow(10, dec + 1)) / Math.pow(10, dec + 1));
    const ticks = [0, 1, 2, 3, 4].map(j => lo + (hi - lo) * j / 4), 
      // Beschriftungen der x-Achse: so viele, wie nebeneinander passen (rund 15 Einheiten pro Zeichen)
      need = (Math.max(1, ...(it.x || []).map(t => String(t).length)) * 15 + 22) / ((TG.W - TG.L - TG.R) / Math.max(1, n - 1)), step = Math.max(1, Math.ceil(n / 8), Math.ceil(need));
    const grid = ticks.map(v => `<line class="tg-grid" x1="${TG.L}" x2="${TG.W - TG.R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tg-yl" x="${TG.L - 12}" y="${(Y(v) + 9).toFixed(1)}" text-anchor="end">${esc(lbl(v))}</text>`).join('');
    const xl = (it.x || []).map((t, i) => (i % step === 0 && n - 1 - i >= need) || i === n - 1 ? `<text class="tg-xl" x="${X(i).toFixed(1)}" y="${H - TG.B + 44}" text-anchor="middle">${esc(t)}</text>` : '').join('');
    const kx = X(k - 1).toFixed(1), last = ys[k - 1];
    const from = v => [last, ...v];
    const lines = (o.lines || []).map(l => `<polyline class="tg-line${l.cls ? ' ' + l.cls : ''}" points="${P(from(l.v), k - 1)}" style="stroke:${l.col};stroke-width:${l.w || 4};opacity:${l.op || 1}"/>`).join('')
      + (o.lines || []).filter(l => l.name).map(l => `<text class="tg-name${l.cls ? ' ' + l.cls : ''}" x="${(TG.W - TG.R + 8).toFixed(1)}" y="${(Y(l.v[l.v.length - 1]) + 8).toFixed(1)}" style="fill:${l.col}">${esc(l.name)}</text>`).join('');
    const draft = o.draft ? `<polyline class="tg-draft" points="${P(from(o.draft), k - 1)}"/>${o.draft.map((v, j) => v === null || v === undefined ? '' : `<circle class="tg-dd" cx="${X(k + j).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="7"/>`).join('')}` : '';
    const real = o.real && ys.length === n ? `<polyline class="tg-real" pathLength="100" points="${P(ys.slice(k - 1), k - 1)}"/><circle class="tg-end" cx="${X(n - 1).toFixed(1)}" cy="${Y(ys[n - 1]).toFixed(1)}" r="9"/><text class="tg-endl" x="${(X(n - 1) - 14).toFixed(1)}" y="${(Y(ys[n - 1]) + (inv ? 40 : -20)).toFixed(1)}" text-anchor="end">${esc(lbl(ys[n - 1]))}</text>` : '';
    return `<svg class="tg${o.cls ? ' ' + o.cls : ''}" viewBox="0 0 ${TG.W} ${H}" ${o.pad ? `id="trendpad" data-n="${n}" data-k="${k}" data-lo="${lo}" data-hi="${hi}" data-inv="${inv ? 1 : 0}" data-h="${H}" data-l="${TG.L}" data-r="${TG.R}" data-t="${TG.T}" data-b="${TG.B}"` : 'aria-hidden="true"'} role="img" aria-label="${esc(it.q || '')}">`
      + `<rect class="tg-hid" x="${kx}" y="${TG.T - 10}" width="${(TG.W - TG.R - kx).toFixed(1)}" height="${H - TG.T - TG.B + 10}"/>${grid}${xl}`
      + (it.unit ? `<text class="tg-unit" x="${TG.L - 12}" y="${TG.T - 20}" text-anchor="start">${esc(it.unit)}${inv ? ' (1 = ganz oben)' : ''}</text>` : '')
      + `<line class="tg-cut" x1="${kx}" x2="${kx}" y1="${TG.T - 10}" y2="${H - TG.B}"/>${lines}${real}<polyline class="tg-known" points="${P(ys.slice(0, k), 0)}"/><circle class="tg-dot" cx="${kx}" cy="${Y(last).toFixed(1)}" r="9"/>${draft}</svg>`;
  }
  // Malen: Farben und Pinseldicken (Raster 0 bis 200). Weiß ist die Papierfarbe und damit auch der Radierer.
  const PEN = {
    paper: 9,
    colors: [['#1B1410', 'Schwarz'], ['#D62828', 'Rot'], ['#F7C325', 'Gelb'], ['#2E9E4F', 'Grün'], ['#2468D6', 'Blau'], ['#F07F1D', 'Orange'], ['#8A5230', 'Braun'], ['#F59BB5', 'Rosa'], ['#8245B5', 'Lila'], ['#FFFDF8', 'Weiß, radiert auch']],
    widths: [[2.4, 'Dünn'], [6, 'Mittel'], [13, 'Dick'], [26, 'Sehr dick']]
  };
  // Alte Zeichnungen sind nackte Zahlenlisten: dünn und schwarz
  const penOf = x => { const o = Array.isArray(x) ? { p: x } : x; return { p: o.p, col: (PEN.colors[o.c] || PEN.colors[0])[0], w: (PEN.widths[o.w] || PEN.widths[0])[0] }; };
  // Ein einzelner Punkt braucht zwei gleiche Koordinaten, sonst zeigt SVG nichts an
  const drawSVG = st => `<svg class="drw" viewBox="0 0 200 200" aria-hidden="true">${(st || []).map(x => { const o = penOf(x), p = o.p.map(Number); return `<polyline points="${(p.length === 2 ? p.concat(p) : p).join(' ')}" stroke="${o.col}" stroke-width="${o.w}"/>`; }).join('')}</svg>`;
  const penBar = L => { const pen = L.pen || { c: 0, w: 0 };
    return `<div class="pens"><div class="penc" role="group" aria-label="Farbe">${PEN.colors.map(([col, n], k) => `<button class="pen" data-act="penColor" data-arg="${k}" aria-label="${n}" aria-pressed="${pen.c === k}"><i style="background:${col}">${k === PEN.paper ? ic('eraser') : ''}</i></button>`).join('')}</div>`
      + `<div class="penw" role="group" aria-label="Pinseldicke">${PEN.widths.map(([, n], k) => `<button class="pen" data-act="penWidth" data-arg="${k}" aria-label="${n}" aria-pressed="${pen.w === k}"><i class="dot d${k}"></i></button>`).join('')}</div></div>`; };
  function scorebar(V, c) {
    const L = V.phase === 'lobby' ? null : c.champ ? { team: c.champ.team, id: c.champ.id } : c.standing().lead;
    if (c.solo) { const R = c.ranking(), shown = R.slice(0, R.length > 6 ? 5 : 6);
      return `<div class="scorebar solo${R.length > 6 ? ' many' : ''}">${shown.map((p, k) => `<div class="sb${L && L.id === p.id ? ' lead' : ''}" style="--c:${c.pc(p)}"${L && L.id === p.id ? ` data-flame="${c.pc(p)}" data-flame-h="s"` : ''}><span class="rk num">${k + 1}</span><span>${esc(p.name)}</span>${starBadge(c.starsOf(p.id))}<span class="n ${c.ps(p) ? 'bump' : ''}" data-k="s-${p.id}-${c.ps(p)}">${c.ps(p)}</span></div>`).join('')}${R.length > shown.length ? `<div class="sb more">+${R.length - shown.length}</div>` : ''}</div>`; }
    return `<div class="scorebar">${[0,1].map(t => `<div class="sb${L && L.team === t ? ' lead' : ''}" style="--c:${c.tcol(t)}"${L && L.team === t ? ` data-flame="${c.tcol(t)}" data-flame-h="s"` : ''}>${c.tic(t)}<span>${esc(c.teamName(t))}</span>${starBadge(c.starsOf(String(t)))}<span class="n ${V.scores[t] ? 'bump' : ''}" data-k="s${t}-${V.scores[t]}">${V.scores[t]}</span></div>`).join('')}</div>`;
  }

  // Baum-Finale: wer startet wann? Reihenfolge nach Punkten (Spielkarte und Suche)
  function huntRows(c, wait, state) {
    const who = c.solo ? c.joined.map(p => ({ k: p.id, name: p.name, col: c.pc(p), icon: c.pi(p) })) : [0, 1].map(t => ({ k: t, name: c.teamName(t), col: c.tcol(t), icon: c.tic(t) }));
    const all = who.map(x => ({ ...x, w: wait(x.k) || 0 })).sort((a, b) => a.w - b.w), cap = 18;
    return `<div class="hunt${all.length > 10 ? ' lots' : ''}">${all.slice(0, cap).map(x => { const [cls, txt] = state(x);
      return `<div class="hrow ${cls}" style="--c:${x.col}"><span class="dot">${x.icon}</span><b>${esc(x.name)}</b><span class="num">${txt}</span></div>`; }).join('')}${all.length > cap ? `<div class="hrow"><b>+${all.length - cap}</b></div>` : ''}</div>`;
  }
  /* ---------- Fernseher ---------- */
  function tvHTML(V, opts = {}) {
    const c = ctx(V), g = c.game, it = c.item, t = c.T, title = V.show.title;
    if (V.phase === 'lobby') {
      // Viele Spieler: Chips werden kompakter (many), ab 17 ein Raster (lots); was dann nicht mehr passt, zählt "+N"
      const J = c.joined, dense = J.length > 16 ? ' lots' : J.length > 8 ? ' many' : '', cap = 24, shownJ = J.length > cap ? J.slice(0, cap - 1) : J;
      return `<div></div><div class="tv-main enter" data-k="lobby"><div class="lobby${dense}"><div class="left"><div class="logo3d" aria-hidden="true"></div>
        <h1 class="disp h-xl" lang="de" style="--len:${Math.max(12, String(title).length)}">${esc(title)}</h1><p class="sub" style="text-align:left">${esc(t.lobby)}</p>
        <div class="joined">${J.length ? shownJ.map(p => `<span data-k="j-${p.id}" style="background:${c.pc(p)}">${c.pi(p)} ${esc(p.name)}</span>`).join('') + (J.length > shownJ.length ? `<span class="more">+${J.length - shownJ.length} weitere</span>` : '') : '<span style="background:var(--surface);color:var(--muted)">Noch niemand da</span>'}</div></div>
        <div class="qrbox"><img class="qr" src="${SQ.withRoom('/qr.svg')}" alt="QR-Code zum Beitreten"><span class="url">${esc(opts.joinHost || '')}</span><span class="muted">Mit dem Handy scannen oder Adresse eingeben</span></div></div></div><div></div>`;
    }
    const roundTxt = (V.phase === 'play' || V.phase === 'reveal') && g.n > 1 ? ` · Runde ${V.i + 1} von ${g.n}` : '';
    const K = V.krampus && ['intro', 'play', 'reveal'].includes(V.phase) ? V.krampus : null, cdn = c.countdown();
    const top = `<div class="tv-top"><span class="show">${esc(title)}</span>${K ? `<span class="kr">${ic('krampus')} ${esc(K.label)}: ${esc(krWho(c, K.target))}</span>` : ''}${cdn === null ? '' : `<span class="cdown num${cdn <= 3 ? ' hot' : ''}" data-k="cd-${V.endAt}">${cdn ? `Noch ${cdn} s` : 'Zeit um!'}</span>`}<span class="num">Spiel ${V.g + 1} von ${V.show.total}${roundTxt}${c.round ? '' : ' · ' + c.gp()}</span></div>`;
    let main = '', cls = '', sub = '';
    if (V.phase === 'break') { const B = c.blockOf(V.g), first = V.g === 0;
      const prog = `<ol class="prog">${B.all.map((b, n) => `<li class="${n < B.n ? 'done' : n === B.n ? 'now' : ''}"><span class="num">${n + 1}</span>${esc(b.name)}</li>`).join('')}</ol>`;
      const list = `<div class="blkgames">${B.games.map(x => `<span class="bg"><span class="th">${c.thumb(x)}</span>${esc(x.title)}</span>`).join('')}</div>`;
      let stand = '';
      const St = c.standing();
      // Der Stern wandert: der 3D-Stern sitzt bei der Spitze (nur mit Effekten sichtbar)
      const star3d = '<span class="logo3d lead" aria-hidden="true"></span>';
      if (!first && c.solo) stand = `<ol class="podium">${c.ranking().slice(0, 5).map((p, k) => `<li style="--c:${c.pc(p)}"${k === 0 && St.lead ? ` data-flame="${c.pc(p)}"` : ''}><span class="rk num">${k + 1}</span>${k === 0 && St.lead ? star3d : ''}<b>${esc(p.name)}</b>${starBadge(c.starsOf(p.id))}<span class="num">${pts(c.ps(p))}${c.headMax ? `<span class="hs">+${c.head(p.id)} s</span>` : ''}</span></li>`).join('')}</ol>`;
      else if (!first) stand = `<p class="rscore">${[0,1].map(t => `<span class="tm" style="--c:${c.tcol(t)}">${St.lead && St.lead.team === t && t === 0 ? star3d : ''}${c.tic(t)}${esc(c.teamName(t))}${starBadge(c.starsOf(String(t)))}${St.lead && St.lead.team === t && t === 1 ? star3d : ''}</span>`).join(`<b class="disp num" aria-label="${V.scores[0]} zu ${V.scores[1]} Punkten">${V.scores[0]} : ${V.scores[1]}</b>`)}</p>`;
      // Baum-Finale: die Punkte sind schon jetzt Sekunden wert
      if (!first && c.headMax) stand += `<p class="headline">${ic('tree')}<span>${c.solo ? `<b class="num">+ Sekunden</b> sind der Vorsprung im Baum-Finale${g.finale ? '' : ', Stand jetzt'}.` : `${esc(c.teamName(c.head(0) ? 0 : 1))} ${g.finale ? 'startet' : 'würde jetzt'} im Baum-Finale <b class="num">${c.headMax} s</b> früher${g.finale ? '' : ' starten'}.`}</span></p>`;
      // Blockstern für den Block, der gerade zu Ende ging
      const SB = (V.stars && V.stars.list || []).find(x => x.block === B.n - 1);
      const starline = first || !SB ? '' : `<p class="starline">${ic('star')}<span>Blockstern „${esc(SB.name)}“: <b>${esc(c.sidesName(SB.win))}</b>${V.games.some(x => x.type === 'hunt' && !x.finale) ? ' · jeder Stern spart im Finale Wartezeit' : ''}</span></p>`;
      // Vor der Baum-Jagd: wer wie lange warten muss
      const HP = V.huntPreview, who = !HP ? [] : c.solo ? c.joined.filter(p => HP[p.id]).sort((a, b) => HP[a.id] - HP[b.id]).slice(0, 4).map(p => `${esc(p.name)} ${HP[p.id]} s`).concat(c.joined.filter(p => HP[p.id]).length > 4 ? ['…'] : []) : [0, 1].filter(t => HP[t]).map(t => `${esc(c.teamName(t))} ${HP[t]} s`);
      const hp = HP ? `<p class="sub">${who.length ? `Im Finale warten: ${who.join(' · ')}. ${c.solo ? 'Alle anderen suchen' : esc(c.teamName(HP[0] ? 1 : 0)) + ' sucht'} sofort.` : 'Im Finale suchen alle gleichzeitig los.'}</p>` : '';
      const drama = first || !St.any ? '' : St.tie ? `<span class="pill drama" data-flame="#FF8A3D">Gleichstand! Alles ist offen</span>`
        : St.close ? `<span class="pill drama" data-flame="#FF8A3D">Kopf an Kopf! ${esc(St.lead.name)} führt nur mit ${St.gap} ${St.gap === 1 ? 'Punkt' : 'Punkten'}</span>` : '';
      // Zwischenstand aufgeräumt: Stand groß, eine Zeile Drama (sonst Blockstern), dann was als Nächstes kommt.
      // Das Programm mit allen Blöcken gibt es nur vor dem Start, unten keine zweite Punkteleiste.
      main = first ? `<span class="pill">Das Programm</span>${B.total > 1 ? `${prog}<p class="sub">Wir starten mit Block ${B.n + 1}: <b>${esc(B.name)}</b></p>` : ''}${list}${hp}`
        : `<span class="pill">Pause</span>${stand}${drama || starline}<p class="sub">Weiter mit Block ${B.n + 1} von ${B.total}: <b>${esc(B.name)}</b></p>${list}${hp}`;
    } else if (V.phase === 'intro') {
      const F = V.krampusFree, Kn = V.krampus && KR[V.krampus.kind];
      const kr = Kn ? `<div class="krcall" data-k="kr-${V.krampus.kind}" data-flame="#C0392B">${ic('krampus')}<div><b class="disp">Der Krampus kommt!</b><span>${esc(c.sideName(V.krampus.side))} schickt ihn los: <b>${esc(krWho(c, V.krampus.target))}</b> ${esc(krTv(V.krampus.kind, V.krampus.target))}</span></div></div>`
        : F ? `<p class="krhint">${ic('krampus')}<span>${c.solo ? `Alle hinter ${esc(krBehind(c, F.leaders))}` : esc(c.teamName(F.leaders[0] === '0' ? 1 : 0))} ${c.solo ? 'dürfen' : 'darf'} jetzt den Krampus-Joker ziehen.</span></p>` : '';
      main = `<div class="intro"><div class="art">${c.art(g)}</div><div class="txt"><h1 class="disp h-xl">${esc(g.title)}</h1><p class="sub" style="text-align:left">${esc(g.shownRules || g.rules)}</p><div class="row" style="gap:1.6cqw"><span class="pill"${(St => St.any && St.close ? ` data-flame="#FF8A3D"` : '')(c.standing())}>${g.finale ? 'Es geht um den Gesamtsieg' : c.round ? (V.stages ? 'Die Schnellsten: 3, 2 und 1 Punkt' : g.type === 'quick' ? '1 Punkt pro Frage' : '1 Punkt pro gewonnener Runde') : 'Um ' + pts(V.g + 1)}</span><span class="meta">Spiel ${V.g + 1} von ${V.show.total} · ${esc(g.cat)}</span></div>${Kn ? '' : kr}</div></div>${Kn ? kr : ''}`;
      if (g.finale && c.headMax) main += `<p class="sub hstart">Wer startet wann?</p>` + huntRows(c, k => (V.finale.delays || {})[k], x => x.w ? ['', `nach ${x.w} s`] : ['go', 'sofort']);
      if (g.finale) cls += ' finale';
    } else if (V.phase === 'play' || V.phase === 'reveal') {
      const rev = V.phase === 'reveal', R = V.res;
      // Auflösung: unter jeder Antwort stehen die Namen derer, die sie getippt haben (bei Liedern mit Platz und Punkten)
      const picked = R && R.players && Object.values(R.players).some(r => 'pick' in r);
      const pickers = k => !picked ? [] : c.joined.filter(p => R.players[p.id] && R.players[p.id].pick === k).sort((a, b) => (R.players[a.id].place || 99) - (R.players[b.id].place || 99));
      const chip = p => { const r = R.players[p.id]; return `<span class="pick${r.pts ? ' top' : ''}" style="background:${c.pc(p)}">${r.place ? `<b class="num">${r.place}.</b> ` : ''}${esc(p.name)}${r.pts ? ` <b class="num">+${r.pts}</b>` : ''}</span>`; };
      const whos = k => rev && picked ? `<span class="whos">${pickers(k).map(chip).join('')}</span>` : '';
      const optsHTML = () => `<div class="opts${rev && picked ? ' rv' : ''}">${it.o.map((o, k) => `<div class="opt ${rev ? (k === it.a ? 'right' : 'dim') : ''}"><span class="L">${'ABCD'[k]}</span><span class="ot">${it.audio ? mixHTML(o) : esc(o)}</span>${whos(k)}</div>`).join('')}</div>`;
      const eq = () => rev ? '' : `<div class="eq ${now() < V.musicUntil ? '' : 'still'}">${'<i></i>'.repeat(11)}</div>`;
      // Lieder in drei Häppchen: 3, 5 und 10 Sekunden. Wer zuerst richtig tippt, bekommt die meisten Punkte.
      const stg = V.stages && (it.yt || it.audio) ? V.stages : null;
      const stages = () => !stg || rev ? '' : `<div class="stages" data-k="st-${V.mstage || 0}">${stg.map((x, k) => `<span class="${(V.mstage || 0) > k ? 'on' : ''}${(V.mstage || 0) === k + 1 ? ' now' : ''}"><b class="num">${x}</b> s</span>`).join('')}<em>${V.mstage ? 'Schnell tippen: 3, 2 oder 1 Punkt für die Ersten' : 'Gleich geht es los. Erst ' + (it.video ? 'ansehen' : 'hören') + ', dann tippen!'}</em></div>`;
      if (g.type === 'music') { if (stg) cls = 'staged'; main = `<p class="q">${it.audio ? 'Welcher Text, welche Melodie?' : it.yt ? 'Welches Lied ist das?' : 'Welches Lied spielt die Spieluhr?'}</p>` + eq() + stages() + optsHTML(); }
      else if (g.type === 'reveal') { cls = 'rev';
        const pr = c.revealProgress(), b = V.buzz && c.player(V.buzz), order = W.SQ.tileOrder(V.g * 10 + V.i), shown = Math.floor(pr * 40);
        // Zwei Arten aufzudecken, beide in Quadraten: Kacheln verschwinden, oder grobe Pixel werden immer feiner
        const px = it.mode === 'pixel' && !rev ? W.SQ.pixelCols(pr) : 0;
        main = `<div class="puzzle"><img src="${esc(it.img)}" alt="">${px ? `<canvas class="px" data-k="px-${V.g}-${V.i}" data-src="${esc(it.img)}" data-cols="${px}"></canvas>` : ''}${it.mode !== 'pixel' ? `<div class="tiles">${order.map(k => `<i class="${k < shown ? 'off' : ''}"></i>`).join('')}</div>` : ''}</div>`
          + (rev ? '' : `<div class="bar"><b style="width:${(pr * 100).toFixed(1)}%"></b></div>` + (b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">${esc(g.ask || 'Wer ist das?')} Buzzer drücken!</p>`)); }
      else if (g.type === 'mc') { if (stg) cls = 'staged'; main = `<p class="q">${esc(it.q)}</p>` + (it.yt && !it.video ? eq() : '') + stages() + optsHTML(); }
      else if (g.type === 'tf') main = `<p class="q">${esc(it.q)}</p><div class="tf${rev && picked ? ' rv' : ''}">${[true,false].map(v => `<div class="opt ${rev ? (v === it.a ? 'right' : 'dim') : ''}"><span class="ot">${ic(v ? 'check' : 'cross')} ${v ? 'Wahr' : 'Gelogen'}</span>${whos(v ? 1 : 0)}</div>`).join('')}</div>`;
      else if (g.type === 'buzz' && g.cipher) { cls = 'cipher'; const b = V.buzz && c.player(V.buzz), e = (V.pauseAt || now()) - V.playStart - (V.paused || 0), tipIn = Math.ceil(((V.consts.TIP_MS || 20000) - e) / 1000);
        // Verschlüsselt: der Satz in Lautschrift, nach 20 Sekunden ein Tipp, bei der Auflösung der echte Satz darunter
        main = `<div class="cipher-card"><span class="cipher-tag">Verschlüsselt</span><p class="q cq">${esc(it.q)}</p></div>`
          + (it.tip ? (rev || tipIn <= 0 ? `<p class="sub tip" data-k="tip-${V.g}-${V.i}">${ic('star')} Tipp: ${esc(it.tip)}</p>` : `<p class="sub small muted num">Tipp in ${tipIn} s</p>`) : '')
          + (rev ? '' : b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">${esc(g.ask || 'Laut vorlesen! Welcher Satz ist das?')} Buzzer drücken!</p>`); }
      else if (g.type === 'buzz' && it.hints) { cls = 'hinted'; const b = V.buzz && c.player(V.buzz), H = c.hintInfo();
        main = `<ol class="hints">${H.all.slice(0, H.n).map((h, k) => `<li class="${k === H.n - 1 && !rev ? 'now' : ''}" data-k="hint-${V.g}-${V.i}-${k}"><b class="num">${k + 1}</b><span>${esc(h)}</span></li>`).join('')}</ol>`
          + (rev ? '' : b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">${esc(g.ask || 'Wer weiß es?')} Buzzer drücken!</p><p class="sub small muted num">Hinweis ${H.n} von ${H.all.length}</p>`); }
      else if (g.type === 'buzz') { const b = V.buzz && c.player(V.buzz);
        main = `<p class="q">${esc(it.q)}</p>` + (rev ? '' : b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">Wer weiß es? Buzzer drücken!</p>`); }
      else if (g.type === 'estimate') main = `<p class="q">${esc(it.q)}</p>` + (rev ? '' : `<p class="sub">Tippt eure Schätzung ins Handy.</p>`);
      else if (g.type === 'trend') { cls = 'trend';
        // Auflösung: alle gezeichneten Linien dünn in Spielerfarbe, die Siegerlinie kräftig, dann die echte Kurve
        const L = rev && R ? c.joined.filter(p => R.players[p.id] && R.players[p.id].line).sort((a, b) => (R.players[a.id].ok ? 1 : 0) - (R.players[b.id].ok ? 1 : 0)).map(p => { const r = R.players[p.id]; return { v: r.line, col: c.ink(p), w: r.ok ? 7 : 4, op: r.ok ? 1 : .6, cls: r.ok ? 'win' : '', name: r.ok || c.joined.length <= 8 ? p.name : '' }; }) : [];
        const chart = `<div class="tgbox" data-k="tg-${V.g}-${V.i}-${rev ? 1 : 0}">${trendSVG(it, { lines: L, real: rev, h: rev && !it.why ? 460 : 400 })}${rev && it.src ? `<p class="sub small tsrc">Quelle: ${esc(it.src)}</p>` : ''}</div>`;
        // Auflösung: Kurve links, rechts wer am nächsten dran war (die Liste setzt der Auflösungsteil unten ein)
        main = `<p class="q tq">${esc(it.q)}</p>` + (rev ? `${it.why ? `<p class="sub twhy">${esc(it.why)}</p>` : ''}<div class="trv">${chart}<div class="trside"><!--trside--></div></div>`
          : chart + `<p class="sub num">Wie geht es weiter? Zeichnet es auf dem Handy. · <span class="nw">${c.answeredCount()}</span></p>`); }
      else if (g.type === 'stop10') { const e = c.elapsed();
        main = rev ? `<h1 class="disp h-l">Stopp bei 10</h1>` : `<div class="clock">${e < 3000 ? (Math.max(0, e) / 1000).toFixed(2).replace('.', ',') : '?,??'}</div><p class="sub">${e < 3000 ? 'Die Uhr läuft …' : 'Jetzt im Kopf weiterzählen und bei 10 stoppen.'}</p>`; }
      else if (g.type === 'sort') main = `<p class="q">${esc(it.q)}</p>` + (rev ? '' : `<div class="sortlist">${it.start.map(k => `<div>${esc(it.list[k])}</div>`).join('')}</div>`);
      else if (g.type === 'quick') { const q = c.quickAt(), qs = it.qs || [];
        if (rev) { const Q = (V.res && V.res.quick) || {}, dk = qs.findIndex(x => x.draw);
          // Galerie nur, wenn wirklich jemand gemalt hat, sonst bleibt die Liste mittig statt neben einer leeren Spalte
          const drew = dk < 0 ? [] : c.joined.filter(p => (Q[p.id] || {})[dk]);
          const gal = !drew.length ? '' : `<div class="gallery">${drew.map(p => { const r = Q[p.id][dk]; return `<figure class="${r.ok ? 'ok' : ''}" style="--c:${c.pc(p)}">${drawSVG(r.v)}${r.ok ? `<span class="okb">${ic('check')}</span>` : ''}<figcaption><span>${esc(p.name)}</span></figcaption></figure>`; }).join('')}</div>`;
          const list = `<ol class="qlist">${qs.map(x => `<li><span>${esc(x.q)}</span><b>${x.draw ? 'siehe Bilder' : esc(x.o ? x.o[x.a] : (x.acc || [])[0])}</b></li>`).join('')}</ol>`;
          main = `<h1 class="disp h-l">${esc(g.title)}</h1>` + (gal ? `<div class="qrev">${list}${gal}</div>` : list); }
        else if (q.over) main = `<h1 class="disp h-l">Geschafft!</h1><p class="sub">Alle ${q.n} Fragen sind durch. Gleich kommt die Auflösung.</p>`;
        else { const x = qs[q.k];
          main = `<span class="pill num" data-k="qk-${q.k}">Frage ${q.k + 1} von ${q.n}</span>${x.img && !W.SQ.badImg.has(x.img) ? `<div class="qimg" data-k="qi-${q.k}"><img src="${esc(x.img)}" alt="" onerror="SQ.badImg.add(this.getAttribute('src'));this.parentNode.style.display='none'"></div>` : ''}<p class="q" data-k="qq-${q.k}">${esc(x.q)}</p>`
            + (x.draw ? `<div class="drawhint">${ic('edit')}<span>Jetzt auf dem Handy malen!</span></div>` : x.o ? `<div class="opts">${x.o.map((o, k) => `<div class="opt"><span class="L">${'ABCD'[k]}</span>${esc(o)}</div>`).join('')}</div>` : `<p class="sub">Antwort ins Handy tippen</p>`)
            + `<p class="sub num">${q.n1} von ${c.joined.length} haben geantwortet</p>`; } }
      else if (g.type === 'search') { const Se = V.search || {}, F = Se.found || [], sec = ms => (ms / 1000).toFixed(1).replace('.', ',');
        // Der Wald auf dem Fernseher ist nur Kulisse (jedes Handy hat die Zahlen anders verteilt). Bei der Auflösung leuchtet die gesuchte Zahl.
        const forest = `<div class="forest tvf" data-forest="tv-${V.g}-${V.i}-${V.playStart}" data-n="${Se.n || 100}" data-mode="${rev ? 'reveal' : 'deco'}" data-target="${Se.target || (R && R.target) || ''}" aria-hidden="true"></div>`;
        main = rev ? `<div class="srch">${forest}<div class="srch-side"><p class="sub">Gesucht war</p><div class="treeno disp">${Se.target || (R && R.target) || '?'}</div></div></div>`
          : `<div class="srch">${forest}<div class="srch-side"><p class="sub">Findet den Baum mit der Zahl</p><div class="treeno disp" data-k="sn-${Se.target}" data-flame="#FF8A3D" data-flame-h="l">${Se.target || '?'}</div>`
            + `<ol class="srch-found">${F.slice(0, 6).map((x, k) => { const q = c.player(x.id); return q ? `<li data-k="sf-${x.id}" style="--c:${c.pc(q)}"><span class="rk num">${k + 1}</span><span class="dot" style="background:${c.pc(q)}">${c.pi(q)}</span><b>${esc(q.name)}</b><span class="num">${sec(x.ms)} s</span></li>` : ''; }).join('')}</ol>`
            + `<p class="sub num">${F.length} von ${c.joined.length} haben ihn gefunden</p></div></div>`; }
      else if (g.type === 'react') {
        if (rev) main = `<h1 class="disp h-l">${esc(g.title)}</h1>`;
        else if (c.fired()) main = `<div class="react go" data-k="go">${ic(g.wait ? 'quick' : 'react')}<span class="disp">Jetzt!</span></div><p class="sub num">${c.answeredCount().replace('geantwortet', 'gedrückt')}</p>`;
        else main = `<div class="react wait" data-k="wait">${ic(g.wait ? 'quick' : 'react')}<span class="disp">${esc(g.wait || 'Die Plätzchen backen …')}</span></div><p class="sub">${g.wait ? 'Erst drücken, wenn es „Jetzt!“ heißt. Wer zu früh drückt, fliegt raus.' : 'Erst drücken, wenn es „Jetzt!“ heißt. Wer zu früh drückt, verbrennt sie.'}</p><p class="sub num">${c.answeredCount().replace('geantwortet', 'gedrückt')}</p>`; }
      else if (PUSH_TYPES.includes(g.type)) { const left = Math.max(0, V.consts.TAP_MS - c.elapsed()), max = Math.max(g.type === 'shake' ? 30 : 60, ...c.joined.map(p => V.taps[p.id] || 0));
        main = `<h1 class="disp h-l">${rev ? (g.type === 'shake' ? 'Wer hat geschüttelt?' : 'Wer hat geschoben?') : left > 0 ? (g.type === 'shake' ? 'Schüttelt! Noch ' : 'Noch ') + Math.ceil(left / 1000) + ' Sekunden' : 'Zeit um!'}</h1><div class="lanes">${c.joined.map(p => { const n = V.taps[p.id] || 0, pct = 5 + 82 * n / max, win = rev && R && R.players[p.id] && R.players[p.id].ok; return `<div class="lane${win ? ' win' : ''}" data-k="ln-${p.id}"><span class="nm"><span class="nmt">${esc(p.name)}</span><span class="num">${n}</span></span><span class="track"><span class="goal">${ic(g.type === 'shake' ? 'flake' : 'flag')}</span><span class="sled" style="left:${pct}%;background:${c.pc(p)}">${c.pi(p)}</span></span></div>`; }).join('')}</div>`; }
      else if (g.finale) { const H = V.hunt || {}, e = c.elapsed(), W = H.winner && c.player(H.winner), cl = (H.claims || []).map(c.player).filter(Boolean);
        cls += ' finale';
        if (rev) main = `<p class="sub">Gesucht war Baum</p><div class="treeno disp">${H.target || '?'}</div>` + (W ? `<div class="who" style="background:${c.pc(W)}" data-flame="${c.pc(W)}">${c.pi(W)} ${esc(W.name)} hat ihn gefunden!</div><p class="sub num">nach ${c.clock((V.champ && V.champ.ms) || 0)} Minuten</p>`
          : `<p class="sub">Niemand hat ihn gefunden. Jetzt entscheiden die Punkte.</p>`);
        // Erst herunterzählen, dann kommt die Zahl
        else if (e < 0) main = `<p class="sub">Alle bereit? Gleich kommt die Zahl</p><div class="treeno disp num" data-k="ld-${Math.ceil(-e / 1000)}">${Math.ceil(-e / 1000)}</div>` + huntRows(c, c.huntWait, x => x.w ? ['', `nach ${x.w} s`] : ['go', 'sofort']);
        else main = `<p class="sub">Sucht den Baum mit der Zahl</p><div class="treeno disp" data-k="tn-${H.target}" data-flame="#FF8A3D" data-flame-h="l">${H.target || '?'}</div>`
          + (cl.length ? `<div class="hclaim" data-k="cl-${cl[0].id}" style="--c:${c.pc(cl[0])}"><b class="disp">${esc(cl[0].name)} ruft: Gefunden!</b><span>${cl.length > 1 ? `Danach: ${esc(c.names(cl.slice(1)))}` : 'Zeig den Baum her!'}</span></div>` : '')
          + huntRows(c, c.huntWait, x => { const l = c.huntLeft(x.k); return l > 0 ? ['wait', `noch ${Math.ceil(l / 1000)} s`] : ['go', 'sucht!']; }) + `<p class="sub num">${c.clock(e)}</p>`; }
      else if (g.type === 'hunt') { const H = V.hunt || {}, e = Math.max(0, c.elapsed()), mm = `${Math.floor(e / 60000)}:${String(Math.floor(e / 1000) % 60).padStart(2, '0')}`;
        const who = c.solo ? c.joined.map(p => ({ k: p.id, name: p.name, col: c.pc(p), icon: c.pi(p) })) : [0, 1].map(t => ({ k: t, name: c.teamName(t), col: c.tcol(t), icon: c.tic(t) }));
        const rows = who.slice().sort((a, b) => c.huntWait(a.k) - c.huntWait(b.k)).slice(0, 10).map(x => { const l = c.huntLeft(x.k);
          return `<div class="hrow ${l > 0 ? 'wait' : 'go'}" style="--c:${x.col}"><span class="dot">${x.icon}</span><b>${esc(x.name)}</b><span class="num">${l > 0 ? 'startet in ' + Math.ceil(l / 1000) + ' s' : 'sucht!'}</span></div>`; }).join('');
        const W = H.winner && c.player(H.winner);
        main = rev ? `<p class="sub">Baum</p><div class="treeno disp">${H.target || '?'}</div>${W ? `<div class="who" style="background:${c.pc(W)}" data-flame="${c.pc(W)}">${c.pi(W)} ${esc(W.name)} hat ihn gefunden!</div>` : ''}`
          : `<p class="sub">Sucht den Baum mit der Nummer</p><div class="treeno disp" data-k="tn-${H.target}" data-flame="#FF8A3D" data-flame-h="l">${H.target || '?'}</div><div class="hunt">${rows}</div><p class="sub num">Läuft seit ${mm}</p>`; }
      else if (g.type === 'draw') { const pa = c.painter(), b = V.buzz && c.player(V.buzz), left = c.drawLeft(), D = V.draw || {};
        main = (rev ? '' : `<p class="sub">${pa ? `<b style="color:${c.ink(pa)}">${esc(pa.name)}</b> malt …` : 'Niemand malt'} · <span class="num">${left > 0 ? Math.ceil(left / 1000) + ' s' : 'Zeit um!'}</span></p>`)
          + `<div class="easel">${drawSVG(D.st)}</div>`
          + (rev ? '' : `<div class="bar"><b style="width:${(left / (((D.secs) || 60) * 10)).toFixed(1)}%"></b></div>` + (b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">Was ist das? Buzzer drücken!</p>`)); }
      else if (g.type === 'who') { const Wh = V.who || {};
        if (rev || Wh.stage === 'guess') { const n = c.joined.filter(p => p.id !== Wh.author && c.answered(p.id)).length;
          main = `<p class="sub">${esc(it.q)}</p><div class="whotext">„${esc(Wh.text || (R && R.text) || '')}“</div>` + (rev ? '' : `<p class="sub">Wer hat das geschrieben? Tippt es auf dem Handy an.</p><p class="sub num">${n} haben getippt</p>`); }
        else main = `<p class="q">${esc(it.q)}</p><p class="sub">Schreibt eure Antwort heimlich ins Handy. Niemand darf spicken!</p><p class="sub num">${(Wh.wrote || []).length} von ${c.joined.length} haben geschrieben</p>`; }
      else if (g.type === 'act') { const pa = c.painter(), b = V.buzz && c.player(V.buzz), left = c.drawLeft(), D = V.draw || {}, H = howOf(it);
        const emo = (D.emo || (R && R.emo) || '');
        main = (rev ? '' : `<p class="sub">${pa ? `<b style="color:${c.ink(pa)}">${esc(pa.name)}</b> ${H.verb}` : 'Niemand ist dran'} · <span class="num">${left > 0 ? Math.ceil(left / 1000) + ' s' : 'Zeit um!'}</span></p>`)
          + `<div class="actcard${it.how === 'emoji' ? ' emoji' : ''}" data-k="act-${V.g}-${V.i}">${it.how === 'emoji' ? `<div class="emo" data-k="emo-${esc(emo)}">${emo ? esc(emo) : `<span class="wait">${ic('act')}<span>${pa ? esc(pa.name) + ' sucht' : 'Gleich kommen'} drei Emojis aus …</span></span>`}</div>` : `${ic(H.icon)}<b class="disp">${H.label}</b>`}${it.hint ? `<span class="hint">${esc(it.hint)}</span>` : ''}</div>`
          + (rev ? '' : `<div class="bar"><b style="width:${(left / (((D.secs) || 60) * 10)).toFixed(1)}%"></b></div>` + (b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">Wer es weiß: Buzzer drücken!</p>`)); }
      else if (g.type === 'bet') { const B = V.bet || {}, keys = c.sideKeys().filter(k => (B.jar || {})[k] !== undefined || (R && R.bet && R.bet[k]));
        const piles = k => keys.map(key => { const n = (((R && R.bet && R.bet[key]) || {}).alloc || [])[k] || 0; return n ? `<span class="pile" style="--c:${c.sideCol(key)}">${c.sideIcon(key)}<b class="num">${n}</b>${c.solo ? `<span class="pn">${esc(c.sideName(key))}</span>` : ''}</span>` : ''; }).join('');
        main = `<p class="q">${esc(it.q)}</p><div class="opts bet">${it.o.map((o, k) => `<div class="opt ${rev ? (k === it.a ? 'right' : 'dim') : ''}"><span class="L">${'ABCD'[k]}</span><span class="ot">${esc(o)}</span>${rev ? `<span class="piles">${piles(k)}</span>` : ''}</div>`).join('')}</div>`;
        if (!rev) main += `<div class="jars">${keys.map(k => `<span class="jar ${(B.locked || {})[k] ? 'ok' : ''}" style="--c:${c.sideCol(k)}">${ic('bet')}<b>${esc(c.sideName(k))}</b><span class="num">${(B.jar || {})[k] || 0}</span>${(B.locked || {})[k] ? ic('check') : `<span class="small">${(B.jar || {})[k] ? 'setzt …' : 'leer'}</span>`}</span>`).join('')}</div>`;
        else if (R && R.bet) { const best = Math.max(0, ...keys.map(k => R.bet[k].kept)), top = keys.filter(k => R.last && best > 0 && R.bet[k].kept === best);
          main += `<div class="jars">${keys.map(k => `<span class="jar ${R.bet[k].kept ? 'ok' : 'gone'}${top.includes(k) ? ' win' : ''}" style="--c:${c.sideCol(k)}"${top.includes(k) ? ` data-flame="${c.sideCol(k)}" data-flame-h="s"` : ''}>${ic('bet')}<b>${esc(c.sideName(k))}</b><span class="num">${R.bet[k].kept} von ${R.bet[k].before}</span></span>`).join('')}</div>`
            + `<p class="sub">${R.last ? (top.length ? `Die meisten Plätzchen: <b>${esc(c.sidesName(top))}</b>` : 'Alle Dosen sind leer!') : 'So viele Plätzchen gehen in die nächste Frage.'}</p>`; } }
      else if (g.type === 'bluff') { const Bl = V.bluff || {};
        if (rev && R && R.opts) main = `<p class="q">${gapHTML(it.q, R.answer)}</p><div class="bopts${bsize(R.opts.length, true)}">${R.opts.map((o, k) => `<div class="opt ${o.truth ? 'right' : 'dim'}"><span class="L">${LET[k]}</span><span class="ot">${esc(o.t)}<small>${o.truth ? 'Die Wahrheit' : 'geflunkert von ' + esc(c.names(o.by.map(c.player).filter(Boolean)))}</small></span><span class="piles">${o.picked.map(id => c.player(id)).filter(Boolean).map(p => `<span class="pick" style="background:${c.pc(p)}">${esc(p.name)}</span>`).join('')}</span></div>`).join('')}</div>`;
        else if (Bl.stage === 'vote') main = `<p class="q">${gapHTML(it.q)}</p><div class="bopts${bsize((Bl.opts || []).length)}">${(Bl.opts || []).map((o, k) => `<div class="opt"><span class="L">${LET[k]}</span><span class="ot">${esc(o.t)}</span></div>`).join('')}</div><p class="sub">Was ist die Wahrheit? Tippt es auf dem Handy an.</p><p class="sub num">${c.answeredCount().replace('geantwortet', 'getippt')}</p>`;
        else main = `<p class="q">${gapHTML(it.q)}</p><p class="sub">Erfindet heimlich eine falsche Antwort, die echt klingt!</p><p class="sub num">${(Bl.wrote || []).length} von ${c.joined.length} haben geflunkert</p>`; }
      else if (g.type === 'live') { const left = Math.max(0, (it.seconds || 60) * 1000 - c.elapsed()), secs = Math.ceil(left / 1000), m = Math.floor(secs / 60), s = secs % 60;
        main = rev ? `<h1 class="disp h-l">${esc(g.title)}</h1>` : `<div class="clock">${left > 0 ? `${m}:${String(s).padStart(2, '0')}` : 'Zeit!'}</div><p class="sub">${esc(g.shownRules || g.rules)}</p>`; }
      if (!rev && ANSWER_TYPES.includes(g.type) && !['react', 'trend'].includes(g.type)) main += `<p class="sub num">${c.answeredCount()}</p>`;
      if (rev && R) {
        if (R.team && !c.solo) main += `<p class="sub num teamshare">${shareLine(R, c)}</p>`;
        if (g.type !== 'quick' && g.type !== 'bluff' && g.type !== 'trend' && !(g.type === 'hunt' && V.hunt && V.hunt.winner)) main += `<div class="sol">${solLabel(g.type)}${g.type === 'sort' ? String(R.answer).split(/\s*·\s*/).map(x => `<span class="nw">${esc(x)}</span>`).join(' · ') : esc(R.answer)}</div>`;
        const listed = c.joined.filter(p => R.players[p.id] && !R.players[p.id].watch), none = listed.filter(p => /^(keine Antwort|nicht gebuzzert|nicht getippt|nicht gedrückt|nicht gezeichnet|nicht gesucht)$/.test(R.players[p.id].text));
        const noneLine = () => none.length && none.length < listed.length ? `<p class="sub small none">Ohne Antwort: ${esc(c.names(none))}</p>` : '';
        if (picked) {
          // Wer was getippt hat, steht schon an den Antworten. Bei Liedern dazu die Punkte der Runde.
          if (R.award && !c.solo) main += `<p class="sub num">Punkte dieser Runde: ${[0, 1].map(t => `<span class="nw">${esc(c.teamName(t))} +${R.inc[t] || 0}</span>`).join(' · ')}</p>`;
          if (R.award && !R.rank.length) main += `<p class="sub">Niemand lag richtig.</p>`;
          main += noneLine();
        } else if (g.type === 'bluff') {
          // Flunkern: wer was getippt hat, steht an den Antworten; hier nur die Punkte der Runde
          const P = listed.filter(p => R.pts && R.pts[p.id]).sort((a, b) => R.pts[b.id] - R.pts[a.id]);
          main += `<p class="sub num">${P.length ? 'Punkte: ' + P.map(p => `<span class="nw">${esc(p.name)} +${R.pts[p.id]}</span>`).join(' · ') : 'Diesmal gab es keine Punkte.'}</p>`;
        } else if (BUZZ_TYPES.includes(g.type)) {
          // Buzzer-Spiele: nur wer es wusste und wer danebenlag, nicht die ganze Liste
          const ok = listed.filter(p => R.players[p.id].ok && R.painter !== p.id), bad = listed.filter(p => /falsch/.test(R.players[p.id].text));
          main += `<p class="sub">${ok.length ? `Richtig: <b>${esc(c.names(ok))}</b>` : 'Niemand hat es erraten.'}${bad.length ? ` · Daneben: ${esc(c.names(bad))}` : ''}</p>`;
        } else if (g.type === 'trend') {
          // Statistik raten: Rangliste nach mittlerer Abweichung
          const tl = listed.filter(p => typeof R.players[p.id].miss === 'number').sort((a, b) => R.players[a.id].miss - R.players[b.id].miss);
          const W = tl.filter(p => R.players[p.id].ok), cap = V.games[V.g].items[V.i].why ? 5 : 7;
          const best = W.length ? R.players[W[0].id].text.split(' · ')[0] : '';
          const side = `<div class="sol">${solLabel(g.type)}${esc(W.length ? c.names(W) : 'niemand')}${best ? `<small>${esc(best)}</small>` : ''}</div><p class="sub small trh">Treffer: 100 % heißt genau auf der Linie</p><ol class="estl trl">${tl.slice(0, cap).map(p => { const r = R.players[p.id]; return `<li class="${r.ok ? 'win' : ''}"><span class="dot" style="background:${c.pc(p)}">${c.pi(p)}</span><b>${esc(p.name)}</b><span class="num">${r.hit} %</span></li>`; }).join('')}${tl.length > cap ? `<li class="more">+${tl.length - cap} weitere</li>` : ''}</ol>` + noneLine();
          main = main.replace('<!--trside-->', side);
        } else if (g.type === 'estimate') {
          // Schätzen: alle Tipps sortiert, wer am nächsten dran war, steht oben
          const est = listed.filter(p => typeof R.players[p.id].val === 'number').sort((a, b) => Math.abs(R.players[a.id].val - it.a) - Math.abs(R.players[b.id].val - it.a));
          main += `<ol class="estl${est.length > 8 ? ' two' : ''}">${est.map(p => { const r = R.players[p.id]; return `<li class="${r.ok ? 'win' : ''}"><span class="dot" style="background:${c.pc(p)}">${c.pi(p)}</span><b>${esc(p.name)}</b><span class="num">${esc(r.text)}</span></li>`; }).join('')}</ol>` + noneLine();
        } else if (g.type === 'hunt') {
          // Baum-Jagd: der Name steht schon groß unter dem Baum, sonst hat ihn niemand gefunden
        } else if (!R.live && !PUSH_TYPES.includes(g.type) && g.type !== 'bet' && g.type !== 'bluff') {
const soft = SOFT.includes(g.type), winLbl = soft ? 'Rundensieg' : 'Richtig';
          // 5 Leichte: jede Frage gibt einen Punkt
          if (g.type === 'quick' && R.award && !c.solo) main += `<p class="sub num">Punkte dieser Runde: ${[0, 1].map(t => `<span class="nw">${esc(c.teamName(t))} +${R.inc[t] || 0}</span>`).join(' · ')}</p>`;
          // Reihenfolge wie im Ergebnis: Reaktion und Suche nach Zeit, Stopp bei 10 nach Abstand, sonst nach Zahl der Richtigen
          const val = p => { const x = parseFloat(R.players[p.id].text.replace(',', '.')); return isNaN(x) ? 1e9 : g.type === 'stop10' ? Math.abs(x - 10) : g.type === 'sort' || g.type === 'quick' ? -x : g.type === 'who' ? 0 : x; };
          // Suchen: nur wer den Baum gefunden hat
          const lost = p => g.type === 'search' && /^nicht/.test(R.players[p.id].text);
          // Gewinner zuerst, ohne Antwort weglassen (steht kurz darunter), höchstens 12 Karten
          const show = listed.filter(p => !none.includes(p) && !lost(p)).sort((a, b) => (R.players[b.id].ok ? 1 : 0) - (R.players[a.id].ok ? 1 : 0) || val(a) - val(b)), cap = g.type === 'search' ? 6 : 12;
          main += `<div class="cards">${show.slice(0, cap).map(p => { const r = R.players[p.id];
            // Rotes „Daneben“ nur, wer wirklich falsch getippt hat. Wer bloß langsamer war oder beim Raten der Autor ist, bekommt kein Kreuz.
            const pt = g.type === 'quick', lbl = pt ? (R.award && c.solo && R.award[p.id] ? '+' + R.award[p.id] : '') : r.ok ? winLbl : soft || p.id === R.author ? '' : 'Daneben';
            const chip = lbl ? `<span class="res ${r.ok ? 'y' : 'n'}">${pt ? '' : ic(r.ok ? 'check' : 'cross')} <span class="rl${pt ? ' keep' : ''}">${lbl}</span></span>` : '';
            return `<div class="pcard${soft ? ' val' : ''}"><span class="dot" style="background:${c.pc(p)}">${c.pi(p)}</span><b>${esc(p.name)}</b><span class="t">${esc(r.text)}</span>${chip}</div>`; }).join('')}${show.length > cap ? `<div class="pcard more">+${show.length - cap}</div>` : ''}</div>` + noneLine();
        }
      }
    } else if (V.phase === 'result' && g.type === 'bet' && V.bet) { const J = V.bet.jar || {}, keys = c.sideKeys().filter(k => J[k] !== undefined);
      const best = Math.max(0, ...keys.map(k => J[k])), top = keys.filter(k => best > 0 && J[k] === best);
      main = `<h1 class="disp h-l">${esc(g.title)}</h1>` + (c.solo ? `<ol class="podium">${keys.slice().sort((a, b) => J[b] - J[a]).slice(0, 5).map((k, n) => `<li style="--c:${c.sideCol(k)}"><span class="rk num">${n + 1}</span><b>${esc(c.sideName(k))}</b><span class="num">${J[k]} Plätzchen</span></li>`).join('')}</ol>`
        : `<p class="rscore">${[0,1].map(t => `<span class="tm" style="--c:${c.tcol(t)}">${c.tic(t)}${esc(c.teamName(t))}</span>`).join(`<b class="disp num" aria-label="${J[0] || 0} zu ${J[1] || 0} Plätzchen">${J[0] || 0} : ${J[1] || 0}</b>`)}</p>`)
        + `<p class="sub">${top.length ? `Die meisten Plätzchen: <b>${esc(c.sidesName(top))}</b>.` : 'Alle Dosen sind leer.'} ${c.round ? '' : `Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.`}</p>`;
    } else if (V.phase === 'result') {
      if (c.solo) { const L = c.gameLeaders(); main = `<h1 class="disp h-l">${esc(g.title)}</h1><p class="sub">${L.length ? c.round ? `Das Spiel geht an <b>${esc(c.names(L))}</b> mit ${pts((V.pwins || {})[L[0].id]).replace(/Punkte$/, 'Punkten')}.` : `Die meisten Runden: <b>${esc(c.names(L))}</b> (${(V.pwins || {})[L[0].id]}).` : c.round ? 'Diesmal hat niemand gepunktet.' : 'Diesmal hat niemand eine Runde gewonnen.'} ${c.round ? '' : `Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.`}</p>`; }
      else { const [a, b] = V.itemWins;
        // Titel und Spielstand getrennt, sonst liest sich „Stopp bei 10: 0 : 0“ wie eine Uhrzeit
        main = `<h1 class="disp h-l">${esc(g.title)}</h1>` + (a + b
          ? `<p class="rscore">${[0,1].map(t => `<span class="tm" style="--c:${c.tcol(t)}">${c.tic(t)}${esc(c.teamName(t))}</span>`).join(`<b class="disp num" aria-label="${a} zu ${b} Runden">${a} : ${b}</b>`)}</p><p class="sub">${c.round ? (a === b ? 'Gleichstand in diesem Spiel.' : `Das Spiel geht an <b>${esc(c.teamName(a > b ? 0 : 1))}</b>.`) : `Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.`}</p>`
          : `<p class="sub">Diesmal hat kein Team eine Runde gewonnen. ${c.round ? '' : `Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.`}</p>`); }
    }
    // Anstoßen auf den Sieger des Spiels (einmal pro Show, nach der Mitte)
    if (V.phase === 'result' && V.toast) { sub = '-to'; main += `<div class="cheers"><span class="cl" aria-hidden="true">${ic('glass')}${ic('glass')}</span><span><b class="disp">Hebt die Gläser!</b>${esc(c.toastTo())}</span></div>`; }
    if (V.phase === 'final' && V.ceremony) { const C = V.ceremony, X = C.cur, p = c.player(X.id) || { name: '?' };
      // Finale Siegerehrung: jede Person bekommt ihren Auftritt mit allem, was sie heute geschafft hat
      sub = '-c' + C.k;
      main = `<div class="cer${X.win ? ' win' : ''}" style="--c:${c.pc(p)}"><span class="pill">${X.win ? (c.solo ? 'Platz 1 · Gesamtsieg' : `${esc(c.teamName(p.team))} · Siegerteam`) : c.solo ? `Platz ${X.place}` : esc(c.teamName(p.team))}</span><h1 class="disp h-xl">${esc(p.name)}</h1>${c.solo ? `<p class="sub num">${pts(c.ps(p))}</p>` : ''}</div>`
        + `<ul class="awards n${X.items.length}" style="--c:${c.pc(p)}">${X.items.map(a => `<li><span class="aw-ic">${ic(a.icon)}</span>${a.title ? `<span class="aw-t">${esc(a.title)}</span>` : ''}<b class="${a.title ? '' : 'solo'}">${esc(a.text)}</b></li>`).join('')}</ul>`;
    } else if (V.phase === 'final' && V.awards) {
      // Auszeichnungen: wer hat heute was am besten gekonnt? Der Spielleiter blendet sie im Finale ein.
      sub = '-aw';
      main = `<h1 class="disp h-l">Die Auszeichnungen</h1><ul class="awards n${V.awards.length}">${V.awards.map(a => { const W = a.who.map(c.player).filter(Boolean);
        return `<li style="--c:${c.pc(W[0])}"><span class="aw-ic">${ic(a.icon)}</span><span class="aw-t">${esc(a.title)}</span><b>${esc(c.names(W))}</b><span class="aw-s">${esc(a.text)}</span></li>`; }).join('')}</ul>`;
    } else if (V.phase === 'final') {
      // Siegerzeile ohne Feuerrahmen (Juli, Dez 2026): der Name steht für sich, Feuer nur unten an der Punkteleiste
      if (c.solo) { const W = c.soloWinners(), R = c.ranking().slice(0, 5);
        main = `<div class="logo3d final" aria-hidden="true"></div><h1 class="disp h-xl">${W.length ? esc(c.names(W)) + (W.length > 1 ? ' gewinnen!' : ' gewinnt!') : 'Unentschieden!'}</h1>${c.champ ? `<p class="sub num">Baum ${V.champ.n} gefunden nach ${c.clock(V.champ.ms)} Minuten</p>` : ''}<ol class="podium">${R.map((p, k) => `<li style="--c:${c.pc(p)}"><span class="rk num">${k + 1}</span><b>${esc(p.name)}</b><span class="num">${pts(c.ps(p))}</span></li>`).join('')}</ol>`; }
      else { const w = c.winner();
      main = `<div class="logo3d final" aria-hidden="true"></div>` + (w === null ? `<h1 class="disp h-xl">Unentschieden!</h1>` : `<h1 class="disp h-xl">${esc(c.teamName(w))} gewinnt!</h1>`) + (c.champ ? `<p class="sub num">${esc(c.champ.name)} hat Baum ${V.champ.n} nach ${c.clock(V.champ.ms)} Minuten gefunden.</p>` : `<p class="sub num">${Math.max(...V.scores)} zu ${Math.min(...V.scores)} Punkten nach ${V.show.total} Spielen.</p>`); }
      // Der Stern wandert: Die Sieger übernehmen die Show
      if (V.show.title !== V.show.baseTitle) main += `<p class="newtitle" data-k="nt-${esc(V.show.title)}">${ic('star')}<span>Die nächste Show heißt<b class="disp">${esc(V.show.title)}</b></span></p>`;
    }
    if (V.phase === 'reveal') cls += ' done';
    if (c.joined.length > 6) cls += ' many';
    if (c.joined.length > 9) cls += ' crowd';
    // Lange Frage oder lange Antworten: Schrift kleiner, damit alles ohne starkes Verkleinern passt
    if ((V.phase === 'play' || V.phase === 'reveal') && g.type !== 'quick' && (String(it.q || '').length > 110 || (it.o || []).some(o => String(o).length > 28))) cls += ' long';
    // Finale im Einzelmodus: das Podest zeigt die Rangliste schon, die Punkteleiste darunter entfällt
    return top + `<div class="tv-main enter ${cls}" data-k="${V.phase}-${V.g}-${V.i}${sub}">${main}</div>` + (V.phase === 'final' && (c.solo || V.ceremony) || g.finale && V.phase !== 'final' || V.phase === 'break' && V.g > 0 ? '<div></div>' : scorebar(V, c));
  }

  /* ---------- Handy ---------- */
  // L: lokaler Zustand des Handys (Name im Formular, Team-Wahl, Sortier-Entwurf, Tipp-Zähler, Fehlertext)
  function phoneHTML(V, L) {
    const c = ctx(V), g = c.game, it = c.item, title = V.show.title;
    const p = V.me && c.player(V.me);
    if (!p) {
      const tm = L.team;
      return `<div class="screen join"><div class="ph-body">
        <h1 class="ph-brand">${esc(title)}</h1>
        <label for="name">Dein Name</label><input id="name" class="pin" value="${esc(L.name || '')}" maxlength="16" autocomplete="nickname" enterkeyhint="go" placeholder="z. B. Mia">
        ${c.solo ? '<p class="muted small" style="margin:0">Heute spielt jeder für sich.</p>' : `<span class="small muted">Dein Team</span>
        <div class="teampick">${[0,1].map(t => `<button style="--c:${c.tcol(t)}" aria-pressed="${tm === t}" data-act="pickTeam" data-arg="${t}">${c.tic(t)} ${esc(c.teamName(t))}</button>`).join('')}</div>
        <p class="muted small" style="margin:0">Ohne Wahl kommst du ins kleinere Team.</p>`}
        <p class="err" role="alert">${esc(L.error || '')}</p>
        <button class="pbtn primary" data-act="join">Mitspielen</button></div></div>`;
    }
    const col = c.pc(p);
    // Platz bei Gleichstand teilen: 1 + Zahl der Spieler mit mehr Punkten. Solange niemand punktet, gibt es keinen Platz.
    const above = x => x.id !== p.id && (c.champ && x.id === c.champ.id || !(c.champ && p.id === c.champ.id) && c.ps(x) > c.ps(p));
    const rank = c.solo ? 1 + c.joined.filter(above).length : 0;
    const tied = c.solo && c.joined.some(x => x.id !== p.id && !(c.champ && [x.id, p.id].includes(c.champ.id)) && c.ps(x) === c.ps(p));
    const anyPts = c.solo && c.joined.some(x => c.ps(x) > 0);
    const head = c.solo ? `<div class="ph-head"><span class="chip" style="background:${col}">${c.pi(p)} ${esc(p.name)}</span><span class="ph-score">${anyPts ? `Platz ${rank} · ` : ''}${c.ps(p)} Pkt.</span></div>`
      : `<div class="ph-head"><span class="chip" style="background:${col}">${c.pi(p)} ${esc(c.teamName(p.team))}</span><span class="ph-score">${V.scores[p.team]} Pkt.</span></div>`;
    const mine = V.myAns, done = V.answered.includes(p.id);
    let b = '';
    const waitBox = (t1, sub) => `<div class="center"><div class="bigic okc">${ic('check')}</div><p class="ph-q">${t1}</p><p class="muted small">${sub}</p></div>`;
    // Krampus-Joker: Hinweis vor dem Spiel, Wirkung im Spiel (Spiegelschrift, hüpfende Knöpfe) für die führende Seite
    const Kp = V.krampus, KK = Kp && Kp.me && V.phase === 'play' ? Kp.kind : '', hop = n => hopOrder(n, KK === 'hop');
    const krLine = KK ? `<p class="krline">${ic('krampus')} Krampus: ${esc(KR[KK].label)}</p>` : '';
    if (V.phase === 'lobby') b = `<div class="center"><h2 class="ph-title">Du bist dabei, ${esc(p.name)}!</h2><p class="muted">Schau auf den Fernseher. Gleich startet die Show.</p>`
      // Kommt ein Schüttel-Spiel, schon jetzt einmal den Bewegungssensor freigeben (iPhone fragt nur nach einem Tipp)
      + (L.motion === 'ask' && V.games.some(x => x.type === 'shake') ? `<button class="pbtn primary" data-act="motion">${ic('shake')} Schütteln schon mal erlauben</button><p class="muted small" style="margin:0">Später kommt ein Spiel, bei dem du das Handy schüttelst.</p>` : '') + '</div>';
    else if (V.phase === 'break') { const B = c.blockOf(V.g);
      b = `<div class="center"><p class="muted small" style="margin:0">${V.g === 0 ? 'Gleich geht es los' : 'Kurze Pause'}</p><h2 class="ph-title">Block ${B.n + 1}: ${esc(B.name)}</h2><p class="small" style="margin:0">${esc(B.games.map(x => x.title).join(' · '))}</p>`
        + (V.g === 0 ? '' : `<p class="muted">${c.solo ? (anyPts ? `Du bist auf Platz ${rank}${tied ? ' (geteilt)' : ''}.` : 'Noch hat niemand Punkte.') : `Stand ${V.scores[p.team]} : ${V.scores[1 - p.team]} ${V.scores[p.team] > V.scores[1 - p.team] ? 'für euch' : V.scores[p.team] < V.scores[1 - p.team] ? 'gegen euch' : ''}`.trim()}</p>`)
        // Baum-Finale: was die Punkte bis jetzt an Vorsprung wert sind
        + (V.g > 0 && c.head(c.huntKey(p)) !== null ? `<p class="ph-head2 num">${ic('tree')}<span>${c.head(c.huntKey(p)) ? `<b>${c.head(c.huntKey(p))} Sekunden</b> Vorsprung ${c.solo ? 'hast du' : 'habt ihr'} ${g.finale ? 'im Baum-Finale' : 'fürs Baum-Finale erspielt'}` : c.headMax ? `Noch kein Vorsprung fürs Baum-Finale. ${g.finale ? 'Dafür zählt jetzt nur noch Suchen.' : 'Jeder Punkt hilft.'}` : 'Im Baum-Finale starten gerade alle gleichzeitig'}</span></p>` : '') + '</div>'; }
    // Krampus-Angebot: ohne Spielbild, damit beide Knöpfe ohne Scrollen zu sehen sind
    else if (V.phase === 'intro') b = (V.krampusOffer && !Kp ? '' : `<div class="ph-art">${c.art(g)}</div>`) + `<div class="ph-intro"><h2 class="ph-title">${esc(g.title)}</h2><p style="margin:0">${esc(g.shownRules || g.rules)}</p><p class="muted small" style="margin:0">Spiel ${V.g + 1} · ${esc(g.cat)} · ${c.gp()}</p>`
      + (g.finale && c.headMax ? `<p class="ph-head2 num">${ic('tree')}<span>${c.solo ? 'Du startest' : 'Ihr startet'} ${(w => w ? `<b>${w} Sekunden</b> nach den Ersten` : '<b>sofort</b>, sobald die Zahl kommt')((V.finale.delays || {})[c.huntKey(p)] || 0)}</span></p>` : '')
      + (g.type === 'shake' && L.motion === 'ask' ? `<button class="pbtn primary" data-act="motion">${ic('shake')} Schütteln erlauben</button><p class="muted small" style="margin:0">Dein Handy fragt einmal nach dem Bewegungssensor.</p>` : '')
      + (g.type === 'shake' && L.motion === 'ok' ? `<p class="small okt" style="margin:0">${ic('check')} Bewegungssensor ist bereit.</p>` : '')
      + (Kp ? `<div class="krbox ${Kp.me ? 'hit' : ''}">${ic('krampus')}<div><b>${Kp.me ? (c.solo ? 'Der Krampus kommt zu dir!' : 'Der Krampus kommt zu euch!') : c.mySide(p) === Kp.side ? (c.solo ? 'Du hast den Krampus geschickt!' : 'Ihr habt den Krampus geschickt!') : 'Der Krampus ist unterwegs!'}</b><span>${Kp.me ? esc(KR[Kp.kind][c.solo ? 'me1' : 'me']) : esc(krWho(c, Kp.target)) + ' ' + esc(krTv(Kp.kind, Kp.target))}</span></div></div>`
        : V.krampusOffer ? `<div class="krbox offer">${ic('krampus')}<div><b>Krampus-Joker</b><span>${c.solo ? 'Du liegst hinten. Einmal pro Block darfst du' : 'Ihr liegt hinten. Einmal pro Block dürft ihr'} ${esc(krBehind(c, (V.krampusFree || {}).leaders || []))} die erste Frage dieses Spiels schwerer machen:</span></div>${V.krampusOffer.map(k => `<button class="pbtn" data-act="krampus" data-arg="${k}">${ic(KR[k].icon)}<span>${esc(KR[k].label)}<small>${esc(krTv(k, (V.krampusFree || {}).leaders || []).replace(/\.$/, ''))}</small></span></button>`).join('')}</div>` : '') + '</div>';
    else if (V.phase === 'play') {
      if (g.type === 'react' && done) b = mine < 0 ? `<div class="center"><div class="bigic badc">${ic('cross')}</div><p class="ph-q">Zu früh!${g.wait ? '' : ' Verbrannt.'}</p><p class="muted small">Nächstes Mal auf „Jetzt!“ warten.</p></div>` : waitBox('Gedrückt!', 'Deine Zeit kommt bei der Auflösung.');
      else if (ANSWER_TYPES.includes(g.type) && done) b = waitBox(g.type === 'stop10' ? 'Gestoppt!' : 'Antwort ist drin.', g.type === 'stop10' && typeof mine === 'number' ? 'Deine Zeit kommt bei der Auflösung.' : 'Gleich kommt die Auflösung.');
      else if (g.type === 'mc' || g.type === 'music') { const hold = !!V.stages && !V.mstage;
        b = `<p class="ph-q">${g.type === 'music' ? (it.audio ? 'Welcher Text, welche Melodie?' : 'Welches Lied ist das?') : esc(it.q)}</p>`
          + (V.stages ? `<p class="small muted" style="margin:0" data-k="mh-${hold ? 0 : 1}">${hold ? g.type === 'mc' ? 'Gleich läuft der Ausschnitt auf dem Fernseher. Danach könnt ihr tippen!' : 'Gleich läuft das Lied. Erst hören, dann tippen!' : 'Nur ein Versuch! Wer zuerst richtig tippt: 3 Punkte, dann 2, dann 1.'}</p>` : '')
          + hop(it.o.length).map(k => `<button class="pbtn" data-act="mc" data-arg="${k}"${hold ? ' disabled' : ''}><span class="L">${'ABCD'[k]}</span>${it.audio ? `<span>${mixHTML(it.o[k])}</span>` : esc(it.o[k])}</button>`).join(''); }
      else if (g.type === 'tf') { const tfb = [`<button class="pbtn" style="justify-content:center" data-act="tf" data-arg="1">${ic('check')} Wahr</button>`, `<button class="pbtn" style="justify-content:center" data-act="tf" data-arg="0">${ic('cross')} Gelogen</button>`];
        b = `<p class="ph-q">${esc(it.q)}</p>` + hop(2).map(k => tfb[k]).join(''); }
      else if (g.type === 'act' && V.draw && V.draw.painter === p.id) { const H = howOf(it);
        b = `<p class="small muted num" style="margin:0">Runde ${V.i + 1} von ${g.n} · Du bist dran! Noch ${Math.ceil(c.drawLeft() / 1000)} s</p>`
          + (it.how === 'emoji' ? `<p class="ph-q">${H.task(esc(V.draw.word || ''))}</p><p class="small muted" style="margin:0">${H.rule} Neu zeigen ersetzt die alten.</p>`
              + `<input id="emo" class="pin emoin" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="🎄 🎅 🦌" aria-label="Deine Emojis" aria-describedby="emohint">`
              + `<p id="emohint" class="small muted" style="margin:0">${V.draw.emo ? `Auf dem Fernseher: <span class="emosm">${esc(V.draw.emo)}</span>` : 'Alle Emojis gehen: ins Feld tippen und auf der Tastatur 😀 wählen. Oder hier antippen:'}</p>`
              + `<div class="emopal">${EMOJIS.map(e => `<button data-act="emoAdd" data-arg="${e}">${e}</button>`).join('')}</div>`
              + `<p class="err" role="alert">${esc(L.error || '')}</p><div class="row padbtns"><button class="pbtn" data-act="emoBack">${ic('reset')} Löschen</button><button class="pbtn primary" data-act="emoSend">Zeigen</button></div>`
            : `<div class="center actme"><div class="bigic">${ic(H.icon)}</div><h2 class="ph-title">${H.label}</h2><p class="ph-q">${H.task(esc(V.draw.word || ''), esc(V.draw.word2 || ''))}</p><p class="muted small">${H.rule}</p>${it.hint ? `<p class="small" style="margin:0">Die anderen sehen nur den Tipp: ${esc(it.hint)}</p>` : ''}</div>`); }
      else if (g.type === 'bet') { const B = V.bet || {}, jar = (B.jar || {})[B.key] || 0, mine = B.mine || [], placed = mine.reduce((x, y) => x + y, 0), free = jar - placed, done2 = (B.locked || {})[B.key], team = !c.solo;
        const full = k => !mine[k] && it.o.every((_, j) => j === k || mine[j] > 0);
        if (!jar) b = `<div class="center"><div class="bigic badc">${ic('bet')}</div><p class="ph-q">${team ? 'Eure' : 'Deine'} Dose ist leer.</p><p class="muted small">Diesmal ${team ? 'schaut ihr' : 'schaust du'} zu.</p></div>`;
        else b = `<p class="ph-q">${esc(it.q)}</p><p class="small muted num" style="margin:0">${done2 ? 'Abgegeben.' : free ? `Noch <b>${free}</b> von ${jar} Plätzchen verteilen.` : 'Alle Plätzchen liegen.'} Eine Antwort muss leer bleiben.${team ? ' Dein Team verteilt gemeinsam.' : ''}</p>`
          + hop(it.o.length).map(k => `<div class="betrow ${mine[k] ? 'on' : ''}"><span class="L">${'ABCD'[k]}</span><span class="bo">${esc(it.o[k])}</span><button aria-label="ein Plätzchen weniger auf ${'ABCD'[k]}" data-act="betAdd" data-arg="${k}:-1" ${done2 || !mine[k] ? 'disabled' : ''}>−</button><b class="num">${mine[k] || 0}</b><button aria-label="ein Plätzchen mehr auf ${'ABCD'[k]}" data-act="betAdd" data-arg="${k}:1" ${done2 || !free || full(k) ? 'disabled' : ''}>+</button><button class="rest" data-act="betAdd" data-arg="${k}:all" ${done2 || !free || full(k) ? 'disabled' : ''}>Rest</button></div>`).join('')
          + `<p class="err" role="alert">${esc(L.error || '')}</p>`
          + (done2 ? `<button class="pbtn" style="justify-content:center" data-act="betLock" data-arg="0">Doch noch ändern</button>` : `<div class="row padbtns"><button class="pbtn" data-act="betClear" ${placed ? '' : 'disabled'}>${ic('reset')} Neu</button><button class="pbtn primary" data-act="betLock" data-arg="1" ${free ? 'disabled' : ''}>Fertig</button></div>`); }
      else if (g.type === 'bluff') { const Bl = V.bluff || {};
        if (Bl.stage === 'write') b = Bl.mine ? waitBox('Flunkerei ist drin.', 'Gleich zeigt der Fernseher alle Antworten. Dann wird getippt.')
          : `<p class="ph-q">${gapHTML(it.q)}</p><p class="small muted" style="margin:0">Erfinde eine Antwort, die echt klingt. Wer darauf hereinfällt, bringt dir Punkte.</p><input id="bl" class="pin" maxlength="60" autocomplete="off" autocapitalize="sentences" enterkeyhint="send" placeholder="Deine Flunkerei"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="bluffWrite">Abschicken</button>`;
        else if (done) b = waitBox('Getippt!', 'Gleich kommt die Auflösung.');
        else b = `<p class="ph-q">${gapHTML(it.q)}</p><p class="small muted" style="margin:0">Was ist die Wahrheit?</p>` + hop((Bl.opts || []).length).map(k => { const o = Bl.opts[k], own = (Bl.own || []).includes(k);
            return `<button class="pbtn${(Bl.opts || []).length > 6 ? ' cmp' : ''}" ${own ? 'disabled' : `data-act="bluffPick" data-arg="${k}"`}><span class="L">${LET[k]}</span>${esc(o.t)}${own ? ' <span class="small muted nw">(deine)</span>' : ''}</button>`; }).join('') + `<p class="err" role="alert">${esc(L.error || '')}</p>`; }
      else if (g.type === 'draw' && V.draw && V.draw.painter === p.id) b = `<p class="small muted num" style="margin:0">Runde ${V.i + 1} von ${g.n} · Du malst! Nicht sprechen, keine Buchstaben. Noch ${Math.ceil(c.drawLeft() / 1000)} s</p><p class="ph-q" style="margin:0">Male: <b>${esc(V.draw.word || '')}</b></p><div class="pad" data-k="dpad-${V.g}-${V.i}-${p.id}"><canvas id="drawpad" width="600" height="600" aria-label="Zeichenfläche"></canvas></div>${penBar(L)}<div class="row padbtns"><button class="pbtn" data-act="drawClear">${ic('reset')} Alles löschen</button></div>`;
      else if (g.type === 'who') { const Wh = V.who || {}, others = c.joined.filter(x => x.id !== p.id);
        if (Wh.stage === 'write') b = Wh.mine ? waitBox('Antwort ist drin.', 'Gleich zeigt der Fernseher eine Antwort. Dann wird geraten.')
          : `<p class="ph-q">${esc(it.q)}</p><textarea id="wa" class="pin wa" maxlength="80" rows="3" placeholder="Deine Antwort, die anderen sehen sie nicht"></textarea><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="whoWrite">Abschicken</button>`;
        else if (Wh.isAuthor) b = `<div class="center"><div class="bigic">${ic('who')}</div><p class="ph-q">Das ist deine Antwort!</p><p class="muted">Pokerface. Lass dir nichts anmerken.</p></div>`;
        else if (done) b = waitBox('Getippt!', 'Gleich kommt die Auflösung.');
        else b = `<p class="ph-q">„${esc(Wh.text)}“</p><p class="small muted" style="margin:0">Wer hat das geschrieben?</p>${hop(others.length).map(k => others[k]).map(x => `<button class="pbtn" data-act="whoPick" data-arg="${x.id}"><i class="dot" style="background:${c.pc(x)}"></i>${esc(x.name)}</button>`).join('')}<p class="err" role="alert">${esc(L.error || '')}</p>`; }
      else if (BUZZ_TYPES.includes(g.type)) {
        if (V.locked.includes(p.id)) b = `<div class="center"><div class="bigic badc">${ic('cross')}</div><p class="ph-q">Leider falsch.</p><p class="muted small">Jetzt dürfen die anderen.</p></div>`;
        else if (V.buzz === p.id) b = `<div class="center"><h2 class="ph-title">Du bist dran!</h2><p>Sag die Antwort laut.</p></div>`;
        else if (V.buzz) b = `<div class="center"><p class="ph-q">${esc((c.player(V.buzz) || {}).name || 'Jemand')} hat gebuzzert.</p><p class="muted small">Warte ab, ob es stimmt.</p></div>`;
        else if (!c.solo && (g.type === 'draw' || g.type === 'act') && c.painter() && c.painter().team !== p.team) { const pa = c.painter();
          b = `<div class="center"><div class="bigic">${ic(g.type === 'draw' ? 'draw' : 'act')}</div><p class="ph-q">Jetzt rät ${esc(c.teamName(pa.team))}.</p><p class="muted">${esc(pa.name)} ${g.type === 'draw' ? 'malt' : howOf(it).verb} für das eigene Team. Ihr schaut zu, in der nächsten Runde seid ihr dran.</p></div>`; }
        else { const pn = esc((c.painter() || {}).name || 'da jemand'), emo = V.draw && V.draw.emo;
          const q = g.type === 'reveal' ? (g.ask || 'Wer ist auf dem Bild?') : g.type === 'draw' ? `Was malt ${pn}?`
            : g.type === 'act' ? (it.how === 'emoji' ? (emo ? `Was meint ${pn} mit <span class="emosm">${esc(emo)}</span>?` : `${pn} sucht Emojis aus …`) : howOf(it).ask(pn)) + (it.hint ? `<br><span class="small muted">Tipp: ${esc(it.hint)}</span>` : '') : esc(it.q);
          b = `<p class="ph-q center">${q}</p><button class="buzzer" style="--c:${col}" data-act="buzz">Buzz!</button>`; }
      }
      else if (g.type === 'estimate') b = `<p class="ph-q">${esc(it.q)}</p><label class="small muted" for="est">Deine Schätzung${it.unit ? ' in ' + esc(it.unit) : ''}</label><input id="est" class="pin num" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="send"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="est">Abschicken</button>`;
      else if (g.type === 'trend') { const d = L.trend || [], any = d.some(v => v !== null && v !== undefined);
        b = `<p class="ph-q">${esc(it.q)}</p><p class="small muted" style="margin:0">${any ? 'Nochmal drüberwischen ändert die Linie.' : 'Zieh mit dem Finger rechts von der gestrichelten Linie, wie es weitergeht.'}</p>`
          + `<div class="tgpad" data-k="tp-${V.g}-${V.i}">${trendSVG(it, { pad: true, h: 760, draft: d, cls: 'ph' })}</div>`
          + `<p class="err" role="alert">${esc(L.error || '')}</p><div class="row padbtns"><button class="pbtn" data-act="trendClear" ${any ? '' : 'disabled'}>${ic('reset')} Neu</button><button class="pbtn primary" data-act="trendSend" ${any ? '' : 'disabled'}>Abschicken</button></div>`; }
      else if (g.type === 'stop10') b = `<p class="ph-q center">Tippe genau bei 10,00 Sekunden.</p><button class="buzzer" style="--c:${col}" data-act="stop">Stopp</button>`;
      else if (g.type === 'sort') { const o = L.sort;
        b = `<p class="ph-q">${esc(it.q)}</p>` + o.map((k, j) => `<div class="srow"><span>${esc(it.list[k])}</span><button aria-label="nach oben" data-act="move" data-arg="${j}:-1" ${j === 0 ? 'disabled' : ''}>${ic('up')}</button><button aria-label="nach unten" data-act="move" data-arg="${j}:1" ${j === o.length - 1 ? 'disabled' : ''}>${ic('down')}</button></div>`).join('') + `<button class="pbtn primary" data-act="sortSend">Reihenfolge abgeben</button>`; }
      else if (g.type === 'quick') { const q = c.quickAt(), x = (it.qs || [])[q.k], mineQ = (mine && typeof mine === 'object' ? mine : {}), sent = L.quick || {};
        if (mineQ[q.k] || sent[q.k] !== undefined) b = `<div class="center" data-k="qw-${q.k}"><div class="bigic okc">${ic('check')}</div><p class="ph-q">Antwort ist drin.</p><p class="muted small num">Frage ${q.k + 1} von ${q.n} · ${q.k + 1 < q.n ? 'die nächste kommt, wenn der Spielleiter weiterschaltet' : 'gleich kommt die Auflösung'}</p></div>`;
        else b = `<p class="small muted num" style="margin:0" data-k="qn-${q.k}">Frage ${q.k + 1} von ${q.n} · kein Zeitdruck</p><p class="ph-q">${esc(x.q)}</p>`
          + (x.img ? '<p class="small muted" style="margin:0">Das Bild siehst du auf dem Fernseher.</p>' : '')
          + (x.draw ? `<div class="pad" data-k="pad-${V.g}-${V.i}-${q.k}"><canvas id="drawpad" width="600" height="600" aria-label="Zeichenfläche"></canvas></div>${penBar(L)}<p class="err" role="alert">${esc(L.error || '')}</p><div class="row padbtns"><button class="pbtn" data-act="drawClear">${ic('reset')} Neu</button><button class="pbtn primary" data-act="drawSend" data-arg="${q.k}">Abschicken</button></div>`
          : x.o ? hop(x.o.length).map(k => `<button class="pbtn" data-act="quick" data-arg="${q.k}:${k}"><span class="L">${'ABCD'[k]}</span>${esc(x.o[k])}</button>`).join('')
            : `<input id="qa-${q.k}" class="pin" type="text" autocomplete="off" autocapitalize="sentences" enterkeyhint="send" maxlength="60" placeholder="Deine Antwort"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="quickText" data-arg="${q.k}">Abschicken</button>`); }
      else if (g.type === 'search') { const Se = V.search || {}, mineN = Object.keys(Se.mine || {}).length;
        // Gefunden: erst die Gold-Animation im Wald zu Ende spielen lassen, dann die Bestätigung
        if (done && !(L.foundAt && performance.now() - L.foundAt < 1800)) { const ms = typeof mine === 'number' ? mine : 0;
          b = waitBox('Gefunden!', `${(ms / 1000).toFixed(1).replace('.', ',')} s · ${mineN === 1 ? '1 Baum' : mineN + ' Bäume'} gedreht. Gleich kommt die Auflösung.`); }
        else b = `<div class="srch-ph"><p class="srch-ask">Finde die <b class="disp num">${Se.target || '?'}</b></p><div class="forest phf" data-forest="ph-${V.g}-${V.i}-${V.playStart}" data-n="${Se.n || 100}" data-mode="play" data-gap="${Se.gap ?? 100}" data-target="${Se.target || ''}"></div><p class="muted small srch-hint">Baum antippen zum Umdrehen. Nach jedem Baum kurz warten.</p></div>`; }
      else if (g.type === 'react') b = c.fired() ? `<button class="reactbtn go" data-act="react">Jetzt!</button>` : `<button class="reactbtn wait" data-act="react">Warten …<span>Erst bei „Jetzt!“ drücken</span></button>`;
      else if (g.type === 'shake') { const left = V.consts.TAP_MS - c.elapsed(), n = Math.max(L.taps || 0, V.taps[p.id] || 0);
        b = left > 0 ? `<p class="ph-q center num">Noch ${Math.ceil(left / 1000)} Sekunden</p>${L.motion === 'ask' ? `<button class="shaker" style="--c:${col}" data-act="motion">${ic('shake')}<b class="num">${n}</b><span>Erst hier tippen, dann schütteln!</span></button>` : `<div class="shaker" style="--c:${col}">${ic('shake')}<b class="num">${n}</b><span>${L.motion === 'off' ? 'Kein Bewegungssensor. Tippe stattdessen unten.' : 'Schütteln!'}</span></div>`}${L.motion === 'off' ? `<button class="tapper" style="--c:${col}" data-act="tap">Tippen<span class="num">${n}</span></button>` : ''}`
          : `<div class="center"><div class="ph-title num">${n}×</div><p class="ph-q">Zeit um!</p><p class="muted small">Gleich seht ihr, wer gewonnen hat.</p></div>`; }
      else if (g.type === 'tap') { const left = V.consts.TAP_MS - c.elapsed(), n = Math.max(L.taps || 0, V.taps[p.id] || 0);
        b = left > 0 ? `<p class="ph-q center num">Noch ${Math.ceil(left / 1000)} Sekunden</p><button class="tapper" style="--c:${col}" data-act="tap">Schieben!<span class="num">${n}</span></button>`
          : `<div class="center"><div class="ph-title num">${n}×</div><p class="ph-q">Zeit um!</p><p class="muted small">Gleich seht ihr, wer gewonnen hat.</p></div>`; }
      else if (g.finale) { const H = V.hunt || {}, l = c.huntLeft(c.huntKey(p)), lead = c.elapsed() < 0, lock = Math.max(0, (H.lock || 0) - now()), called = (H.claims || []).includes(p.id);
        const no = `<p class="muted" style="margin:0">${lead ? 'Gleich kommt die Zahl' : 'Gesucht: Baum'}</p><div class="ph-title num huntno">${lead ? '?' : H.target}</div>`;
        b = l > 0 ? `<div class="center">${no}<p class="ph-q">${c.solo ? 'Du startest' : 'Ihr startet'} in</p><div class="ph-title num huntcd">${Math.ceil(l / 1000)} s</div><p class="muted small">${c.huntWait(c.huntKey(p)) ? 'Wer mehr Punkte hat, darf früher los.' : `${c.solo ? 'Du darfst' : 'Ihr dürft'} sofort los, sobald die Zahl kommt.`}</p></div>`
          : called ? `<div class="center">${no}<p class="ph-q">Zeig den Baum her!</p><p class="muted small">Der Spielleiter schaut nach, ob die Zahl stimmt.</p></div>`
          : `<div class="center">${no}<p class="ph-q">Los, such!</p></div><button class="pbtn primary huntbtn" data-act="huntClaim" ${lock ? 'disabled' : ''}>${lock ? `Falscher Baum. Noch ${Math.ceil(lock / 1000)} s` : 'Gefunden!'}</button><p class="err" role="alert">${esc(L.error || '')}</p>`; }
      else if (g.type === 'hunt') { const H = V.hunt || {}, l = c.huntLeft(c.huntKey(p));
        b = l > 0 ? `<div class="center"><p class="ph-q">Baum <b class="num">${H.target}</b></p><p class="muted">Du darfst gleich los. Noch</p><div class="ph-title num huntcd">${Math.ceil(l / 1000)} s</div><p class="muted small">Die anderen haben sich Vorsprung erspielt.</p></div>`
          : `<div class="center"><p class="muted" style="margin:0">Los, such Baum</p><div class="ph-title num huntno">${H.target}</div></div><label class="small muted" for="hc">Code unter dem Baum</label><input id="hc" class="pin" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" placeholder="z. B. 482"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="huntCode">Gefunden!</button>`; }
      else if (g.type === 'live') b = `<div class="center"><h2 class="ph-title">Live-Aufgabe!</h2><p>${esc(g.shownRules || g.rules)}</p><p class="muted small">Leg das Handy weg und schau auf den Fernseher.</p></div>`;
    }
    else if (V.phase === 'reveal' && V.res && g.type === 'bet') { const R = V.res, r = (R.bet || {})[c.mySide(p)] || { kept: 0, before: 0 }, keys = Object.keys(R.bet || {}), best = Math.max(0, ...keys.map(k => R.bet[k].kept)), won = R.last && best > 0 && r.kept === best;
      b = `<div class="center"><div class="bigic ${r.kept ? 'okc' : 'badc'}">${ic(r.kept ? 'bet' : 'cross')}</div><p class="ph-q">${r.kept} von ${r.before} Plätzchen gerettet</p><p class="small">Lösung: ${esc(R.answer)}</p><p class="muted small">${R.last ? (won ? (c.solo ? 'Du hast die meisten Plätzchen!' : 'Ihr habt die meisten Plätzchen!') : 'Das war die letzte Frage.') : r.kept ? 'Damit geht es in die nächste Frage.' : (c.solo ? 'Deine' : 'Eure') + ' Dose ist leer.'}</p></div>`; }
    else if (V.phase === 'reveal' && V.res && g.finale) { const W = V.champ && c.player(V.champ.id), me = W && W.id === p.id, us = W && !c.solo && W.team === p.team;
      b = `<div class="center"><div class="bigic ${me || us ? 'okc' : ''}">${ic(me || us ? 'check' : 'tree')}</div><p class="ph-q">${!W ? 'Niemand hat den Baum gefunden.' : me ? 'Du hast den Baum gefunden!' : `${esc(W.name)} hat den Baum gefunden!`}</p><p class="muted">${!W ? 'Jetzt entscheiden die Punkte.' : me && c.solo ? 'Du gewinnst die Show!' : c.solo ? `${esc(W.name)} gewinnt die Show.` : us ? 'Dein Team gewinnt die Show!' : `${esc(c.teamName(W.team))} gewinnt die Show.`}</p></div>`; }
    else if (V.phase === 'reveal' && V.res) {
      if (V.res.live) { const won = c.solo ? !!(V.res.players[p.id] || {}).ok : V.res.inc[p.team] > 0;
        // Teammodus ohne eingetragene Werte: keine Wertung, nicht „das andere Team“
        const none = !c.solo && !V.res.inc[0] && !V.res.inc[1];
        b = `<div class="center"><div class="bigic ${won ? 'okc' : 'badc'}">${ic(won ? 'check' : 'cross')}</div><p class="ph-q">${c.solo ? (won ? 'Runde für dich!' : 'Diesmal nicht.') : won ? 'Runde für dein Team!' : none ? 'Diese Runde zählt nicht.' : 'Diesmal das andere Team.'}</p><p class="muted small">${esc(V.res.answer)}</p></div>`; }
      else if (!c.solo && V.res.painter === p.id) { const R = V.res, own = R.inc[p.team] > 0, other = R.inc[1 - p.team] > 0;
        // Teammodus: wer vormacht oder malt, sieht, ob das eigene Team es erraten hat
        b = `<div class="center"><div class="bigic ${own ? 'okc' : 'badc'}">${ic(own ? 'check' : g.type === 'act' ? 'act' : 'draw')}</div><p class="ph-q">${own ? 'Dein Team hat es erraten!' : other ? 'Das andere Team war schneller.' : 'Keiner kam drauf.'}</p><p class="small">${solLabel(g.type)}${esc(R.answer)}</p></div>`; }
      else if (g.type === 'trend') { const r = V.res.players[p.id] || { ok: false, text: 'nicht dabei' };
        b = `<div class="center"><div class="bigic ${r.ok ? 'okc' : ''}">${ic(r.ok ? 'check' : 'trend')}</div><p class="ph-q">${r.ok ? (c.solo ? 'Am nächsten dran!' : 'Am nächsten dran: Runde für dein Team!') : 'Diesmal nicht.'}</p><p class="small muted" style="margin:0">${esc(r.text)}</p></div>`
          + `<div class="tgpad">${trendSVG(it, { h: 760, real: true, cls: 'ph', lines: r.line ? [{ v: r.line, col: 'var(--accent)', w: 6 }] : [] })}</div><p class="small muted center" style="margin:0">Deine Linie in Gold, die echte Kurve weiß.</p>${it.why ? `<p class="small center" style="margin:0">${esc(it.why)}</p>` : ''}`; }
      // Teammodus: das andere Team war dran, hier gab es nichts zu gewinnen
      else if ((V.res.players[p.id] || {}).watch) { const other = 1 - p.team, got = V.res.inc[other] > 0;
        b = `<div class="center"><div class="bigic">${ic(g.type === 'act' ? 'act' : 'draw')}</div><p class="ph-q">${got ? `${esc(c.teamName(other))} hat es erraten.` : 'Keiner kam drauf.'}</p><p class="small">${solLabel(g.type)}${esc(V.res.answer)}</p><p class="muted small">Ihr habt zugeschaut.</p></div>`; }
      else { const r = V.res.players[p.id] || {ok:false, text:'nicht dabei'}, soft = SOFT.includes(g.type) || V.res.author === p.id;
        b = `<div class="center"><div class="bigic ${r.ok ? 'okc' : soft ? '' : 'badc'}">${ic(r.ok ? 'check' : soft ? c.icn(g) : 'cross')}</div><p class="ph-q">${V.res.award && V.res.rank ? (r.pts ? `Platz ${r.place}: +${r.pts} ${r.pts === 1 ? 'Punkt' : 'Punkte'}` : r.right ? 'Richtig, aber andere waren schneller.' : 'Diesmal nicht.') : V.res.award && c.solo && V.res.award[p.id] ? `+${V.res.award[p.id]} ${V.res.award[p.id] === 1 ? 'Punkt' : 'Punkte'}` : r.ok ? 'Stark!' : 'Diesmal nicht.'}</p><p class="muted small">Du: ${esc(r.text)}</p><p class="small">${solLabel(g.type)}${esc(V.res.answer).replace(/(^|· )(\d+\.) /g, '$1$2\u00a0')}</p></div>`; }
    }
    else if (V.phase === 'result' && V.toast) b = `<div class="center"><span class="cheers-ic" aria-hidden="true">${ic('glass')}${ic('glass')}</span><h2 class="ph-title">Hebt die Gläser!</h2><p class="muted">${esc(c.toastTo())}</p></div>`;
    else if (V.phase === 'result' && c.solo) b = `<div class="center"><p class="muted small">${esc(g.title)}</p><div class="ph-title num">${(V.pwins || {})[p.id] || 0}</div><p class="small" style="margin:0">${c.round ? (((V.pwins || {})[p.id] || 0) === 1 ? 'Punkt' : 'Punkte') + ' in diesem Spiel' : (((V.pwins || {})[p.id] || 0) === 1 ? 'Runde' : 'Runden') + ' gewonnen'}</p><p class="muted">${c.round ? 'Gleich geht es weiter.' : 'Der Spielleiter vergibt die Punkte.'}</p></div>`;
    else if (V.phase === 'result') b = `<div class="center"><p class="muted small">${esc(g.title)}</p><div class="ph-title num">${V.itemWins[0]} : ${V.itemWins[1]}</div><p class="muted">${c.round ? 'Gleich geht es weiter.' : 'Der Spielleiter vergibt die Punkte.'}</p></div>`;
    else if (V.phase === 'final' && c.solo) { const W = c.soloWinners(), me = W.some(x => x.id === p.id);
      b = `<div class="center"><h2 class="ph-title">${me ? 'Du hast gewonnen!' : W.length ? esc(c.names(W)) + (W.length > 1 ? ' gewinnen.' : ' gewinnt.') : 'Unentschieden!'}</h2><p class="muted num">${anyPts ? `Du bist auf Platz ${rank}${tied ? ' (geteilt)' : ''} mit ${pts(c.ps(p)).replace(/Punkte$/, 'Punkten')}.` : 'Niemand hat Punkte geholt.'}</p></div>`; }
    else if (V.phase === 'final') { const w = c.winner();
      b = `<div class="center"><h2 class="ph-title">${w === null ? 'Unentschieden!' : w === p.team ? 'Ihr habt gewonnen!' : esc(c.teamName(w)) + ' gewinnt.'}</h2><p class="muted num">${V.scores[0]} : ${V.scores[1]}</p></div>`; }
    // Finale: die eigene Auszeichnung und was heute sonst gelungen ist
    // Siegerehrung: wer gerade auf dem Fernseher steht, bekommt es auch auf dem Handy gesagt
    if (V.phase === 'final' && V.ceremony) { const cur = c.player(V.ceremony.cur.id), me = V.ceremony.cur.id === p.id;
      b = `<div class="center"><h2 class="ph-title">${me ? 'Dein Auftritt!' : `Applaus für ${esc((cur || {}).name || '?')}!`}</h2><p class="muted num">${me ? 'Alle sehen gerade, was du heute geschafft hast.' : 'Schau auf den Fernseher.'}${c.solo && rank && anyPts ? ` Du bist auf Platz ${rank}${tied ? ' (geteilt)' : ''}.` : ''}</p></div>`; }
    if (V.phase === 'final') { const mineA = (V.awards || []).filter(a => a.who.includes(p.id)), st = V.myStats || [];
      if (mineA.length || st.length) b = b.replace(/<\/div>$/, '') + mineA.map(a => `<div class="ph-aw">${ic(a.icon)}<span>Deine Auszeichnung<b>${esc(a.title)}</b></span></div>`).join('')
        + (st.length ? `<div class="ph-st"><span class="small muted">Das hast du heute geschafft</span><ul>${st.slice(0, 5).map(x => `<li>${ic('check')}<span>${esc(x)}</span></li>`).join('')}</ul></div>` : '') + '</div>'; }
    // Die Zeile ist immer da (sonst unsichtbar): käme sie erst mit dem Countdown dazu, würde das Eingabefeld darunter neu gebaut und Getipptes wäre weg
    const cdn = done ? null : c.countdown(), cdLine = cdn === null ? '<p class="ph-cd" hidden></p>' : `<p class="ph-cd num${cdn <= 3 ? ' hot' : ''}" role="timer">${cdn ? `Noch ${cdn} Sekunden` : 'Zeit um!'}</p>`;
    const sub = g.type === 'quick' && V.phase === 'play' ? '-q' + c.quickAt().k : g.type === 'react' && V.phase === 'play' ? '-r' + (c.fired() ? 1 : 0) : g.type === 'who' && V.who ? '-w' + V.who.stage + (V.who.mine ? 1 : 0)
      : V.phase === 'final' && V.ceremony ? '-c' + V.ceremony.k : g.finale && V.phase === 'play' ? '-h' + (c.huntLeft(c.huntKey(p)) > 0 ? 0 : 1)
      : g.type === 'bluff' && V.bluff ? '-b' + V.bluff.stage + (V.bluff.mine ? 1 : 0) : (g.type === 'draw' || g.type === 'act') && V.draw ? '-d' + V.draw.painter : '';
    return `<div class="screen">${head}${cdLine}<div class="ph-body enter${KK === 'mirror' ? ' kr-mirror' : ''}" data-k="${V.phase}-${V.g}-${V.i}-${V.buzz || ''}-${V.locked.length}-${done}${sub}${KK ? '-k' : ''}">${krLine}${b}</div><div class="ph-foot">${esc(p.name)} · ${esc(title)}</div></div>`;
  }

  /* ---------- Spielleiter ---------- */
  const fmtT = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  function gmHTML(V, L) {
    const c = ctx(V), g = c.game, it = c.item, J = c.joined, total = V.games.length;
    // Aufgeklappte Bereiche bleiben offen, auch wenn sich der Spielstand ändert
    const det = (k, def) => ((L.open && k in L.open) ? L.open[k] : def) ? `data-k="${k}" open` : `data-k="${k}"`;
    let status = V.phase === 'lobby' ? 'Spieler treten bei' : V.phase === 'final' ? 'Show beendet' : V.phase === 'break' ? `Vor Block ${c.blockOf(V.g).n + 1}: ${esc(c.blockOf(V.g).name)}` : `Spiel ${V.g + 1}/${total}: ${esc(g.title)}`;
    if ((V.phase === 'play' || V.phase === 'reveal') && g.items.length > 1) status += ` · Runde ${V.i + 1}/${g.items.length}`;
    let act = '';
    const solution = () => {
      let s = '';
      if (g.type === 'mc' || g.type === 'music') s = it.o[it.a]; else if (g.type === 'reveal' || g.type === 'buzz') s = it.a; else if (g.type === 'tf') s = it.a ? 'Wahr' : 'Gelogen';
      else if (g.type === 'estimate') s = `${fmt(it.a)} ${it.unit || ''}`; else if (g.type === 'trend') s = (it.x || []).slice(it.show).map((x, j) => `${x}: ${fmt(it.y[it.show + j])}`).join(' · ') + (it.unit ? ` (${it.unit})` : ''); else if (g.type === 'sort') s = it.list.join(' → ');
      else if (g.type === 'stop10') s = 'Wer am nächsten an 10,00 s stoppt'; else if (g.type === 'tap') s = 'Wer am häufigsten tippt'; else if (g.type === 'shake') s = 'Wer am häufigsten schüttelt';
      else if (g.type === 'search') s = `Zahl ${(V.search || {}).target || '?'} · wer sie zuerst unter einem Baum findet`;
      else if (g.type === 'react') s = c.fired() ? 'Signal ist raus: wer am schnellsten drückt' : 'Wartet auf das Signal …';
      else if (g.type === 'draw') s = `${it.a} · es malt ${(c.painter() || {}).name || 'niemand'}`;
      else if (g.type === 'act') s = `${it.how === 'mix' && it.b ? `Text: ${it.a} · Melodie: ${it.b}` : it.a} · ${howOf(it).label} · es macht vor: ${(c.painter() || {}).name || 'niemand'}`;
      else if (g.type === 'bet') s = `${'ABCD'[it.a]}: ${it.o[it.a]}`;
      else if (g.type === 'bluff') s = `Die Wahrheit: ${it.a}`;
      else if (g.type === 'who') s = V.who && V.who.author ? `„${V.who.text}“ ist von ${(c.player(V.who.author) || {}).name || '?'}` : 'Erst schreiben alle, dann zeigst du eine Antwort';
      else if (g.type === 'quick') { const q = c.quickAt(), x = (it.qs || [])[q.k] || {}; s = `Frage ${q.k + 1}: ${x.draw ? 'Zeichnen, du wertest bei der Auflösung' : x.o ? x.o[x.a] : (x.acc || []).join(' / ')}`; }
      else s = 'Höchster Wert gewinnt';
      return `<div class="solution"><span class="muted small">Lösung, nur für dich</span><br><b>${esc(s)}</b></div>`; };
    const ansList = () => `<ul class="answers">${J.map(p => { const v = V.ans[p.id]; let t = v === undefined ? 'wartet' : 'abgegeben';
        if (PUSH_TYPES.includes(g.type)) t = (V.taps[p.id] || 0) + '×';
        if (g.type === 'quick') t = v ? Object.keys(v).length + ' beantwortet' : 'wartet';
        if (g.type === 'react') t = v === undefined ? 'wartet' : v < 0 ? 'zu früh' : v + ' ms';
        if (g.type === 'search') t = v === undefined ? 'sucht' : 'gefunden · ' + (v / 1000).toFixed(1).replace('.', ',') + ' s'; if (BUZZ_TYPES.includes(g.type)) t = V.draw && V.draw.painter === p.id ? (g.type === 'act' ? 'macht vor' : 'malt') : V.buzz === p.id ? 'hat gebuzzert' : V.locked.includes(p.id) ? 'gesperrt' : '–';
        return `<li><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${p.online ? '' : ' <span class="small off">offline</span>'}</span><span class="muted num">${t}</span></li>`; }).join('') || '<li><span class="muted">Noch keine Spieler</span></li>'}</ul>`;
    if (V.phase === 'lobby') {
      act = `<div class="stack"><div class="modes" role="group" aria-label="Spielmodus"><button class="btn ${c.solo ? 'ghost' : 'primary'}" data-act="mode" data-arg="teams" aria-pressed="${!c.solo}">Zwei Teams</button><button class="btn ${c.solo ? 'primary' : 'ghost'}" data-act="mode" data-arg="solo" aria-pressed="${c.solo}">Jeder gegen jeden</button></div>
        <p class="small muted" style="margin:0">${c.solo ? 'Jede Person sammelt eigene Punkte. Wer am Ende vorne liegt, gewinnt.' : 'Zwei Teams spielen gegeneinander, die Punkte gehen ans Team.'}</p><div class="joinbox"><img class="qr" src="${SQ.withRoom('/qr.svg')}" alt="QR-Code"><div><span class="small muted">Handys öffnen</span><br><b>${esc(L.joinUrl || '').replace(/\//g, '/<wbr>')}</b></div></div>
        <ul class="answers plist">${V.players.map(p => `<li><span class="pname" title="${esc(p.name)}"><i class="dot" style="background:${c.pc(p)}"></i><span class="nm">${esc(p.name)}</span><span class="small ${p.online ? 'on' : 'off'}">${p.online ? 'online' : 'offline'}</span></span><span class="row">${c.solo ? '' : `<button class="btn sm" data-act="swapTeam" data-arg="${p.id}">Team wechseln</button>`}<button class="btn sm ghost" data-act="kick" data-arg="${p.id}" aria-label="${esc(p.name)} entfernen">${ic('cross')}</button></span></li>`).join('') || '<li><span class="muted">Noch niemand beigetreten</span></li>'}</ul>
        ${V.players.some(p => !p.online) ? `<button class="btn sm ghost" data-act="kickOffline">${ic('cross')} Alle Offline-Spieler entfernen (${V.players.filter(p => !p.online).length})</button>` : ''}
        <div class="krgm">${ic('krampus')}<span><b>Krampus-Joker ${V.krampusOff ? 'aus' : 'an'}.</b> ${V.krampusOff ? 'Niemand kann den Krampus schicken.' : 'Wer hinten liegt, darf dem führenden Team einmal pro Block eine Frage schwerer machen. Danach ist er bis zum nächsten Block weg.'}</span><button class="btn sm ghost" data-act="krampusToggle" aria-pressed="${!V.krampusOff}">${V.krampusOff ? 'Einschalten' : 'Ausschalten'}</button></div>
        ${V.show.title !== V.show.baseTitle ? `<div class="krgm star">${ic('star')}<span>Diese Show heißt <b>${esc(V.show.title)}</b>, weil die letzten Gewinner sie übernommen haben.</span><button class="btn sm ghost" data-act="titleReset">Alter Name</button></div>` : ''}
        <button class="btn primary" data-act="start" ${J.length ? '' : 'disabled'}>Show starten</button>
        ${J.length ? '' : '<p class="tip" style="margin:0">Sobald das erste Handy beigetreten ist, kannst du starten. Neue Spieler dürfen auch später noch dazukommen.</p>'}</div>`;
    } else if (V.phase === 'break') { const B = c.blockOf(V.g);
      act = `<div class="stack"><p class="small" style="margin:0">${V.g === 0 ? 'Der Fernseher zeigt das Programm der Show.' : 'Pause: Der Fernseher zeigt den Zwischenstand. Zeit für Getränke und Plätzchen.'}</p><p class="small muted" style="margin:0">Block ${B.n + 1}: ${esc(B.games.map(x => x.title).join(', '))}</p><button class="btn primary" data-act="go">Weiter zu „${esc(B.name)}“</button></div>`;
    } else if (V.phase === 'intro') {
      const Kg = V.krampus, Fg = V.krampusFree;
      const krg = Kg ? `<div class="krgm">${ic('krampus')}<span><b>Krampus-Joker:</b> ${esc(c.sideName(Kg.side))} schickt ${esc(Kg.label)} zu ${esc(c.sidesName(Kg.target))}.</span><button class="btn sm ghost" data-act="krampusClear">Zurücknehmen</button></div>`
        : Fg ? `<p class="small muted" style="margin:0">${ic('krampus')} ${c.solo ? 'Alle hinter ' + esc(krBehind(c, Fg.leaders)) + ' können' : esc(c.teamName(Fg.leaders[0] === '0' ? 1 : 0)) + ' kann'} jetzt auf dem Handy den Krampus-Joker ziehen. Warte kurz, bevor du startest.</p>` : '';
      act = `<div class="stack"><p class="small muted" style="margin:0">${esc(TYPE_NAMES[g.type])} · ${g.items.length} ${g.items.length === 1 ? 'Runde' : 'Runden'} · ${c.gp()}</p><p class="small" style="margin:0">${esc(g.shownRules || g.rules)}</p>${krg}
        <div class="row"><button class="btn primary" data-act="play">Spiel starten</button><button class="btn ghost" data-act="skip">Spiel überspringen</button></div></div>`;
    } else if (V.phase === 'play') {
      // Lieder und Filmszenen: drei Knöpfe, z. B. für 3, 5 und 10 Sekunden (jedes Mal von vorn), der nächste ist hervorgehoben
      const stg = V.stages && (it.yt || it.audio);
      const playBtn = () => stg ? `<div class="row">${V.stages.map((x, k) => `<button class="btn ${(V.mstage || 0) === k ? 'primary' : (V.mstage || 0) > k ? '' : 'ghost'}" data-act="melody" data-arg="${k}">${ic('play')} ${x} s</button>`).join('')}</div><p class="small muted" style="margin:0">${V.mstage ? `${V.stages[V.mstage - 1]} s liefen. Wer jetzt richtig tippt, kann noch Punkte holen (3, 2, 1 für die Ersten).` : 'Erst ' + V.stages.map(x => x + ' s').join(', dann ') + ', jedes Mal von vorn. Die Handys können tippen, sobald der erste Ausschnitt läuft.'}</p>`
        : `<button class="btn primary" data-act="melody">${ic('play')} ${it.audio ? 'Liedermix auf dem Fernseher abspielen' : it.yt ? (it.video ? 'Filmausschnitt' : g.type === 'music' ? 'Song' : 'Ausschnitt') + ' auf dem Fernseher abspielen' : 'Melodie auf dem Fernseher abspielen'}</button>`
        + (it.yt ? `<p class="small muted" style="margin:0">YouTube ${fmtT(it.start || 0)}${it.end ? ' bis ' + fmtT(it.end) : ''}${it.video ? ', mit Bild' : ', nur Ton'}. Nochmal drücken spielt es erneut.</p>` : '');
      if (g.type === 'music') act = solution() + playBtn() + `<p class="small muted num" style="margin:0">${c.answeredCount()}</p>` + ansList() + `<button class="btn" data-act="reveal">Antworten schließen und auflösen</button>`;
      else if (g.type === 'bet') { const B = V.bet || {}, keys = c.sideKeys().filter(k => (B.jar || {})[k] !== undefined);
        const row = k => { const al = (B.alloc || {})[k] || [], jar = (B.jar || {})[k] || 0, placed = al.reduce((x, y) => x + y, 0);
          return `<li><span><i class="dot" style="background:${c.sideCol(k)}"></i>${esc(c.sideName(k))} <span class="small muted num">${jar} in der Dose</span></span><span class="small num">${jar ? it.o.map((_, j) => `${'ABCD'[j]} ${al[j] || 0}`).join(' · ') + (placed < jar ? ` · ${jar - placed} frei` : '') : 'leer'} ${(B.locked || {})[k] ? '✓' : ''}</span></li>`; };
        act = solution() + `<ul class="answers">${keys.map(row).join('')}</ul><p class="small muted" style="margin:0">${keys.filter(k => (B.locked || {})[k]).length} von ${keys.length} ${c.solo ? 'sind' : 'Teams sind'} fertig. Nicht verteilte Plätzchen gehen beim Auflösen verloren.</p><button class="btn primary" data-act="reveal">Auflösen</button>`; }
      else if (g.type === 'bluff') { const Bl = V.bluff || {}, wrote = Bl.wrote || [];
        if (Bl.stage === 'write') act = solution() + `<ul class="answers">${J.map(p => `<li><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${p.online ? '' : ' <span class="small off">offline</span>'}</span><span class="muted">${(Bl.fakes || {})[p.id] ? 'geflunkert' : 'schreibt …'}</span></li>`).join('')}</ul>`
          + (wrote.length ? `<details ${det('blufftexts')}><summary class="small muted">Alle Flunkereien ansehen (nur für dich)</summary><ul class="answers">${Object.entries(Bl.fakes || {}).map(([id, t]) => `<li><span>${esc((c.player(id) || {}).name || '?')}</span><span class="small">${esc(t)}</span></li>`).join('')}</ul></details>` : '')
          + `<button class="btn primary" data-act="bluffShow" ${wrote.length ? '' : 'disabled'}>Antworten zum Tippen zeigen</button><p class="small muted" style="margin:0">Haben alle geflunkert, geht es von selbst weiter.</p>`;
        else act = solution() + `<ul class="answers">${(Bl.opts || []).map((o, k) => { const n = J.filter(p => V.ans[p.id] === k).length; return `<li><span><b>${LET[k]}</b> ${esc(o.t)}</span><span class="small muted">${o.truth ? 'Wahrheit' : esc(c.names((o.by || []).map(c.player).filter(Boolean)))}${n ? ` · ${n}× getippt` : ''}</span></li>`; }).join('')}</ul><p class="small muted num" style="margin:0">${c.answeredCount().replace('geantwortet', 'getippt')}</p>${(Bl.hidden || []).length ? `<p class="small muted" style="margin:0">Damit es übersichtlich bleibt, zeigt der Fernseher höchstens 20 Flunkereien${V.mode === 'solo' ? '' : ', aufgeteilt nach Teamgröße'}. Diesmal nicht dabei: ${esc(c.names(Bl.hidden.map(c.player).filter(Boolean)))}. Sie kommen nächste Runde zuerst dran.</p>` : ''}<button class="btn primary" data-act="reveal">Auflösen</button>`; }
      else if (g.type === 'who') { const Wh = V.who || {}, wrote = Wh.wrote || [];
        const list = `<ul class="answers">${J.map(p => `<li><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${p.online ? '' : ' <span class="small off">offline</span>'}</span><span class="muted">${Wh.stage === 'write' ? (wrote.includes(p.id) ? 'geschrieben' : 'schreibt …') : p.id === Wh.author ? 'Autor' : V.ans[p.id] !== undefined ? 'getippt' : 'rät …'}</span></li>`).join('')}</ul>`;
        const texts = Object.keys(Wh.texts || {}).length ? `<details ${det('whotexts')}><summary class="small muted">Alle Antworten ansehen (nur für dich)</summary><ul class="answers">${Object.entries(Wh.texts).map(([id, t]) => `<li><span>${esc((c.player(id) || {}).name || '?')}</span><span class="small">${esc(t)}</span></li>`).join('')}</ul></details>` : '';
        act = solution() + list + texts + (Wh.stage === 'write' ? `<button class="btn primary" data-act="whoShow" ${wrote.length ? '' : 'disabled'}>Eine Antwort zum Raten zeigen</button><p class="small muted" style="margin:0">Haben alle geschrieben, geht es von selbst weiter.</p>` : `<button class="btn primary" data-act="reveal">Auflösen</button>`); }
      else if (BUZZ_TYPES.includes(g.type)) act = solution() + (it.hints ? (H => `<ol class="gmhints small">${H.all.map((h, k) => `<li class="${k < H.n ? '' : 'muted'}">${esc(h)}</li>`).join('')}</ol>${V.buzz ? '' : H.more ? `<button class="btn primary" data-act="hintNext" data-arg="${H.n}">Nächster Hinweis</button>` : '<p class="small muted" style="margin:0">Alle Hinweise sind auf dem Fernseher.</p>'}`)(c.hintInfo()) : '') + (g.type === 'draw' || g.type === 'act' ? `<p class="small muted num" style="margin:0">Noch ${Math.ceil(c.drawLeft() / 1000)} s${g.type === 'act' && V.draw && V.draw.emo ? ` · Emojis: ${esc(V.draw.emo)}` : ''}</p>` : '') + (V.buzz ? `<p style="margin:0"><b>${esc((c.player(V.buzz) || {}).name)}</b> hat gebuzzert. Stimmt die Antwort?</p><div class="row"><button class="btn primary" data-act="judge" data-arg="1">${ic('check')} Richtig</button><button class="btn" data-act="judge" data-arg="0">${ic('cross')} Falsch</button></div>`
          : `<p class="muted" style="margin:0">Warte auf den ersten Buzzer …</p><div class="row"><button class="btn" data-act="reveal">Niemand weiß es: auflösen</button>${g.type === 'draw' ? `<button class="btn ghost" data-act="drawSwap">Jemand anderes malt</button>` : g.type === 'act' ? `<button class="btn ghost" data-act="drawSwap">Jemand anderes macht vor</button>` : ''}</div>`) + ansList();
      else if (g.type === 'live' && c.solo) act = solution() + `<p class="small" style="margin:0">Tippe nach der Aufgabe an, wer gewonnen hat. Mehrere sind möglich.</p><div class="row">${J.map(p => `<button class="btn sm ${(L.liveWin || []).includes(p.id) ? 'primary' : ''}" aria-pressed="${(L.liveWin || []).includes(p.id)}" data-act="liveToggle" data-arg="${p.id}"><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}</button>`).join('')}</div><button class="btn primary" data-act="liveEval">Auswerten</button>`;
      else if (g.type === 'live') act = solution() + `<p class="small" style="margin:0">Trage nach der Aufgabe den Wert in ${esc(it.unit)} ein.</p>${[0,1].map(t => `<div class="lv"><label for="live-${t}"><i class="dot" style="background:${c.tcol(t)}"></i>${esc(c.teamName(t))}</label><input id="live-${t}" inputmode="decimal" autocomplete="off" placeholder="${esc(it.unit)}"></div>`).join('')}<button class="btn primary" data-act="liveEval">Auswerten</button>`;
      else if (g.finale) { const H = V.hunt || {}, cl = (H.claims || []).map(c.player).filter(Boolean), lead = c.elapsed() < 0;
        act = `<div class="solution"><span class="muted small">${lead ? 'Gleich auf dem Fernseher' : 'Gesucht'}</span><br><b>Baum ${H.target}</b></div>`
          + cl.map((p, k) => `<div class="krgm star">${ic('tree')}<span><b>${esc(p.name)}</b> ruft: Gefunden!${k ? '' : ` Steht auf dem Baum die ${H.target}?`}</span><button class="btn sm primary" data-act="huntFound" data-arg="${p.id}">${ic('check')} Stimmt</button><button class="btn sm" data-act="huntNo" data-arg="${p.id}">${ic('cross')} Falsch</button></div>`).join('')
          + `<p class="small" style="margin:0">Ruft jemand ohne Handy, tippe hier den Namen an:</p><div class="row">${J.filter(p => !cl.includes(p)).map(p => { const l = c.huntLeft(c.huntKey(p)); return `<button class="btn sm" data-act="huntFound" data-arg="${p.id}" ${lead ? 'disabled' : ''}><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${l > 0 ? ` <span class="small muted num">${Math.ceil(l / 1000)} s</span>` : ''}</button>`; }).join('')}</div>`
          + `<div class="row"><button class="btn ghost" data-act="huntRedraw">Baum fehlt: andere Zahl</button><button class="btn ghost" data-act="reveal">Niemand findet ihn: auflösen</button></div>`; }
      else if (g.type === 'hunt') { const H = V.hunt || {};
        act = `<div class="solution"><span class="muted small">Gesucht, nur für dich</span><br><b>Baum ${H.target} · Code ${esc(H.code || '')}</b></div>`
          + `<p class="small" style="margin:0">Wer findet ihn zuerst? Kinder ohne Handy: tippe hier an, wer ihn gebracht hat.</p><div class="row">${J.map(p => { const l = c.huntLeft(c.huntKey(p)); return `<button class="btn sm" data-act="huntFound" data-arg="${p.id}"><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${l > 0 ? ` <span class="small muted num">${Math.ceil(l / 1000)} s</span>` : ''}</button>`; }).join('')}</div>`
          + `<button class="btn" data-act="reveal">Niemand findet ihn: auflösen</button>`; }
      else if (g.type === 'quick') { const q = c.quickAt(), lastQ = q.k >= q.n - 1;
        act = solution() + `<p class="small num" style="margin:0"><b>Frage ${q.k + 1} von ${q.n}</b> · ${q.n1} von ${J.length} haben geantwortet. Die Zeit läuft nicht ab, du schaltest weiter.</p>`
          + `<button class="btn primary" data-act="quickNext" data-arg="${q.k}">${lastQ ? 'Frage schließen und auflösen' : `Frage schließen, weiter zu Frage ${q.k + 2}`}</button>` + ansList(); }
      else if (PUSH_TYPES.includes(g.type) || g.type === 'react' || g.type === 'search') act = solution() + ansList() + `<button class="btn primary" data-act="reveal">Ergebnis zeigen</button>`;
      else act = solution() + (g.type === 'mc' && it.yt ? playBtn() : '') + `<p class="small muted num" style="margin:0">${c.answeredCount()}</p>` + ansList() + `<button class="btn primary" data-act="reveal">Antworten schließen und auflösen</button>`;
    } else if (V.phase === 'reveal') {
      const last = V.i >= g.items.length - 1;
      const won = J.filter(p => (V.res.players[p.id] || {}).ok);
      const Q = V.res.quick, qs = it.qs || [];
      const judge = g.type === 'quick' && Q ? `<details ${det('qjudge', true)} class="qjudge"><summary class="small muted">Antworten prüfen. Tippe auf eine Antwort, um sie umzuwerten.</summary>${qs.map((x, k) => `<div class="qj"><p class="small" style="margin:6px 0 4px"><b>${k + 1}.</b> ${esc(x.q)} <span class="muted">→ ${x.draw ? 'Zeichnung: tippe die gelungenen an' : esc(x.o ? x.o[x.a] : (x.acc || []).join(' / '))}</span></p><div class="row">${J.filter(p => (Q[p.id] || {})[k]).map(p => { const r = Q[p.id][k];
          return r.draw ? `<button class="btn sm drawj ${r.ok ? 'ok' : 'no'}" data-act="quickJudge" data-arg="${p.id}:${k}:${r.ok ? 0 : 1}" aria-label="Zeichnung von ${esc(p.name)} ist ${r.ok ? 'richtig' : 'falsch'}">${drawSVG(r.v)}<span>${ic(r.ok ? 'check' : 'cross')} ${esc(p.name)}</span></button>`
            : `<button class="btn sm ${r.ok ? 'ok' : 'no'}" data-act="quickJudge" data-arg="${p.id}:${k}:${r.ok ? 0 : 1}" aria-label="${esc(p.name)}: ${esc(r.v)} ist ${r.ok ? 'richtig' : 'falsch'}">${ic(r.ok ? 'check' : 'cross')} ${esc(p.name)}: ${esc(r.v)}</button>`; }).join('') || '<span class="small muted">keine Antworten</span>'}</div></div>`).join('')}</details>` : '';
      // Lieder: nach der Auflösung das ganze Stück hören, Platzierung zeigen
      const full = g.type === 'music' && (it.yt || it.audio) ? `<button class="btn ghost" data-act="melody">${ic('play')} Ganz anhören</button>` : '';
      const podium = V.res.award && V.res.rank ? `<p class="small" style="margin:0">${V.res.rank.length ? V.res.rank.map((id, k) => `${k + 1}. ${esc((c.player(id) || {}).name || '?')} +${V.res.award[id]}`).join(' · ') : 'Niemand lag richtig.'}</p>` : '';
      if (g.finale) act = `<p class="small" style="margin:0">${V.champ ? `<b>${esc(V.champ.name)}</b> hat Baum ${V.hunt && V.hunt.target} gefunden${c.solo ? '' : `, ${esc(c.teamName(V.champ.team))} gewinnt`}.` : 'Niemand hat den Baum gefunden, es zählen die Punkte.'}</p><button class="btn primary" data-act="next">Zum Endergebnis</button>`;
      else if (c.solo) act = judge + podium + full + `<p class="small" style="margin:0">Diese Runde: ${won.length ? esc(c.names(won)) : 'niemand'}.</p><button class="btn primary" data-act="next">${last ? 'Zur Wertung' : 'Nächste Runde'}</button>`;
      else act = judge + podium + full + `<p class="small num" style="margin:0">${V.res.team ? shareLine(V.res, c) + '.' : `Diese Runde: ${esc(c.teamName(0))} +${V.res.inc[0]}, ${esc(c.teamName(1))} +${V.res.inc[1]}.`} Stand im Spiel ${V.itemWins[0]} : ${V.itemWins[1]}.</p><button class="btn primary" data-act="next">${last ? 'Zur Wertung' : 'Nächste Runde'}</button>`;
    } else if (V.phase === 'result' && c.round) { const mus = g.type === 'music' && g.items.some(x => x.yt || x.audio);
      act = `<p class="small num" style="margin:0">${c.solo ? (c.gameLeaders().length ? 'Die meisten Punkte: ' + esc(c.names(c.gameLeaders())) + '.' : 'Niemand hat gepunktet.') : `${mus || g.type === 'quick' ? 'Punkte' : 'Runden'} in diesem Spiel ${V.itemWins[0]} : ${V.itemWins[1]}.`} Die Punkte sind schon verteilt (${mus ? '3, 2, 1 für die Schnellsten mit der richtigen Antwort' : g.type === 'quick' ? '1 pro Frage' : '1 pro gewonnener Runde'}). Korrigieren kannst du unten.</p>
        <button class="btn primary" data-act="award" data-arg="">${V.g < V.games.length - 1 ? 'Weiter zum nächsten Spiel' : 'Zum Ergebnis'}</button>`;
    } else if (V.phase === 'result') {
      const sug = V.itemWins[0] > V.itemWins[1] ? 0 : V.itemWins[1] > V.itemWins[0] ? 1 : null;
      const lead = c.gameLeaders();
      if (c.solo) act = `<p class="small" style="margin:0">${lead.length ? `Die meisten Runden: ${esc(c.names(lead))}.` : 'Niemand hat eine Runde gewonnen, du entscheidest.'}</p>
        ${lead.length ? `<button class="btn primary" data-act="award" data-arg="${lead.map(p => p.id).join(',')}">${pts(V.g + 1)} an ${esc(c.names(lead))}${lead.length > 1 ? ' (jeweils)' : ''}</button>` : ''}
        <details ${det('award')}><summary class="small muted">Jemand anderem geben</summary><div class="row" style="margin-top:8px">${J.map(p => `<button class="btn sm" data-act="award" data-arg="${p.id}"><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}</button>`).join('')}</div></details>
        <button class="btn ghost" data-act="award" data-arg="">Keine Punkte</button>`;
      else act = `<p class="small num" style="margin:0">Stand im Spiel ${V.itemWins[0]} : ${V.itemWins[1]}. ${sug === null ? 'Gleichstand, du entscheidest.' : 'Vorschlag: ' + esc(c.teamName(sug)) + '.'}</p>
        <div class="row">${[0,1].map(t => `<button class="btn ${sug === t ? 'team' : ''}" style="--c:${c.tcol(t)}" data-act="award" data-arg="${t}">${pts(V.g + 1)} an ${esc(c.teamName(t))}</button>`).join('')}<button class="btn ghost" data-act="award" data-arg="">Keine Punkte</button></div>`;
    }
    // Fernseher und Handys bitten gerade zum Anstoßen: der Spielleiter sieht, auf wen
    if (V.phase === 'result' && V.toast) act = `<p class="small gmcheers">${ic('glass')}<span><b>Jetzt anstoßen.</b> ${esc(c.toastTo())}</span></p>` + act;
    if (V.phase === 'final') { const W = c.solo ? c.soloWinners() : null, w = c.solo ? null : c.winner(), who = c.solo ? (W.length ? c.names(W) : '') : w === null ? '' : c.teamName(w);
      const taken = V.show.title !== V.show.baseTitle;
      const Ce = V.ceremony, ns = Ce && Ce.next && c.player(Ce.next);
      act = (Ce ? `<p class="small" style="margin:0">Siegerehrung ${Ce.k + 1} von ${Ce.n}: <b>${esc((c.player(Ce.cur.id) || {}).name || '?')}</b></p><div class="row"><button class="btn primary" data-act="ceremony" data-arg="${Ce.k + 1}">${ns ? 'Weiter: ' + esc(ns.name) : V.awardsN ? 'Weiter zu den Auszeichnungen' : 'Zurück zum Ergebnis'}</button>${Ce.k ? `<button class="btn ghost" data-act="ceremony" data-arg="${Ce.k - 1}">Zurück</button>` : ''}<button class="btn ghost" data-act="ceremony" data-arg="-1">Beenden</button></div>`
          : `<button class="btn ${V.awards ? '' : 'primary'}" data-act="ceremony" data-arg="0">${ic('star')} Siegerehrung ${V.awards ? 'noch einmal' : 'starten'}</button>${V.awards ? '' : '<p class="small muted" style="margin:0">Der Fernseher ehrt alle nacheinander, vom letzten Platz bis zum Sieg, mit allem, was sie heute geschafft haben. Du schaltest weiter.</p>'}`)
        + (V.awardsN && !Ce ? `<button class="btn" data-act="awardsToggle">${ic('star')} ${V.awards ? 'Zurück zum Ergebnis' : 'Nur die Auszeichnungen zeigen'}</button><p class="small muted" style="margin:0">${V.awards ? 'Der Fernseher zeigt die Auszeichnungen, jedes Handy die eigene.' : `Wer war am Buzzer am besten, wer hat am besten geflunkert? ${V.awardsN} ${V.awardsN === 1 ? 'Auszeichnung wartet' : 'Auszeichnungen warten'}.`}</p>` : '')
        + (who ? `<div class="krgm star">${ic('star')}<span>${taken ? `Die nächste Show heißt <b>${esc(V.show.title)}</b>.` : `Der Stern wandert: ${esc(who)} ${c.solo && W.length > 1 ? 'übernehmen' : 'übernimmt'} die Show? Der Fernseher zeigt dann den neuen Namen, auch in der nächsten Runde.`}</span>${taken ? '' : `<button class="btn sm primary" data-act="titleTake">Show übergeben</button>`}</div>` : '')
        + `<div class="row"><button class="btn primary" data-act="reset" data-arg="keep">Neue Show, gleiche Spieler</button><button class="btn ghost" data-act="reset">Neue Show, alle neu</button></div>`; }

    const lobby = V.phase === 'lobby', n = V.games.length;
    const editable = k => !V.games[k].finale && (lobby || k > V.g || (k === V.g && V.phase === 'intro'));
    const agenda = `<ol class="agenda">${V.games.map((x, k) => { const w = V.gameWinners[k]; const done = !lobby && (k < V.g || V.phase === 'final');
      const res = !done ? '' : (w === null || w === undefined) ? '<span>–</span>' : Array.isArray(w) ? `<span class="small">${esc(c.names(w.map(id => c.player(id)).filter(Boolean)))}</span>` : `<span style="color:${c.tcol(w)}">${c.tic(w)}</span>`;
      const tools = (x.type === 'hunt' && !x.finale && V.huntList ? `<button class="btn sm ghost" data-act="huntPrint" aria-label="Druckliste mit Nummern und Codes" title="Druckliste mit Nummern und Codes">${ic('tree')}</button>` : '') + (editable(k) ? `<button class="btn sm ghost" data-act="edit" data-arg="${k}" aria-label="Fragen von ${esc(x.title)} ansehen und bearbeiten">${ic('edit')}</button>` : '')
 + (lobby && !x.block && k > 0 ? `<button class="btn sm ghost" data-act="blockSet" data-arg="${k}" aria-label="Ab hier neuer Block mit Pause" title="Ab hier neuer Block mit Pause">${ic('flag')}</button>` : '')
        + (lobby ? `<button class="btn sm ghost" data-act="lineupMove" data-arg="${k}:-1" aria-label="früher" ${k === 0 ? 'disabled' : ''}>${ic('up')}</button><button class="btn sm ghost" data-act="lineupMove" data-arg="${k}:1" aria-label="später" ${k === n - 1 ? 'disabled' : ''}>${ic('down')}</button><button class="btn sm ghost" data-act="lineupRemove" data-arg="${k}" aria-label="${esc(x.title)} entfernen" ${n === 1 ? 'disabled' : ''}>${ic('cross')}</button>` : '');
      const head = x.block ? `<li class="blk" data-k="blk-${k}"><span>${esc(x.block)}</span>${lobby ? `<button class="btn sm ghost" data-act="blockSet" data-arg="${k}" aria-label="Block umbenennen oder entfernen">${ic('edit')}</button>` : ''}</li>` : '';
      return head + `<li data-k="ag-${x.id || k}" class="${k === V.g && !lobby && V.phase !== 'final' ? 'cur' : ''}"><span class="th">${c.thumb(x)}</span><span>${esc(x.title)}<span class="typ">${esc(TYPE_NAMES[x.type])} · ${x.items.length} ${x.items.length === 1 ? 'Runde' : 'Runden'}</span></span><span class="pts">${res}${c.round ? '' : pts(k + 1)}</span>${tools ? `<span class="tools">${tools}</span>` : ''}</li>`; }).join('')}</ol>`;
    const library = lobby && V.library ? `<details ${det('lib')} class="lib"><summary>Spiel hinzufügen</summary><ul>${V.library.map(x => `<li><span class="th">${c.thumb(x)}</span><span><b>${esc(x.title)}</b><span class="typ">${esc(TYPE_NAMES[x.type])} · ${x.n} ${x.n === 1 ? 'Runde' : 'Runden'}</span><span class="small muted">${esc(x.rules)}</span></span><span class="libbtns"><button class="btn sm" data-act="lineupAdd" data-arg="${esc(x.id)}">${ic('plus')} Dazu</button>${CATALOG_TYPES.includes(x.type) ? `<button class="btn sm ghost" data-act="lineupPick" data-arg="${esc(x.id)}">Fragen wählen</button>` : ''}</span></li>`).join('')}</ul></details>
      <button class="btn sm ghost" data-act="lineupDefault">${ic('reset')} Standard-Ablauf wiederherstellen</button>` : '';
    const themes = `<div class="themes">${Object.entries(V.themes).map(([k, t]) => `<button class="thm" aria-pressed="${k === V.theme}" data-act="theme" data-arg="${k}"><i class="pv" style="background-image:url('${t.img.tv}')"></i><span>${esc(t.label)}</span><small>${esc(t.name)}</small></button>`).join('')}</div>`;
    const jump = V.phase !== 'lobby' ? `<details ${det('jump')}><summary class="small muted">Zu einem Spiel springen</summary><div class="row" style="margin-top:8px">${V.games.map((x, k) => `<button class="btn sm ${k === V.g ? 'primary' : ''}" data-act="jump" data-arg="${k}">${k + 1}</button>`).join('')}</div></details>` : '';
    const est = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' Min.' : ''}` : `${m} Min.`;
    const lengths = lobby && V.lengths && V.lengths.length ? `<div class="stack"><span class="small muted">Wie lange soll die Show gehen?</span><div class="modes lens" role="group" aria-label="Showlänge">${V.lengths.map(x => `<button class="btn ${V.length === x.key ? 'primary' : 'ghost'}" data-act="lineupLength" data-arg="${esc(x.key)}" aria-pressed="${V.length === x.key}">${esc(x.label)}<small class="num">${x.games} Spiele${x.key === 'alles' || V.show.qset ? ` · <span class="nowrap">ca. ${est(x.est)}</span>` : ''}</small></button>`).join('')}</div>
      <p class="small muted" style="margin:0">Geschätzt mit Zeit zum Reden und Auflösen. Bei mehreren Runden pro Spiel werden die Fragen zufällig gezogen, so ist es nicht jedes Mal dasselbe. Nochmal tippen zieht neu.</p></div>` : '';
    const qmodes = V.qmodes || [];
    const sets = lobby && (V.qsets || qmodes.length) ? `<div class="stack"><span class="small muted">Welche Fragen?</span><div class="modes lens sets" role="group" aria-label="Fragen-Set">${['mix', ...Array.from({ length: V.qsets }, (_, k) => k + 1)].map(k => { const on = k === 'mix' ? !V.show.qset : V.show.qset === k;
      return `<button class="btn ${on ? 'primary' : 'ghost'}" data-act="lineupSet" data-arg="${k}" aria-pressed="${on}">${k === 'mix' ? 'Gemischt' : 'Set ' + k}<small>${k === 'mix' ? 'zufällig' : 'je 5 Runden'}</small></button>`; }).join('')}</div>
      ${qmodes.length ? `<div class="modes lens" role="group" aria-label="Fragen-Modus">${qmodes.map(m => { const on = V.show.qset === m.key;
        return `<button class="btn ${on ? 'primary' : 'ghost'}" data-act="lineupSet" data-arg="${esc(m.key)}" aria-pressed="${on}">${esc(m.label)}<small>${esc(m.hint || 'eigene Fragen')}</small></button>`; }).join('')}</div>` : ''}
      <p class="small muted" style="margin:0">Gemischt zieht die Fragen zufällig. Ein Set hat feste Fragen: jedes Fragespiel spielt seine 5 Runden, die 5 Leichten eine Runde. So könnt ihr die Show ${V.qsets}-mal mit anderen Fragen spielen. Mit Set dauert sie etwas länger, die Zeiten stehen oben an den Längen.${qmodes.length ? ` ${qmodes.map(m => '„' + esc(m.label) + '“').join(' und ')} ${qmodes.length > 1 ? 'sind Modi' : 'ist ein Modus'} mit ganz eigenen Fragen für dieselben Spiele, jedes Mal neu gemischt, und ${qmodes.length > 1 ? 'bringen ihr' : 'bringt sein'} passendes Theme mit.` : ''}</p></div>` : '';
    // Eigene Fragen-Sets: den Ablauf mit eigenen Fragen unter einem Namen speichern und in jeder Show wieder laden
    const day = t => t ? new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: '2-digit' }) : '';
    const MS = V.mysets || [], cur = V.myset;
    const mysets = lobby ? `<div class="stack mysets"><span class="small muted">Eigene Fragen-Sets</span>
      ${cur ? `<div class="myset-cur"><span>Geladen: <b>${esc(cur.name)}</b>${cur.dirty ? ' · seitdem geändert' : ''}</span>${cur.dirty ? `<button class="btn sm primary" data-act="mySetUpdate" data-arg="${esc(cur.id)}">${ic('save')} Änderungen speichern</button>` : ''}</div>` : ''}
      ${MS.length ? `<ul class="myset-list">${MS.map(x => `<li class="${cur && cur.id === x.id ? 'on' : ''}"><span><b>${esc(x.name)}</b><span class="typ">${x.n} ${x.n === 1 ? 'Spiel' : 'Spiele'} · ${x.rounds} Runden${x.at ? ' · ' + day(x.at) : ''}</span></span><span class="tools">
        <button class="btn sm ${cur && cur.id === x.id ? 'ghost' : ''}" data-act="mySetLoad" data-arg="${esc(x.id)}">${cur && cur.id === x.id ? 'Neu laden' : 'Laden'}</button>
        <button class="btn sm ghost" data-act="mySetRename" data-arg="${esc(x.id)}" aria-label="${esc(x.name)} umbenennen" title="Umbenennen">${ic('edit')}</button>
        <button class="btn sm ghost" data-act="mySetExport" data-arg="${esc(x.id)}" aria-label="${esc(x.name)} als Datei herunterladen" title="Als Datei herunterladen">${ic('download')}</button>
        <button class="btn sm ghost" data-act="mySetDelete" data-arg="${esc(x.id)}" aria-label="${esc(x.name)} löschen" title="Löschen">${ic('cross')}</button></span></li>`).join('')}</ul>` : ''}
      <div class="row"><button class="btn sm" data-act="mySetNew">${ic('save')} Ablauf als neues Set speichern</button><button class="btn sm ghost" data-act="mySetImport">${ic('upload')} Set-Datei laden</button></div>
      <p class="small muted" style="margin:0">So baust du ein eigenes Set: Ablauf zusammenstellen, mit dem Stift die Fragen jedes Spiels ändern oder eigene eintragen, dann unter einem Namen speichern. Gespeicherte Sets gibt es in jeder Show, auch unter einem anderen Show-Code. Mit dem Pfeil nach unten bekommst du eine Datei als Sicherung oder zum Weitergeben.</p></div>` : '';
    // Baum-Finale: Schalter und Einstellungen, bis es losgeht
    const Fi = V.finale, fOn = lobby ? Fi.on : Fi.at >= 0, fOpen = lobby || (Fi.at < 0 ? !(V.champ) : V.phase !== 'final' && (V.g < Fi.at || (V.g === Fi.at && ['break', 'intro'].includes(V.phase))));
    const fset = (k, lbl, list, unit) => `<div class="fset"><span class="small">${lbl}</span><div class="row">${(list.includes(Fi[k]) ? list : [...list, Fi[k]].sort((a, b) => a - b)).map(n => `<button class="btn sm ${Fi[k] === n ? 'primary' : 'ghost'} num" aria-pressed="${Fi[k] === n}" data-act="finale" data-arg="${k}:${n}">${fmt(n)}${unit}</button>`).join('')}<button class="btn sm ghost" data-act="finaleAsk" data-arg="${k}" aria-label="${lbl}: andere Zahl">${ic('edit')}</button></div></div>`;
    const finale = !fOpen ? '' : `<section class="stack fin"><h3>${ic('tree')} Baum-Finale</h3>
      <div class="modes" role="group" aria-label="Baum-Finale"><button class="btn ${fOn ? 'primary' : 'ghost'}" data-act="finale" data-arg="on:1" aria-pressed="${fOn}">${V.phase === 'final' && !fOn ? 'Jetzt noch anhängen' : 'Mit Baum-Finale'}</button><button class="btn ${fOn ? 'ghost' : 'primary'}" data-act="finale" data-arg="on:0" aria-pressed="${!fOn}">Ohne, Punkte entscheiden</button></div>
      <p class="small muted" style="margin:0">Du verteilst die gedruckten Bäume im Raum. Zum Schluss nennt der Fernseher eine Zahl. Die Führenden suchen sofort los, alle anderen je nach Rückstand später. Wer den Baum zuerst findet, gewinnt die Show.</p>
      ${fOn ? fset('trees', `Bäume, nummeriert von 1 bis ${Fi.trees}`, [30, 50, 100], '') + fset('perPoint', 'Vorsprung pro Punkt', [1, 2, 3, 5], ' s') + fset('max', 'Die Letzten warten höchstens', [30, 45, 60, 90], ' s') : ''}</section>`;
    const ablauf = `<section class="stack"><h3>Ablauf · ${n} Spiele · ${lobby ? 'ca. ' + est(V.estimate || 0) + ' · ' : V.estimate ? 'noch ca. ' + est(V.estimate) + ' · ' : ''}${c.round ? V.games.reduce((a, x) => a + (x.finale ? 0 : x.items.length), 0) + ' Runden, je 1 Punkt' : V.games.reduce((a, _, k) => a + k + 1, 0) + ' Punkte'}</h3>${lengths}${sets}${mysets}${lobby ? '<p class="small muted" style="margin:0">Stell dir die Show zusammen: Spiele dazunehmen, sortieren, entfernen. Mit dem Stift siehst du alle Fragen, kannst andere aus dem Katalog ankreuzen und eigene schreiben. Mit der Fahne beginnt ab diesem Spiel ein neuer Block, davor zeigt der Fernseher den Zwischenstand.</p>' : ''}${agenda}${library}${jump}</section>`;
    return `<div><span class="phase">${PHASES[V.phase]}</span><div class="status">${status}</div></div>
      <p class="err" role="alert" style="margin:-10px 0 -10px">${esc(L.error || '')}</p>
      <section class="stack">${act}${V.canCount || V.endAt ? (cd => `<button class="btn" data-act="countdown">${ic('stop10')} ${cd === null ? 'Noch 10 Sekunden ansagen' : `Countdown stoppen (${cd} s)`}</button>${cd === null ? '' : '<p class="small muted" style="margin:0">Danach geht es von selbst weiter. Was auf den Handys schon eingetippt ist, wird mitgenommen.</p>'}`)(c.countdown()) : ''}
        ${V.undo ? `<button class="btn sm ghost undo" data-act="undo" data-arg="${V.undo.n}">${ic('reset')} Rückgängig: ${esc(V.undo.label)}</button>` : ''}</section>
      ${finale}${lobby ? ablauf : ''}
      <section><h3>Punktestand korrigieren</h3><div class="stack">${c.solo ? (c.ranking().map(p => `<div class="scorefix"><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}</span><button class="btn sm" data-act="fix" data-arg="${p.id}:-1" aria-label="${esc(p.name)} einen Punkt abziehen">−1</button><b>${c.ps(p)}</b><button class="btn sm" data-act="fix" data-arg="${p.id}:1" aria-label="${esc(p.name)} einen Punkt dazu">+1</button></div>`).join('') || '<p class="small muted" style="margin:0">Noch keine Spieler.</p>') : [0,1].map(t => `<div class="scorefix"><span><i class="dot" style="background:${c.tcol(t)}"></i>${esc(c.teamName(t))}</span><button class="btn sm" data-act="fix" data-arg="${t}:-1" aria-label="einen Punkt abziehen">−1</button><b>${V.scores[t]}</b><button class="btn sm" data-act="fix" data-arg="${t}:1" aria-label="einen Punkt dazu">+1</button></div>`).join('')}</div></section>
      ${lobby ? '' : ablauf}
      <section><h3>Theme</h3>${themes}<p class="small muted" style="margin:10px 0 0">Das Theme ändert Bilder, Farben, Schriften und Teamnamen. Die Fragen kommen aus dem Inhaltspaket „${esc(V.show.contentPack)}“.</p></section>
      <section class="stack"><button class="btn ghost sm" data-act="reset" data-arg="keep">${ic('reset')} Show zurücksetzen</button></section>`;
  }

  W.SQV = { PEN, penOf, tvHTML, phoneHTML, gmHTML, ctx, ANSWER_TYPES, BUZZ_TYPES, PUSH_TYPES, TYPE_NAMES, CATALOG_TYPES };
})(window);
