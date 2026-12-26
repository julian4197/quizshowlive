'use strict';
// Spiellogik: reine Zustandsmaschine ohne Netzwerk. Der Server ruft act() auf und verteilt danach view() an alle Rollen.
const crypto = require('crypto');

const ANSWER_TYPES = ['mc', 'music', 'tf', 'estimate', 'stop10', 'sort', 'react', 'trend'];
const PUSH_TYPES = ['tap', 'shake'];
const BUZZ_TYPES = ['buzz', 'reveal', 'draw', 'act'];
const REVEAL_MS = 24000;
// Verschlüsselt: nach so vielen Millisekunden zeigt der Fernseher den Tipp
const TIP_MS = 20000;
// Buzzer-Fragen mit Hinweisen (Wer bin ich?): höchstens so viele nach dem ersten
const MAX_HINTS = 6;
const TAP_MS = 10000;
const QUICK_SECS = 20; // Standard-Zeit pro Frage bei den 5 Leichten (zum Eintippen)
const MAX_SHAKES_PER_SEC = 12;
const MAX_GAMES = 24;
// Eigene Fragen-Sets: gespeicherte Abläufe mit Namen, in jeder Show (jedem Show-Code) wählbar
const MAX_MYSETS = 40, MYSET_BYTES = 120000;
// Einfache Ablage im Speicher (Tests, oder wenn der Server keine eigene mitgibt). Der Server teilt eine Ablage über alle Räume.
function memSets(start) { const list = Array.isArray(start) ? start : [];
  return { list: () => list, put(x) { const k = list.findIndex(y => y.id === x.id); if (k >= 0) list[k] = x; else list.push(x); }, del(id) { const k = list.findIndex(y => y.id === id); if (k >= 0) list.splice(k, 1); } }; }
// Showlänge: geschätzte Minuten pro Runde (Frage) je Spieltyp, mit Zeit zum Reden, Raten und Auflösen.
// Dazu pro Spiel Spielkarte und Wertung, pro Block die Pause mit Zwischenstand.
const EST_MIN = { mc: 1.5, music: 1.5, tf: 1, quick: 6, reveal: 1.5, buzz: 1.5, draw: 2, act: 2, who: 3, estimate: 1.5, bluff: 3, sort: 2, stop10: 1.5, react: 1, search: 1.5, tap: 1.5, shake: 1.5, bet: 2.5, hunt: 4, trend: 1.5 };
const EST_GAME = 1.5, EST_BREAK = 2.5;
function estimateMin(games, players) {
  let m = 0;
  (games || []).forEach((g, k) => { if (k === 0 || g.block) m += k === 0 ? 1 : EST_BREAK; m += EST_GAME;
    (g.items || []).forEach(it => { m += g.type === 'live' ? (Number(it.seconds) || 60) / 60 + 2.5 : g.type === 'act' && it.how === 'emoji' ? 1.5 : g.cipher ? 1 : EST_MIN[g.type] || 1.5; }); });
  return Math.round(m);
}
// Weihnachtsflunkern: so viele Antworten zeigen Fernseher und Handys höchstens (Wahrheit plus Flunkereien).
// Bis 20 Leute kommt jede Flunkerei dran (beim Testabend fehlten mit der alten Grenze von 7 einige), erst darüber wird rotiert.
const BLUFF_MAX = 21;
// Mannschaftsspiele, bei denen viele gleichzeitig richtig liegen können: im Teammodus zählt der Anteil, nicht die Zahl, damit ein Team mit mehr Leuten keinen Vorteil hat
const SHARE_TYPES = ['mc', 'music', 'tf', 'who', 'bluff'];
// Vormach-Runde: so wird der Begriff vorgemacht
const ACT_HOW = { gurgle: 'Gurgeln', hum: 'Summen', mix: 'Lieder-Mix', mime: 'Pantomime', emoji: 'Drei Emojis' };
// Plätzchen setzen: so viele Plätzchen hat jedes Team (im Einzelmodus jede Person) am Anfang
const BET_JAR = 20;
// Der Stern wandert: jeder Blocksieg bringt einen Stern, jeder Stern spart so viele Sekunden Wartezeit in der Baum-Jagd
const STAR_SECS = 10;
// Krampus-Joker: wer hinten liegt, macht dem führenden Team einmal pro Block ein Spiel schwerer
// (Ofenhandschuhe gab es früher auch, sie sind raus: es zählt nur, was auf dem Handy passiert)
const KRAMPUS = { mirror: 'Spiegelschrift', hop: 'Hüpfende Knöpfe' };
const MIRROR_TYPES = ['mc', 'music', 'tf', 'estimate', 'sort', 'quick', 'who', 'bluff', 'bet', 'trend'];
const HOP_TYPES = ['mc', 'music', 'tf', 'quick', 'who', 'bluff', 'bet'];
const krampusKinds = type => !type || type === 'hunt' ? [] : [...(MIRROR_TYPES.includes(type) ? ['mirror'] : []), ...(HOP_TYPES.includes(type) ? ['hop'] : [])];
// „Noch 10 Sekunden“: Spiele, bei denen der Spielleiter auf Nachzügler wartet und die Zeit begrenzen kann
const COUNT_TYPES = ['mc', 'music', 'tf', 'estimate', 'sort', 'trend', 'quick', 'who', 'bluff', 'bet'];
const COUNT_MS = 10000;
// Rückgängig: diese Aktionen des Spielleiters lassen sich zurücknehmen, mit Name für den Knopf
const UNDO = { go: 'Pause beenden', play: 'Spiel starten', skip: 'Spiel überspringen', jump: 'Springen', reveal: 'Auflösen', judge: 'Buzzer werten', next: 'Weiter', award: 'Weiter zum nächsten Spiel',
  quickNext: 'Frage schließen', liveEval: 'Auswerten', huntFound: 'Baum gefunden', huntRedraw: 'Andere Zahl', whoShow: 'Antwort zeigen', bluffShow: 'Antworten zeigen', timeUp: 'Zeit um' };
const MAX_UNDO = 10;
// Gehört nicht zum Spielverlauf und bleibt beim Zurücknehmen, wie es ist
const UNDO_KEEP = ['players', 'games', 'theme', 'rev', 'undoRev', 'finale'];
/* Auszeichnungen im Finale. val: Wert aus S.stats (undefined oder 0 = nicht dabei), low: kleiner ist besser, min: ab diesem Wert.
   Reihenfolge = Vorrang, wenn es mehr Auszeichnungen gibt, als auf den Fernseher passen. */
const de = (n, d) => n.toFixed(d).replace('.', ',');
const AWARDS = [
  { key: 'mvp', title: 'Rundenmagnet', icon: 'star', val: s => s.won, min: 2, text: n => `in ${n} Runden gepunktet`, teamsOnly: true },
  { key: 'buzz', title: 'Buzzer-Blitz', icon: 'buzz', val: s => s.buzz, text: n => `${n}-mal richtig gebuzzert` },
  { key: 'fool', title: 'Flunker-Genie', icon: 'bluff', val: s => s.fooled, text: n => `${n} ${n === 1 ? 'Person' : 'Leute'} reingelegt` },
  { key: 'art', title: 'Showtalent', icon: 'act', val: s => s.art, text: n => `${n} ${n === 1 ? 'Begriff' : 'Begriffe'} vorgemacht oder gemalt und erraten` },
  { key: 'music', title: 'Goldenes Ohr', icon: 'music', val: s => s.music, text: n => `${n} ${n === 1 ? 'Punkt' : 'Punkte'} beim Musikraten` },
  { key: 'react', title: 'Blitzreaktion', icon: 'react', val: s => s.react, low: true, text: n => `Reaktion in ${n} ms` },
  { key: 'est', title: 'Schätz-Ass', icon: 'estimate', val: s => s.est, text: n => `${n}-mal am nächsten dran` },
  { key: 'trend', title: 'Kurvenprofi', icon: 'trend', val: s => s.trend, min: 50, text: n => `${n} % Treffer bei einer Statistik` },
  { key: 'know', title: 'Schlaues Köpfchen', icon: 'mc', val: s => s.know, min: 2, text: n => `${n} Fragen richtig` },
  { key: 'film', title: 'Filmnase', icon: 'film', val: s => s.film, text: n => `${n} ${n === 1 ? 'Punkt' : 'Punkte'} bei den Filmszenen` },
  { key: 'stop', title: 'Innere Uhr', icon: 'stop10', val: s => s.stop, low: true, text: n => `beim Stoppen nur ${de(n / 1000, 2)} s daneben` },
  { key: 'tap', title: 'Turbo-Daumen', icon: 'tap', val: s => s.tap, text: n => `${n}-mal getippt in 10 Sekunden` },
  { key: 'brave', title: 'Buzzer-Mut', icon: 'spark', val: s => s.brave, min: 2, text: n => `${n}-mal danebengebuzzert und trotzdem drangeblieben` }
];
const MAX_AWARDS = 6;
const TAP_GRACE_MS = 800;
// Nur ein Riegel gegen Schummeln per Skript: mit mehreren Fingern trommeln schafft man locker über 25 pro Sekunde,
// deshalb großzügig (vorher 25, dann blieb die Wertung bei 252 stehen, obwohl auf dem Handy weitergezählt wurde)
const MAX_TAPS_PER_SEC = 60;
const MAX_PLAYERS = 40;
// Baum-Jagd: Mini-Bäume mit Nummer und geheimem Code unter dem Fuß
// Tannenbaum suchen: so viele Bäume auf jedem Handy, so lange (ms) muss man zwischen zwei Bäumen warten
const SEARCH_TREES = 100, SEARCH_GAP_MS = 100;
// Baum-Finale (S.finale): gedruckte Bäume mit den Zahlen 1 bis n liegen im Raum. Die Punkte der Show sind der Vorsprung, wer den
// gesuchten Baum zuerst findet, gewinnt die ganze Show. Vor dem Start zählt der Fernseher herunter, erst dann kommt die Zahl.
const FINALE_ID = 'baumfinale', FINALE_LEAD_MS = 5000, FINALE_LOCK_MS = 10000;
const FINALE = { on: false, trees: 100, perPoint: 3, max: 45 };
const HUNT_LOCK_MS = 8000; // nach falschem Code kurz warten, damit niemand Codes durchprobiert
const DRAW_SECS = 60; // Montagsmaler: Standardzeit pro Begriff
// Lieder raten und Liedermix: erst 3 Sekunden, dann 5, dann 10 (jedes Mal von vorn). Wer zuerst richtig tippt, bekommt 3 Punkte, dann 2, dann 1.
const MUSIC_STAGES = [3, 5, 10];
const MUSIC_PTS = [3, 2, 1];
// Filme raten: Szenen und Filmmusik laufen genauso in Häppchen, nur länger, mit derselben Wertung
const FILM_STAGES = [5, 10, 20];
const stagesOf = (g, it) => !g || !it ? null : g.type === 'music' && (it.yt || it.audio) ? MUSIC_STAGES : g.type === 'mc' && it.yt ? FILM_STAGES : null;
const staged = (g, it) => !!stagesOf(g, it);
// Abwechslung: Spiel-ID ohne angehängte Kennung (Kopien aus der Bibliothek heißen „lieder-1a2b3c4d“)
const baseId = id => String(id || '').replace(/-[0-9a-f]{8}$/, '');
// Fingerabdruck einer Runde, damit die nächste Show weiß, was schon lief
const itemKey = it => crypto.createHash('sha1').update(JSON.stringify(it)).digest('hex').slice(0, 10);
// Worum geht es in der Runde (Film, Lied, Begriff)? Dasselbe Thema soll in einer Show nur einmal vorkommen.
function topicOf(g, it) {
  if (!it) return '';
  if (['reveal', 'draw', 'buzz', 'act'].includes(g.type)) return norm(it.a) + (it.b ? '+' + norm(it.b) : '');
  if ((g.type === 'mc' || g.type === 'music') && Array.isArray(it.o)) return norm(it.o[it.a]);
  return '';
}
// Alles, was sich in einer Show nicht wiederholen soll: das Thema selbst und "thema" aus dem Inhaltspaket
// (gleiches Wissen in zwei Spielen, eine Frage würde sonst die Lösung der anderen verraten)
const topicsOf = (g, it) => [topicOf(g, it), it && it.thema ? '#' + it.thema : ''].filter(Boolean);
// Korrigierte Fragen (Dezember 2026): Fingerabdruck der alten Fassung aus Frage, Antworten und Lösung -> neue Frage im Inhaltspaket
const FIXES = {
  '9ea5349aea': "Wie viele Stunden liegen zwischen dem ersten und dem letzten bewohnten Ort der Welt, der Neujahr feiert?",
  '6ad3fe5754': "In welchem Jahr kam „Kevin – Allein zu Haus“ in die US-Kinos?",
  'd3bde6bd36': "In welchem Jahr kam „Nightmare Before Christmas“ in die US-Kinos?",
  '8a369d657b': "In welchem Jahr kam „Ist das Leben nicht schön?“ in die US-Kinos?",
  '251de2b60d': "In welchem Jahr zeichnete Haddon Sundblom zum ersten Mal den Weihnachtsmann für die Coca-Cola-Werbung?",
  'c20c88b06b': "Welcher Film ist das? Der Weihnachtsmann stürzt vom Dach, ein Vater zieht seinen Mantel an und muss ab da den Job übernehmen.",
  'a10bb2c7fb': "In welchem Film rennt ein Mann an Silvester durch New York, um seiner besten Freundin endlich seine Liebe zu gestehen?",
  'c6e905f28e': "In welchem Land legen 13 freche Weihnachtsgesellen den Kindern Geschenke in die Schuhe?",
  '5615ce42e9': "Was steckt NICHT in den „Drei Haselnüssen für Aschenbrödel“?",
  'bcddc30a55': "Was brachten die Weisen aus dem Morgenland laut Bibel NICHT mit?",
  'a161ffc63c': "In welche Stadt fliegt die Familie in „Kevin – Allein zu Haus“ ohne Kevin?",
  '49d33e4140': "Was verliert Aschenbrödel in „Drei Haselnüsse für Aschenbrödel“ auf dem Ball?",
  'f26ecf1203': "Wie heißt der Hund des Grinch?",
  'b317292c51': "Rund um Weihnachten ist die Erde der Sonne näher als im Sommer.",
  // Wer bin ich?: früher stand alles in einem Satz, jetzt kommen die Hinweise nacheinander
  'c36b42a85b': "Ich war lange ein Außenseiter, heute kennt mich die ganze Welt.",
  '479563d433': "Am 18. Januar ist mein Welttag.",
  '0a15d7f37f': "Seeleute, Bäcker und Kaufleute nennen mich ihren Schutzpatron.",
};
const askKey = it => crypto.createHash('sha1').update(JSON.stringify([it.q, it.o || null, it.a])).digest('hex').slice(0, 10);
const SEEN_MAX = 60;
// Standard-Ablauf bis Dezember 2026 (19 Spiele, ohne Längen-Auswahl)
const PREV_DEFAULT = 'welt wahr leichte5 lieder filme-raten figuren montagsmaler vormachen werwars schaetzen flunkern zeitstrahl stopp10 plaetzchen buzzer schlitten turm plaetzchendose baumjagd';
// Frühere Standard-Abläufe. Ist der gespeicherte Ablauf einer davon, bekommt er die neue Reihenfolge mit Blöcken.
const OLD_DEFAULTS = ['welt leichte5 lieder filme-raten wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm baumjagd',
  'welt wahr leichte5 lieder filme-raten figuren montagsmaler werwars schaetzen zeitstrahl stopp10 plaetzchen buzzer schlitten turm baumjagd'];

// Spieluhr-Melodien: gemeinfreie Lieder, selbst notiert. Der Server kennt sie, damit er die Spieldauer für die TV-Anzeige berechnen kann.
const MELODIES = {
  jingle: { beat: .26, n: 'E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4 F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 E5:1 D5:1 D5:1 E5:1 D5:2 G5:2' },
  stille: { beat: .34, n: 'G5:1.5 A5:.5 G5:1 E5:3 G5:1.5 A5:.5 G5:1 E5:3 D6:2 D6:1 B5:3 C6:2 C6:1 G5:3 A5:2 A5:1 C6:1.5 B5:.5 A5:1 G5:1.5 A5:.5 G5:1 E5:3' },
  morgen: { beat: .36, n: 'C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2' },
  tanne: { beat: .55, n: 'G4:1 C5:.75 C5:.25 C5:1 D5:1 E5:.75 E5:.25 E5:1.5 E5:.5 D5:.5 E5:.5 F5:1 B4:1 D5:1 C5:2' },
  wish: { beat: .42, n: 'G4:1 C5:1 C5:.5 D5:.5 C5:.5 B4:.5 A4:1 A4:1 A4:1 D5:1 D5:.5 E5:.5 D5:.5 C5:.5 B4:1 G4:1 G4:1 E5:1 E5:.5 F5:.5 E5:.5 D5:.5 C5:1 A4:1 G4:.5 G4:.5 A4:1 D5:1 B4:1 C5:2' },
  deck: { beat: .4, n: 'G5:1.5 F5:.5 E5:1 D5:1 C5:1 D5:1 E5:1 C5:1 D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5 C5:1 B4:1 C5:2' }
};
const melodyMs = key => { const M = MELODIES[key]; if (!M) return 0; return M.n.split(' ').reduce((a, t) => a + Number(t.split(':')[1]) * M.beat, 0) * 1000 + 600; };

// Jahreszahlen und kleine Zahlen ohne Tausenderpunkt (1984 statt 1.984)
const fmt = n => { n = Number(n); return Math.abs(n) < 10000 ? String(Math.round(n * 100) / 100).replace('.', ',') : n.toLocaleString('de-DE'); };
const clone = x => JSON.parse(JSON.stringify(x));
const uid = () => crypto.randomBytes(4).toString('hex');
// Offene Antworten vergleichen: Groß/klein, Umlaute, Satzzeichen und Artikel egal, kleine Tippfehler erlaubt
const norm = v => String(v ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/^\s*(der|die|das|den|dem|ein|eine|einen|the)\s+/, '').replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
const matches = (v, acc) => { const x = norm(v); if (!x) return false;
  return (acc || []).some(a => { const y = norm(a); if (!y) return false; if (x === y) return true; if (/^\d+$/.test(y)) return false; return lev(x, y) <= (y.length >= 10 ? 2 : y.length >= 5 ? 1 : 0); }); };
// Zeichnung: Striche als { c: Farbe, w: Dicke, p: [x, y, x, y, …] } im Raster 0 bis 200; eine nackte Zahlenliste ist ein dünner schwarzer Strich.
// Farbe und Dicke sind Nummern aus SQV.PEN (public/js/views.js), Anzahl hier mitpflegen.
const PEN_COLORS = 10, PEN_WIDTHS = 4;
const penNo = (n, max) => Number.isInteger(n) && n >= 0 && n < max ? n : 0;
function cleanDrawing(v) {
  if (!Array.isArray(v) || !v.length || v.length > 300) return null;
  let total = 0; const out = [];
  for (const x of v) { const s = x && !Array.isArray(x) ? x.p : x; if (!Array.isArray(s) || s.length < 2 || s.length % 2) return null; total += s.length; if (total > 12000) return null;
    const pts = s.map(n => Math.max(0, Math.min(200, Math.round(Number(n) || 0))));
    out.push(s === x ? pts : { c: penNo(x.c, PEN_COLORS), w: penNo(x.w, PEN_WIDTHS), p: pts }); }
  return out;
}
// Statistik raten: Wertebereich der Achse (lo unten, hi oben; bei Platzierungen ist 1 oben, siehe invert).
// Die Achse reicht immer bis über den echten Höchstwert, sonst ließe sich der Verlauf gar nicht zeichnen.
const niceUp = v => { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 4.8, 6, 8, 10].find(x => x >= f - 1e-9) * e; };
function trendRange(it) {
  const ys = (it.y || []).map(Number).filter(Number.isFinite), lo = Number.isFinite(Number(it.min)) && it.min !== '' && it.min !== null && it.min !== undefined ? Number(it.min) : 0;
  const top = ys.length ? Math.max(...ys) : 1, hi = Number(it.max) > lo && Number(it.max) >= top ? Number(it.max) : niceUp(lo + (top - lo) * 1.15) ;
  return { lo, hi: hi > lo ? hi : lo + 1 };
}
// Wie gut passt eine gezeichnete Linie? Mittlere Abweichung über alle verdeckten Punkte und daraus Treffer in Prozent
// (100 % = genau getroffen, 0 % = im Schnitt um die halbe Achse daneben)
function trendScore(it, guess) {
  const k = it.show, ys = it.y.slice(k), { lo, hi } = trendRange(it);
  const miss = ys.reduce((a, y, j) => a + Math.abs((guess[j] ?? lo) - y), 0) / (ys.length || 1);
  return { miss, hit: Math.max(0, Math.round(100 * (1 - 2 * miss / (hi - lo)))) };
}
const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
// Zahl so, wie man sie auf Deutsch tippt: „1.984“ ist eintausendneunhundertvierundachtzig, „1,5“ eineinhalb. Echte Zahlen bleiben, wie sie sind.
const numDe = v => { if (typeof v === 'number') return num(v); const s = String(v ?? '').replace(/[\s\u00a0\u202f]/g, ''); return num(/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, '') : s); };
// Emojis zählen so, wie man sie sieht (ein Familien-Emoji ist eins). Buchstaben und Ziffern sind tabu, sonst wäre es keine Emoji-Runde.
const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('de', { granularity: 'grapheme' }) : null;
const graphemes = s => SEG ? [...SEG.segment(s)].map(x => x.segment) : Array.from(s);
// Alles von der Emoji-Tastatur zählt, auch Flaggen, Hauttöne, Familien und Zahlen-Emojis wie 3️⃣ (Tastenkappen).
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u, LETTER = /[\p{L}\p{N}]/u, KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u;
const isEmoji = x => KEYCAP.test(x) || (EMOJI.test(x) && !LETTER.test(x));
function cleanEmoji(v) {
  const s = String(v ?? '').replace(/\s+/g, '');
  if (!s || s.length > 120) return null;
  const g = graphemes(s);
  return g.length > 3 || !g.every(isEmoji) ? null : g.join('');
}
const shuffle = a => { for (let k = a.length - 1; k > 0; k--) { const j = crypto.randomInt(k + 1); [a[k], a[j]] = [a[j], a[k]]; } return a; };
const cap = s => s.charAt(0).toLocaleUpperCase('de') + s.slice(1);

// mode: 'teams' (zwei Teams) oder 'solo' (jeder gegen jeden, Punkte pro Spieler in pscores)
function fresh(themeKey, mode) {
  return { theme: themeKey, mode: mode === 'solo' ? 'solo' : 'teams', phase: 'lobby', g: 0, i: 0, scores: [0, 0], pscores: {}, pwins: {}, players: [],
    ans: {}, buzz: null, locked: [], itemWins: [0, 0], playStart: 0, pauseAt: null, paused: 0,
    taps: {}, live: ['', ''], res: null, gameWinners: [], musicUntil: 0, fireAt: 0, rev: 0, hunt: null, huntUsed: [], draw: null, drawn: [], who: null, whoUsed: [],
    bet: null, bluff: null, search: null, searchUsed: [], krampus: null, krampusUsed: {}, qk: 0, qStarts: [], ansAt: {}, mstage: 0, seen: {}, qset: null, myset: null, endAt: 0, stats: {}, awardsOn: false, toastG: null, finale: null, champ: null, cer: null };
}

class Game {
  constructor({ show, themes, state, now, sets }) {
    this.show = show;
    this.sets = sets || memSets();
    this.themes = themes;
    // Rückgängig: Stände vor den letzten Aktionen, nur im Arbeitsspeicher (nach einem Neustart leer)
    this.undos = [];
    this.now = now || Date.now;
    const def = themes[show.theme] ? show.theme : Object.keys(themes)[0];
    this.S = state && state.players ? { ...fresh(def, show.mode), ...state } : fresh(def, show.mode);
    if (!this.themes[this.S.theme]) this.S.theme = def;
    // Bibliothek: alle Spiele des Inhaltspakets. Der Ablauf der Show (S.games) ist eine bearbeitbare Kopie davon.
    const seen = new Set();
    this.library = [...show.games, ...(show.extra || [])].filter(g => { const ok = g.id && !seen.has(g.id); if (ok) seen.add(g.id); return ok; });
    if (!Array.isArray(this.S.games) || !this.S.games.length) { this.S.games = this.lineup(show.defaultLength); this.S.length = this.lengthKey(show.defaultLength); }
    // Alte Fassung der 5 Leichten (Multiple Choice ohne Zeitangabe) durch die neue ersetzen
    const q5 = this.library.find(g => g.id === 'leichte5');
    if (q5) this.S.games.forEach((g, k) => { if (g.type === 'quick' && /^leichte5/.test(g.id || '') && g.items.every(it => !it.secs)) this.S.games[k] = { ...clone(q5), id: g.id }; });
    // Lieder raten lief früher nur mit der Spieluhr: Ablauf auf echte Songs umstellen, solange nichts selbst eingetragen wurde.
    // Ein unveränderter Standard-Ablauf bekommt außerdem „Weihnachtsfilme raten“ dahinter.
    const songs = this.library.find(g => g.id === 'lieder'), films = this.library.find(g => g.id === 'filme-raten');
    if (songs && songs.items.some(it => it.yt)) {
      const OLD_MELODIES = ['jingle', 'stille', 'morgen'];
      this.S.games.forEach((g, k) => { if (g.id === 'lieder' && g.items.every(it => !it.yt && OLD_MELODIES.includes(it.melody))) this.S.games[k] = clone(songs); });
      const OLD_DEFAULT = 'welt leichte5 lieder wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm';
      const at = this.S.games.findIndex(g => g.id === 'lieder');
      if (films && this.S.phase === 'lobby' && this.S.games.map(g => g.id).join(' ') === OLD_DEFAULT) this.S.games.splice(at + 1, 0, clone(films));
    }
    // Unveränderter Standard-Ablauf: Baum-Jagd als Finale anhängen
    const hunt = this.library.find(g => g.id === 'baumjagd');
    if (hunt && this.S.phase === 'lobby' && this.S.games.map(g => g.id).join(' ') === 'welt leichte5 lieder filme-raten wahr plaetzchen buzzer figuren schaetzen stopp10 zeitstrahl schlitten turm') this.S.games.push(clone(hunt));
    // Standard-Ablauf von gestern: neue Reihenfolge in Blöcken, neue Spiele dazu. Eigene Fragen in vorhandenen Spielen bleiben.
    if (this.S.phase === 'lobby' && OLD_DEFAULTS.includes(this.S.games.map(g => g.id).join(' '))) {
      const old = this.S.games;
      this.S.games = show.games.map(g => { const o = old.find(x => x.id === g.id); const n = o ? { ...o } : clone(g); if (g.block) n.block = g.block; else delete n.block; return n; });
    }
    // Gespeicherte Abläufe: doppelte Rentier-Frage beim Schätzen (steht schon in den 5 Leichten) und missverständliche Zeitstrahl-Frage ersetzen
    const est = this.library.find(g => g.id === 'schaetzen'), line = this.library.find(g => g.id === 'zeitstrahl');
    this.S.games.forEach(g => {
      if (g.id === 'schaetzen' && est) g.items = g.items.map((it, k) => it.q === 'Wie viele Rentiere ziehen den Schlitten, Rudolph mitgezählt?' && est.items[k] ? clone(est.items[k]) : it);
      if (g.id === 'zeitstrahl' && line) g.items.forEach(it => { if (it.q === 'Welches Lied ist am ältesten?') it.q = line.items[0].q; });
    });
    // Bisheriger Standard-Ablauf (19 Spiele, gut 2,5 Stunden): unverändert? Dann gleich die Standard-Länge. Sonst nur die 5 Leichten auf eine Runde kürzen.
    if (this.S.phase === 'lobby' && !this.S.length) {
      // Die alte Vormach-Runde (mit Summen und Emojis) gilt als unverändert: Emojis sind jetzt ein eigenes Spiel
      const oldAct = g => g.id === 'vormachen' && g.items.some(it => it.how === 'hum' && it.a === 'Last Christmas');
      // Die vier Holzfiguren (früher mit Zoom) gelten auch als unverändert, sie werden gleich durch die Filmszenen ersetzt
      const oldFig = g => g.id === 'figuren' && g.items.length === 4 && g.items.every(it => /^\/assets\/figures\//.test(it.img || ''));
      const ids = this.S.games.map(g => g.id).join(' '), same = ids === show.games.map(g => g.id).join(' ') || ids === PREV_DEFAULT;
      const plain = same && this.S.games.every(g => { const o = this.library.find(x => x.id === g.id); return o && (JSON.stringify(o.items) === JSON.stringify(g.items) || oldAct(g) || oldFig(g)); });
      if (!plain) { const act = this.library.find(x => x.id === 'vormachen'); this.S.games.forEach(g => { if (act && oldAct(g)) g.items = clone(act.items); }); }
      if (plain) { this.S.games = this.lineup(show.defaultLength); this.S.length = this.lengthKey(show.defaultLength); }
      else this.S.games.forEach(g => { const o = this.library.find(x => x.id === g.id); if (o && o.rounds && g.items.length > o.rounds && JSON.stringify(o.items) === JSON.stringify(g.items)) g.items = this.sample(g.items, o.rounds); });
    }
    // „Wer steckt dahinter?“ mit den vier Holzfiguren unverändert im Ablauf: durch „Welcher Film ist das?“ ersetzen (Figuren bleiben als Zusatzspiel)
    const scenes = this.library.find(g => g.id === 'filmszenen');
    if (scenes && this.S.phase === 'lobby') this.S.games.forEach((g, k) => {
      if (g.id === 'figuren' && g.items.length === 4 && g.items.every(it => /^\/assets\/figures\//.test(it.img || ''))) { const n = clone(scenes); n.items = this.sample(n.items, scenes.rounds); if (g.block) n.block = g.block; else delete n.block; this.S.games[k] = n; }
    });
    // Zoomen gibt es nicht mehr: alte Einträge decken mit Kacheln auf
    this.S.games.forEach(g => { if (g.type === 'reveal') g.items.forEach(it => { if (it.mode === 'zoom') it.mode = 'tiles'; delete it.focus; }); });
    if (this.S.phase === 'lobby') this.S.games = this.corrected(this.S.games);
    if (this.S.g >= this.S.games.length) this.S.g = 0;
    // Der Schlüssel für die Baum-Codes bleibt über Neustarts gleich, damit gedruckte Bäume gültig bleiben
    if (!this.S.huntSeed) this.S.huntSeed = crypto.randomBytes(8).toString('hex');
  }

  get games() { return this.S.games; }

  // Gespeicherte Abläufe und eigene Sets enthalten Kopien der Fragen: inzwischen korrigierte ersetzen, selbst geänderte bleiben
  corrected(games) {
    return games.map(g => { const lib = this.library.find(x => x.id === baseId(g.id)); if (!lib) return g;
      return { ...g, items: g.items.map(it => {
        const q = it.q && FIXES[askKey(it)], neu = lib.items.find(x => q ? x.q === q : x.thema && !it.thema && JSON.stringify({ ...x, thema: undefined }) === JSON.stringify(it));
        return neu ? clone(neu) : it; }) }; });
  }

  // ---------- Showlänge ----------
  // Längen kommen aus dem Inhaltspaket (show.lengths): welche Spiele, wie viele Runden, wo ein Block beginnt.
  // „alles“ (oder ohne Angabe) ist der komplette Ablauf aus show.games.
  lengthKey(key) { const L = (this.show.lengths || []).find(x => x.key === String(key)); return L ? L.key : 'alles'; }
  // Fragen-Sets: Runden im Inhaltspaket tragen "set": 1 bis show.sets. So lässt sich die Show mehrmals spielen, jedes Mal mit anderen Fragen.
  get qsets() { return Math.max(0, Math.min(20, Number(this.show.sets) || 0)); }
  // Fragen-Modi (show.modes, z. B. Silvester, Memes & Witze): eigene Fragen für die bestehenden Spiele, Runden tragen "set": "<key>".
  // Anders als ein Set ist ein Modus ein Topf: jede Show zieht daraus zufällig, so viele Runden wie die Länge vorsieht.
  // Ein Modus kann Titel und Regeln der Spiele umschreiben (games), Spiele ohne passende Fragen weglassen (skip) und ein Theme mitbringen.
  get modes() { return Array.isArray(this.show.modes) ? this.show.modes.filter(m => m && typeof m.key === 'string') : []; }
  modeOf(qset) { return typeof qset === 'string' ? this.modes.find(m => m.key === qset) || null : null; }
  get mode() { return this.modeOf(this.S.qset); }
  // Welche Runden kommen für ein Spiel in Frage? Im Modus nur seine, sonst alle ohne Modus-Kennung
  pool(src, qset) { const m = this.modeOf(qset), keys = new Set(this.modes.map(x => x.key));
    if (m) { const own = src.items.filter(it => it.set === m.key); return own.length ? own : null; }
    return src.items.filter(it => !keys.has(it.set)); }
  setItems(src, qset) { if (!qset || !src || this.modeOf(qset)) return null; const own = src.items.filter(it => Number(it.set) === Number(qset)); return own.length ? clone(own) : null; }
  // Titel, Regeln und Kategorie aus dem Modus übernehmen
  dress(g, qset) { const m = this.modeOf(qset), o = m && m.games && m.games[baseId(g.id)];
    if (o) for (const f of ['title', 'cat', 'rules', 'rulesSolo', 'ask', 'wait']) if (typeof o[f] === 'string') g[f] = o[f];
    return g; }
  // n Runden zufällig auswählen, Reihenfolge bleibt. So sind es nicht jedes Mal dieselben Fragen.
  // Bevorzugt Runden, die zuletzt nicht liefen (seen: Fingerabdrücke, ältestes zuerst), und Themen, die in dieser Show noch nicht dran waren (avoid).
  // Filme raten: Ausschnitte kommen öfter dran als reine Textfragen.
  // quota (Vormach-Runde): so viele Runden je Art, z. B. { gurgle: 4, mime: 3, mix: 1 }.
  sample(items, n, o = {}) {
    if (!(n > 0) || n >= items.length) return items.slice();
    const seen = o.seen || [], avoid = o.avoid || new Set(), g = o.g || {};
    const score = items.map((it, k) => { const pos = seen.indexOf(itemKey(it)), t = topicsOf(g, it);
      return { k, s: (t.some(x => avoid.has(x)) ? 1e6 : 0) + (pos >= 0 ? 1000 + pos : 0) + Math.random() - (g.type === 'mc' && it.yt ? .5 : 0) }; }).sort((a, b) => a.s - b.s);
    // Auch innerhalb des Spiels jedes Thema nur einmal (Filmmusik und Filmbeschreibung zum selben Film)
    const keep = [], mine = new Set(), take = (list, max) => { for (const x of list) { if (keep.length >= n || max <= 0) break; const t = topicsOf(g, items[x.k]);
      if (keep.includes(x) || t.some(y => mine.has(y))) continue; keep.push(x); t.forEach(y => mine.add(y)); max--; } };
    if (o.quota) for (const [how, q] of Object.entries(o.quota)) take(score.filter(x => items[x.k].how === how), q);
    take(score, n);
    // Reicht die Auswahl nicht (zu wenige verschiedene Themen), dann eben doch doppelt
    keep.push(...score.filter(x => !keep.includes(x)).slice(0, n - keep.length));
    const ks = keep.map(x => x.k);
    // Vormach-Runde: Arten gemischt; sonst bleibt die Reihenfolge aus dem Inhaltspaket (z. B. leicht vor schwer)
    if (o.mix) shuffle(ks); else ks.sort((a, b) => a - b);
    return ks.map(k => items[k]);
  }
  lineup(key, qset = this.S.qset) {
    const L = (this.show.lengths || []).find(x => x.key === String(key));
    const spec = L && L.games ? L.games : this.show.games.map(g => ({ id: g.id, block: g.block || null }));
    const avoid = new Set(), seen = this.S.seen || {};
    const m = this.modeOf(qset), skip = new Set(m && Array.isArray(m.skip) ? m.skip : []);
    return this.withAlways(spec.map(x => { const src = this.library.find(g => g.id === x.id); if (!src || skip.has(src.id)) return null;
      const g = this.dress(clone(src), qset), n = x.n || src.rounds, own = this.setItems(src, qset);
      g.items = clone(this.pool(src, qset) || this.pool(src, null));
      // Fragen-Set: das Spiel spielt genau seine Runden aus diesem Set. Spiele ohne Set-Runden ziehen wie sonst.
      if (own) g.items = src.type === 'act' ? shuffle(own) : own;
      else g.items = this.sample(g.items, n, { g, avoid, seen: seen[src.id], quota: src.quota && n ? src.quota[n] || null : null, mix: src.type === 'act' });
      g.items.forEach(it => topicsOf(g, it).forEach(t => avoid.add(t)));
      if (x.block) g.block = x.block; else delete g.block;
      return g; }).filter(Boolean));
  }
  // Feste Runden (show.always): Aus jeder Liste kommt genau eine Runde sicher dran, solange "until" nicht vorbei ist.
  // Sie ersetzt eine gezogene Runde aus der Bibliothek. Eigene und von Hand ausgewählte Fragen bleiben.
  withAlways(games) {
    const A = this.show.always; if (!A || !A.games || (A.until && this.now() >= Date.parse(A.until))) return games;
    games.forEach(g => {
      const id = baseId(g.id), names = A.games[id], lib = this.library.find(x => x.id === id); if (!names || !lib || g.picked) return;
      const name = it => it.q || it.a, seen = (this.S.seen || {})[id] || [];
      if (g.items.some(it => names.includes(name(it)))) return;
      const libKeys = new Set(lib.items.map(itemKey)), free = g.items.map((it, k) => k).filter(k => libKeys.has(itemKey(g.items[k])));
      // Zuerst, was noch nicht lief, sonst das, was am längsten her ist
      const pick = shuffle(lib.items.filter(it => names.includes(name(it)))).sort((a, b) => seen.indexOf(itemKey(a)) - seen.indexOf(itemKey(b)))[0];
      if (pick && free.length) g.items[free[crypto.randomInt(free.length)]] = clone(pick);
    });
    return games;
  }
  // Vor dem Start: Kommt ein Film (Lied, Begriff) in mehreren Spielen vor, bekommt das spätere eine andere Runde aus der Bibliothek.
  // Nur Runden aus der Bibliothek werden getauscht, eigene Fragen bleiben. Spiele ohne Ersatz behalten ihre Themen zuerst.
  freshen() {
    const used = new Set(), seen = this.S.seen || {};
    const info = this.games.map((g, k) => { const lib = this.library.find(x => x.id === baseId(g.id)), have = new Set(g.items.map(itemKey));
      // Im Fragen-Set bleiben die Set-Runden, wie sie sind; nur Spiele ohne Set-Runden tauschen aus
      // Von Hand ausgewählte Fragen (picked) bleiben genau so, ausweichen muss dann das andere Spiel
      const spare = !lib || g.picked || (this.S.qset && this.setItems(lib, this.S.qset)) ? [] : (this.pool(lib, this.S.qset) || []).filter(x => !have.has(itemKey(x)));
      return { g, k, lib, spare }; });
    info.slice().sort((a, b) => a.spare.length - b.spare.length || a.k - b.k).forEach(({ g, lib, spare }) => {
      const libKeys = new Set(lib ? lib.items.map(itemKey) : []), mine = new Set();
      const age = x => { const pos = (seen[baseId(g.id)] || []).indexOf(itemKey(x)); return pos < 0 ? -1 : pos; };
      g.items = g.items.map(it => { const t = topicsOf(g, it), taken = x => used.has(x) || mine.has(x), add = l => l.forEach(x => mine.add(x));
        if (!t.some(taken) || !libKeys.has(itemKey(it))) { add(t); return it; }
        const alt = spare.filter(x => !topicsOf(g, x).some(taken)).sort((a, b) => age(a) - age(b))[0];
        if (!alt) { add(t); return it; }
        spare.splice(spare.indexOf(alt), 1); add(topicsOf(g, alt)); return clone(alt); });
      mine.forEach(t => used.add(t));
    });
  }
  // Diese Runde lief: beim nächsten Mischen kommen erst die anderen dran
  markSeen() {
    const S = this.S, id = baseId(this.game && this.game.id), it = this.game && this.game.items[S.i]; if (!id || !it) return;
    const seen = S.seen || (S.seen = {}), list = seen[id] || (seen[id] = []), k = itemKey(it);
    const at = list.indexOf(k); if (at >= 0) list.splice(at, 1); list.push(k); if (list.length > SEEN_MAX) list.splice(0, list.length - SEEN_MAX);
  }
  // ---------- Fragenkatalog ----------
  // Alle Spiele der Bibliothek, deren Fragen in dieses Spiel passen, das eigene zuerst.
  // Bei den 5 Leichten sind es die einzelnen Fragen, nicht die ganzen Runden.
  catalog(g) {
    const own = baseId(g.id), cipher = x => !!this.look(x).cipher;
    return this.library.filter(x => x.type === g.type && cipher(x) === cipher(g)).sort((a, b) => (b.id === own) - (a.id === own))
      .map(x => ({ id: x.id, title: x.title, own: x.id === own, items: x.type === 'quick' ? x.items.flatMap(it => it.qs.map(q => ({ ...q, ...(it.set ? { set: it.set } : {}) }))) : x.items }));
  }
  // Der Editor kennt nur die sichtbaren Felder. Ist eine Runde unverändert aus dem Katalog, kommt das Original zurück
  // (mit thema und set), damit Themen weiter nur einmal vorkommen und die nächste Show weiß, was schon lief.
  restored(g, items) {
    const quick = g.type === 'quick', src = this.catalog(g).flatMap(x => x.items);
    const key = it => { const { start, secs, dec, ...x } = it; return JSON.stringify(g.type === 'sort' || quick || g.type === 'trend' ? x : it); };
    // Steht dieselbe Frage in zwei Spielen, gilt die aus dem eigenen (kommt im Katalog zuerst, die letzte gewinnt)
    const orig = new Map(src.reverse().map(it => { const c = cleanItem(g.type, quick ? { qs: [it] } : it, 1); return c.error ? null : [key(quick ? c.qs[0] : c), it]; }).filter(Boolean));
    if (!quick) return items.map(it => clone(orig.get(key(it)) || it));
    const rounds = new Map(this.library.filter(x => x.type === 'quick').flatMap(x => x.items).map(it => [JSON.stringify(it.qs), it]));
    return items.map(it => ({ ...it, qs: it.qs.map(q => { const o = orig.get(key(q)); if (!o) return q; const { set, ...x } = clone(o); return x; }) }))
      .map(it => clone(rounds.get(JSON.stringify(it.qs)) || it));
  }
  mySet(id) { return this.sets.list().find(x => x.id === String(id || '')) || null; }
  lengths() {
    const J = this.joined().length;
    return (this.show.lengths || []).map(L => { const games = this.lineup(L.key); return { key: L.key, label: L.label, min: L.min || null, est: estimateMin(this.withFinale(games), J), games: games.length }; });
  }

  get T() { return this.themes[this.S.theme]; }
  get game() { return this.games[this.S.g]; }
  get item() { return this.game.items[this.S.i] || this.game.items[0]; }
  player(id) { return this.S.players.find(p => p.id === id); }
  joined() { return this.S.players.filter(p => p.joined); }
  // Auf wen lohnt es sich zu warten? Wer die Verbindung verloren hat, hält die Runde nicht auf.
  // Sind alle weg (kurzer WLAN-Ausfall), zählen wieder alle.
  present() { const J = this.joined(), on = J.filter(p => p.online !== false); return on.length ? on : J; }
  teamName(t) { return this.T.teams[t]; }
  elapsed() { return this.now() - this.S.playStart; }
  get solo() { return this.S.mode === 'solo'; }
  // Punkte: 'round' = jede gewonnene Runde bringt sofort 1 Punkt; sonst (früher) bringt Spiel n am Ende n Punkte
  get roundScoring() { return this.show.scoring === 'round'; }
  // Wer hat in diesem Spiel wie viel geholt? Bei Liedern und den 5 Leichten zählen die Punkte (3, 2, 1 oder 1 pro Frage), sonst die gewonnenen Runden.
  // Danach richtet sich, an wen das Spiel (und damit der Blockstern) geht.
  countWins(res, sign) {
    const w = this.S.pwins;
    for (const [pid, r] of Object.entries(res.players)) if (r.ok) w[pid] = Math.max(0, (w[pid] || 0) + sign * (res.award && this.roundScoring ? res.award[pid] || 0 : 1));
  }
  // Rundenpunkte gutschreiben (sign 1) oder zurücknehmen (sign -1, wenn der Spielleiter nachwertet)
  applyRound(res, sign) {
    if (!this.roundScoring || !res) return;
    const S = this.S;
    // Lieder: 3, 2 und 1 Punkt für die drei Schnellsten mit der richtigen Antwort
    if (res.award) {
      if (this.solo) { for (const [pid, n] of Object.entries(res.award)) if (this.player(pid)) S.pscores[pid] = Math.max(0, (S.pscores[pid] || 0) + sign * n); }
      else [0, 1].forEach(t => { S.scores[t] = Math.max(0, S.scores[t] + sign * (res.inc[t] || 0)); });
      return;
    }
    if (this.solo) { for (const [pid, r] of Object.entries(res.players)) if (r.ok && this.player(pid)) S.pscores[pid] = Math.max(0, (S.pscores[pid] || 0) + sign); }
    else [0, 1].forEach(t => { if (res.inc[t] > 0) S.scores[t] = Math.max(0, S.scores[t] + sign); });
  }

  // ---------- Tannenbaum suchen ----------
  searchTrees() { const it = this.item || {}; return Math.max(20, Math.min(144, Number(it.trees) || SEARCH_TREES)); }
  searchGap() { const it = this.item || {}; return Math.max(0, Math.min(2000, Number(it.gap ?? SEARCH_GAP_MS))); }
  // Welche Zahl steht unter Baum k bei dieser Person? Feste Mischung aus Rundenschlüssel und Spieler-ID, bleibt geheim auf dem Server.
  searchLayout(pid) {
    const Se = this.S.search, key = Se.seed + ':' + pid;
    if (this._lay && this._lay.key === key) return this._lay.list;
    const list = Array.from({ length: Se.n }, (_, k) => k + 1);
    for (let k = list.length - 1, c = 0; k > 0; k--, c++) { const h = crypto.createHash('sha256').update(key + ':' + c).digest(); const j = h.readUInt32BE(0) % (k + 1); [list[k], list[j]] = [list[j], list[k]]; }
    this._lay = { key, list }; return list;
  }
  searchFound() { const Se = this.S.search; if (!Se) return [];
    return this.joined().filter(p => this.S.ans[p.id] !== undefined).map(p => ({ id: p.id, ms: this.S.ans[p.id], flips: Object.keys(Se.open[p.id] || {}).length })).sort((a, b) => a.ms - b.ms); }

  // Code unter dem Baum: dreistellig, aus Nummer und Schlüssel berechnet
  huntCode(n) { const h = crypto.createHash('sha256').update(this.S.huntSeed + ':' + n).digest(); return String(100 + (h.readUInt32BE(0) % 900)); }
  huntTrees() { const it = this.game && this.game.type === 'hunt' ? this.game : this.games.find(g => g.type === 'hunt' && !g.finale); return Math.max(10, Math.min(200, Number(it && it.items[0] && it.items[0].trees) || 60)); }
  // Wartezeit je Team oder Spieler: Rückstand auf den Ersten mal Sekunden pro Punkt, gedeckelt. Jeder Stern (Blocksieg) spart Sekunden.
  huntDelays(it) {
    const per = Math.max(0, Number(it.perPoint ?? 3)), max = Math.max(0, Number(it.max ?? 60)), star = Math.max(0, Number(it.perStar ?? STAR_SECS)), d = {};
    // Baum-Finale: Wer am weitesten hinten liegt, wartet höchstens max Sekunden, alle anderen anteilig weniger.
    // So bleiben Unterschiede sichtbar, auch wenn jemand weit vorne liegt.
    if (it.finale) {
      const J = this.joined(), here = this.present(), sc = p => this.S.pscores[p.id] || 0, top = this.solo ? Math.max(0, ...J.map(sc)) : Math.max(...this.S.scores);
      const gap = this.solo ? Math.max(0, ...here.map(p => top - sc(p))) : top - Math.min(...this.S.scores), rate = gap ? Math.min(per, max / gap) : 0;
      const w = x => Math.min(max, Math.round((top - x) * rate));
      if (this.solo) J.forEach(p => { d[p.id] = w(sc(p)); }); else [0, 1].forEach(t => { d[t] = w(this.S.scores[t]); });
      return d;
    }
    const st = this.stars().n, wait = (gap, key) => Math.max(0, Math.min(max, gap * per) - star * (st[key] || 0));
    if (this.solo) { const J = this.joined(), top = Math.max(0, ...J.map(p => this.S.pscores[p.id] || 0)); J.forEach(p => { d[p.id] = wait(top - (this.S.pscores[p.id] || 0), p.id); }); }
    else { const top = Math.max(...this.S.scores); [0, 1].forEach(t => { d[t] = wait(top - this.S.scores[t], t); }); }
    return d;
  }
  // ---------- Baum-Finale ----------
  // Einstellungen: Vorgabe aus dem Inhaltspaket (show.finale), geändert vom Spielleiter (S.finale)
  get finaleCfg() { return { ...FINALE, ...(this.show.finale || {}), ...(this.S.finale || {}) }; }
  // Das Finale hängt erst ab dem Start hinten am Ablauf. So bleibt es von Länge, Fragen-Set und eigenen Sets unabhängig.
  get finaleAt() { return this.games.findIndex(g => g.finale); }
  finaleGame() {
    const { trees, perPoint, max } = this.finaleCfg;
    return { id: FINALE_ID, type: 'hunt', finale: true, title: 'Das Baum-Finale', cat: 'Finale', block: 'Finale', icon: 'tree', img: '/assets/games/baumjagd.webp',
      rules: `Im Raum sind ${trees} Bäume mit den Zahlen 1 bis ${trees} verteilt. Der Fernseher nennt eine Zahl, dann wird gesucht. Je mehr Punkte ihr habt, desto früher startet ihr. Wer den Baum zuerst findet, gewinnt die Show!`,
      items: [{ finale: true, trees, perPoint, max }] };
  }
  withFinale(games) { return this.finaleCfg.on ? [...this.noFinale(games), this.finaleGame()] : games; }
  noFinale(games) { return games.filter(g => !g.finale); }
  // Wer hat das Finale gewonnen? Gibt es niemanden (oder ist die Person weg), entscheiden wieder die Punkte.
  champ() { const C = this.S.champ, p = C && this.player(C.id); return p ? { ...C, team: p.team, name: p.name } : null; }

  // Kann der Spielleiter jetzt die letzten 10 Sekunden ansagen? Bei Liedern und Filmszenen erst, wenn der Ausschnitt lief.
  canCount() { const S = this.S; return S.phase === 'play' && COUNT_TYPES.includes(this.game.type) && !(staged(this.game, this.item) && !S.mstage); }
  huntDelay(pid) { const H = this.S.hunt, p = this.player(pid); if (!H || !p) return 0; return (this.solo ? H.delays[pid] : H.delays[p.team]) || 0; }

  // Zufällige Baumnummer, die noch nicht dran war
  huntPick() {
    const n = this.huntTrees(), used = this.S.huntUsed || (this.S.huntUsed = []), all = Array.from({ length: n }, (_, k) => k + 1);
    let free = all.filter(x => !used.includes(x)); if (!free.length) { used.length = 0; free = all; }
    const target = free[crypto.randomInt(free.length)]; used.push(target); return target;
  }

  resetItem() {
    const t = this.now();
    // Plätzchen-Alarm: der Moment, in dem die Plätzchen fertig sind, ist zufällig
    const fireAt = this.game && this.game.type === 'react' ? t + 2500 + Math.round(Math.random() * 5000) : 0;
    Object.assign(this.S, { qfix: {}, pauseAt: null, paused: 0, ans: {}, ansAt: {}, mstage: 0, hintN: 0, endAt: 0, buzz: null, locked: [], playStart: t, taps: {}, live: ['', ''], res: null, musicUntil: 0, fireAt, hunt: null, draw: null, who: null, bluff: null, search: null, qk: 0, qStarts: [t], champ: null, cer: null });
    // Tannenbaum suchen: alle suchen dieselbe Zahl, aber jedes Handy hat die Bäume anders verteilt (Abgucken bringt nichts)
    if (this.game && this.game.type === 'search' && this.S.phase === 'play') {
      const n = this.searchTrees(), used = this.S.searchUsed || (this.S.searchUsed = []);
      let free = Array.from({ length: n }, (_, k) => k + 1).filter(x => !used.includes(x)); if (!free.length) { used.length = 0; free = Array.from({ length: n }, (_, k) => k + 1); }
      const target = free[crypto.randomInt(free.length)]; used.push(target);
      this.S.search = { target, n, seed: uid() + uid(), open: {}, last: {} };
    }
    if (this.game && this.game.type === 'hunt' && this.S.phase === 'play') {
      this.S.hunt = { target: this.huntPick(), delays: this.huntDelays(this.item), locks: {}, claims: [] };
      if (this.game.finale) this.S.playStart = t + FINALE_LEAD_MS;
    }
    const type = this.game && this.S.phase === 'play' ? this.game.type : '';
    if (type === 'draw') this.S.draw = { painter: this.pickPainter(), st: [] };
    if (type === 'act') this.S.draw = { painter: this.pickPainter(), st: [], emo: '' };
    if (type === 'who') this.S.who = { stage: 'write', texts: {}, author: null };
    if (type === 'bluff') this.S.bluff = { stage: 'write', fakes: {}, opts: [] };
    if (type === 'bet') {
      // Die Plätzchendose wandert von Frage zu Frage mit. Neues Spiel oder erste Frage: alle starten voll.
      const B = this.S.bet, again = B && B.g === this.S.g && this.S.i > 0;
      this.S.bet = { g: this.S.g, jar: again ? B.jar : {}, alloc: {}, locked: {} };
      const jar = this.S.bet.jar, have = Object.values(jar);
      // Wer erst später dazukommt, bekommt so viele wie das ärmste Team, damit spätes Kommen nichts bringt
      this.betKeys().forEach(k => { if (jar[k] === undefined) jar[k] = have.length ? Math.min(...have) : BET_JAR; if (!jar[k]) this.S.bet.locked[k] = true; });
    }
  }

  // ---------- Plätzchen setzen ----------
  // Wer setzt: im Teammodus das Team ('0' oder '1', alle aus dem Team teilen sich die Dose), sonst jede Person
  sideOf(p) { return this.solo ? p.id : String(p.team); }
  betKeys() { return this.solo ? this.joined().map(p => p.id) : ['0', '1']; }
  betPlaced(k) { return ((this.S.bet && this.S.bet.alloc[k]) || []).reduce((a, b) => a + b, 0); }

  // ---------- Der Stern wandert ----------
  // Wer in einem abgeschlossenen Block die meisten Punkte geholt hat, bekommt einen Stern (Gleichstand: alle Besten).
  // Der letzte Block (das Finale) zählt nicht, danach ist die Show vorbei.
  stars() {
    const S = this.S, n = {}, list = [];
    const starts = this.games.map((g, k) => k === 0 || g.block ? k : -1).filter(k => k >= 0);
    starts.forEach((st, b) => {
      const end = b + 1 < starts.length ? starts[b + 1] : this.games.length;
      if (b === starts.length - 1 || S.phase === 'lobby' || (S.phase !== 'final' && S.g < end)) return;
      const got = {};
      for (let k = st; k < end; k++) { const w = S.gameWinners[k]; if (w === null || w === undefined) continue; (Array.isArray(w) ? w : [w]).forEach(x => { got[x] = (got[x] || 0) + k + 1; }); }
      const best = Math.max(0, ...Object.values(got)); if (!best) return;
      const win = Object.keys(got).filter(x => got[x] === best);
      win.forEach(x => { n[x] = (n[x] || 0) + 1; });
      list.push({ block: b, name: this.games[st].block || '', win });
    });
    return { n, list };
  }

  // ---------- Krampus-Joker ----------
  // Wer vorne liegt: Team ('0'/'1') oder Spieler-IDs. Gleichstand an der Spitze: niemand.
  leaders() {
    if (this.solo) { const J = this.joined(), sc = p => this.S.pscores[p.id] || 0, top = Math.max(0, ...J.map(sc)); if (!top) return [];
      const L = J.filter(p => sc(p) === top).map(p => p.id); return L.length === J.length ? [] : L; }
    const [a, b] = this.S.scores; return a === b ? [] : [a > b ? '0' : '1'];
  }
  // Krampus wirkt gerade? Nur im Spiel, für das er geschickt wurde, und nur bei der ersten Frage (bei den 5 Leichten: Frage 1)
  krampusNow() { const S = this.S, K = S.krampus;
    if (!K || K.g !== S.g || S.phase === 'lobby' || S.phase === 'result' || S.phase === 'break' || S.phase === 'final' || S.i !== (K.i || 0)) return null;
    if (this.game.type === 'quick' && S.phase === 'play' && S.qk > 0) return null;
    return K; }
  blockIndex(k) { let n = 0; for (let j = 1; j <= k && j < this.games.length; j++) if (this.games[j].block) n++; return n; }
  // Darf jetzt jemand (pid) oder überhaupt jemand (ohne pid) den Krampus schicken? Liefert die passenden Arten oder null.
  krampusFree(pid) {
    const S = this.S;
    if (S.noKrampus || S.phase !== 'intro' || (S.krampus && S.krampus.g === S.g) || (S.krampusUsed || {})[this.blockIndex(S.g)] !== undefined) return null;
    const kinds = krampusKinds(this.game.type), L = this.leaders();
    if (!kinds.length || !L.length) return null;
    if (pid !== undefined) { const p = this.player(pid); if (!p || !p.joined || L.includes(this.sideOf(p))) return null; }
    return kinds;
  }

  // Montagsmaler: wer malt? Im Teammodus abwechselnd die Teams, sonst reihum. Wer am seltensten dran war, kommt zuerst.
  pickPainter(skip) {
    const J = this.joined().filter(p => p.online !== false || !this.joined().some(x => x.online));
    // Teams wechseln sich ab, welches Team anfängt, wechselt von Spiel zu Spiel
    let pool = this.solo ? J : J.filter(p => p.team === (this.S.i + this.S.g) % 2);
    if (!pool.length) pool = J;
    if (pool.length > 1 && skip) pool = pool.filter(p => p.id !== skip);
    if (!pool.length) return null;
    const used = this.S.drawn || (this.S.drawn = []), cnt = p => used.filter(x => x === p.id).length;
    const least = Math.min(...pool.map(cnt)), cand = pool.filter(p => cnt(p) === least);
    const pick = cand[crypto.randomInt(cand.length)];
    used.push(pick.id);
    return pick.id;
  }
  // Malen und Vormachen im Teammodus: nur das Team der Person, die malt oder vormacht, rät mit. Im Einzelmodus alle.
  canGuess(p) { const D = this.S.draw; if (!p || !D || D.painter === p.id) return false; if (this.solo) return true; const pa = this.player(D.painter); return !pa || pa.team === p.team; }
  drawSecs() { return Math.max(15, Math.min(180, Number(this.item.secs) || DRAW_SECS)); }
  // Spiel k beginnt einen neuen Block (Name) oder nicht (null)
  blockAt(k) { const g = this.games[k]; return g && g.block ? g.block : null; }

  // ---------- Spieler ----------
  // Gleicher Name? Groß/klein und Leerzeichen zählen nicht
  sameName(name, except) { const k = norm(name); return this.S.players.find(p => p !== except && norm(p.name) === k); }

  join(token, name, team) {
    let p = token && this.S.players.find(p => p.token === token);
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
    if (!p && name) {
      // Gleicher Name wie ein Spieler, der gerade offline ist: Das ist vermutlich dieselbe Person auf neuem Handy oder nach gelöschtem Browser. Sie bekommt ihren Platz samt Punkten zurück.
      const twin = this.sameName(name);
      if (twin && twin.online) return { error: `„${twin.name}“ spielt schon mit. Bitte nimm einen anderen Namen, zum Beispiel mit Initiale.` };
      if (twin) { twin.token = crypto.randomBytes(16).toString('hex'); p = twin; }
    }
    if (p && name && name !== p.name) { const twin = this.sameName(name, p); if (twin) return { error: `„${twin.name}“ gibt es schon. Bitte nimm einen anderen Namen.` }; }
    if (!p) {
      if (!name) return { error: 'Bitte gib einen Namen ein.' };
      if (this.S.players.length >= MAX_PLAYERS) return { error: 'Die Show ist voll.' };
      const counts = [0, 1].map(t => this.S.players.filter(x => x.team === t).length);
      const tm = team === 0 || team === 1 ? team : (counts[0] <= counts[1] ? 0 : 1);
      p = { id: 'p' + crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), name, team: tm, joined: true };
      this.S.players.push(p);
    } else {
      if (name) p.name = name;
      if (team === 0 || team === 1) p.team = team;
      p.joined = true;
    }
    this.S.rev++;
    return { player: p };
  }

  // ---------- Aktionen ----------
  // role: 'gm' | 'player'; pid: Spieler-ID bei role 'player'
  act(role, pid, type, arg) {
    const fn = role === 'gm' ? GM[type] : PL[type];
    if (!fn) return { error: 'Unbekannte Aktion' };
    if (role === 'player' && !this.player(pid)) return { error: 'Unbekannter Spieler' };
    const before = role === 'gm' && UNDO[type] ? this.snap() : null, stage = this.stageKey();
    const out = fn.call(this, pid, arg);
    if (out && out.error) return out;
    if (before && before !== this.snap()) { this.undos.push({ type, at: this.now(), S: before }); if (this.undos.length > MAX_UNDO) this.undos.shift(); }
    // Ging es durch ein Handy von selbst weiter (alle fertig), passt der gemerkte Stand nicht mehr dazu
    else if (role === 'player' && stage !== this.stageKey()) this.undos.length = 0;
    this.S.rev++;
    return out || { ok: true };
  }

  // ---------- Rückgängig ----------
  snap() { return JSON.stringify(this.S, (k, v) => k && this.S[k] === v && UNDO_KEEP.includes(k) ? undefined : v); }
  stageKey() { const S = this.S; return [S.phase, S.g, S.i, S.who && S.who.stage, S.bluff && S.bluff.stage].join('|'); }

  // ---------- Auszeichnungen ----------
  // Zählt nach jeder Runde mit, was jede Person geschafft hat (sign -1 nimmt es beim Nachwerten zurück)
  tally(res, sign) {
    const S = this.S, g = this.game, all = S.stats || (S.stats = {});
    // Live-Spiele im Teammodus und die gemeinsame Plätzchendose sagen nichts über einzelne Personen
    if (!this.solo && (g.type === 'live' || g.type === 'bet')) return;
    for (const p of this.joined()) {
      const r = res.players[p.id]; if (!r || r.watch) continue;
      const st = all[p.id] || (all[p.id] = {}), v = S.ans[p.id];
      const add = (k, n) => { if (n) st[k] = Math.max(0, (st[k] || 0) + sign * n); };
      const best = (k, n, low) => { if (sign > 0 && Number.isFinite(n) && (st[k] === undefined || (low ? n < st[k] : n > st[k]))) st[k] = n; };
      const painter = !!res.painter && res.painter === p.id;
      if (r.ok) add('won', 1);
      if (painter) { if (Object.values(S.ans).includes(true)) add('art', 1); continue; }
      if (BUZZ_TYPES.includes(g.type)) { if (v === true) add('buzz', 1); else if (v === false) add('brave', 1); }
      else if (g.type === 'music') add('music', res.award ? res.award[p.id] || 0 : r.ok ? 1 : 0);
      else if (g.type === 'mc' && res.award) add('film', res.award[p.id] || 0);
      else if (g.type === 'mc' || g.type === 'tf') add('know', r.ok ? 1 : 0);
      else if (g.type === 'quick') add('know', (res.award || {})[p.id] || 0);
      else if (g.type === 'bluff') add('fooled', (res.fooled || {})[p.id] || 0);
      else if (g.type === 'estimate') add('est', r.ok ? 1 : 0);
      else if (g.type === 'react') { if (v >= 0) best('react', v, true); }
      else if (g.type === 'trend') best('trend', r.hit);
      else if (g.type === 'stop10' && typeof v === 'number') best('stop', Math.abs(v - 10000), true);
      else if (g.type === 'tap') best('tap', S.taps[p.id]);
    }
  }
  statOk(a, st) { const v = st && a.val(st); return v !== undefined && (a.low ? true : v >= (a.min || 1)); }
  // Wer bekommt was? Immer die Person mit dem besten Wert (bei Gleichstand bis zu drei zusammen).
  // Zuerst Auszeichnungen für Leute, die noch keine haben, damit möglichst viele auf den Fernseher kommen.
  awards() {
    const stats = this.S.stats || {}, J = this.joined(), all = [];
    for (const a of AWARDS) {
      if (a.teamsOnly && this.solo) continue;
      const list = J.filter(p => this.statOk(a, stats[p.id])); if (!list.length) continue;
      const vals = list.map(p => a.val(stats[p.id])), top = a.low ? Math.min(...vals) : Math.max(...vals), who = list.filter((p, k) => vals[k] === top);
      if (who.length <= 3) all.push({ key: a.key, title: a.title, icon: a.icon, who: who.map(p => p.id), text: a.text(top) });
    }
    const have = new Set(), picked = [], take = a => { picked.push(a); a.who.forEach(id => have.add(id)); };
    for (const a of all) if (picked.length < MAX_AWARDS && a.who.some(id => !have.has(id))) take(a);
    for (const a of all) if (picked.length < MAX_AWARDS && !picked.includes(a)) take(a);
    return all.filter(a => picked.includes(a));
  }
  // Finale Siegerehrung: eine Seite pro Person, vom letzten Platz bis zu den Siegern, mit allem, was sie heute geschafft hat
  ceremony() {
    const S = this.S, C = this.champ(), sc = p => S.pscores[p.id] || 0, st = p => (S.stats || {})[p.id] || {}, won = p => st(p).won || 0;
    // Wer nicht mehr verbunden ist und nichts geholt hat, war vermutlich ein Test-Handy
    const J = this.joined().filter(p => p.online || sc(p) || Object.keys(st(p)).length || (C && C.id === p.id));
    const lead = this.solo ? null : C ? C.team : S.scores[0] === S.scores[1] ? null : S.scores[0] > S.scores[1] ? 0 : 1;
    const first = p => (C && C.id === p.id ? 1 : 0), inLead = p => (lead !== null && p.team === lead ? 1 : 0);
    const list = J.sort((a, b) => first(b) - first(a) || (this.solo ? sc(b) - sc(a) : inLead(b) - inLead(a) || won(b) - won(a)) || a.name.localeCompare(b.name, 'de'));
    const titles = this.awards();
    return list.map(p => {
      const place = !this.solo ? null : first(p) ? 1 : 1 + list.filter(x => x !== p && (first(x) || sc(x) > sc(p))).length;
      const mine = titles.filter(a => a.who.includes(p.id)), items = mine.map(a => ({ icon: a.icon, title: a.title, text: a.text }));
      if (first(p)) items.unshift({ icon: 'tree', title: 'Finalsieg', text: `Baum ${C.n} als Erstes gefunden` });
      for (const a of AWARDS) if (!mine.some(m => m.key === a.key) && this.statOk(a, st(p))) items.push({ icon: a.icon, title: '', text: a.text(a.val(st(p))) });
      if (!items.length) items.push({ icon: 'star', title: '', text: won(p) ? 'in einer Runde gepunktet' : 'bis zum Finale mitgespielt' });
      return { id: p.id, place, win: C ? (this.solo ? !!first(p) : inLead(p) === 1) : this.solo ? place === 1 && sc(p) > 0 : inLead(p) === 1, items: items.slice(0, 6).map(x => ({ ...x, text: cap(x.text) })) };
    }).reverse();
  }
  // Für das eigene Handy im Finale: was habe ich heute geschafft?
  myStats(pid) { const st = (this.S.stats || {})[pid]; return AWARDS.filter(a => a.key !== 'brave' && this.statOk(a, st)).map(a => a.text(a.val(st))); }

  answer(pid, v) {
    if (this.S.phase !== 'play' || !ANSWER_TYPES.includes(this.game.type)) return { error: 'Gerade keine Antwort möglich' };
    if (this.S.ans[pid] !== undefined) return { error: 'Schon geantwortet' };
    if (staged(this.game, this.item) && !this.S.mstage) return { error: this.game.type === 'mc' ? 'Erst ansehen, dann tippen: gleich läuft der Ausschnitt' : 'Erst hören, dann tippen: gleich läuft das Lied' };
    this.S.ans[pid] = v; (this.S.ansAt || (this.S.ansAt = {}))[pid] = this.now();
  }

  reveal() {
    if (this.S.phase !== 'play') return { error: 'Nichts aufzulösen' };
    const S = this.S;
    if (S.pauseAt) { S.paused += this.now() - S.pauseAt; S.pauseAt = null; }
    S.buzz = null; S.endAt = 0;
    S.res = this.evaluate();
    // Baum-Finale: keine Punkte, der Fund entscheidet die Show
    if (this.game.finale) { const H = S.hunt || {}; S.champ = H.winner ? { id: H.winner, n: H.target, ms: S.ans[H.winner] || 0 } : null; S.phase = 'reveal'; return; }
    this.tally(S.res, 1);
    this.markSeen();
    // Plätzchen setzen: nur was auf der richtigen Antwort lag, bleibt in der Dose
    if (S.res.bet && S.bet) for (const [k, r] of Object.entries(S.res.bet)) S.bet.jar[k] = r.kept;
    S.itemWins[0] += S.res.inc[0]; S.itemWins[1] += S.res.inc[1];
    this.countWins(S.res, 1);
    this.applyRound(S.res, 1);
    S.phase = 'reveal';
  }

  award(t) {
    const S = this.S;
    if (S.phase !== 'result' && S.phase !== 'intro') return { error: 'Gerade keine Wertung' };
    if (this.roundScoring) {
      // Punkte gab es schon pro Runde. Fürs Protokoll (Sterne, Ablauf): wer hat in diesem Spiel die meisten Runden geholt?
      if (this.solo) { const best = Math.max(0, ...Object.values(S.pwins)); const ids = best ? Object.keys(S.pwins).filter(id => S.pwins[id] === best && this.player(id)) : []; S.gameWinners[S.g] = ids.length ? ids : null; }
      else { const [a, b] = S.itemWins; S.gameWinners[S.g] = a === b ? null : a > b ? 0 : 1; }
    } else if (this.solo) {
      // Einzelspieler: Punkte an einen oder mehrere Spieler (bei Gleichstand)
      const ids = (Array.isArray(t) ? t : t ? [t] : []).filter(id => this.player(id));
      ids.forEach(id => { S.pscores[id] = (S.pscores[id] || 0) + S.g + 1; });
      S.gameWinners[S.g] = ids.length ? ids : null;
    } else {
      t = t === 0 || t === 1 ? t : null;
      if (t !== null) S.scores[t] += S.g + 1;
      S.gameWinners[S.g] = t;
    }
    if (S.g < this.games.length - 1) { S.g++; S.i = 0; S.itemWins = [0, 0]; S.pwins = {}; S.phase = this.blockAt(S.g) ? 'break' : 'intro'; this.resetItem(); }
    else S.phase = 'final';
  }

  // Wer war's?: eine Antwort zufällig auswählen (bevorzugt von jemandem, der noch nicht dran war) und zum Raten zeigen
  whoShow() {
    const S = this.S, Wh = S.who;
    if (S.phase !== 'play' || this.game.type !== 'who' || !Wh || Wh.stage !== 'write') return { error: 'Gerade nichts zu zeigen' };
    const ids = Object.keys(Wh.texts).filter(id => this.player(id)); if (!ids.length) return { error: 'Noch hat niemand geschrieben' };
    const used = S.whoUsed || (S.whoUsed = []), fresh = ids.filter(id => !used.includes(id)), pool = fresh.length ? fresh : ids;
    Wh.author = pool[crypto.randomInt(pool.length)]; used.push(Wh.author);
    Wh.stage = 'guess'; S.endAt = 0; S.ans = {}; S.playStart = this.now();
  }

  // Weihnachtsflunkern: Wahrheit und erfundene Antworten gemischt zeigen. Gleiche Flunkereien werden zusammengelegt.
  bluffShow() {
    const S = this.S, Bl = S.bluff, it = this.item;
    if (S.phase !== 'play' || this.game.type !== 'bluff' || !Bl || Bl.stage !== 'write') return { error: 'Gerade nichts zu zeigen' };
    const ids = Object.keys(Bl.fakes).filter(id => this.player(id)); if (!ids.length) return { error: 'Noch hat niemand geflunkert' };
    const opts = [{ t: cap(str(it.a, 60)), truth: true, by: [] }];
    ids.forEach(id => { const t = Bl.fakes[id], same = opts.find(o => !o.truth && norm(o.t) === norm(t)); if (same) same.by.push(id); else opts.push({ t: cap(t), by: [id] }); });
    // Viele Leute: höchstens BLUFF_MAX Antworten. Wessen Flunkerei schon mal gezeigt wurde, kommt seltener dran.
    // Teammodus: die Plätze werden nach Teamgröße geteilt (gleich große Teams: gleich viele Flunkereien),
    // damit kein Team mehr Chancen zum Reinlegen bekommt, nur weil beim Weglassen zufällig das andere traf.
    let list = opts;
    if (opts.length > BLUFF_MAX) { const used = S.bluffShown || (S.bluffShown = []), fakes = shuffle(opts.slice(1)), slots = BLUFF_MAX - 1;
      const fresh = o => o.by.some(id => !used.includes(id)); fakes.sort((a, b) => fresh(b) - fresh(a));
      let pick;
      if (this.solo) pick = fakes.slice(0, slots);
      else {
        const size = [0, 1].map(t => this.joined().filter(p => p.team === t).length), all = size[0] + size[1] || 1;
        const q0 = Math.round(slots * size[0] / all), quota = [q0, slots - q0], took = [0, 0];
        const teams = o => [...new Set(o.by.map(id => (this.player(id) || {}).team).filter(t => t === 0 || t === 1))];
        pick = fakes.filter(o => { const ts = teams(o); if (!ts.length || ts.some(t => took[t] >= quota[t])) return false; ts.forEach(t => took[t]++); return true; });
      }
      list = [opts[0], ...pick]; Bl.hidden = fakes.filter(o => !pick.includes(o)).reduce((a, o) => a.concat(o.by), []); }
    list.forEach(o => o.by.forEach(id => { const used = S.bluffShown || (S.bluffShown = []); if (!used.includes(id)) used.push(id); }));
    Bl.opts = shuffle(list); Bl.stage = 'vote'; S.endAt = 0; S.ans = {}; S.playStart = this.now();
  }

  evaluate() {
    const S = this.S, g = this.game, it = this.item, res = { players: {}, inc: [0, 0], answer: '' };
    const PLs = this.joined();
    const mark = (p, ok, text) => { res.players[p.id] = { ok, text }; if (ok) res.inc[p.team]++; };
    if (staged(g, it)) {
      // Wer zuerst richtig getippt hat, bekommt 3 Punkte, dann 2, dann 1. Wer später richtig liegt, geht leer aus.
      res.answer = it.o[it.a]; res.award = {}; res.rank = [];
      const at = S.ansAt || {}, right = PLs.filter(p => S.ans[p.id] === it.a).sort((a, b) => (at[a.id] || 0) - (at[b.id] || 0));
      right.slice(0, MUSIC_PTS.length).forEach((p, k) => { res.award[p.id] = MUSIC_PTS[k]; res.rank.push(p.id); });
      PLs.forEach(p => { const v = S.ans[p.id], n = res.award[p.id] || 0, k = res.rank.indexOf(p.id);
        res.players[p.id] = { ok: n > 0, text: v === undefined ? 'keine Antwort' : it.o[v], pick: v === undefined ? null : v, pts: n, place: k >= 0 ? k + 1 : 0, right: v === it.a };
        if (n) res.inc[p.team] += n; });
      return res;
    } else if (g.type === 'mc' || g.type === 'music') {
      res.answer = it.o[it.a];
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === it.a, v === undefined ? 'keine Antwort' : it.o[v]); res.players[p.id].pick = v === undefined ? null : v; });
    } else if (g.type === 'tf') {
      res.answer = it.a ? 'Wahr' : 'Gelogen';
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === it.a, v === undefined ? 'keine Antwort' : (v ? 'Wahr' : 'Gelogen')); res.players[p.id].pick = v === undefined ? null : v ? 1 : 0; });
    } else if (g.type === 'draw' || g.type === 'act') {
      const D = S.draw || {}, pa = this.player(D.painter), got = PLs.some(p => S.ans[p.id] === true), did = g.type === 'act' ? 'hat vorgemacht' : 'hat gemalt';
      res.answer = g.type === 'act' && it.how === 'mix' && it.b ? `Text: ${it.a} · Melodie: ${it.b}` : it.a; res.painter = D.painter || null;
      if (g.type === 'act' && D.emo) res.emo = D.emo;
      PLs.forEach(p => { if (D.painter && p.id !== D.painter && !this.canGuess(p)) { res.players[p.id] = { ok: false, text: 'hat zugeschaut', watch: true }; return; }
        if (p.id === D.painter) { if (this.solo) mark(p, got, got ? did + ', wurde erraten' : did + ', keiner kam drauf'); else res.players[p.id] = { ok: false, text: did }; return; }
        const v = S.ans[p.id]; mark(p, v === true, v === undefined ? 'nicht gebuzzert' : v ? 'richtig geraten' : 'falsch geraten'); });
      if (pa && !this.solo && !got) res.players[pa.id].text = did + ', keiner kam drauf';
    } else if (g.type === 'bet') {
      // Plätzchen auf der richtigen Antwort bleiben, alle anderen sind weg. Nach der letzten Frage gewinnt die vollste Dose.
      const B = S.bet || { jar: {}, alloc: {} }, last = S.i >= g.items.length - 1, keys = this.betKeys();
      res.answer = it.o[it.a]; res.bet = {}; res.last = last;
      keys.forEach(k => { const al = B.alloc[k] || [], before = B.jar[k] || 0; res.bet[k] = { before, alloc: al.slice(), kept: al[it.a] || 0 }; });
      const best = Math.max(0, ...keys.map(k => res.bet[k].kept)), top = k => last && best > 0 && res.bet[k].kept === best;
      const txt = k => { const r = res.bet[k]; return r ? `${r.kept} von ${r.before} Plätzchen gerettet` : 'nicht dabei'; };
      if (this.solo) PLs.forEach(p => mark(p, top(p.id), txt(p.id)));
      else { PLs.forEach(p => { res.players[p.id] = { ok: top(String(p.team)), text: txt(String(p.team)) }; }); [0, 1].forEach(t => { if (top(String(t))) res.inc[t]++; }); }
    } else if (g.type === 'bluff') {
      // Wahrheit erkannt: 2 Punkte. Jede Person, die auf die eigene Flunkerei hereinfällt: 1 Punkt (im Teammodus nur Leute aus dem anderen Team).
      const Bl = S.bluff || { opts: [] }, pts = {}, fooled = {};
      res.answer = cap(str(it.a, 60));
      res.opts = Bl.opts.map(o => ({ t: o.t, truth: !!o.truth, by: o.by.slice(), picked: [] }));
      PLs.forEach(p => { pts[p.id] = 0; fooled[p.id] = 0; const v = S.ans[p.id]; if (Number.isInteger(v) && res.opts[v]) res.opts[v].picked.push(p.id); });
      res.opts.forEach(o => o.picked.forEach(vid => { const victim = this.player(vid);
        if (o.truth) { pts[vid] = (pts[vid] || 0) + 2; return; }
        o.by.forEach(aid => { const au = this.player(aid); if (!au || !victim || (!this.solo && au.team === victim.team)) return; pts[aid] = (pts[aid] || 0) + 1; fooled[aid] = (fooled[aid] || 0) + 1; }); }));
      const txt = p => { const v = S.ans[p.id], o = res.opts[v], bits = [];
        bits.push(v === undefined ? 'nicht getippt' : o && o.truth ? 'Wahrheit erkannt' : 'reingefallen' + (o && o.by.length ? ' auf ' + o.by.map(id => (this.player(id) || {}).name || '?').join(' und ') : ''));
        if (fooled[p.id]) bits.push(`${fooled[p.id]} reingelegt`);
        return bits.join(' · ') + (pts[p.id] ? ` (+${pts[p.id]})` : ''); };
      res.pts = pts; res.fooled = fooled;
      if (this.solo) { const best = Math.max(0, ...PLs.map(p => pts[p.id] || 0)); PLs.forEach(p => mark(p, best > 0 && pts[p.id] === best, txt(p))); }
      else PLs.forEach(p => { res.players[p.id] = { ok: pts[p.id] > 0, text: txt(p) }; res.inc[p.team] += pts[p.id] || 0; });
    } else if (g.type === 'who') {
      const Wh = S.who || {}, au = this.player(Wh.author);
      res.answer = au ? `Das war ${au.name}` : 'Niemand hat etwas geschrieben';
      res.text = Wh.author ? Wh.texts[Wh.author] : ''; res.author = Wh.author || null;
      const right = PLs.filter(p => p.id !== Wh.author && S.ans[p.id] === Wh.author);
      PLs.forEach(p => { if (p.id === Wh.author) { mark(p, !right.length, right.length ? `wurde von ${right.length} erkannt` : 'hat alle reingelegt'); return; }
        const v = S.ans[p.id], q = v && this.player(v); mark(p, v === Wh.author, v === undefined ? 'keine Antwort' : 'getippt: ' + (q ? q.name : '?')); });
    } else if (BUZZ_TYPES.includes(g.type)) {
      res.answer = it.a;
      PLs.forEach(p => { const v = S.ans[p.id]; mark(p, v === true, v === undefined ? 'nicht gebuzzert' : (v ? 'richtig beantwortet' : 'falsch beantwortet')); });
    } else if (g.type === 'quick') {
      const qs = it.qs || [];
      res.answer = qs.map((x, k) => `${k + 1}. ${quickAnswer(x)}`).join(' · ');
      // Pro Spieler und Frage: richtig? Der Spielleiter kann das bei offenen Antworten umstellen (S.qfix)
      res.quick = {};
      const sc = PLs.map(p => { const a = S.ans[p.id]; if (!a) return null; let n = 0, ms = 0; const row = res.quick[p.id] = {};
        qs.forEach((x, k) => { const v = a[k]; if (!v) return;
          const fix = (S.qfix || {})[p.id + ':' + k], ok = fix !== undefined ? fix : quickRight(x, v[0]);
          row[k] = { v: x.o ? x.o[v[0]] : v[0], ok, draw: !!x.draw };
          if (ok) { n++; ms += v[1]; } }); return { n, ms }; });
      // Jede Frage zählt: solo 1 Punkt pro richtiger Antwort; im Teammodus pro Frage 1 Punkt für das Team mit dem größeren Anteil richtiger Antworten
      res.award = {};
      PLs.forEach((p, k) => { const x = sc[k]; mark(p, !!x && x.n > 0, x ? `${x.n} von ${qs.length} richtig` : 'keine Antwort'); if (x && x.n) res.award[p.id] = x.n; });
      if (!this.solo) {
        const size = [0, 1].map(t => PLs.filter(p => p.team === t).length), qinc = [0, 0];
        qs.forEach((_, k) => { const share = [0, 1].map(t => size[t] ? PLs.filter(p => p.team === t && ((res.quick[p.id] || {})[k] || {}).ok).length / size[t] : 0), best = Math.max(...share);
          if (best > 0) share.forEach((x, t) => { if (x === best) qinc[t]++; }); });
        res.inc = qinc;
      }
    } else if (g.type === 'hunt') {
      const H = S.hunt || {}, tm = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
      res.answer = g.finale ? `Baum ${H.target}` : `Baum ${H.target} · Code ${H.target ? this.huntCode(H.target) : '–'}`;
      PLs.forEach(p => mark(p, H.winner === p.id, H.winner === p.id ? `gefunden nach ${tm(S.ans[p.id] || 0)}` : '–'));
    } else if (g.type === 'search') {
      // Wer den Baum mit der Zahl am schnellsten findet, gewinnt die Runde
      const Se = S.search || {}, F = this.searchFound(), best = F.length ? F[0].ms : null, sec = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
      const flips = p => Object.keys((Se.open || {})[p.id] || {}).length, bt = n => n === 1 ? '1 Baum' : n + ' Bäume';
      PLs.forEach(p => { const v = S.ans[p.id];
        mark(p, best !== null && v === best, v === undefined ? (flips(p) ? `nicht gefunden · ${bt(flips(p))} gedreht` : 'nicht gesucht') : `${sec(v)} · ${bt(flips(p))} gedreht`); });
      const W = F.filter(x => x.ms === best).map(x => this.player(x.id)).filter(Boolean);
      res.answer = W.length ? `${W.map(p => p.name).join(', ')} · ${sec(best)}` : 'niemand';
      res.target = Se.target || null;
    } else if (g.type === 'trend') {
      // Statistik raten: wer mit der gezeichneten Linie im Schnitt am nächsten an der echten liegt, gewinnt die Runde
      const sc = {}; PLs.forEach(p => { const v = S.ans[p.id]; if (Array.isArray(v)) sc[p.id] = trendScore(it, v); });
      const vals = Object.values(sc).map(x => x.miss), best = vals.length ? Math.min(...vals) : null, dec = Number(it.dec) || 0;
      const f = x => fmt(Math.round(x * Math.pow(10, dec + 1)) / Math.pow(10, dec + 1));
      PLs.forEach(p => { const x = sc[p.id];
        mark(p, !!x && x.miss === best, x ? `Ø ${f(x.miss)} daneben · ${x.hit} % Treffer` : 'nicht gezeichnet');
        if (x) Object.assign(res.players[p.id], { line: S.ans[p.id], miss: x.miss, hit: x.hit }); });
      const W = best === null ? [] : PLs.filter(p => sc[p.id] && sc[p.id].miss === best);
      res.answer = W.length ? `${W.map(p => p.name).join(', ')} · Ø ${f(best)} ${it.unit || ''} daneben`.replace(/\s+$/, '').replace('  ', ' ') : 'Niemand hat gezeichnet';
    } else if (g.type === 'react') {
      const ok = PLs.map(p => S.ans[p.id]).filter(v => typeof v === 'number' && v >= 0), best = ok.length ? Math.min(...ok) : null;
      PLs.forEach(p => { const v = S.ans[p.id];
        mark(p, best !== null && v === best, v === undefined ? 'nicht gedrückt' : v < 0 ? 'zu früh' : `${v} ms`); });
      // Der Fernseher zeigt „Gewonnen hat: …“, also den Namen statt einer allgemeinen Regel
      const W = best === null ? [] : PLs.filter(p => S.ans[p.id] === best);
      res.answer = W.length ? `${W.map(p => p.name).join(', ')} · ${best} ms` : 'niemand';
    } else if (g.type === 'live' && this.solo) {
      // Einzelspieler: der Spielleiter tippt an, wer die Live-Aufgabe gewonnen hat
      const win = Array.isArray(S.live) ? S.live : [];
      res.answer = win.length ? 'Gewonnen: ' + PLs.filter(p => win.includes(p.id)).map(p => p.name).join(', ') : 'Niemand gewinnt';
      PLs.forEach(p => mark(p, win.includes(p.id), win.includes(p.id) ? 'gewonnen' : '–'));
      res.live = true;
    } else if (g.type === 'live') {
      const v = S.live.map(num);
      res.answer = 'Gemessen: ' + [0, 1].map(t => `${this.teamName(t)} ${S.live[t] || '–'} ${it.unit}`).join(' · ');
      if (!isNaN(v[0]) && !isNaN(v[1])) { if (v[0] >= v[1]) res.inc[0]++; if (v[1] >= v[0]) res.inc[1]++; }
      else if (!isNaN(v[0])) res.inc[0]++; else if (!isNaN(v[1])) res.inc[1]++;
      res.live = true;
    } else {
      const push = PUSH_TYPES.includes(g.type);
      const raw = p => push ? (S.taps[p.id] || 0) : S.ans[p.id];
      const score = p => {
        const v = raw(p); if (v === undefined) return null;
        if (g.type === 'estimate') return -Math.abs(v - it.a);
        if (g.type === 'stop10') return -Math.abs(v - 10000);
        if (push) return v > 0 ? v : null;
        return v.filter((x, k) => x === k).length;
      };
      const sc = PLs.map(score), valid = sc.filter(x => x !== null), best = valid.length ? Math.max(...valid) : null;
      // Schlitten und Schneekugel: wer vorne liegt, mit Anzahl
      const pushWinner = () => { const W = best === null ? [] : PLs.filter((p, k) => sc[k] === best);
        return W.length ? `${W.map(p => p.name).join(', ')} · ${best}× ${g.type === 'shake' ? 'geschüttelt' : 'getippt'}` : 'niemand'; };
      PLs.forEach((p, k) => {
        const v = raw(p); let text;
        if (v === undefined) text = 'keine Antwort';
        else if (g.type === 'estimate') text = `${fmt(v)} ${it.unit || ''} · ${fmt(Math.abs(v - it.a))} daneben`.replace('  ', ' ');
        else if (g.type === 'stop10') text = `${(v / 1000).toFixed(2).replace('.', ',')} s`;
        else if (push) text = g.type === 'shake' ? `${v}× geschüttelt` : `${v}× getippt`;
        else text = `${sc[k]} von ${it.list.length} richtig platziert`;
        mark(p, best !== null && sc[k] === best, text);
        if (g.type === 'estimate' && typeof v === 'number') res.players[p.id].val = v;
      });
      res.answer = g.type === 'estimate' ? `${fmt(it.a)} ${it.unit || ''}`.trim() : g.type === 'stop10' ? '10,00 Sekunden'
        : push ? pushWinner() : it.list.map((s, k) => `${it.years[k]}\u00a0${s}`).join('\u00a0· ');
    }
    // Teammodus: bei Spielen, in denen viele gleichzeitig richtig liegen, gewinnt das Team mit dem größeren Anteil die Runde
    if (!this.solo && SHARE_TYPES.includes(g.type)) {
      const size = [0, 1].map(t => PLs.filter(p => p.team === t).length), raw = res.inc.slice();
      const share = [0, 1].map(t => size[t] ? raw[t] / size[t] : 0), best = Math.max(...share);
      res.team = { raw, size, share: share.map(x => Math.round(x * 100) / 100), pts: g.type === 'bluff' };
      res.inc = share.map(x => best > 0 && x === best ? 1 : 0);
    }
    return res;
  }

  // ---------- Sichten je Rolle ----------
  // Lösungen bleiben auf dem Server, bis aufgelöst wird. Fernseher und Handys sehen nur, was sie anzeigen.
  // Angaben aus der Bibliothek ergänzen (Regeln für Einzelspieler, Symbol statt Bild), auch für Abläufe, die vor dieser Fassung gespeichert wurden
  look(g) {
    const lib = this.library.find(x => g.id === x.id) || this.library.find(x => String(g.id || '').startsWith(x.id + '-')) || {};
    const same = lib.rules === g.rules;
    const rulesSolo = g.rulesSolo || (same ? lib.rulesSolo : '') || '';
    // Früher teilten sich alle Live-Spiele das Turm-Bild; jetzt haben sie eigene Symbole und Bilder
    const oldImg = lib.icon && g.img === '/assets/games/live.webp';
    // Gespeicherte Abläufe sind Kopien: Spiele ohne eigenes Bild bekommen das Bild aus der Bibliothek
    // „Welcher Film ist das?“ und „Emoji-Filme“ hatten kurz das Filmbild als Platzhalter, jetzt eigene Karten
    const stale = g.img === '/assets/games/filme.webp' && ['filmszenen', 'emoji-filme'].includes(lib.id);
    const img = (oldImg || stale ? null : g.img) || lib.img || null;
    return { ask: g.ask || lib.ask || null, ...(g.cipher || lib.cipher ? { cipher: true } : {}), shownRules: this.solo && rulesSolo ? rulesSolo : g.rules, icon: g.icon || (oldImg ? lib.icon : null), img };
  }

  publicGame(g, k, role) {
    const cur = k === this.S.g;
    const out = { type: g.type, title: g.title, cat: g.cat, rules: g.rules, n: g.items.length, block: g.block || null, ...(g.wait ? { wait: g.wait } : {}), ...(g.finale ? { finale: true } : {}), ...this.look(g) };
    if (cur) out.items = g.items.map(it => {
      // why: Erklärung zur Kurve, verrät den Verlauf. a, b, acc: Lösungen (b ist beim Lieder-Mix die Melodie, acc die erlaubten Schreibweisen beim Flunkern)
      const c = { ...it }; delete c.a; delete c.b; delete c.acc; delete c.years; delete c.why; delete c.thema;
      // Statistik raten: nur der bekannte Anfang der Kurve, dazu der Wertebereich der Achse
      if (g.type === 'trend' && Array.isArray(it.y)) { Object.assign(c, trendRange(it)); c.y = it.y.slice(0, it.show); }
      if (c.qs) c.qs = c.qs.map(({ a, acc, ...x }) => x);
      // start/end sind bei YouTube die Ausschnittzeiten (geheim), beim Zeitstrahl aber die Startreihenfolge (brauchen die Handys)
      // Hinweise laufen auf dem Fernseher: die Handys bekommen sie nicht, sonst stünden die leichten schon in den Daten
      if (role === 'player' && it.hints) { delete c.hints; c.q = 'Die Hinweise kommen nach und nach auf dem Fernseher.'; }
      if (role === 'player') { delete c.img; delete c.melody; if (g.type !== 'sort') { delete c.start; delete c.end; } delete c.yt; }
      return c;
    });
    return out;
  }

  cerView() {
    if (this.S.phase !== 'final' || !Number.isInteger(this.S.cer)) return null;
    const list = this.ceremony(), k = Math.min(this.S.cer, list.length - 1); if (k < 0) return null;
    return { k, n: list.length, cur: list[k], next: list[k + 1] ? list[k + 1].id : null };
  }
  view(role, pid) {
    const S = this.S;
    const players = S.players.map(({ id, name, team, joined, online }) => ({ id, name, team, joined, online: !!online }));
    const v = {
      role, serverNow: this.now(), rev: S.rev, mode: S.mode, scoring: this.roundScoring ? 'round' : 'game', pscores: S.pscores, pwins: S.pwins,
      // Der Stern wandert: Wer die Show gewinnt, übernimmt sie, die nächste Runde heißt nach ihr oder ihm
      show: { title: S.title || (this.mode && this.mode.title) || this.show.title, baseTitle: (this.mode && this.mode.title) || this.show.title, contentPack: this.show.contentPack, total: this.games.length, qset: S.qset || null },
      theme: S.theme, themes: this.themes,
      phase: S.phase, g: S.g, i: S.i, scores: S.scores, players, buzz: S.buzz, locked: S.locked,
      itemWins: S.itemWins, playStart: S.playStart, pauseAt: S.pauseAt, paused: S.paused,
      taps: S.taps, res: S.res, gameWinners: S.gameWinners, musicUntil: S.musicUntil, fireAt: S.fireAt,
      answered: Object.keys(S.ans).filter(k => S.ans[k] !== undefined),
      hintN: S.hintN || 0,
      endAt: S.endAt || 0, undoRev: S.undoRev || 0,
      toast: S.phase === 'result' && S.toastG === S.g,
      awards: S.phase === 'final' && S.awardsOn ? this.awards() : null,
      consts: { REVEAL_MS, TIP_MS, TAP_MS, QUICK_SECS, TAP_RATE: MAX_TAPS_PER_SEC },
      // Lieder: welcher Ausschnitt schon lief (0 = noch keiner) und wie lang die Ausschnitte sind
      mstage: S.mstage || 0, stages: stagesOf(this.game, this.item),
      search: S.search ? { target: S.search.target, n: S.search.n, gap: this.searchGap(), found: this.searchFound() } : null,
      hunt: S.hunt ? { target: S.hunt.target, delays: S.hunt.delays, winner: S.hunt.winner || null, claims: (S.hunt.claims || []).map(x => x.id) } : null,
      // Baum-Finale: Einstellungen und wer nach jetzigem Stand wie viele Sekunden nach den Führenden startet
      finale: { ...this.finaleCfg, at: this.finaleAt, delays: this.finaleAt >= 0 && S.phase !== 'final' ? S.hunt && this.game.finale ? S.hunt.delays : this.huntDelays(this.games[this.finaleAt].items[0]) : null },
      champ: S.phase === 'final' || S.phase === 'reveal' ? this.champ() : null,
      ceremony: this.cerView(),
      draw: S.draw ? { painter: S.draw.painter, st: S.draw.st, secs: this.drawSecs(), emo: S.draw.emo || '' } : null,
      who: S.who ? { stage: S.who.stage, wrote: Object.keys(S.who.texts), text: S.who.author ? S.who.texts[S.who.author] : '' } : null,
      bluff: S.bluff ? { stage: S.bluff.stage, wrote: Object.keys(S.bluff.fakes), opts: S.bluff.opts.map(o => ({ t: o.t })) } : null,
      stars: this.stars(), krampusOff: !!S.noKrampus,
      // Die 5 Leichten: welche Frage läuft (der Spielleiter schaltet weiter) und wer sie schon beantwortet hat
      qk: S.qk || 0, qAt: (S.qStarts || [])[S.qk || 0] || S.playStart,
      qAnswered: this.game && this.game.type === 'quick' ? Object.keys(S.ans).filter(k => S.ans[k] && S.ans[k][S.qk || 0]) : []
    };
    // Plätzchen setzen: wie voll die Dosen sind und wer fertig ist, sieht jeder. Wie verteilt wurde, erst bei der Auflösung.
    const B = S.bet && S.bet.g === S.g && this.game.type === 'bet' ? S.bet : null;
    if (B) v.bet = { jar: B.jar, locked: B.locked, placed: Object.fromEntries(this.betKeys().map(k => [k, this.betPlaced(k)])) };
    // Krampus-Joker für das aktuelle Spiel, und ob gerade jemand ihn schicken darf
    const K = this.krampusNow();
    v.krampus = K ? { kind: K.kind, label: KRAMPUS[K.kind], by: K.by, side: K.side, target: K.target } : null;
    const free = this.krampusFree();
    v.krampusFree = free ? { kinds: free, leaders: this.leaders() } : null;
    // Pause vor einem Block mit Baum-Jagd: schon mal zeigen, wer wie lange warten müsste
    if (S.phase === 'break') { for (let k = S.g; k < this.games.length && (k === S.g || !this.blockAt(k)); k++) if (this.games[k].type === 'hunt' && !this.games[k].finale) { v.huntPreview = this.huntDelays(this.games[k].items[0] || {}); break; } }
    if (role === 'gm') {
      v.games = this.games.map(g => ({ ...g, n: g.items.length, ...this.look(g), ...(g.type === 'trend' ? { items: g.items.map(it => ({ ...it, ...trendRange(it) })) } : {}) }));
      v.library = this.library.map(g => ({ id: g.id, type: g.type, title: g.title, cat: g.cat, rules: g.rules, n: Math.min(g.rounds || g.items.length, g.items.length), ...this.look(g) }));
      v.melodies = Object.keys(MELODIES);
      // Showlänge: Auswahl und Schätzung für den aktuellen Ablauf
      v.lengths = this.lengths(); v.length = S.length || null; v.qsets = this.qsets;
      // Eigene Fragen-Sets: Liste und welches gerade geladen ist (dirty: Ablauf seitdem geändert)
      v.mysets = this.sets.list().map(x => ({ id: x.id, name: x.name, n: x.games.length, rounds: x.games.reduce((a, g) => a + (g.items || []).length, 0), at: x.at || 0 })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
      const mine = S.myset && this.mySet(S.myset);
      v.myset = mine ? { id: mine.id, name: mine.name, dirty: JSON.stringify(mine.games) !== JSON.stringify(this.noFinale(this.games)) } : null; v.qmodes = this.modes.map(m => ({ key: m.key, label: m.label || m.key, hint: m.hint || '', theme: m.theme || null })); v.estimate = S.phase === 'final' ? 0 : estimateMin(S.phase === 'lobby' ? this.withFinale(this.games) : this.games.slice(S.g), this.joined().length);
      v.ans = S.ans;
      const u = this.undos[this.undos.length - 1]; v.undo = u ? { n: this.undos.length, label: UNDO[u.type] } : null;
      v.canCount = this.canCount(); v.awardsN = S.phase === 'final' ? this.awards().length : 0;
      v.live = S.live;
      if (S.hunt && !this.game.finale) v.hunt.code = this.huntCode(S.hunt.target);
      if (S.draw) { v.draw.word = this.item.a; if (this.item.b) v.draw.word2 = this.item.b; }
      if (S.who) { v.who.author = S.who.author; v.who.texts = S.who.texts; }
      if (S.bluff) { v.bluff.fakes = S.bluff.fakes; v.bluff.opts = S.bluff.opts; v.bluff.hidden = S.bluff.hidden || []; }
      if (v.bet) v.bet.alloc = S.bet.alloc;
      // Druckliste für die Bäume, nur wenn eine Baum-Jagd im Ablauf ist
      if (this.games.some(g => g.type === 'hunt' && !g.finale)) v.huntList = Array.from({ length: this.huntTrees() }, (_, k) => [k + 1, this.huntCode(k + 1)]);
    } else {
      v.games = this.games.map((g, k) => this.publicGame(g, k, role));
      if (S.phase === 'reveal' || S.phase === 'result' || S.phase === 'final') v.games[S.g] = { ...v.games[S.g], items: this.games[S.g].items.map(it => { const c = { ...it }; if (role === 'player') delete c.img; if (this.games[S.g].type === 'trend') Object.assign(c, trendRange(it)); return c; }) };
      if (role === 'player') { v.me = pid; v.myAns = S.ans[pid]; if (S.phase === 'final') v.myStats = this.myStats(pid);
        if (S.hunt) v.hunt.lock = S.hunt.locks[pid] || 0;
        // Nur der Maler sieht den Begriff, nur der Autor weiß, dass es seine Antwort ist
        if (S.draw && S.draw.painter === pid && S.phase === 'play') { v.draw.word = this.item.a; if (this.item.b) v.draw.word2 = this.item.b; }
        // Tannenbaum suchen: nur die eigenen, schon gedrehten Bäume (für ein Handy, das neu lädt)
        if (S.search) v.search.mine = S.search.open[pid] || {};
        if (S.who) { v.who.mine = S.who.texts[pid] || ''; v.who.isAuthor = S.who.author === pid; }
        // Flunkern: die eigene Flunkerei kennt man, auf sie darf man nicht tippen
        if (S.bluff) { v.bluff.mine = S.bluff.fakes[pid] || ''; v.bluff.own = S.bluff.opts.map((o, k) => o.by.includes(pid) ? k : -1).filter(k => k >= 0); }
        const p = this.player(pid);
        if (p && v.bet) { const k = this.sideOf(p); v.bet.key = k; v.bet.mine = (S.bet.alloc[k] || []).slice(); }
        if (p && v.krampus) v.krampus.me = v.krampus.target.includes(this.sideOf(p));
        const offer = p ? this.krampusFree(pid) : null; if (offer) v.krampusOffer = offer; }
      if (S.who && (S.phase === 'reveal' || S.phase === 'result')) v.who.author = S.who.author;
    }
    return v;
  }
}

// ---------- Spieler-Aktionen ----------
const PL = {
  mc(pid, v) { const it = this.item; v = Number(v); if (!Number.isInteger(v) || v < 0 || v >= (it.o || []).length) return { error: 'Ungültige Antwort' }; return this.answer(pid, v); },
  tf(pid, v) { return this.game.type === 'tf' ? this.answer(pid, v === true || v === 1 || v === '1') : { error: 'Falsches Spiel' }; },
  // Statistik raten: die gezeichneten Werte für alle verdeckten Punkte, auf den Achsenbereich begrenzt
  trend(pid, v) { if (this.game.type !== 'trend') return { error: 'Falsches Spiel' }; const it = this.item, n = it.y.length - it.show, { lo, hi } = trendRange(it);
    if (!Array.isArray(v) || v.length !== n) return { error: 'Bitte die ganze Kurve zeichnen' };
    v = v.map(num); if (v.some(isNaN)) return { error: 'Ungültige Kurve' };
    return this.answer(pid, v.map(x => Math.round(Math.max(lo, Math.min(hi, x)) * 1000) / 1000)); },
  est(pid, v) { if (this.game.type !== 'estimate') return { error: 'Falsches Spiel' }; v = numDe(v); if (isNaN(v)) return { error: 'Bitte eine Zahl eingeben' }; return this.answer(pid, v); },
  stop(pid, v) {
    if (this.game.type !== 'stop10') return { error: 'Falsches Spiel' };
    // Das Handy misst selbst (mit Server-Uhrabgleich), damit WLAN-Verzögerung nicht zählt. Unplausible Werte nimmt der Server selbst.
    const server = this.elapsed(); v = num(v);
    if (isNaN(v) || v < 0 || Math.abs(v - server) > 1500) v = server;
    return this.answer(pid, Math.round(v));
  },
  sort(pid, order) {
    const it = this.item; if (this.game.type !== 'sort') return { error: 'Falsches Spiel' };
    const n = it.list.length;
    if (!Array.isArray(order) || order.length !== n || new Set(order).size !== n || order.some(x => !Number.isInteger(x) || x < 0 || x >= n)) return { error: 'Ungültige Reihenfolge' };
    return this.answer(pid, order.slice());
  },
  buzz(pid) {
    const S = this.S;
    if (S.phase !== 'play' || !BUZZ_TYPES.includes(this.game.type)) return { error: 'Gerade kein Buzzer' };
    if (S.buzz || S.locked.includes(pid)) return { error: 'Zu spät' };
    if (S.draw && S.draw.painter === pid) return { error: this.game.type === 'act' ? 'Du machst gerade vor' : 'Du malst gerade' };
    if (S.draw && !this.canGuess(this.player(pid))) return { error: 'Jetzt rät das andere Team' };
    S.buzz = pid; S.pauseAt = this.now();
    return { ok: true, buzzed: true };
  },
  tap(pid, count) {
    const S = this.S, type = this.game.type;
    if (S.phase !== 'play' || !PUSH_TYPES.includes(type)) return { error: 'Gerade kein Tippen' };
    const e = this.elapsed(); if (e < 0 || e > TAP_MS + TAP_GRACE_MS) return { error: 'Zeit um' };
    const cap = Math.ceil(Math.min(e, TAP_MS) / 1000 * (type === 'shake' ? MAX_SHAKES_PER_SEC : MAX_TAPS_PER_SEC)) + 2;
    const n = Math.min(Math.max(0, Math.floor(num(count) || 0)), cap);
    if (n > (S.taps[pid] || 0)) S.taps[pid] = n;
    return { ok: true, quiet: true };
  },
  // Die 5 Leichten: der Spielleiter schaltet von Frage zu Frage weiter. Antworten zählen nur für die Frage, die gerade läuft.
  // Die Zeit pro Frage läuft nicht ab, jede richtige Antwort zählt gleich viel.
  quick(pid, arg) {
    const S = this.S, it = this.item;
    if (S.phase !== 'play' || this.game.type !== 'quick') return { error: 'Gerade keine Schnellrunde' };
    const qs = it.qs || [], k = S.qk || 0, St = S.qStarts || [S.playStart], t = this.now();
    const want = Number(arg && arg.k);
    // kleine Gnadenfrist, falls die Antwort genau beim Weiterschalten ankommt (Zeichnungen etwas länger)
    const grace = qs[want] && qs[want].draw ? 2500 : 800;
    const kk = want === k || (want === k - 1 && t - St[k] < grace) ? want : -1;
    if (kk < 0 || kk >= qs.length) return { error: 'Diese Frage ist schon vorbei' };
    const x = qs[kk]; let v;
    if (x.draw) { v = cleanDrawing(arg && arg.v); if (!v) return { error: 'Zeichnung fehlt oder ist zu groß' }; }
    else if (x.o) { v = Number(arg && arg.v); if (!Number.isInteger(v) || v < 0 || v >= x.o.length) return { error: 'Ungültige Antwort' }; }
    else { v = str(arg && arg.v, 60); if (!v) return { error: 'Bitte eine Antwort eintippen' }; }
    const a = S.ans[pid] || (S.ans[pid] = {});
    if (a[kk]) return { error: 'Schon geantwortet' };
    a[kk] = [v, Math.max(0, t - (St[kk] || S.playStart))];
    return { ok: true, quiet: true };
  },
  // Plätzchen-Alarm: das Handy misst die Reaktionszeit selbst, der Server prüft grob nach
  react(pid, ms) {
    const S = this.S;
    if (S.phase !== 'play' || this.game.type !== 'react') return { error: 'Gerade kein Plätzchen-Alarm' };
    if (S.ans[pid] !== undefined) return { error: 'Schon gedrückt' };
    const server = this.now() - S.fireAt; let v = num(ms);
    if (server < -300) v = -1;
    else if (isNaN(v) || Math.abs(v - server) > 1500) v = server;
    S.ans[pid] = v < 0 ? -1 : Math.round(v);
  },
  // Tannenbaum suchen: einen Baum umdrehen. Der Server verrät die Zahl darunter. Zwischen zwei Bäumen muss kurz Pause sein.
  flip(pid, k) {
    const S = this.S, Se = S.search;
    if (S.phase !== 'play' || this.game.type !== 'search' || !Se) return { error: 'Gerade keine Tannenbaum-Suche' };
    k = Number(k); if (!Number.isInteger(k) || k < 0 || k >= Se.n) return { error: 'Diesen Baum gibt es nicht' };
    if (S.ans[pid] !== undefined) return { error: 'Du hast ihn schon gefunden' };
    const mine = Se.open[pid] || (Se.open[pid] = {}), lay = this.searchLayout(pid);
    if (mine[k] !== undefined) return { ok: true, n: mine[k], silent: true };
    // Etwas Spiel für WLAN-Schwankungen: das Handy wartet die volle Zeit, der Server verlangt 70 %
    const t = this.now(); if (t - (Se.last[pid] || 0) < this.searchGap() * 0.7) return { error: 'Kurz warten', n: null, slow: true };
    Se.last[pid] = t; mine[k] = lay[k];
    if (lay[k] !== Se.target) return { ok: true, n: lay[k], silent: true };
    S.ans[pid] = Math.max(0, Math.round(this.elapsed()));
    // Alle haben ihren Baum gefunden: gleich auflösen
    if (this.present().every(p => S.ans[p.id] !== undefined)) this.reveal();
    return { ok: true, n: lay[k], found: true };
  },
  // Baum-Jagd: Code vom gefundenen Baum eingeben. Der Erste mit dem richtigen Code gewinnt den Durchgang.
  hunt(pid, code) {
    const S = this.S, H = S.hunt;
    if (S.phase !== 'play' || this.game.type !== 'hunt' || !H) return { error: 'Gerade keine Baum-Jagd' };
    if (this.game.finale) return { error: 'Im Finale gibt es keine Codes' };
    const e = this.elapsed();
    if (e < this.huntDelay(pid) * 1000 - 500) return { error: 'Du bist noch nicht freigegeben' };
    if ((H.locks[pid] || 0) > this.now()) return { error: 'Kurz warten, dann nochmal versuchen' };
    code = String(code ?? '').replace(/\D/g, '');
    if (code !== this.huntCode(H.target)) { H.locks[pid] = this.now() + HUNT_LOCK_MS; return { error: `Falscher Code. Das ist nicht Baum ${H.target}.` }; }
    S.ans[pid] = Math.round(e); H.winner = pid;
    return this.reveal();
  },
  // Baum-Finale: „Gefunden!“ rufen. Der Spielleiter schaut sich den Baum an und bestätigt. Rufen mehrere, zählt die Reihenfolge.
  huntClaim(pid) {
    const S = this.S, H = S.hunt;
    if (S.phase !== 'play' || !this.game.finale || !H) return { error: 'Gerade kein Baum-Finale' };
    const e = this.elapsed();
    if (e < this.huntDelay(pid) * 1000 - 500) return { error: 'Du bist noch nicht dran' };
    if ((H.locks[pid] || 0) > this.now()) return { error: 'Kurz warten, dann nochmal versuchen' };
    if (H.claims.some(x => x.id === pid)) return { ok: true };
    H.claims.push({ id: pid, ms: Math.max(0, Math.round(e)) });
  },
  // Montagsmaler: der Maler schickt seine Striche, der Fernseher zeigt sie live
  strokes(pid, st) {
    const S = this.S, D = S.draw;
    if (S.phase !== 'play' || this.game.type !== 'draw' || !D) return { error: 'Gerade nichts zu malen' };
    if (D.painter !== pid) return { error: 'Du malst gerade nicht' };
    const c = Array.isArray(st) && !st.length ? [] : cleanDrawing(st); if (!c) return { error: 'Zeichnung ist zu groß' };
    D.st = c; return { ok: true, quiet: true };
  },
  // Wer war's?: erst schreibt jeder eine Antwort, dann raten alle, von wem die gezeigte stammt
  whoWrite(pid, text) {
    const S = this.S, Wh = S.who;
    if (S.phase !== 'play' || this.game.type !== 'who' || !Wh || Wh.stage !== 'write') return { error: 'Gerade nichts zu schreiben' };
    text = String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, 80); if (!text) return { error: 'Bitte etwas schreiben' };
    if (Wh.texts[pid]) return { error: 'Schon abgegeben' };
    Wh.texts[pid] = text;
    // Alle haben geschrieben: gleich weiter zum Raten
    const J = this.present(); if (J.length >= 2 && J.every(p => Wh.texts[p.id])) return this.whoShow();
  },
  whoPick(pid, target) {
    const S = this.S, Wh = S.who;
    if (S.phase !== 'play' || this.game.type !== 'who' || !Wh || Wh.stage !== 'guess') return { error: 'Gerade nichts zu raten' };
    if (pid === Wh.author) return { error: 'Das ist deine Antwort' };
    if (!this.player(target) || target === pid) return { error: 'Bitte jemand anderen wählen' };
    if (S.ans[pid] !== undefined) return { error: 'Schon geantwortet' };
    S.ans[pid] = target;
  },
  // Vormach-Runde mit Emojis: wer vormacht, schickt bis zu drei Emojis an den Fernseher (neu schicken ersetzt sie)
  emoji(pid, s) {
    const S = this.S, D = S.draw, it = this.item;
    if (S.phase !== 'play' || this.game.type !== 'act' || !D || it.how !== 'emoji') return { error: 'Gerade keine Emoji-Runde' };
    if (D.painter !== pid) return { error: 'Du bist gerade nicht dran' };
    const e = cleanEmoji(s); if (!e) return { error: 'Bitte 1 bis 3 Emojis, keine Buchstaben oder Zahlen' };
    D.emo = e;
  },
  // Plätzchen setzen: Plätzchen auf eine Antwort legen (d > 0) oder wegnehmen (d < 0), all legt den ganzen Rest drauf.
  // Eine Antwort muss immer leer bleiben, sonst wäre es kein Risiko.
  betAdd(pid, arg) {
    const S = this.S, B = S.bet, it = this.item, p = this.player(pid);
    if (S.phase !== 'play' || this.game.type !== 'bet' || !B) return { error: 'Gerade nichts zu setzen' };
    const k = this.sideOf(p), n = (it.o || []).length, o = Number(arg && arg.o);
    if (!Number.isInteger(o) || o < 0 || o >= n) return { error: 'Ungültige Antwort' };
    if (B.locked[k]) return { error: this.solo ? 'Du hast schon abgegeben' : 'Dein Team hat schon abgegeben' };
    const jar = B.jar[k] || 0, al = B.alloc[k] || (B.alloc[k] = Array(n).fill(0)), free = jar - al.reduce((a, b) => a + b, 0);
    const d = arg.all ? free : Math.trunc(num(arg.d)) || 0;
    if (d > 0 && !free) return { error: 'Alle Plätzchen sind verteilt' };
    if (d > 0 && !al[o] && al.every((x, j) => j === o || x > 0)) return { error: 'Eine Antwort muss leer bleiben' };
    if (d < 0 && !al[o]) return { error: 'Da liegt nichts' };
    al[o] = Math.max(0, Math.min(al[o] + free, al[o] + d));
  },
  betClear(pid) {
    const S = this.S, B = S.bet, k = this.sideOf(this.player(pid));
    if (S.phase !== 'play' || this.game.type !== 'bet' || !B) return { error: 'Gerade nichts zu setzen' };
    if (B.locked[k]) return { error: 'Schon abgegeben' };
    delete B.alloc[k];
  },
  // Fertig melden (oder wieder aufheben, solange nicht aufgelöst ist). Fertig geht nur, wenn alles verteilt ist.
  betLock(pid, on) {
    const S = this.S, B = S.bet, k = this.sideOf(this.player(pid));
    if (S.phase !== 'play' || this.game.type !== 'bet' || !B) return { error: 'Gerade nichts zu setzen' };
    if (on === false || on === 0 || on === '0') { delete B.locked[k]; return; }
    const free = (B.jar[k] || 0) - this.betPlaced(k);
    if (free > 0) return { error: `Noch ${free} Plätzchen verteilen` };
    B.locked[k] = true;
  },
  // Weihnachtsflunkern: erst erfindet jeder eine falsche Antwort, dann tippen alle, was die Wahrheit ist
  bluffWrite(pid, text) {
    const S = this.S, Bl = S.bluff, it = this.item;
    if (S.phase !== 'play' || this.game.type !== 'bluff' || !Bl || Bl.stage !== 'write') return { error: 'Gerade nichts zu schreiben' };
    text = str(text, 60).replace(/[.!]+$/, ''); if (!text) return { error: 'Bitte etwas schreiben' };
    if (Bl.fakes[pid]) return { error: 'Schon abgegeben' };
    if (matches(text, [it.a, ...(it.acc || [])])) return { error: 'Das ist zu nah an der Wahrheit! Denk dir etwas anderes aus.' };
    Bl.fakes[pid] = text;
    const J = this.present(); if (J.length >= 2 && J.every(p => Bl.fakes[p.id])) return this.bluffShow();
  },
  bluffPick(pid, k) {
    const S = this.S, Bl = S.bluff;
    if (S.phase !== 'play' || this.game.type !== 'bluff' || !Bl || Bl.stage !== 'vote') return { error: 'Gerade nichts zu tippen' };
    k = Number(k); const o = Bl.opts[k]; if (!Number.isInteger(k) || !o) return { error: 'Ungültige Antwort' };
    if (o.by.includes(pid)) return { error: 'Das ist deine eigene Flunkerei' };
    if (S.ans[pid] !== undefined) return { error: 'Schon geantwortet' };
    S.ans[pid] = k;
  },
  // Krampus-Joker: wer hinten liegt, schickt den Krampus zum führenden Team (einmal pro Block, nur vor dem Spiel)
  krampus(pid, kind) {
    const S = this.S, kinds = this.krampusFree(pid);
    if (!kinds) return { error: 'Der Krampus-Joker ist gerade nicht frei' };
    if (!kinds.includes(kind)) return { error: 'Das passt nicht zu diesem Spiel' };
    const side = this.sideOf(this.player(pid));
    // Der Krampus wirkt nur für eine Frage (die nächste), danach ist er weg
    S.krampus = { g: S.g, i: S.i, by: pid, side, target: this.leaders(), kind };
    (S.krampusUsed || (S.krampusUsed = {}))[this.blockIndex(S.g)] = side;
  },
  rename(pid, name) { const p = this.player(pid); name = String(name || '').trim().slice(0, 16); if (!name) return { error: 'Name fehlt' }; if (this.sameName(name, p)) return { error: 'Den Namen gibt es schon' }; p.name = name; }
};

// ---------- Spielleiter-Aktionen ----------
const GM = {
  start() { if (this.S.phase !== 'lobby') return { error: 'Läuft schon' }; this.freshen(); this.withAlways(this.games); this.S.games = this.withFinale(this.games); Object.assign(this.S, { phase: this.blockAt(0) ? 'break' : 'intro', g: 0, i: 0, itemWins: [0, 0] }); },
  // Pause mit Zwischenstand vor einem neuen Block beenden: weiter zur Spielkarte
  go() { if (this.S.phase !== 'break') return { error: 'Gerade keine Pause' }; this.S.phase = 'intro'; },
  // Montagsmaler: jemand anderes malt (Handy leer, Kind will nicht …). Zeit startet neu.
  drawSwap() {
    const S = this.S, type = this.game.type; if (S.phase !== 'play' || (type !== 'draw' && type !== 'act') || !S.draw) return { error: 'Gerade niemand am Malen oder Vormachen' };
    if (S.buzz) return { error: 'Erst die Antwort werten' };
    S.draw = { painter: this.pickPainter(S.draw.painter), st: [], ...(type === 'act' ? { emo: '' } : {}) }; S.playStart = this.now(); S.paused = 0; S.pauseAt = null; S.locked = []; S.ans = {};
  },
  // Wer bin ich?: der Spielleiter gibt den nächsten Hinweis frei, von selbst kommt keiner
  // n: wie viele beim Drücken zu sehen waren. Ein schneller Doppeltipp überspringt so keinen Hinweis.
  hintNext(_, n) {
    const S = this.S, hints = this.game.type === 'buzz' && this.item.hints;
    if (S.phase !== 'play' || !hints) return { error: 'Gerade keine Hinweise' };
    if (S.buzz) return { error: 'Erst die Antwort werten' };
    const shown = 1 + (S.hintN || 0);
    if (Number(n) > 0 && Number(n) < shown) return { ok: true };
    if (shown > hints.length) return { error: 'Alle Hinweise sind schon da' };
    S.hintN = shown;
  },
  whoShow() { return this.whoShow(); },
  // „Noch 10 Sekunden“: Countdown auf Fernseher und Handys. Danach geht es von selbst weiter (timeUp, ausgelöst vom Server).
  countdown() {
    if (this.S.endAt) { this.S.endAt = 0; return; }
    if (!this.canCount()) return { error: 'Hier gibt es keinen Countdown' };
    this.S.endAt = this.now() + COUNT_MS;
  },
  timeUp(_, at) {
    const S = this.S; if (!S.endAt || Number(at) !== S.endAt) return { error: 'Kein Countdown' };
    if (this.now() < S.endAt) return { error: 'Die Zeit läuft noch' };
    S.endAt = 0; if (S.phase !== 'play') return;
    if (this.game.type === 'quick') return GM.quickNext.call(this, null, S.qk || 0);
    // Hat noch niemand geschrieben, gibt es nichts zu zeigen: die Runde wartet weiter
    if (S.who && S.who.stage === 'write') { this.whoShow(); return; }
    if (S.bluff && S.bluff.stage === 'write') { this.bluffShow(); return; }
    return this.reveal();
  },
  // Letzte Aktion zurücknehmen. n: wie viele Schritte beim Drücken gemerkt waren, ein Doppeltipp geht so nicht zwei zurück.
  undo(_, n) {
    if (Number(n) > 0 && Number(n) !== this.undos.length) return { ok: true };
    const u = this.undos.pop(); if (!u) return { error: 'Es gibt nichts zurückzunehmen' };
    const keep = {}; for (const k of UNDO_KEEP) if (k in this.S) keep[k] = this.S[k];
    const S = this.S = { ...JSON.parse(u.S), ...keep, endAt: 0 };
    // Die Uhr der Runde läuft dort weiter, wo sie stand
    if (S.phase === 'play') { const d = this.now() - u.at; S.playStart += d; if (S.pauseAt) S.pauseAt += d; if (S.fireAt) S.fireAt += d; S.qStarts = (S.qStarts || []).map(x => x + d); }
    S.musicUntil = 0; S.undoRev = S.rev + 1;
  },
  // Finale: Auszeichnungen auf dem Fernseher zeigen oder wieder ausblenden
  awardsToggle() {
    if (this.S.phase !== 'final') return { error: 'Erst im Finale' };
    if (!this.S.awardsOn && !this.awards().length) return { error: 'Diesmal gibt es keine Auszeichnungen' };
    this.S.awardsOn = !this.S.awardsOn; this.S.cer = null;
  },
  bluffShow() { return this.bluffShow(); },
  // Krampus-Joker zurücknehmen (aus Versehen gedrückt). Der Block hat ihn dann wieder frei.
  krampusClear() {
    const S = this.S; if (!S.krampus || S.krampus.g !== S.g) return { error: 'Kein Krampus in diesem Spiel' };
    if (S.krampusUsed) delete S.krampusUsed[this.blockIndex(S.g)];
    S.krampus = null;
  },
  krampusToggle() { this.S.noKrampus = !this.S.noKrampus; },
  // Der Stern wandert: Die Show bekommt den Namen der Gewinner, auch für die nächste Runde
  titleTake() {
    const S = this.S; if (S.phase !== 'final') return { error: 'Erst nach dem Finale' };
    const base = (this.mode && this.mode.title) || this.show.title, J = this.joined(), sc = p => S.pscores[p.id] || 0;
    let who = []; const C = this.champ();
    if (C) who = [this.solo ? C.name : this.teamName(C.team)];
    else if (this.solo) { const top = Math.max(0, ...J.map(sc)); if (top) who = J.filter(p => sc(p) === top).map(p => p.name); }
    else if (S.scores[0] !== S.scores[1]) who = [this.teamName(S.scores[0] > S.scores[1] ? 0 : 1)];
    if (!who.length) return { error: 'Unentschieden, die Show bleibt, wie sie ist' };
    // „Mias große Weihnachtsshow“, bei Teams und mehreren Siegern „Die große Weihnachtsshow von …“
    const rest = base.replace(/^(die|der|das)\s+/i, '');
    const gen = n => /(s|ß|x|z|ce)$/i.test(n) ? n + '’' : n + 's';
    S.title = this.solo && who.length === 1 && rest !== base ? `${gen(who[0])} ${rest}` : `${base} von ${who.join(', ').replace(/, ([^,]*)$/, ' und $1')}`;
    S.title = S.title.slice(0, 80);
  },
  titleReset() { delete this.S.title; },
  // Die 5 Leichten: Frage schließen und die nächste zeigen. Nach der letzten Frage wird aufgelöst.
  // k: die Frage, die der Knopf gemeint hat. Ein schneller Doppeltipp überspringt so keine Frage.
  quickNext(_, k) {
    const S = this.S; if (S.phase !== 'play' || this.game.type !== 'quick') return { error: 'Gerade keine Schnellrunde' };
    if (k !== undefined && k !== null && k !== '' && Number(k) !== (S.qk || 0)) return { ok: true };
    const n = (this.item.qs || []).length;
    if ((S.qk || 0) >= n - 1) return this.reveal();
    S.endAt = 0; S.qk = (S.qk || 0) + 1; (S.qStarts || (S.qStarts = [S.playStart])).push(this.now());
  },
  // Showlänge wählen: baut den Ablauf neu (eigene Änderungen am Ablauf gehen dabei verloren)
  lineupLength(_, key) {
    if (this.S.phase !== 'lobby') return { error: 'Die Länge lässt sich nur vor dem Start ändern' };
    if (key !== 'alles' && !(this.show.lengths || []).some(x => x.key === String(key))) return { error: 'Unbekannte Länge' };
    this.S.games = this.lineup(key); this.S.length = this.lengthKey(key); this.S.myset = null;
  },
  // Fragen-Set wählen (null = gemischt wie bisher): baut den Ablauf für die gewählte Länge neu
  lineupSet(_, key) {
    if (this.S.phase !== 'lobby') return { error: 'Das Fragen-Set lässt sich nur vor dem Start ändern' };
    const m = this.modeOf(String(key)), k = m ? m.key : key === null || key === undefined || key === '' || key === 'mix' ? null : Number(key);
    if (k !== null && !m && !(Number.isInteger(k) && k >= 1 && k <= this.qsets)) return { error: 'Unbekanntes Fragen-Set' };
    // Ein Modus bringt sein Theme mit (Designmodus); wer ihn wieder verlässt, bekommt das Theme der Show zurück
    const was = this.mode;
    if (m && m.theme && this.themes[m.theme]) this.S.theme = m.theme;
    else if (!m && was && was.theme === this.S.theme && this.themes[this.show.theme]) this.S.theme = this.show.theme;
    // Der Name der letzten Gewinner („Mias große Weihnachtsshow“) gehört zum alten Modus
    if ((m && m.key) !== (was && was.key)) delete this.S.title;
    this.S.qset = k; this.S.myset = null; const len = this.S.length || this.show.defaultLength;
    this.S.games = this.lineup(len); this.S.length = this.lengthKey(len);
  },
  play() { if (this.S.phase !== 'intro') return { error: 'Erst die Spielkarte zeigen' }; this.S.i = 0; this.S.phase = 'play'; this.resetItem(); },
  // Abspielen auf dem Fernseher: YouTube-Ausschnitt (Song, Filmszene, Filmmusik) oder die Spieluhr-Melodie
  melody(_, stage) {
    const it = this.item, type = this.game.type;
    if (this.S.phase !== 'play' && this.S.phase !== 'reveal') return { error: 'Gerade nichts abzuspielen' };
    // Lieder: Ausschnitt 1, 2 oder 3 (3, 5 oder 10 Sekunden, bei Filmen 5, 10 oder 20, jedes Mal von vorn). Nach der Auflösung darf das ganze Stück laufen.
    if (staged(this.game, it) && this.S.phase === 'play') {
      const ST = stagesOf(this.game, it), k = Number.isInteger(Number(stage)) && stage !== null && stage !== undefined && stage !== '' ? Math.max(0, Math.min(ST.length - 1, Number(stage))) : Math.min(this.S.mstage || 0, ST.length - 1);
      const len = ST[k], key = `${this.S.g}-${this.S.i}-${k}-${this.S.rev}`;
      this.S.mstage = Math.max(this.S.mstage || 0, k + 1);
      this.S.musicUntil = this.now() + len * 1000 + 800;
      if (it.yt) { const start = Number(it.start) || 0; return { ok: true, media: { yt: it.yt, start, end: start + len, video: !!it.video, key } }; }
      return { ok: true, media: { audio: it.audio, secs: len, key } };
    }
    if (it.yt && (type === 'music' || type === 'mc')) {
      const start = Number(it.start) || 0, end = Number(it.end) > start ? Number(it.end) : start + 20;
      this.S.musicUntil = this.now() + (end - start) * 1000 + 1500;
      return { ok: true, media: { yt: it.yt, start, end, video: !!it.video, key: `${this.S.g}-${this.S.i}` } };
    }
    // Liedermix und eigene Aufnahmen: Audiodatei aus /assets, läuft direkt im Fernseher-Browser
    if (it.audio && type === 'music') {
      const secs = Number(it.secs) > 0 ? Number(it.secs) : 25;
      this.S.musicUntil = this.now() + secs * 1000 + 800;
      return { ok: true, media: { audio: it.audio, secs, key: `${this.S.g}-${this.S.i}` } };
    }
    if (type !== 'music' || !MELODIES[it.melody]) return { error: 'Keine Melodie' };
    this.S.musicUntil = this.now() + melodyMs(it.melody);
    return { ok: true, melody: it.melody };
  },
  judge(_, ok) {
    const S = this.S, pid = S.buzz; if (!pid) return { error: 'Niemand hat gebuzzert' };
    ok = ok === true || ok === 1 || ok === '1';
    S.ans[pid] = ok;
    if (ok) return this.reveal();
    S.locked.push(pid); S.buzz = null;
    if (S.pauseAt) { S.paused += this.now() - S.pauseAt; S.pauseAt = null; }
    if (this.present().every(p => S.locked.includes(p.id) || (S.draw && !this.canGuess(p)))) return this.reveal();
  },
  reveal() {
    if (this.S.who && this.S.who.stage === 'write') return { error: 'Erst eine Antwort zum Raten zeigen' };
    if (this.S.bluff && this.S.bluff.stage === 'write') return { error: 'Erst die Antworten zum Tippen zeigen' };
    return this.reveal();
  },
  // Die 5 Leichten: offene Antwort von Hand als richtig oder falsch werten, Ergebnis wird neu berechnet
  quickJudge(_, arg) {
    const S = this.S;
    if (S.phase !== 'reveal' || this.game.type !== 'quick' || !S.res) return { error: 'Gerade nichts zu werten' };
    const pid = arg && arg.pid, k = Number(arg && arg.k);
    if (!this.player(pid) || !(S.ans[pid] || {})[k]) return { error: 'Keine Antwort' };
    (S.qfix || (S.qfix = {}))[pid + ':' + k] = !!(arg.ok === true || arg.ok === '1' || arg.ok === 1);
    const old = S.res;
    this.applyRound(old, -1); this.tally(old, -1);
    S.itemWins[0] -= old.inc[0]; S.itemWins[1] -= old.inc[1];
    this.countWins(old, -1);
    S.res = this.evaluate(); this.tally(S.res, 1);
    S.itemWins[0] += S.res.inc[0]; S.itemWins[1] += S.res.inc[1];
    this.countWins(S.res, 1);
    this.applyRound(S.res, 1);
  },
  huntFound(_, pid) {
    const S = this.S; if (S.phase !== 'play' || this.game.type !== 'hunt' || !S.hunt) return { error: 'Gerade keine Baum-Jagd' };
    if (!this.player(pid)) return { error: 'Unbekannter Spieler' };
    const e = Math.round(this.elapsed()), claim = (S.hunt.claims || []).find(x => x.id === pid);
    if (this.game.finale && e < 0) return { error: 'Das Finale startet gerade erst' };
    S.ans[pid] = claim ? claim.ms : e; S.hunt.winner = pid;
    return this.reveal();
  },
  // Baum-Finale: falscher Baum, die Person sucht nach kurzer Pause weiter
  huntNo(_, pid) {
    const S = this.S, H = S.hunt; if (S.phase !== 'play' || !this.game.finale || !H) return { error: 'Gerade kein Baum-Finale' };
    if (!H.claims.some(x => x.id === pid)) return { ok: true };
    H.claims = H.claims.filter(x => x.id !== pid); H.locks[pid] = this.now() + FINALE_LOCK_MS;
  },
  // Baum-Finale: andere Zahl, zum Beispiel wenn der gesuchte Baum fehlt. Die Uhr läuft weiter.
  huntRedraw() {
    const S = this.S; if (S.phase !== 'play' || !this.game.finale || !S.hunt) return { error: 'Gerade kein Baum-Finale' };
    S.hunt.target = this.huntPick(); S.hunt.claims = []; S.hunt.locks = {};
  },
  // Baum-Finale ein- und ausschalten oder einstellen. Geht, bis das Finale anfängt, auch mitten in der Show und noch nach dem letzten Spiel.
  finale(_, arg) {
    const S = this.S, at = this.finaleAt, a = arg || {}, cfg = { ...this.finaleCfg };
    if (at >= 0 && (S.phase === 'final' || S.g > at || (S.g === at && !['break', 'intro'].includes(S.phase)))) return { error: 'Das Baum-Finale läuft schon oder ist vorbei' };
    for (const [k, lo, hi] of [['trees', 10, 200], ['perPoint', 0, 20], ['max', 0, 300]]) if (a[k] !== undefined) {
      const n = numDe(a[k]); if (isNaN(n) || n < lo || n > hi) return { error: `Bitte eine Zahl von ${lo} bis ${hi}` };
      cfg[k] = k === 'perPoint' ? Math.round(n * 10) / 10 : Math.round(n); }
    if (typeof a.on === 'boolean') cfg.on = a.on;
    if (!cfg.on && at >= 0 && S.g === at) return { error: 'Das Finale ist schon dran. Mit „Spiel überspringen“ geht es ohne weiter.' };
    S.finale = cfg;
    if (S.phase === 'lobby') return;
    S.games = this.withFinale(this.noFinale(this.games));
    if (S.phase === 'final' && cfg.on) { Object.assign(S, { g: this.finaleAt, i: 0, itemWins: [0, 0], pwins: {}, awardsOn: false, phase: 'break' }); this.resetItem(); }
  },
  // Finale Siegerehrung: k = Seite (jede Person bekommt eine), -1 beendet sie. Nach der letzten Seite kommen die Auszeichnungen, falls es welche gibt.
  ceremony(_, k) {
    const S = this.S; if (S.phase !== 'final') return { error: 'Erst nach dem Finale' };
    k = Number(k); const n = this.ceremony().length;
    if (!Number.isInteger(k) || !n) return { error: 'Niemand da zum Ehren' };
    S.awardsOn = k >= n && this.awards().length > 0;
    S.cer = k < 0 || k >= n ? null : k;
  },
  liveEval(_, vals) {
    if (this.game.type !== 'live') return { error: 'Falsches Spiel' };
    if (this.solo) this.S.live = (Array.isArray(vals) ? vals : []).filter(id => this.player(id));
    else this.S.live = [0, 1].map(t => String((vals || [])[t] ?? '').slice(0, 12));
    return this.reveal();
  },
  next() {
    const S = this.S; if (S.phase !== 'reveal') return { error: 'Erst auflösen' };
    if (S.i < this.game.items.length - 1) { S.i++; S.phase = 'play'; this.resetItem(); return; }
    S.phase = 'result';
    // Nach dem Baum-Finale direkt zum Endergebnis
    if (this.game.finale) { const C = this.champ(), k = S.g; this.award(null); S.gameWinners[k] = C ? this.solo ? [C.id] : C.team : null; return; }
    // Einmal pro Show wird angestoßen: auf den Sieger des ersten Spiels, das nach der Mitte der Show zu Ende geht
    if (S.toastG === null && (S.g + 1) * 2 > this.noFinale(this.games).length) S.toastG = S.g;
  },
  award(_, t) { return this.award(t); },
  skip() { return this.award(null); },
  fix(_, arg) {
    const { t, d, pid } = arg || {};
    if (pid ? !this.player(pid) : t !== 0 && t !== 1) return { error: pid ? 'Unbekannter Spieler' : 'Team fehlt' };
    const put = S => { const o = pid ? S.pscores : S.scores, k = pid || t; o[k] = Math.max(0, (o[k] || 0) + (Number(d) || 0)); };
    put(this.S);
    // Die Korrektur gilt auch, wenn danach etwas zurückgenommen wird
    this.undos.forEach(u => { const S = JSON.parse(u.S); put(S); u.S = JSON.stringify(S); });
  },
  mode(_, m) {
    if (this.S.phase !== 'lobby') return { error: 'Der Modus lässt sich nur vor dem Start ändern' };
    if (m !== 'solo' && m !== 'teams') return { error: 'Unbekannter Modus' };
    this.S.mode = m;
  },
  theme(_, k) { if (!this.themes[k]) return { error: 'Unbekanntes Theme' }; this.S.theme = k; },
  swapTeam(_, pid) { const p = this.player(pid); if (!p) return { error: 'Unbekannter Spieler' }; p.team = 1 - p.team; },
  kick(_, pid) {
    const S = this.S, k = S.players.findIndex(p => p.id === pid); if (k < 0) return { error: 'Unbekannter Spieler' };
    S.players.splice(k, 1); this.undos.length = 0;
    for (const o of [S.ans, S.ansAt, S.taps, S.pscores, S.pwins, S.stats]) if (o) delete o[pid];
    if (S.hunt && S.hunt.claims) S.hunt.claims = S.hunt.claims.filter(x => x.id !== pid);
    if (S.phase === 'play') {
      // Mitten in der Runde: alles lösen, was an dieser Person hängt, damit die Show nicht stehen bleibt
      S.locked = S.locked.filter(id => id !== pid);
      if (S.buzz === pid) { S.buzz = null; if (S.pauseAt) { S.paused += this.now() - S.pauseAt; S.pauseAt = null; } }
      if (S.draw && S.draw.painter === pid && !S.buzz) GM.drawSwap.call(this);
      if (S.who) { delete S.who.texts[pid]; if (S.who.author === pid) { S.who.author = null; S.who.stage = 'write'; S.ans = {}; } }
      if (S.bluff && S.bluff.stage === 'write') delete S.bluff.fakes[pid];
    }
    return { ok: true, kicked: pid };
  },
  // Lobby aufräumen: alle entfernen, die gerade nicht verbunden sind (alte Test-Handys, Gäste von gestern)
  kickOffline() {
    if (this.S.phase !== 'lobby') return { error: 'Nur vor dem Start möglich' };
    const gone = this.S.players.filter(p => !p.online).map(p => p.id);
    if (!gone.length) return { error: 'Alle sind verbunden' };
    gone.forEach(id => GM.kick.call(this, null, id));
    return { ok: true, kickedMany: gone };
  },
  reset(_, arg) {
    const keep = arg && arg.keepPlayers; this.undos.length = 0;
    const players = keep ? this.S.players : [];
    const rev = this.S.rev;
    // Ablauf, Baum-Codes, Showtitel der letzten Gewinner und der Krampus-Schalter bleiben
    // Abwechslung: Wurde die Show über eine Länge zusammengestellt, wird für die nächste Show neu gemischt (zuerst, was noch nicht lief).
    // Ein von Hand gebauter Ablauf bleibt, wie er ist.
    const { huntSeed, title, noKrampus, seen, length, qset, myset, finale } = this.S, games = this.noFinale(this.S.games);
    this.S = { ...fresh(this.S.theme, this.S.mode), players, rev, games, huntSeed, seen: seen || {}, length: length || null, qset: qset || null, myset: myset || null, finale: finale || null, ...(title ? { title } : {}), ...(noKrampus ? { noKrampus } : {}) };
    this.S.games = length ? this.lineup(length) : this.corrected(games);
  },
  // ---------- Show zusammenstellen (nur vor dem Start) ----------
  lineupAdd(_, id) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    const src = this.library.find(g => g.id === id); if (!src) return { error: 'Unbekanntes Spiel' };
    if (this.games.length >= MAX_GAMES) return { error: `Höchstens ${MAX_GAMES} Spiele` };
    // Wie im Standard-Ablauf: so viele Runden wie vorgesehen, zuerst Filme und Begriffe, die in der Show noch nicht vorkommen
    const g = this.dress({ ...clone(src), id: src.id + '-' + uid() }, this.S.qset);
    g.items = clone(this.pool(src, this.S.qset) || this.pool(src, null));
    const own = this.setItems(src, this.S.qset);
    if (own) g.items = src.type === 'act' ? shuffle(own) : own;
    else if (src.rounds) { const avoid = new Set(); this.games.forEach(x => x.items.forEach(it => topicsOf(x, it).forEach(t => avoid.add(t))));
      g.items = this.sample(g.items, src.rounds, { g, avoid, seen: (this.S.seen || {})[src.id], quota: src.quota ? src.quota[src.rounds] || null : null, mix: src.type === 'act' }); }
    this.S.length = null; this.games.push(g);
    return { ok: true, k: this.games.length - 1 };
  },
  lineupRemove(_, k) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    k = Number(k); if (!this.games[k]) return { error: 'Unbekanntes Spiel' };
    if (this.games.length <= 1) return { error: 'Ein Spiel muss bleiben' };
    this.S.length = null; this.games.splice(k, 1);
  },
  lineupMove(_, arg) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    const k = Number(arg && arg.k), j = k + Number(arg && arg.d);
    if (!this.games[k] || !this.games[j]) return { error: 'Geht nicht weiter' };
    this.S.length = null; [this.games[k], this.games[j]] = [this.games[j], this.games[k]];
  },
  // Ab diesem Spiel beginnt ein neuer Block (mit Pause und Zwischenstand davor). Leerer Name nimmt den Block weg.
  lineupBlock(_, arg) {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    const g = this.games[Number(arg && arg.k)]; if (!g) return { error: 'Unbekanntes Spiel' };
    this.S.length = null; const name = str(arg.name, 30); if (name) g.block = name; else delete g.block;
  },
  lineupDefault() {
    if (this.S.phase !== 'lobby') return { error: 'Der Ablauf lässt sich nur vor dem Start ändern' };
    this.S.games = this.lineup(this.show.defaultLength); this.S.length = this.lengthKey(this.show.defaultLength); this.S.myset = null;
  },
  // ---------- Eigene Fragen-Sets ----------
  // Speichern: der aktuelle Ablauf mit allen Fragen unter einem Namen. Mit id wird dieses Set überschrieben (Name bleibt, wenn keiner kommt).
  mySetSave(_, arg) {
    const list = this.sets.list(), id = arg && arg.id ? String(arg.id) : null, old = id ? this.mySet(id) : null;
    if (id && !old) return { error: 'Dieses Set gibt es nicht mehr' };
    const name = str(arg && arg.name, 40) || (old && old.name);
    if (!name) return { error: 'Bitte einen Namen eingeben' };
    if (!old && list.length >= MAX_MYSETS) return { error: `Höchstens ${MAX_MYSETS} eigene Sets, bitte erst eins löschen` };
    if (list.some(x => x !== old && x.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'))) return { error: `Ein Set „${name}“ gibt es schon` };
    const set = { id: old ? old.id : uid(), name, games: clone(this.noFinale(this.games)), at: this.now() };
    if (JSON.stringify(set).length > MYSET_BYTES) return { error: 'Das Set ist zu groß zum Speichern' };
    this.sets.put(set); this.S.myset = set.id;
    return { ok: true, id: set.id };
  },
  // Laden: der Ablauf wird durch das Set ersetzt. Länge und festes Fragen-Set gelten dann nicht mehr.
  mySetLoad(_, id) {
    if (this.S.phase !== 'lobby') return { error: 'Ein Set lässt sich nur vor dem Start laden' };
    const set = this.mySet(id); if (!set) return { error: 'Dieses Set gibt es nicht mehr' };
    if (this.mode) delete this.S.title;
    Object.assign(this.S, { games: this.corrected(clone(set.games)), length: null, qset: null, myset: set.id, g: 0 });
  },
  mySetRename(_, arg) {
    const set = this.mySet(arg && arg.id); if (!set) return { error: 'Dieses Set gibt es nicht mehr' };
    const name = str(arg.name, 40); if (!name) return { error: 'Bitte einen Namen eingeben' };
    if (this.sets.list().some(x => x !== set && x.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'))) return { error: `Ein Set „${name}“ gibt es schon` };
    this.sets.put({ ...set, name });
  },
  mySetDelete(_, id) {
    const set = this.mySet(id); if (!set) return { error: 'Dieses Set gibt es nicht mehr' };
    this.sets.del(set.id); if (this.S.myset === set.id) this.S.myset = null;
  },
  // Herunterladen (Sicherung oder zum Weitergeben): nur der fragende Spielleiter bekommt das Set
  mySetGet(_, id) {
    const set = this.mySet(id); if (!set) return { error: 'Dieses Set gibt es nicht mehr' };
    return { ok: true, silent: true, set: { format: 'showquiz-set', version: 1, name: set.name, games: clone(set.games) } };
  },
  // Datei wieder einlesen: jedes Spiel muss es im Inhaltspaket geben, die Fragen werden wie im Editor geprüft
  mySetImport(_, arg) {
    const src = arg && Array.isArray(arg.games) ? arg.games : null;
    if (!src || !src.length) return { error: 'Keine Spiele in der Datei' };
    if (src.length > MAX_GAMES) return { error: `Höchstens ${MAX_GAMES} Spiele` };
    if (this.sets.list().length >= MAX_MYSETS) return { error: `Höchstens ${MAX_MYSETS} eigene Sets, bitte erst eins löschen` };
    const games = [];
    for (const [k, g] of src.entries()) {
      const lib = g && this.library.find(x => x.id === baseId(g.id));
      if (!lib || lib.type !== g.type) return { error: `Spiel ${k + 1}: unbekanntes Spiel` };
      const items = cleanItems(lib.type, g.items); if (items.error) return { error: `${str(g.title, 40) || lib.title}: ${items.error}` };
      const n = { ...clone(lib), id: /^[\w-]{1,60}$/.test(String(g.id)) && !games.some(x => x.id === g.id) ? g.id : lib.id + '-' + uid(), title: str(g.title, 40) || lib.title, rules: str(g.rules, 240) || lib.rules, items };
      if (n.rules !== lib.rules) delete n.rulesSolo; else if (lib.rulesSolo) n.rulesSolo = lib.rulesSolo;
      if (g.picked) n.picked = true;
      const block = str(g.block, 30); if (block) n.block = block; else delete n.block;
      games.push(n);
    }
    // Gleicher Name schon vergeben: mit Nummer dahinter
    const base = str(arg.name, 36) || 'Eigenes Set', taken = new Set(this.sets.list().map(x => x.name.toLocaleLowerCase('de')));
    let name = base; for (let j = 2; taken.has(name.toLocaleLowerCase('de')); j++) name = `${base} (${j})`;
    const set = { id: uid(), name, games, at: this.now() };
    if (JSON.stringify(set).length > MYSET_BYTES) return { error: 'Das Set ist zu groß zum Speichern' };
    this.sets.put(set);
    return { ok: true, id: set.id, name };
  },
  // Fragenkatalog für den Editor: nur der fragende Spielleiter bekommt ihn.
  // used: in welchem anderen Spiel der Show dieselbe Frage oder dasselbe Thema schon vorkommt
  catalog(_, k) {
    const g = this.games[Number(k)]; if (!g) return { error: 'Unbekanntes Spiel' };
    const used = new Map();
    this.games.forEach(x => { if (x !== g) x.items.forEach(it => [itemKey(it), ...topicsOf(x, it)].forEach(t => used.has(t) || used.set(t, x.title))); });
    return { ok: true, silent: true, groups: this.catalog(g).map(c => ({ ...c, items: c.items.map(it => {
      const hit = [itemKey(it), ...topicsOf(g, it)].find(t => used.has(t)); return hit ? { ...it, used: used.get(hit) } : it; }) })) };
  },
  // Fragen eines Spiels ansehen und bearbeiten. Laufende oder gespielte Spiele bleiben unangetastet.
  gameSave(_, arg) {
    const S = this.S, k = Number(arg && arg.k), g = this.games[k];
    if (!g) return { error: 'Unbekanntes Spiel' };
    if (g.finale) return { error: 'Das Baum-Finale stellst du oben ein' };
    if (S.phase !== 'lobby' && (k < S.g || (k === S.g && S.phase !== 'intro'))) return { error: 'Dieses Spiel läuft schon oder ist vorbei' };
    const clean = cleanItems(g.type, arg.items);
    if (clean.error) return clean;
    const items = this.restored(g, clean);
    this.undos.length = 0;
    const title = str(arg.title, 40) || g.title, rules = str(arg.rules, 240) || g.rules;
    this.games[k] = { ...g, title, rules, items };
    // Von Hand geänderter Ablauf: „Neue Show“ mischt ihn nicht neu, und beim Start wird hier nichts ausgetauscht
    if (JSON.stringify(items) !== JSON.stringify(g.items)) this.games[k].picked = true;
    if (JSON.stringify(this.games[k]) !== JSON.stringify(g)) S.length = null;
    // Eigene Regeln gelten für beide Modi
    if (rules !== g.rules) delete this.games[k].rulesSolo;
  },
  jump(_, g) { g = Number(g); if (!Number.isInteger(g) || g < 0 || g >= this.games.length) return { error: 'Unbekanntes Spiel' }; Object.assign(this.S, { g, i: 0, itemWins: [0, 0], pwins: {}, phase: 'intro' }); this.resetItem(); }
};

// ---------- Eigene Fragen prüfen ----------
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const opts = (o, need) => {
  const list = (Array.isArray(o) ? o : []).map(x => str(x, 80));
  if (list.length < 2 || list.length > 4 || list.some(x => !x)) return { error: need + ': 2 bis 4 Antworten ausfüllen' };
  return list;
};
// YouTube: Link oder ID annehmen (watch?v=, youtu.be/, embed/, shorts/), Zeiten als Sekunden oder m:ss
const ytId = v => { v = str(v, 300); if (/^[\w-]{11}$/.test(v)) return v;
  const m = v.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/); return m ? m[1] : ''; };
const secs = v => { if (typeof v === 'number') return Math.max(0, Math.round(v)); v = str(v, 12); if (!v) return NaN;
  const m = v.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/); if (m) return (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  const n = Number(v.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN; };
function cleanMedia(it, out, need) {
  const yt = ytId(it.yt); if (!yt) { if (str(it.yt, 300)) return need(false, 'YouTube-Link nicht erkannt'); return null; }
  out.yt = yt; const st = secs(it.start), en = secs(it.end);
  out.start = isNaN(st) ? 0 : st;
  if (!isNaN(en)) { const e = need(en > out.start, 'Ende muss nach dem Start liegen') || need(en - out.start <= 600, 'Ausschnitt höchstens 10 Minuten'); if (e) return e; out.end = en; }
  if (it.video === true || it.video === 'true' || it.video === '1') out.video = true;
  return null;
}
const audioPath = v => { v = str(v, 300); return /^\/assets\/[\w\-/.]+\.(mp3|m4a|ogg|wav)$/.test(v) ? v : ''; };
const imgPath = v => { v = str(v, 300); return /^\/assets\/[\w\-/.]+$/.test(v) || /^\/u\/(?:[a-z0-9-]{1,24}\/)?[a-f0-9]{16,64}\.jpg$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v) ? v : ''; };
function cleanItem(type, it, n) {
  it = it && typeof it === 'object' ? it : {};
  const lbl = `Runde ${n}`, out = {};
  const need = (cond, msg) => cond ? null : { error: `${lbl}: ${msg}` };
  if (type === 'mc' || type === 'music') {
    const me = cleanMedia(it, out, need); if (me) return me;
    if (type === 'mc') { out.q = str(it.q, 200); const e = need(out.q, 'Frage fehlt'); if (e) return e; const img = imgPath(it.img); if (img) out.img = img; }
    else if (!out.yt && audioPath(it.audio)) { out.audio = audioPath(it.audio); const n = Number(it.secs); out.secs = Number.isFinite(n) && n > 0 ? Math.min(600, Math.round(n * 10) / 10) : 25; }
    else if (!out.yt) { out.melody = String(it.melody || ''); const e = need(MELODIES[out.melody], 'YouTube-Link eintragen oder Spieluhr-Melodie auswählen'); if (e) return e; }
    const o = opts(it.o, lbl); if (o.error) return o; out.o = o;
    out.a = Number(it.a); const e = need(Number.isInteger(out.a) && out.a >= 0 && out.a < o.length, 'richtige Antwort wählen'); if (e) return e;
  } else if (type === 'tf') {
    out.q = str(it.q, 200); const e = need(out.q, 'Behauptung fehlt'); if (e) return e;
    out.a = it.a === true || it.a === 'true' || it.a === 1 || it.a === '1';
  } else if (type === 'buzz' || type === 'reveal') {
    if (type === 'buzz') { out.q = str(it.q, 200); const e = need(out.q, 'Frage fehlt'); if (e) return e; }
    else { out.img = imgPath(it.img); const e = need(out.img, 'Bild fehlt'); if (e) return e; out.mode = it.mode === 'pixel' ? 'pixel' : 'tiles'; }
    out.a = str(it.a, 80); const e = need(out.a, 'Lösung fehlt'); if (e) return e;
    if (type === 'buzz' && str(it.tip, 120)) out.tip = str(it.tip, 120);
    // Weitere Hinweise nach dem ersten (q), im Editor eine Zeile pro Hinweis
    if (type === 'buzz') { const h = (Array.isArray(it.hints) ? it.hints : String(it.hints ?? '').split('\n')).map(x => str(x, 120)).filter(Boolean);
      const e = need(h.length <= MAX_HINTS, `höchstens ${MAX_HINTS} weitere Hinweise`); if (e) return e; if (h.length) out.hints = h; }
  } else if (type === 'estimate') {
    out.q = str(it.q, 200); out.a = numDe(it.a); out.unit = str(it.unit, 16);
    const e = need(out.q, 'Frage fehlt') || need(!isNaN(out.a), 'Lösung muss eine Zahl sein'); if (e) return e;
  } else if (type === 'trend') {
    // Statistik raten: Beschriftungen der x-Achse, echte Werte, wie viele Punkte am Anfang zu sehen sind
    out.q = str(it.q, 200); out.unit = str(it.unit, 40);
    const xs = (Array.isArray(it.x) ? it.x : String(it.x ?? '').split(/[;\n]/)).map(x => str(x, 16));
    const ys = (Array.isArray(it.y) ? it.y : String(it.y ?? '').split(/[;\n]/)).map(num);
    const n = Math.min(xs.length, ys.length);
    let e = need(out.q, 'Frage fehlt') || need(n >= 4 && n <= 40, '4 bis 40 Werte mit Beschriftung') || need(ys.slice(0, n).every(y => !isNaN(y)), 'jeder Wert muss eine Zahl sein'); if (e) return e;
    out.x = xs.slice(0, n); out.y = ys.slice(0, n);
    const k = Math.round(num(it.show)); out.show = isNaN(k) ? Math.ceil(n / 2) : k;
    e = need(out.show >= 2 && out.show <= n - 2, `zu sehen: 2 bis ${n - 2} Werte`); if (e) return e;
    const src = str(it.src, 120), why = str(it.why, 200); if (src) out.src = src; if (why) out.why = why;
    for (const f of ['min', 'max', 'dec']) { const v = num(it[f]); if (!isNaN(v) && String(it[f] ?? '').trim() !== '') out[f] = v; }
    if (out.max !== undefined && !(out.max > (out.min || 0) && out.max >= Math.max(...out.y))) delete out.max;
    if (it.invert === true || it.invert === 'true' || it.invert === '1') out.invert = true;
  } else if (type === 'sort') {
    out.q = str(it.q, 200);
    const rows = (Array.isArray(it.list) ? it.list : []).map((x, k) => ({ s: str(x, 60), y: num((it.years || [])[k]) })).filter(r => r.s);
    const e = need(out.q, 'Frage fehlt') || need(rows.length >= 3 && rows.length <= 6, '3 bis 6 Einträge') || need(rows.every(r => !isNaN(r.y)), 'jeder Eintrag braucht eine Jahreszahl'); if (e) return e;
    rows.sort((a, b) => a.y - b.y);
    out.list = rows.map(r => r.s); out.years = rows.map(r => r.y);
    // Startreihenfolge mischen, aber nie schon richtig
    let st; do { st = out.list.map((_, k) => k).sort(() => Math.random() - .5); } while (st.every((x, k) => x === k));
    out.start = st;
  } else if (type === 'hunt') {
    out.trees = Math.max(10, Math.min(200, Math.round(num(it.trees)) || 60));
    const per = num(it.perPoint), max = num(it.max);
    out.perPoint = isNaN(per) ? 3 : Math.max(0, Math.min(20, per));
    out.max = isNaN(max) ? 60 : Math.max(0, Math.min(300, Math.round(max)));
    const ps = num(it.perStar); out.perStar = isNaN(ps) ? STAR_SECS : Math.max(0, Math.min(60, Math.round(ps)));
  } else if (type === 'draw') {
    out.a = str(it.a, 40); const e = need(out.a, 'Begriff zum Malen fehlt'); if (e) return e;
    const sc = Math.round(num(it.secs)); out.secs = isNaN(sc) ? DRAW_SECS : Math.max(15, Math.min(180, sc));
  } else if (type === 'act') {
    out.how = ACT_HOW[it.how] ? it.how : 'mime';
    out.a = str(it.a, 60); let e = need(out.a, 'Begriff oder Lied fehlt'); if (e) return e;
    if (out.how === 'mix') { out.b = str(it.b, 60); e = need(out.b, 'beim Lieder-Mix das zweite Lied (die Melodie) eintragen'); if (e) return e; }
    const hint = str(it.hint, 40); if (hint) out.hint = hint;
    const sc = Math.round(num(it.secs)); out.secs = isNaN(sc) ? DRAW_SECS : Math.max(15, Math.min(180, sc));
  } else if (type === 'bet') {
    out.q = str(it.q, 200); const e = need(out.q, 'Frage fehlt'); if (e) return e;
    const o = opts(it.o, lbl); if (o.error) return o; out.o = o;
    out.a = Number(it.a); const e2 = need(Number.isInteger(out.a) && out.a >= 0 && out.a < o.length, 'richtige Antwort wählen'); if (e2) return e2;
  } else if (type === 'bluff') {
    out.q = str(it.q, 200); let e = need(out.q, 'Satz mit Lücke fehlt'); if (e) return e;
    out.a = str(it.a, 60); e = need(out.a, 'Wahrheit fehlt'); if (e) return e;
    const acc = (Array.isArray(it.acc) ? it.acc : String(it.acc ?? '').split(/[,;\n]/)).map(a => str(a, 60)).filter(Boolean).slice(0, 10);
    if (acc.length) out.acc = acc;
  } else if (type === 'who') {
    out.q = str(it.q, 160); const e = need(out.q, 'Frage fehlt'); if (e) return e;
  } else if (type === 'live') {
    out.unit = str(it.unit, 16) || 'Punkte'; out.seconds = Math.max(10, Math.min(600, Math.round(num(it.seconds)) || 60));
  } else if (type === 'quick') {
    const qs = Array.isArray(it.qs) ? it.qs : [];
    if (qs.length < 1 || qs.length > 8) return { error: `${lbl}: 1 bis 8 Fragen` };
    out.secs = Math.max(5, Math.min(90, Math.round(num(it.secs)) || QUICK_SECS));
    out.qs = [];
    for (const [j, x] of qs.entries()) {
      const ql = `${lbl}, Frage ${j + 1}`;
      const q = str(x && x.q, 160); if (!q) return { error: `${ql}: Text fehlt` };
      const y = { q }; const img = imgPath(x.img); if (img) y.img = img;
      const own = Math.round(num(x.secs)); if (own >= 5) y.secs = Math.min(120, own);
      if (x.draw === true || x.draw === 'true' || x.draw === '1' || x.kind === 'draw') { y.draw = true; if (!y.secs) y.secs = 45; out.qs.push(y); continue; }
      const filled = (Array.isArray(x.o) ? x.o : []).map(o => str(o, 80)).filter(Boolean);
      if (filled.length >= 2) {
        // schwere Frage: mit Antwortmöglichkeiten
        const raw = (Array.isArray(x.o) ? x.o : []).slice(); while (raw.length && !str(raw[raw.length - 1], 80)) raw.pop();
        const o = opts(raw, ql); if (o.error) return o; y.o = o;
        y.a = Number(x.a); if (!Number.isInteger(y.a) || y.a < 0 || y.a >= o.length) return { error: `${ql}: richtige Antwort wählen` };
      } else {
        // offene Frage: eine oder mehrere erlaubte Antworten, mit Komma getrennt
        const acc = (Array.isArray(x.acc) ? x.acc : String(x.acc ?? '').split(/[,;\n]/)).map(a => str(a, 60)).filter(Boolean).slice(0, 10);
        if (!acc.length) return { error: `${ql}: richtige Antwort eintragen` };
        y.acc = acc;
      }
      out.qs.push(y);
    }
  }
  return out;
}
const quickAnswer = x => x.draw ? 'Zeichnung' : x.o ? x.o[x.a] : (x.acc || [])[0] || '';
const quickRight = (x, v) => x.draw ? false : x.o ? v === x.a : matches(v, x.acc);
function cleanItems(type, items) {
  if (!Array.isArray(items) || !items.length) return { error: 'Mindestens eine Runde' };
  if (items.length > 20) return { error: 'Höchstens 20 Runden' };
  const out = [];
  for (const [k, it] of items.entries()) { const c = cleanItem(type, it, k + 1); if (c.error) return c; out.push(c); }
  return out;
}

module.exports = { TIP_MS, trendRange, trendScore, Game, memSets, MAX_MYSETS, MUSIC_STAGES, FILM_STAGES, MUSIC_PTS, itemKey, topicOf, topicsOf, estimateMin, BLUFF_MAX, MELODIES, ytId, secs, ANSWER_TYPES, BUZZ_TYPES, PUSH_TYPES, REVEAL_MS, TAP_MS, QUICK_SECS, BET_JAR, STAR_SECS, ACT_HOW, KRAMPUS, krampusKinds, cleanEmoji, melodyMs, cleanItems, matches };
