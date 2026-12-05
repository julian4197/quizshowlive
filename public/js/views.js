/* Bildschirm-Inhalte für Fernseher, Handy und Spielleiter. Alles wird aus dem Zustand V berechnet, den der Server schickt. */
(function (W) {
  'use strict';
  const { ic, esc, fmt, pts, now } = W.SQ;
  const ANSWER_TYPES = ['mc', 'music', 'tf', 'estimate', 'stop10', 'sort', 'react'];
  const PUSH_TYPES = ['tap', 'shake'];
  const BUZZ_TYPES = ['buzz', 'reveal', 'draw'];
  const TYPE_NAMES = {draw:'Montagsmaler',who:'Wer war\'s?',hunt:'Baum-Jagd',music:'Musik erraten',reveal:'Bilderrätsel',mc:'Multiple Choice',tf:'Wahr oder gelogen',buzz:'Buzzer-Frage',estimate:'Schätzfrage',stop10:'Stopp bei 10',sort:'Zeitstrahl',tap:'Schnell-Tippen',live:'Live-Aufgabe',quick:'Schnellrunde',react:'Reaktion',shake:'Schütteln'};
  const PHASES = {break:'Pause',lobby:'Lobby',intro:'Spielkarte',play:'Spielphase',reveal:'Auflösung',result:'Wertung',final:'Finale'};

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
    const winner = () => V.scores[0] === V.scores[1] ? null : (V.scores[0] > V.scores[1] ? 0 : 1);
    // Die 5 Leichten: welche Frage gerade läuft und wie viel Zeit noch bleibt
    const quickAt = () => { const e = elapsed(), qs = item.qs || [], base = (Number(item.secs) || V.consts.QUICK_SECS || 20) * 1000; let t = 0, k = qs.length, Q = base, st = 0;
      for (let j = 0; j < qs.length; j++) { const d = qs[j].secs ? qs[j].secs * 1000 : base; if (e < t + d) { k = j; Q = d; st = t; break; } t += d; }
      return { k: e < 0 ? 0 : k, n: qs.length, Q, left: Q - (Math.max(0, e) - st), over: k >= qs.length }; };
    const fired = () => V.fireAt && now() >= V.fireAt;
    // Einzelspieler-Modus: jede Person hat eigene Farbe und eigene Punkte
    const solo = V.mode === 'solo';
    // 16 gut unterscheidbare Farben (hell genug für dunkle Schrift auf dunklem Grund). Ab Spieler 17 wiederholt sich
    // die Farbe, dafür wechselt das Zeichen im Punkt (Stern, Schneeflocke, Funke), so bleibt jede Person eindeutig.
    const PAL = ['#E4572E', '#3D8BD4', '#F2C14E', '#5DB85C', '#B370C9', '#F08CAE', '#3FC1C9', '#E8913D', '#9BC53D', '#8C7CF0', '#C9A27E', '#4FD1A5', '#D9489B', '#8EC5F5', '#B8B8B8', '#E8E07A'];
    const PIC = ['star', 'flake', 'spark'];
    const pidx = p => Math.max(0, V.players.findIndex(x => x.id === p.id));
    const pc = p => !p ? 'var(--muted)' : solo ? PAL[pidx(p) % PAL.length] : tcol(p.team);
    const pi = p => !p ? '' : solo ? ic(PIC[Math.floor(pidx(p) / PAL.length) % PIC.length]) : tic(p.team);
    const ps = p => (V.pscores || {})[p.id] || 0;
    const ranking = () => joined.slice().sort((a, b) => ps(b) - ps(a) || a.name.localeCompare(b.name));
    const top = (val, list = joined) => { const best = Math.max(0, ...list.map(val)); return best > 0 ? list.filter(p => val(p) === best) : []; };
    const names = list => list.map(p => p.name).join(', ').replace(/, ([^,]*)$/, ' und $1');
    const gameLeaders = () => top(p => (V.pwins || {})[p.id] || 0);
    const soloWinners = () => top(ps);
    // Baum-Jagd: Wartezeit (s) für ein Team oder einen Spieler und wie lange es noch dauert
    const huntWait = key => (V.hunt && V.hunt.delays && V.hunt.delays[key]) || 0;
    const huntLeft = key => Math.max(0, huntWait(key) * 1000 - elapsed());
    const huntKey = p => solo ? p.id : p.team;
    // Blöcke: ein Block beginnt bei einem Spiel mit Blocknamen (das erste Spiel immer)
    const blocks = () => { const out = []; V.games.forEach((x, k) => { if (k === 0 || x.block) out.push({ name: x.block || 'Los geht\'s', start: k, games: [] }); out[out.length - 1].games.push(x); }); return out; };
    const blockOf = k => { const B = blocks(); let j = 0; B.forEach((b, n) => { if (b.start <= k) j = n; }); return { ...B[j], n: j, total: B.length, all: B }; };
    // Montagsmaler: Restzeit, steht still, solange jemand gebuzzert hat
    const drawLeft = () => Math.max(0, ((V.draw && V.draw.secs) || 60) * 1000 - (((V.pauseAt || now()) - V.playStart) - (V.paused || 0)));
    const painter = () => V.draw && player(V.draw.painter);
    /* Spannung für die Show-Effekte am Fernseher: wer vorne liegt (Farbe für den Flammenrahmen),
       Abstand zum Zweiten und ob das anstehende Spiel (g + 1 Punkte) noch alles drehen kann */
    const standing = () => {
      let lead = null, gap = 0, any = false;
      if (solo) { const R = ranking(), a = R[0] ? ps(R[0]) : 0, b = R[1] ? ps(R[1]) : 0; any = a > 0; gap = a - b; if (a > b) lead = { color: pc(R[0]), name: R[0].name, id: R[0].id }; }
      else { const [a, b] = V.scores; any = a + b > 0; gap = Math.abs(a - b); if (a !== b) { const t = a > b ? 0 : 1; lead = { color: tcol(t), name: teamName(t), team: t }; } }
      return { lead, gap, any, tie: any && gap === 0, close: any && gap <= V.g + 1 };
    };
    return { standing, blocks, blockOf, drawLeft, painter, huntWait, huntLeft, huntKey, T, game, item, player, joined, teamName, tic, tcol, elapsed, revealProgress, answered, art, thumb, answeredCount, winner, quickAt, fired, solo, pc, pi, ps, ranking, names, gameLeaders, soloWinners };
  }

  // Beschriftung vor dem Ergebnis: bei Geschick-Spielen der Name des Siegers, sonst die Lösung
  const solLabel = t => t === 'live' || t === 'who' ? '' : t === 'react' || t === 'tap' || t === 'shake' ? 'Gewonnen hat: ' : 'Lösung: ';
  // Zeichnung aus Strichen (Raster 0 bis 200) als SVG
  const drawSVG = st => `<svg class="drw" viewBox="0 0 200 200" aria-hidden="true">${(st || []).map(x => `<polyline points="${x.map(Number).join(' ')}"/>`).join('')}</svg>`;
  function scorebar(V, c) {
    const L = V.phase === 'lobby' ? null : c.standing().lead;
    if (c.solo) { const R = c.ranking(), shown = R.slice(0, R.length > 6 ? 5 : 6);
      return `<div class="scorebar solo${R.length > 6 ? ' many' : ''}">${shown.map((p, k) => `<div class="sb" style="--c:${c.pc(p)}"${L && L.id === p.id ? ` data-flame="${c.pc(p)}" data-flame-h="s"` : ''}><span class="rk num">${k + 1}</span><span>${esc(p.name)}</span><span class="n ${c.ps(p) ? 'bump' : ''}" data-k="s-${p.id}-${c.ps(p)}">${c.ps(p)}</span></div>`).join('')}${R.length > shown.length ? `<div class="sb more">+${R.length - shown.length}</div>` : ''}</div>`; }
    return `<div class="scorebar">${[0,1].map(t => `<div class="sb" style="--c:${c.tcol(t)}"${L && L.team === t ? ` data-flame="${c.tcol(t)}" data-flame-h="s"` : ''}>${c.tic(t)}<span>${esc(c.teamName(t))}</span><span class="n ${V.scores[t] ? 'bump' : ''}" data-k="s${t}-${V.scores[t]}">${V.scores[t]}</span></div>`).join('')}</div>`;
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
        <div class="qrbox"><img class="qr" src="/qr.svg" alt="QR-Code zum Beitreten"><span class="url">${esc(opts.joinHost || '')}</span><span class="muted">Mit dem Handy scannen oder Adresse eingeben</span></div></div></div><div></div>`;
    }
    const roundTxt = (V.phase === 'play' || V.phase === 'reveal') && g.n > 1 ? ` · Runde ${V.i + 1} von ${g.n}` : '';
    const top = `<div class="tv-top"><span class="show">${esc(title)}</span><span class="num">Spiel ${V.g + 1} von ${V.show.total}${roundTxt} · ${pts(V.g + 1)}</span></div>`;
    let main = '', cls = '';
    if (V.phase === 'break') { const B = c.blockOf(V.g), first = V.g === 0;
      const prog = `<ol class="prog">${B.all.map((b, n) => `<li class="${n < B.n ? 'done' : n === B.n ? 'now' : ''}"><span class="num">${n + 1}</span>${esc(b.name)}</li>`).join('')}</ol>`;
      const list = `<div class="blkgames">${B.games.map(x => `<span class="bg"><span class="th">${c.thumb(x)}</span>${esc(x.title)}</span>`).join('')}</div>`;
      let stand = '';
      const St = c.standing();
      if (!first && c.solo) stand = `<ol class="podium">${c.ranking().slice(0, 5).map((p, k) => `<li style="--c:${c.pc(p)}"${k === 0 && St.lead ? ` data-flame="${c.pc(p)}"` : ''}><span class="rk num">${k + 1}</span><b>${esc(p.name)}</b><span class="num">${pts(c.ps(p))}</span></li>`).join('')}</ol>`;
      else if (!first) stand = `<p class="rscore">${[0,1].map(t => `<span class="tm" style="--c:${c.tcol(t)}">${c.tic(t)}${esc(c.teamName(t))}</span>`).join(`<b class="disp num" aria-label="${V.scores[0]} zu ${V.scores[1]} Punkten">${V.scores[0]} : ${V.scores[1]}</b>`)}</p>`;
      // Vor der Baum-Jagd: wer wie lange warten muss
      const HP = V.huntPreview, who = !HP ? [] : c.solo ? c.joined.filter(p => HP[p.id]).sort((a, b) => HP[a.id] - HP[b.id]).slice(0, 6).map(p => `${esc(p.name)} ${HP[p.id]} s`) : [0, 1].filter(t => HP[t]).map(t => `${esc(c.teamName(t))} ${HP[t]} s`);
      const hp = HP ? `<p class="sub">${who.length ? `Im Finale warten: ${who.join(' · ')}. ${c.solo ? 'Alle anderen suchen' : esc(c.teamName(HP[0] ? 1 : 0)) + ' sucht'} sofort.` : 'Im Finale suchen alle gleichzeitig los.'}</p>` : '';
      const drama = first || !St.any ? '' : St.tie ? `<span class="pill drama" data-flame="#FF8A3D">Gleichstand! Alles ist offen</span>`
        : St.close ? `<span class="pill drama" data-flame="#FF8A3D">Kopf an Kopf! ${esc(St.lead.name)} führt nur mit ${St.gap} ${St.gap === 1 ? 'Punkt' : 'Punkten'}</span>` : '';
      main = `<span class="pill">${first ? 'Das Programm' : 'Pause · Zwischenstand'}</span>${prog}` + (first ? '' : stand + drama)
        + `<p class="sub">${first ? 'Wir starten mit' : 'Weiter geht es mit'} Block ${B.n + 1}: <b>${esc(B.name)}</b></p>${list}${hp}`;
    } else if (V.phase === 'intro') {
      main = `<div class="intro"><div class="art">${c.art(g)}</div><div class="txt"><h1 class="disp h-xl">${esc(g.title)}</h1><p class="sub" style="text-align:left">${esc(g.shownRules || g.rules)}</p><div class="row" style="gap:1.6cqw"><span class="pill"${(St => St.any && St.close ? ` data-flame="#FF8A3D"` : '')(c.standing())}>Um ${pts(V.g + 1)}</span><span class="meta">Spiel ${V.g + 1} von ${V.show.total} · ${esc(g.cat)}</span></div></div></div>`;
    } else if (V.phase === 'play' || V.phase === 'reveal') {
      const rev = V.phase === 'reveal', R = V.res;
      const optsHTML = () => `<div class="opts">${it.o.map((o, k) => `<div class="opt ${rev ? (k === it.a ? 'right' : 'dim') : ''}"><span class="L">${'ABCD'[k]}</span>${esc(o)}</div>`).join('')}</div>`;
      const eq = () => rev ? '' : `<div class="eq ${now() < V.musicUntil ? '' : 'still'}">${'<i></i>'.repeat(11)}</div>`;
      if (g.type === 'music') main = `<p class="q">${it.yt ? 'Welches Lied ist das?' : 'Welches Lied spielt die Spieluhr?'}</p>` + eq() + optsHTML();
      else if (g.type === 'reveal') { cls = 'rev';
        const pr = c.revealProgress(), b = V.buzz && c.player(V.buzz), order = W.SQ.tileOrder(V.g * 10 + V.i), shown = Math.floor(pr * 40);
        const zoom = it.mode === 'zoom' ? `transform:scale(${(5 - 4 * pr).toFixed(3)});transform-origin:${esc(it.focus || '50% 40%')}` : '';
        main = `<div class="puzzle"><img src="${esc(it.img)}" alt="" style="${zoom}">${it.mode === 'tiles' ? `<div class="tiles">${order.map(k => `<i class="${k < shown ? 'off' : ''}"></i>`).join('')}</div>` : ''}</div>`
          + (rev ? '' : `<div class="bar"><b style="width:${(pr * 100).toFixed(1)}%"></b></div>` + (b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">Wer ist das? Buzzer drücken!</p>`)); }
      else if (g.type === 'mc') main = `<p class="q">${esc(it.q)}</p>` + (it.yt && !it.video ? eq() : '') + optsHTML();
      else if (g.type === 'tf') main = `<p class="q">${esc(it.q)}</p><div class="tf">${[true,false].map(v => `<div class="opt ${rev ? (v === it.a ? 'right' : 'dim') : ''}">${ic(v ? 'check' : 'cross')} ${v ? 'Wahr' : 'Gelogen'}</div>`).join('')}</div>`;
      else if (g.type === 'buzz') { const b = V.buzz && c.player(V.buzz);
        main = `<p class="q">${esc(it.q)}</p>` + (rev ? '' : b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">Wer weiß es? Buzzer drücken!</p>`); }
      else if (g.type === 'estimate') main = `<p class="q">${esc(it.q)}</p>` + (rev ? '' : `<p class="sub">Tippt eure Schätzung ins Handy.</p>`);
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
            + `<div class="bar quickbar"><b style="width:${Math.max(0, Math.min(100, q.left / q.Q * 100)).toFixed(1)}%"></b></div>`; } }
      else if (g.type === 'react') {
        if (rev) main = `<h1 class="disp h-l">${esc(g.title)}</h1>`;
        else if (c.fired()) main = `<div class="react go" data-k="go">${ic('react')}<span class="disp">Jetzt!</span></div><p class="sub num">${c.answeredCount().replace('geantwortet', 'gedrückt')}</p>`;
        else main = `<div class="react wait" data-k="wait">${ic('react')}<span class="disp">Die Plätzchen backen …</span></div><p class="sub">Erst drücken, wenn es „Jetzt!“ heißt. Wer zu früh drückt, verbrennt sie.</p><p class="sub num">${c.answeredCount().replace('geantwortet', 'gedrückt')}</p>`; }
      else if (PUSH_TYPES.includes(g.type)) { const left = Math.max(0, V.consts.TAP_MS - c.elapsed()), max = Math.max(g.type === 'shake' ? 30 : 60, ...c.joined.map(p => V.taps[p.id] || 0));
        main = `<h1 class="disp h-l">${rev ? (g.type === 'shake' ? 'Wer hat geschüttelt?' : 'Wer hat geschoben?') : left > 0 ? (g.type === 'shake' ? 'Schüttelt! Noch ' : 'Noch ') + Math.ceil(left / 1000) + ' Sekunden' : 'Zeit um!'}</h1><div class="lanes">${c.joined.map(p => { const n = V.taps[p.id] || 0, pct = 5 + 82 * n / max, win = rev && R && R.players[p.id] && R.players[p.id].ok; return `<div class="lane${win ? ' win' : ''}" data-k="ln-${p.id}"><span class="nm"><span class="nmt">${esc(p.name)}</span><span class="num">${n}</span></span><span class="track"><span class="goal">${ic(g.type === 'shake' ? 'flake' : 'flag')}</span><span class="sled" style="left:${pct}%;background:${c.pc(p)}">${c.pi(p)}</span></span></div>`; }).join('')}</div>`; }
      else if (g.type === 'hunt') { const H = V.hunt || {}, e = Math.max(0, c.elapsed()), mm = `${Math.floor(e / 60000)}:${String(Math.floor(e / 1000) % 60).padStart(2, '0')}`;
        const who = c.solo ? c.joined.map(p => ({ k: p.id, name: p.name, col: c.pc(p), icon: c.pi(p) })) : [0, 1].map(t => ({ k: t, name: c.teamName(t), col: c.tcol(t), icon: c.tic(t) }));
        const rows = who.slice().sort((a, b) => c.huntWait(a.k) - c.huntWait(b.k)).slice(0, 10).map(x => { const l = c.huntLeft(x.k);
          return `<div class="hrow ${l > 0 ? 'wait' : 'go'}" style="--c:${x.col}"><span class="dot">${x.icon}</span><b>${esc(x.name)}</b><span class="num">${l > 0 ? 'startet in ' + Math.ceil(l / 1000) + ' s' : 'sucht!'}</span></div>`; }).join('');
        const W = H.winner && c.player(H.winner);
        main = rev ? `<p class="sub">Baum</p><div class="treeno disp">${H.target || '?'}</div>${W ? `<div class="who" style="background:${c.pc(W)}" data-flame="${c.pc(W)}">${c.pi(W)} ${esc(W.name)} hat ihn gefunden!</div>` : ''}`
          : `<p class="sub">Sucht den Baum mit der Nummer</p><div class="treeno disp" data-k="tn-${H.target}" data-flame="#FF8A3D" data-flame-h="l">${H.target || '?'}</div><div class="hunt">${rows}</div><p class="sub num">Läuft seit ${mm}</p>`; }
      else if (g.type === 'draw') { const pa = c.painter(), b = V.buzz && c.player(V.buzz), left = c.drawLeft(), D = V.draw || {};
        main = (rev ? '' : `<p class="sub">${pa ? `<b style="color:${c.pc(pa)}">${esc(pa.name)}</b> malt …` : 'Niemand malt'} · <span class="num">${left > 0 ? Math.ceil(left / 1000) + ' s' : 'Zeit um!'}</span></p>`)
          + `<div class="easel">${drawSVG(D.st)}</div>`
          + (rev ? '' : `<div class="bar"><b style="width:${(left / (((D.secs) || 60) * 10)).toFixed(1)}%"></b></div>` + (b ? `<div class="who" data-k="who-${b.id}" style="background:${c.pc(b)}" data-flame="${c.pc(b)}">${c.pi(b)} ${esc(b.name)} hat gebuzzert</div>` : `<p class="sub">Was ist das? Buzzer drücken!</p>`)); }
      else if (g.type === 'who') { const Wh = V.who || {};
        if (rev || Wh.stage === 'guess') { const n = c.joined.filter(p => p.id !== Wh.author && c.answered(p.id)).length;
          main = `<p class="sub">${esc(it.q)}</p><div class="whotext">„${esc(Wh.text || (R && R.text) || '')}“</div>` + (rev ? '' : `<p class="sub">Wer hat das geschrieben? Tippt es auf dem Handy an.</p><p class="sub num">${n} haben getippt</p>`); }
        else main = `<p class="q">${esc(it.q)}</p><p class="sub">Schreibt eure Antwort heimlich ins Handy. Niemand darf spicken!</p><p class="sub num">${(Wh.wrote || []).length} von ${c.joined.length} haben geschrieben</p>`; }
      else if (g.type === 'live') { const left = Math.max(0, (it.seconds || 60) * 1000 - c.elapsed()), secs = Math.ceil(left / 1000), m = Math.floor(secs / 60), s = secs % 60;
        main = rev ? `<h1 class="disp h-l">${esc(g.title)}</h1>` : `<div class="clock">${left > 0 ? `${m}:${String(s).padStart(2, '0')}` : 'Zeit!'}</div><p class="sub">${esc(g.shownRules || g.rules)}</p>`; }
      if (!rev && ANSWER_TYPES.includes(g.type) && g.type !== 'react') main += `<p class="sub num">${c.answeredCount()}</p>`;
      if (rev && R) {
        if (g.type !== 'quick') main += `<div class="sol">${solLabel(g.type)}${g.type === 'sort' ? String(R.answer).split(/\s*·\s*/).map(x => `<span class="nw">${esc(x)}</span>`).join(' · ') : esc(R.answer)}</div>`;
        if (!R.live && !PUSH_TYPES.includes(g.type)) {
          const winLbl = ['who','hunt','estimate','stop10','tap','shake','sort','quick','react'].includes(g.type) ? 'Rundensieg' : 'Richtig';
          main += `<div class="cards">${c.joined.filter(p => R.players[p.id]).map(p => { const r = R.players[p.id];
            return `<div class="pcard"><span class="dot" style="background:${c.pc(p)}">${c.pi(p)}</span><b>${esc(p.name)}</b><span class="t">${esc(r.text)}</span><span class="res ${r.ok ? 'y' : 'n'}">${ic(r.ok ? 'check' : 'cross')} <span class="rl">${r.ok ? winLbl : 'Daneben'}</span></span></div>`; }).join('')}</div>`;
        }
      }
    } else if (V.phase === 'result') {
      if (c.solo) { const L = c.gameLeaders(); main = `<h1 class="disp h-l">${esc(g.title)}</h1><p class="sub">${L.length ? `Die meisten Runden: <b>${esc(c.names(L))}</b> (${(V.pwins || {})[L[0].id]}).` : 'Diesmal hat niemand eine Runde gewonnen.'} Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.</p>`; }
      else { const [a, b] = V.itemWins;
        // Titel und Spielstand getrennt, sonst liest sich „Stopp bei 10: 0 : 0“ wie eine Uhrzeit
        main = `<h1 class="disp h-l">${esc(g.title)}</h1>` + (a + b
          ? `<p class="rscore">${[0,1].map(t => `<span class="tm" style="--c:${c.tcol(t)}">${c.tic(t)}${esc(c.teamName(t))}</span>`).join(`<b class="disp num" aria-label="${a} zu ${b} Runden">${a} : ${b}</b>`)}</p><p class="sub">Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.</p>`
          : `<p class="sub">Diesmal hat kein Team eine Runde gewonnen. Der Spielleiter vergibt jetzt ${pts(V.g + 1)}.</p>`); }
    } else if (V.phase === 'final') {
      if (c.solo) { const W = c.soloWinners(), R = c.ranking().slice(0, 5);
        main = `<div class="logo3d final" aria-hidden="true"></div><h1 class="disp h-xl"${W.length === 1 ? ` data-flame="${c.pc(W[0])}"` : ''}>${W.length ? esc(c.names(W)) + (W.length > 1 ? ' gewinnen!' : ' gewinnt!') : 'Unentschieden!'}</h1><ol class="podium">${R.map((p, k) => `<li style="--c:${c.pc(p)}"><span class="rk num">${k + 1}</span><b>${esc(p.name)}</b><span class="num">${pts(c.ps(p))}</span></li>`).join('')}</ol>`; }
      else { const w = c.winner();
      main = `<div class="logo3d final" aria-hidden="true"></div>` + (w === null ? `<h1 class="disp h-xl">Unentschieden!</h1>` : `<h1 class="disp h-xl" data-flame="${c.tcol(w)}">${esc(c.teamName(w))} gewinnt!</h1>`) + `<p class="sub num">${V.scores[0]} zu ${V.scores[1]} Punkten nach ${V.show.total} Spielen.</p>`; }
    }
    if (V.phase === 'reveal') cls += ' done';
    if (c.joined.length > 6) cls += ' many';
    if (c.joined.length > 9) cls += ' crowd';
    // Lange Frage oder lange Antworten: Schrift kleiner, damit alles ohne starkes Verkleinern passt
    if ((V.phase === 'play' || V.phase === 'reveal') && g.type !== 'quick' && (String(it.q || '').length > 110 || (it.o || []).some(o => String(o).length > 28))) cls += ' long';
    // Finale im Einzelmodus: das Podest zeigt die Rangliste schon, die Punkteleiste darunter entfällt
    return top + `<div class="tv-main enter ${cls}" data-k="${V.phase}-${V.g}-${V.i}">${main}</div>` + (V.phase === 'final' && c.solo ? '<div></div>' : scorebar(V, c));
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
    const rank = c.solo ? 1 + c.joined.filter(x => c.ps(x) > c.ps(p)).length : 0;
    const tied = c.solo && c.joined.some(x => x.id !== p.id && c.ps(x) === c.ps(p));
    const anyPts = c.solo && c.joined.some(x => c.ps(x) > 0);
    const head = c.solo ? `<div class="ph-head"><span class="chip" style="background:${col}">${c.pi(p)} ${esc(p.name)}</span><span class="ph-score">${anyPts ? `Platz ${rank} · ` : ''}${c.ps(p)} Pkt.</span></div>`
      : `<div class="ph-head"><span class="chip" style="background:${col}">${c.pi(p)} ${esc(c.teamName(p.team))}</span><span class="ph-score">${V.scores[p.team]} Pkt.</span></div>`;
    const mine = V.myAns, done = V.answered.includes(p.id);
    let b = '';
    const waitBox = (t1, sub) => `<div class="center"><div class="bigic okc">${ic('check')}</div><p class="ph-q">${t1}</p><p class="muted small">${sub}</p></div>`;
    if (V.phase === 'lobby') b = `<div class="center"><h2 class="ph-title">Du bist dabei, ${esc(p.name)}!</h2><p class="muted">Schau auf den Fernseher. Gleich startet die Show.</p>`
      // Kommt ein Schüttel-Spiel, schon jetzt einmal den Bewegungssensor freigeben (iPhone fragt nur nach einem Tipp)
      + (L.motion === 'ask' && V.games.some(x => x.type === 'shake') ? `<button class="pbtn primary" data-act="motion">${ic('shake')} Schütteln schon mal erlauben</button><p class="muted small" style="margin:0">Später kommt ein Spiel, bei dem du das Handy schüttelst.</p>` : '') + '</div>';
    else if (V.phase === 'break') { const B = c.blockOf(V.g);
      b = `<div class="center"><p class="muted small" style="margin:0">${V.g === 0 ? 'Gleich geht es los' : 'Kurze Pause'}</p><h2 class="ph-title">Block ${B.n + 1}: ${esc(B.name)}</h2><p class="small" style="margin:0">${esc(B.games.map(x => x.title).join(' · '))}</p>`
        + (V.g === 0 ? '' : `<p class="muted">${c.solo ? (anyPts ? `Du bist auf Platz ${rank}${tied ? ' (geteilt)' : ''}.` : 'Noch hat niemand Punkte.') : `Stand ${V.scores[p.team]} : ${V.scores[1 - p.team]} ${V.scores[p.team] > V.scores[1 - p.team] ? 'für euch' : V.scores[p.team] < V.scores[1 - p.team] ? 'gegen euch' : ''}`.trim()}</p>`) + '</div>'; }
    else if (V.phase === 'intro') b = `<div class="ph-art">${c.art(g)}</div><div class="ph-intro"><h2 class="ph-title">${esc(g.title)}</h2><p style="margin:0">${esc(g.shownRules || g.rules)}</p><p class="muted small" style="margin:0">Spiel ${V.g + 1} · ${esc(g.cat)} · ${pts(V.g + 1)}</p>`
      + (g.type === 'shake' && L.motion === 'ask' ? `<button class="pbtn primary" data-act="motion">${ic('shake')} Schütteln erlauben</button><p class="muted small" style="margin:0">Dein Handy fragt einmal nach dem Bewegungssensor.</p>` : '')
      + (g.type === 'shake' && L.motion === 'ok' ? `<p class="small okt" style="margin:0">${ic('check')} Bewegungssensor ist bereit.</p>` : '') + '</div>';
    else if (V.phase === 'play') {
      if (g.type === 'react' && done) b = mine < 0 ? `<div class="center"><div class="bigic badc">${ic('cross')}</div><p class="ph-q">Zu früh! Verbrannt.</p><p class="muted small">Nächstes Mal auf „Jetzt!“ warten.</p></div>` : waitBox('Gedrückt!', 'Deine Zeit kommt bei der Auflösung.');
      else if (ANSWER_TYPES.includes(g.type) && done) b = waitBox(g.type === 'stop10' ? 'Gestoppt!' : 'Antwort ist drin.', g.type === 'stop10' && typeof mine === 'number' ? 'Deine Zeit kommt bei der Auflösung.' : 'Gleich kommt die Auflösung.');
      else if (g.type === 'mc' || g.type === 'music') b = `<p class="ph-q">${g.type === 'music' ? 'Welches Lied ist das?' : esc(it.q)}</p>` + it.o.map((o, k) => `<button class="pbtn" data-act="mc" data-arg="${k}"><span class="L">${'ABCD'[k]}</span>${esc(o)}</button>`).join('');
      else if (g.type === 'tf') b = `<p class="ph-q">${esc(it.q)}</p><button class="pbtn" style="justify-content:center" data-act="tf" data-arg="1">${ic('check')} Wahr</button><button class="pbtn" style="justify-content:center" data-act="tf" data-arg="0">${ic('cross')} Gelogen</button>`;
      else if (g.type === 'draw' && V.draw && V.draw.painter === p.id) b = `<p class="small muted num" style="margin:0">Du malst! Nicht sprechen, keine Buchstaben. Noch ${Math.ceil(c.drawLeft() / 1000)} s</p><p class="ph-q" style="margin:0">Male: <b>${esc(V.draw.word || '')}</b></p><div class="pad" data-k="dpad-${V.g}-${V.i}-${p.id}"><canvas id="drawpad" width="600" height="600" aria-label="Zeichenfläche"></canvas></div><div class="row padbtns"><button class="pbtn" data-act="drawClear">${ic('reset')} Alles löschen</button></div>`;
      else if (g.type === 'who') { const Wh = V.who || {}, others = c.joined.filter(x => x.id !== p.id);
        if (Wh.stage === 'write') b = Wh.mine ? waitBox('Antwort ist drin.', 'Gleich zeigt der Fernseher eine Antwort. Dann wird geraten.')
          : `<p class="ph-q">${esc(it.q)}</p><textarea id="wa" class="pin wa" maxlength="80" rows="3" placeholder="Deine Antwort, die anderen sehen sie nicht"></textarea><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="whoWrite">Abschicken</button>`;
        else if (Wh.isAuthor) b = `<div class="center"><div class="bigic">${ic('who')}</div><p class="ph-q">Das ist deine Antwort!</p><p class="muted">Pokerface. Lass dir nichts anmerken.</p></div>`;
        else if (done) b = waitBox('Getippt!', 'Gleich kommt die Auflösung.');
        else b = `<p class="ph-q">„${esc(Wh.text)}“</p><p class="small muted" style="margin:0">Wer hat das geschrieben?</p>${others.map(x => `<button class="pbtn" data-act="whoPick" data-arg="${x.id}"><i class="dot" style="background:${c.pc(x)}"></i>${esc(x.name)}</button>`).join('')}<p class="err" role="alert">${esc(L.error || '')}</p>`; }
      else if (BUZZ_TYPES.includes(g.type)) {
        if (V.locked.includes(p.id)) b = `<div class="center"><div class="bigic badc">${ic('cross')}</div><p class="ph-q">Leider falsch.</p><p class="muted small">Jetzt dürfen die anderen.</p></div>`;
        else if (V.buzz === p.id) b = `<div class="center"><h2 class="ph-title">Du bist dran!</h2><p>Sag die Antwort laut.</p></div>`;
        else if (V.buzz) b = `<div class="center"><p class="ph-q">${esc((c.player(V.buzz) || {}).name || 'Jemand')} hat gebuzzert.</p><p class="muted small">Warte ab, ob es stimmt.</p></div>`;
        else b = `<p class="ph-q center">${g.type === 'reveal' ? 'Wer ist auf dem Bild?' : g.type === 'draw' ? `Was malt ${esc((c.painter() || {}).name || 'da jemand')}?` : esc(it.q)}</p><button class="buzzer" style="--c:${col}" data-act="buzz">Buzz!</button>`;
      }
      else if (g.type === 'estimate') b = `<p class="ph-q">${esc(it.q)}</p><label class="small muted" for="est">Deine Schätzung${it.unit ? ' in ' + esc(it.unit) : ''}</label><input id="est" class="pin num" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="send"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="est">Abschicken</button>`;
      else if (g.type === 'stop10') b = `<p class="ph-q center">Tippe genau bei 10,00 Sekunden.</p><button class="buzzer" style="--c:${col}" data-act="stop">Stopp</button>`;
      else if (g.type === 'sort') { const o = L.sort;
        b = `<p class="ph-q">${esc(it.q)}</p>` + o.map((k, j) => `<div class="srow"><span>${esc(it.list[k])}</span><button aria-label="nach oben" data-act="move" data-arg="${j}:-1" ${j === 0 ? 'disabled' : ''}>${ic('up')}</button><button aria-label="nach unten" data-act="move" data-arg="${j}:1" ${j === o.length - 1 ? 'disabled' : ''}>${ic('down')}</button></div>`).join('') + `<button class="pbtn primary" data-act="sortSend">Reihenfolge abgeben</button>`; }
      else if (g.type === 'quick') { const q = c.quickAt(), x = (it.qs || [])[q.k], mineQ = (mine && typeof mine === 'object' ? mine : {}), sent = L.quick || {};
        if (q.over) b = waitBox('Geschafft!', 'Gleich kommt die Auflösung.');
        else if (mineQ[q.k] || sent[q.k] !== undefined) b = `<div class="center" data-k="qw-${q.k}"><div class="bigic okc">${ic('check')}</div><p class="ph-q">Antwort ist drin.</p><p class="muted small num">Frage ${q.k + 1} von ${q.n} · nächste kommt gleich</p></div>`;
        else b = `<p class="small muted num" style="margin:0" data-k="qn-${q.k}">Frage ${q.k + 1} von ${q.n} · noch ${Math.max(0, Math.ceil(q.left / 1000))} s</p><p class="ph-q">${esc(x.q)}</p>`
          + (x.img ? '<p class="small muted" style="margin:0">Das Bild siehst du auf dem Fernseher.</p>' : '')
          + (x.draw ? `<div class="pad" data-k="pad-${V.g}-${V.i}-${q.k}"><canvas id="drawpad" width="600" height="600" aria-label="Zeichenfläche"></canvas></div><p class="err" role="alert">${esc(L.error || '')}</p><div class="row padbtns"><button class="pbtn" data-act="drawClear">${ic('reset')} Neu</button><button class="pbtn primary" data-act="drawSend" data-arg="${q.k}">Abschicken</button></div>`
          : x.o ? x.o.map((o, k) => `<button class="pbtn" data-act="quick" data-arg="${q.k}:${k}"><span class="L">${'ABCD'[k]}</span>${esc(o)}</button>`).join('')
            : `<input id="qa-${q.k}" class="pin" type="text" autocomplete="off" autocapitalize="sentences" enterkeyhint="send" maxlength="60" placeholder="Deine Antwort"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="quickText" data-arg="${q.k}">Abschicken</button>`); }
      else if (g.type === 'react') b = c.fired() ? `<button class="reactbtn go" data-act="react">Jetzt!</button>` : `<button class="reactbtn wait" data-act="react">Warten …<span>Erst bei „Jetzt!“ drücken</span></button>`;
      else if (g.type === 'shake') { const left = V.consts.TAP_MS - c.elapsed(), n = Math.max(L.taps || 0, V.taps[p.id] || 0);
        b = left > 0 ? `<p class="ph-q center num">Noch ${Math.ceil(left / 1000)} Sekunden</p>${L.motion === 'ask' ? `<button class="shaker" style="--c:${col}" data-act="motion">${ic('shake')}<b class="num">${n}</b><span>Erst hier tippen, dann schütteln!</span></button>` : `<div class="shaker" style="--c:${col}">${ic('shake')}<b class="num">${n}</b><span>${L.motion === 'off' ? 'Kein Bewegungssensor. Tippe stattdessen unten.' : 'Schütteln!'}</span></div>`}${L.motion === 'off' ? `<button class="tapper" style="--c:${col}" data-act="tap">Tippen<span class="num">${n}</span></button>` : ''}`
          : `<div class="center"><div class="ph-title num">${n}×</div><p class="ph-q">Zeit um!</p><p class="muted small">Gleich seht ihr, wer gewonnen hat.</p></div>`; }
      else if (g.type === 'tap') { const left = V.consts.TAP_MS - c.elapsed(), n = Math.max(L.taps || 0, V.taps[p.id] || 0);
        b = left > 0 ? `<p class="ph-q center num">Noch ${Math.ceil(left / 1000)} Sekunden</p><button class="tapper" style="--c:${col}" data-act="tap">Schieben!<span class="num">${n}</span></button>`
          : `<div class="center"><div class="ph-title num">${n}×</div><p class="ph-q">Zeit um!</p><p class="muted small">Gleich seht ihr, wer gewonnen hat.</p></div>`; }
      else if (g.type === 'hunt') { const H = V.hunt || {}, l = c.huntLeft(c.huntKey(p));
        b = l > 0 ? `<div class="center"><p class="ph-q">Baum <b class="num">${H.target}</b></p><p class="muted">Du darfst gleich los. Noch</p><div class="ph-title num huntcd">${Math.ceil(l / 1000)} s</div><p class="muted small">Die anderen haben sich Vorsprung erspielt.</p></div>`
          : `<div class="center"><p class="muted" style="margin:0">Los, such Baum</p><div class="ph-title num huntno">${H.target}</div></div><label class="small muted" for="hc">Code unter dem Baum</label><input id="hc" class="pin" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" placeholder="z. B. 482"><p class="err" role="alert">${esc(L.error || '')}</p><button class="pbtn primary" data-act="huntCode">Gefunden!</button>`; }
      else if (g.type === 'live') b = `<div class="center"><h2 class="ph-title">Live-Aufgabe!</h2><p>${esc(g.shownRules || g.rules)}</p><p class="muted small">Leg das Handy weg und schau auf den Fernseher.</p></div>`;
    }
    else if (V.phase === 'reveal' && V.res) {
      if (V.res.live) { const won = c.solo ? !!(V.res.players[p.id] || {}).ok : V.res.inc[p.team] > 0;
        // Teammodus ohne eingetragene Werte: keine Wertung, nicht „das andere Team“
        const none = !c.solo && !V.res.inc[0] && !V.res.inc[1];
        b = `<div class="center"><div class="bigic ${won ? 'okc' : 'badc'}">${ic(won ? 'check' : 'cross')}</div><p class="ph-q">${c.solo ? (won ? 'Runde für dich!' : 'Diesmal nicht.') : won ? 'Runde für dein Team!' : none ? 'Diese Runde zählt nicht.' : 'Diesmal das andere Team.'}</p><p class="muted small">${esc(V.res.answer)}</p></div>`; }
      else { const r = V.res.players[p.id] || {ok:false, text:'nicht dabei'};
        b = `<div class="center"><div class="bigic ${r.ok ? 'okc' : 'badc'}">${ic(r.ok ? 'check' : 'cross')}</div><p class="ph-q">${r.ok ? 'Stark!' : 'Diesmal nicht.'}</p><p class="muted small">Du: ${esc(r.text)}</p><p class="small">${solLabel(g.type)}${esc(V.res.answer).replace(/(^|· )(\d+\.) /g, '$1$2\u00a0')}</p></div>`; }
    }
    else if (V.phase === 'result' && c.solo) b = `<div class="center"><p class="muted small">${esc(g.title)}</p><div class="ph-title num">${(V.pwins || {})[p.id] || 0}</div><p class="small" style="margin:0">${((V.pwins || {})[p.id] || 0) === 1 ? 'Runde' : 'Runden'} gewonnen</p><p class="muted">Der Spielleiter vergibt die Punkte.</p></div>`;
    else if (V.phase === 'result') b = `<div class="center"><p class="muted small">${esc(g.title)}</p><div class="ph-title num">${V.itemWins[0]} : ${V.itemWins[1]}</div><p class="muted">Der Spielleiter vergibt die Punkte.</p></div>`;
    else if (V.phase === 'final' && c.solo) { const W = c.soloWinners(), me = W.some(x => x.id === p.id);
      b = `<div class="center"><h2 class="ph-title">${me ? 'Du hast gewonnen!' : W.length ? esc(c.names(W)) + (W.length > 1 ? ' gewinnen.' : ' gewinnt.') : 'Unentschieden!'}</h2><p class="muted num">${anyPts ? `Du bist auf Platz ${rank}${tied ? ' (geteilt)' : ''} mit ${pts(c.ps(p))}.` : 'Niemand hat Punkte geholt.'}</p></div>`; }
    else if (V.phase === 'final') { const w = c.winner();
      b = `<div class="center"><h2 class="ph-title">${w === null ? 'Unentschieden!' : w === p.team ? 'Ihr habt gewonnen!' : esc(c.teamName(w)) + ' gewinnt.'}</h2><p class="muted num">${V.scores[0]} : ${V.scores[1]}</p></div>`; }
    const sub = g.type === 'quick' && V.phase === 'play' ? '-q' + c.quickAt().k : g.type === 'react' && V.phase === 'play' ? '-r' + (c.fired() ? 1 : 0) : g.type === 'who' && V.who ? '-w' + V.who.stage + (V.who.mine ? 1 : 0) : g.type === 'draw' && V.draw ? '-d' + V.draw.painter : '';
    return `<div class="screen">${head}<div class="ph-body enter" data-k="${V.phase}-${V.g}-${V.i}-${V.buzz || ''}-${V.locked.length}-${done}${sub}">${b}</div><div class="ph-foot">${esc(p.name)} · ${esc(title)}</div></div>`;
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
      else if (g.type === 'estimate') s = `${fmt(it.a)} ${it.unit || ''}`; else if (g.type === 'sort') s = it.list.join(' → ');
      else if (g.type === 'stop10') s = 'Wer am nächsten an 10,00 s stoppt'; else if (g.type === 'tap') s = 'Wer am häufigsten tippt'; else if (g.type === 'shake') s = 'Wer am häufigsten schüttelt';
      else if (g.type === 'react') s = c.fired() ? 'Signal ist raus: wer am schnellsten drückt' : 'Wartet auf das Signal …';
      else if (g.type === 'draw') s = `${it.a} · es malt ${(c.painter() || {}).name || 'niemand'}`;
      else if (g.type === 'who') s = V.who && V.who.author ? `„${V.who.text}“ ist von ${(c.player(V.who.author) || {}).name || '?'}` : 'Erst schreiben alle, dann zeigst du eine Antwort';
      else if (g.type === 'quick') { const q = c.quickAt(), x = (it.qs || [])[q.k]; s = q.over ? 'Alle Fragen durch' : `Frage ${q.k + 1}: ${x.draw ? 'Zeichnen, du wertest bei der Auflösung' : x.o ? x.o[x.a] : (x.acc || []).join(' / ')}`; }
      else s = 'Höchster Wert gewinnt';
      return `<div class="solution"><span class="muted small">Lösung, nur für dich</span><br><b>${esc(s)}</b></div>`; };
    const ansList = () => `<ul class="answers">${J.map(p => { const v = V.ans[p.id]; let t = v === undefined ? 'wartet' : 'abgegeben';
        if (PUSH_TYPES.includes(g.type)) t = (V.taps[p.id] || 0) + '×';
        if (g.type === 'quick') t = v ? Object.keys(v).length + ' beantwortet' : 'wartet';
        if (g.type === 'react') t = v === undefined ? 'wartet' : v < 0 ? 'zu früh' : v + ' ms'; if (BUZZ_TYPES.includes(g.type)) t = V.draw && V.draw.painter === p.id ? 'malt' : V.buzz === p.id ? 'hat gebuzzert' : V.locked.includes(p.id) ? 'gesperrt' : '–';
        return `<li><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${p.online ? '' : ' <span class="small off">offline</span>'}</span><span class="muted num">${t}</span></li>`; }).join('') || '<li><span class="muted">Noch keine Spieler</span></li>'}</ul>`;
    if (V.phase === 'lobby') {
      act = `<div class="stack"><div class="modes" role="group" aria-label="Spielmodus"><button class="btn ${c.solo ? 'ghost' : 'primary'}" data-act="mode" data-arg="teams" aria-pressed="${!c.solo}">Zwei Teams</button><button class="btn ${c.solo ? 'primary' : 'ghost'}" data-act="mode" data-arg="solo" aria-pressed="${c.solo}">Jeder gegen jeden</button></div>
        <p class="small muted" style="margin:0">${c.solo ? 'Jede Person sammelt eigene Punkte. Wer am Ende vorne liegt, gewinnt.' : 'Zwei Teams spielen gegeneinander, die Punkte gehen ans Team.'}</p><div class="joinbox"><img class="qr" src="/qr.svg" alt="QR-Code"><div><span class="small muted">Handys öffnen</span><br><b>${esc(L.joinUrl || '').replace(/\//g, '/<wbr>')}</b></div></div>
        <ul class="answers plist">${V.players.map(p => `<li><span class="pname" title="${esc(p.name)}"><i class="dot" style="background:${c.pc(p)}"></i><span class="nm">${esc(p.name)}</span><span class="small ${p.online ? 'on' : 'off'}">${p.online ? 'online' : 'offline'}</span></span><span class="row">${c.solo ? '' : `<button class="btn sm" data-act="swapTeam" data-arg="${p.id}">Team wechseln</button>`}<button class="btn sm ghost" data-act="kick" data-arg="${p.id}" aria-label="${esc(p.name)} entfernen">${ic('cross')}</button></span></li>`).join('') || '<li><span class="muted">Noch niemand beigetreten</span></li>'}</ul>
        ${V.players.some(p => !p.online) ? `<button class="btn sm ghost" data-act="kickOffline">${ic('cross')} Alle Offline-Spieler entfernen (${V.players.filter(p => !p.online).length})</button>` : ''}
        <button class="btn primary" data-act="start" ${J.length ? '' : 'disabled'}>Show starten</button>
        ${J.length ? '' : '<p class="tip" style="margin:0">Sobald das erste Handy beigetreten ist, kannst du starten. Neue Spieler dürfen auch später noch dazukommen.</p>'}</div>`;
    } else if (V.phase === 'break') { const B = c.blockOf(V.g);
      act = `<div class="stack"><p class="small" style="margin:0">${V.g === 0 ? 'Der Fernseher zeigt das Programm der Show.' : 'Pause: Der Fernseher zeigt den Zwischenstand. Zeit für Getränke und Plätzchen.'}</p><p class="small muted" style="margin:0">Block ${B.n + 1}: ${esc(B.games.map(x => x.title).join(', '))}</p><button class="btn primary" data-act="go">Weiter zu „${esc(B.name)}“</button></div>`;
    } else if (V.phase === 'intro') {
      act = `<div class="stack"><p class="small muted" style="margin:0">${esc(TYPE_NAMES[g.type])} · ${g.items.length} ${g.items.length === 1 ? 'Runde' : 'Runden'} · ${pts(V.g + 1)}</p><p class="small" style="margin:0">${esc(g.shownRules || g.rules)}</p>
        <div class="row"><button class="btn primary" data-act="play">Spiel starten</button><button class="btn ghost" data-act="skip">Spiel überspringen</button></div></div>`;
    } else if (V.phase === 'play') {
      const playBtn = () => `<button class="btn primary" data-act="melody">${ic('play')} ${it.yt ? (it.video ? 'Filmausschnitt' : g.type === 'music' ? 'Song' : 'Ausschnitt') + ' auf dem Fernseher abspielen' : 'Melodie auf dem Fernseher abspielen'}</button>`
        + (it.yt ? `<p class="small muted" style="margin:0">YouTube ${fmtT(it.start || 0)}${it.end ? ' bis ' + fmtT(it.end) : ''}${it.video ? ', mit Bild' : ', nur Ton'}. Nochmal drücken spielt es erneut.</p>` : '');
      if (g.type === 'music') act = solution() + playBtn() + `<p class="small muted num" style="margin:0">${c.answeredCount()}</p>` + ansList() + `<button class="btn" data-act="reveal">Antworten schließen und auflösen</button>`;
      else if (g.type === 'who') { const Wh = V.who || {}, wrote = Wh.wrote || [];
        const list = `<ul class="answers">${J.map(p => `<li><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${p.online ? '' : ' <span class="small off">offline</span>'}</span><span class="muted">${Wh.stage === 'write' ? (wrote.includes(p.id) ? 'geschrieben' : 'schreibt …') : p.id === Wh.author ? 'Autor' : V.ans[p.id] !== undefined ? 'getippt' : 'rät …'}</span></li>`).join('')}</ul>`;
        const texts = Object.keys(Wh.texts || {}).length ? `<details ${det('whotexts')}><summary class="small muted">Alle Antworten ansehen (nur für dich)</summary><ul class="answers">${Object.entries(Wh.texts).map(([id, t]) => `<li><span>${esc((c.player(id) || {}).name || '?')}</span><span class="small">${esc(t)}</span></li>`).join('')}</ul></details>` : '';
        act = solution() + list + texts + (Wh.stage === 'write' ? `<button class="btn primary" data-act="whoShow" ${wrote.length ? '' : 'disabled'}>Eine Antwort zum Raten zeigen</button><p class="small muted" style="margin:0">Haben alle geschrieben, geht es von selbst weiter.</p>` : `<button class="btn primary" data-act="reveal">Auflösen</button>`); }
      else if (BUZZ_TYPES.includes(g.type)) act = solution() + (g.type === 'draw' ? `<p class="small muted num" style="margin:0">Noch ${Math.ceil(c.drawLeft() / 1000)} s</p>` : '') + (V.buzz ? `<p style="margin:0"><b>${esc((c.player(V.buzz) || {}).name)}</b> hat gebuzzert. Stimmt die Antwort?</p><div class="row"><button class="btn primary" data-act="judge" data-arg="1">${ic('check')} Richtig</button><button class="btn" data-act="judge" data-arg="0">${ic('cross')} Falsch</button></div>`
          : `<p class="muted" style="margin:0">Warte auf den ersten Buzzer …</p><div class="row"><button class="btn" data-act="reveal">Niemand weiß es: auflösen</button>${g.type === 'draw' ? `<button class="btn ghost" data-act="drawSwap">Jemand anderes malt</button>` : ''}</div>`) + ansList();
      else if (g.type === 'live' && c.solo) act = solution() + `<p class="small" style="margin:0">Tippe nach der Aufgabe an, wer gewonnen hat. Mehrere sind möglich.</p><div class="row">${J.map(p => `<button class="btn sm ${(L.liveWin || []).includes(p.id) ? 'primary' : ''}" aria-pressed="${(L.liveWin || []).includes(p.id)}" data-act="liveToggle" data-arg="${p.id}"><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}</button>`).join('')}</div><button class="btn primary" data-act="liveEval">Auswerten</button>`;
      else if (g.type === 'live') act = solution() + `<p class="small" style="margin:0">Trage nach der Aufgabe den Wert in ${esc(it.unit)} ein.</p>${[0,1].map(t => `<div class="lv"><label for="live-${t}"><i class="dot" style="background:${c.tcol(t)}"></i>${esc(c.teamName(t))}</label><input id="live-${t}" inputmode="decimal" autocomplete="off" placeholder="${esc(it.unit)}"></div>`).join('')}<button class="btn primary" data-act="liveEval">Auswerten</button>`;
      else if (g.type === 'hunt') { const H = V.hunt || {};
        act = `<div class="solution"><span class="muted small">Gesucht, nur für dich</span><br><b>Baum ${H.target} · Code ${esc(H.code || '')}</b></div>`
          + `<p class="small" style="margin:0">Wer findet ihn zuerst? Kinder ohne Handy: tippe hier an, wer ihn gebracht hat.</p><div class="row">${J.map(p => { const l = c.huntLeft(c.huntKey(p)); return `<button class="btn sm" data-act="huntFound" data-arg="${p.id}"><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}${l > 0 ? ` <span class="small muted num">${Math.ceil(l / 1000)} s</span>` : ''}</button>`; }).join('')}</div>`
          + `<button class="btn" data-act="reveal">Niemand findet ihn: auflösen</button>`; }
      else if (PUSH_TYPES.includes(g.type) || g.type === 'quick' || g.type === 'react') act = solution() + ansList() + `<button class="btn primary" data-act="reveal">Ergebnis zeigen</button>`;
      else act = solution() + (g.type === 'mc' && it.yt ? playBtn() : '') + `<p class="small muted num" style="margin:0">${c.answeredCount()}</p>` + ansList() + `<button class="btn primary" data-act="reveal">Antworten schließen und auflösen</button>`;
    } else if (V.phase === 'reveal') {
      const last = V.i >= g.items.length - 1;
      const won = J.filter(p => (V.res.players[p.id] || {}).ok);
      const Q = V.res.quick, qs = it.qs || [];
      const judge = g.type === 'quick' && Q ? `<details ${det('qjudge', true)} class="qjudge"><summary class="small muted">Antworten prüfen. Tippe auf eine Antwort, um sie umzuwerten.</summary>${qs.map((x, k) => `<div class="qj"><p class="small" style="margin:6px 0 4px"><b>${k + 1}.</b> ${esc(x.q)} <span class="muted">→ ${x.draw ? 'Zeichnung: tippe die gelungenen an' : esc(x.o ? x.o[x.a] : (x.acc || []).join(' / '))}</span></p><div class="row">${J.filter(p => (Q[p.id] || {})[k]).map(p => { const r = Q[p.id][k];
          return r.draw ? `<button class="btn sm drawj ${r.ok ? 'ok' : 'no'}" data-act="quickJudge" data-arg="${p.id}:${k}:${r.ok ? 0 : 1}" aria-label="Zeichnung von ${esc(p.name)} ist ${r.ok ? 'richtig' : 'falsch'}">${drawSVG(r.v)}<span>${ic(r.ok ? 'check' : 'cross')} ${esc(p.name)}</span></button>`
            : `<button class="btn sm ${r.ok ? 'ok' : 'no'}" data-act="quickJudge" data-arg="${p.id}:${k}:${r.ok ? 0 : 1}" aria-label="${esc(p.name)}: ${esc(r.v)} ist ${r.ok ? 'richtig' : 'falsch'}">${ic(r.ok ? 'check' : 'cross')} ${esc(p.name)}: ${esc(r.v)}</button>`; }).join('') || '<span class="small muted">keine Antworten</span>'}</div></div>`).join('')}</details>` : '';
      if (c.solo) act = judge + `<p class="small" style="margin:0">Diese Runde: ${won.length ? esc(c.names(won)) : 'niemand'}.</p><button class="btn primary" data-act="next">${last ? 'Zur Wertung' : 'Nächste Runde'}</button>`;
      else act = judge + `<p class="small num" style="margin:0">Diese Runde: ${esc(c.teamName(0))} +${V.res.inc[0]}, ${esc(c.teamName(1))} +${V.res.inc[1]}. Stand im Spiel ${V.itemWins[0]} : ${V.itemWins[1]}.</p><button class="btn primary" data-act="next">${last ? 'Zur Wertung' : 'Nächste Runde'}</button>`;
    } else if (V.phase === 'result') {
      const sug = V.itemWins[0] > V.itemWins[1] ? 0 : V.itemWins[1] > V.itemWins[0] ? 1 : null;
      const lead = c.gameLeaders();
      if (c.solo) act = `<p class="small" style="margin:0">${lead.length ? `Die meisten Runden: ${esc(c.names(lead))}.` : 'Niemand hat eine Runde gewonnen, du entscheidest.'}</p>
        ${lead.length ? `<button class="btn primary" data-act="award" data-arg="${lead.map(p => p.id).join(',')}">${pts(V.g + 1)} an ${esc(c.names(lead))}${lead.length > 1 ? ' (jeweils)' : ''}</button>` : ''}
        <details ${det('award')}><summary class="small muted">Jemand anderem geben</summary><div class="row" style="margin-top:8px">${J.map(p => `<button class="btn sm" data-act="award" data-arg="${p.id}"><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}</button>`).join('')}</div></details>
        <button class="btn ghost" data-act="award" data-arg="">Keine Punkte</button>`;
      else act = `<p class="small num" style="margin:0">Stand im Spiel ${V.itemWins[0]} : ${V.itemWins[1]}. ${sug === null ? 'Gleichstand, du entscheidest.' : 'Vorschlag: ' + esc(c.teamName(sug)) + '.'}</p>
        <div class="row">${[0,1].map(t => `<button class="btn ${sug === t ? 'team' : ''}" style="--c:${c.tcol(t)}" data-act="award" data-arg="${t}">${pts(V.g + 1)} an ${esc(c.teamName(t))}</button>`).join('')}<button class="btn ghost" data-act="award" data-arg="">Keine Punkte</button></div>`;
    } else if (V.phase === 'final') act = `<div class="row"><button class="btn primary" data-act="reset" data-arg="keep">Neue Show, gleiche Spieler</button><button class="btn ghost" data-act="reset">Neue Show, alle neu</button></div>`;

    const lobby = V.phase === 'lobby', n = V.games.length;
    const editable = k => lobby || k > V.g || (k === V.g && V.phase === 'intro');
    const agenda = `<ol class="agenda">${V.games.map((x, k) => { const w = V.gameWinners[k]; const done = !lobby && (k < V.g || V.phase === 'final');
      const res = !done ? '' : (w === null || w === undefined) ? '<span>–</span>' : Array.isArray(w) ? `<span class="small">${esc(c.names(w.map(id => c.player(id)).filter(Boolean)))}</span>` : `<span style="color:${c.tcol(w)}">${c.tic(w)}</span>`;
      const tools = (x.type === 'hunt' && V.huntList ? `<button class="btn sm ghost" data-act="huntPrint" aria-label="Druckliste mit Nummern und Codes" title="Druckliste mit Nummern und Codes">${ic('tree')}</button>` : '') + (editable(k) ? `<button class="btn sm ghost" data-act="edit" data-arg="${k}" aria-label="Fragen von ${esc(x.title)} ansehen und bearbeiten">${ic('edit')}</button>` : '')
 + (lobby && !x.block && k > 0 ? `<button class="btn sm ghost" data-act="blockSet" data-arg="${k}" aria-label="Ab hier neuer Block mit Pause" title="Ab hier neuer Block mit Pause">${ic('flag')}</button>` : '')
        + (lobby ? `<button class="btn sm ghost" data-act="lineupMove" data-arg="${k}:-1" aria-label="früher" ${k === 0 ? 'disabled' : ''}>${ic('up')}</button><button class="btn sm ghost" data-act="lineupMove" data-arg="${k}:1" aria-label="später" ${k === n - 1 ? 'disabled' : ''}>${ic('down')}</button><button class="btn sm ghost" data-act="lineupRemove" data-arg="${k}" aria-label="${esc(x.title)} entfernen" ${n === 1 ? 'disabled' : ''}>${ic('cross')}</button>` : '');
      const head = x.block ? `<li class="blk" data-k="blk-${k}"><span>${esc(x.block)}</span>${lobby ? `<button class="btn sm ghost" data-act="blockSet" data-arg="${k}" aria-label="Block umbenennen oder entfernen">${ic('edit')}</button>` : ''}</li>` : '';
      return head + `<li data-k="ag-${x.id || k}" class="${k === V.g && !lobby && V.phase !== 'final' ? 'cur' : ''}"><span class="th">${c.thumb(x)}</span><span>${esc(x.title)}<span class="typ">${esc(TYPE_NAMES[x.type])} · ${x.items.length} ${x.items.length === 1 ? 'Runde' : 'Runden'}</span></span><span class="pts">${res}${pts(k + 1)}</span>${tools ? `<span class="tools">${tools}</span>` : ''}</li>`; }).join('')}</ol>`;
    const library = lobby && V.library ? `<details ${det('lib')} class="lib"><summary>Spiel hinzufügen</summary><ul>${V.library.map(x => `<li><span class="th">${c.thumb(x)}</span><span><b>${esc(x.title)}</b><span class="typ">${esc(TYPE_NAMES[x.type])} · ${x.n} ${x.n === 1 ? 'Runde' : 'Runden'}</span><span class="small muted">${esc(x.rules)}</span></span><button class="btn sm" data-act="lineupAdd" data-arg="${esc(x.id)}">${ic('plus')} Dazu</button></li>`).join('')}</ul></details>
      <button class="btn sm ghost" data-act="lineupDefault">${ic('reset')} Standard-Ablauf wiederherstellen</button>` : '';
    const themes = `<div class="themes">${Object.entries(V.themes).map(([k, t]) => `<button class="thm" aria-pressed="${k === V.theme}" data-act="theme" data-arg="${k}"><i class="pv" style="background-image:url('${t.img.tv}')"></i><span>${esc(t.label)}</span><small>${esc(t.name)}</small></button>`).join('')}</div>`;
    const jump = V.phase !== 'lobby' ? `<details ${det('jump')}><summary class="small muted">Zu einem Spiel springen</summary><div class="row" style="margin-top:8px">${V.games.map((x, k) => `<button class="btn sm ${k === V.g ? 'primary' : ''}" data-act="jump" data-arg="${k}">${k + 1}</button>`).join('')}</div></details>` : '';
    const ablauf = `<section class="stack"><h3>Ablauf · ${n} Spiele · ${V.games.reduce((a, _, k) => a + k + 1, 0)} Punkte gesamt</h3>${lobby ? '<p class="small muted" style="margin:0">Stell dir die Show zusammen: Spiele dazunehmen, sortieren, entfernen. Mit dem Stift siehst du alle Fragen und kannst eigene anlegen. Mit der Fahne beginnt ab diesem Spiel ein neuer Block, davor zeigt der Fernseher den Zwischenstand.</p>' : ''}${agenda}${library}${jump}</section>`;
    return `<div><span class="phase">${PHASES[V.phase]}</span><div class="status">${status}</div></div>
      <p class="err" role="alert" style="margin:-10px 0 -10px">${esc(L.error || '')}</p>
      <section class="stack">${act}</section>
      ${lobby ? ablauf : ''}
      <section><h3>Punktestand korrigieren</h3><div class="stack">${c.solo ? (c.ranking().map(p => `<div class="scorefix"><span><i class="dot" style="background:${c.pc(p)}"></i>${esc(p.name)}</span><button class="btn sm" data-act="fix" data-arg="${p.id}:-1" aria-label="${esc(p.name)} einen Punkt abziehen">−1</button><b>${c.ps(p)}</b><button class="btn sm" data-act="fix" data-arg="${p.id}:1" aria-label="${esc(p.name)} einen Punkt dazu">+1</button></div>`).join('') || '<p class="small muted" style="margin:0">Noch keine Spieler.</p>') : [0,1].map(t => `<div class="scorefix"><span><i class="dot" style="background:${c.tcol(t)}"></i>${esc(c.teamName(t))}</span><button class="btn sm" data-act="fix" data-arg="${t}:-1" aria-label="einen Punkt abziehen">−1</button><b>${V.scores[t]}</b><button class="btn sm" data-act="fix" data-arg="${t}:1" aria-label="einen Punkt dazu">+1</button></div>`).join('')}</div></section>
      ${lobby ? '' : ablauf}
      <section><h3>Theme</h3>${themes}<p class="small muted" style="margin:10px 0 0">Das Theme ändert Bilder, Farben, Schriften und Teamnamen. Die Fragen kommen aus dem Inhaltspaket „${esc(V.show.contentPack)}“.</p></section>
      <section class="stack"><button class="btn ghost sm" data-act="reset" data-arg="keep">${ic('reset')} Show zurücksetzen</button></section>`;
  }

  W.SQV = { tvHTML, phoneHTML, gmHTML, ctx, ANSWER_TYPES, BUZZ_TYPES, PUSH_TYPES, TYPE_NAMES };
})(window);
