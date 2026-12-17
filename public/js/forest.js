/* Tannenbaum suchen: ein Wald aus Tannen in three.js.
   Die Seite rendert nur einen Platzhalter (<div data-forest="…">). Dieses Modul legt eine eigene Zeichenfläche genau darüber,
   damit das Neuzeichnen der Ansicht (alle 200 ms) den 3D-Wald nicht zerstört.
   Modi: play (Handy: antippen dreht den Baum um, darunter steht die Zahl), deco (Fernseher: Kulisse), reveal (Fernseher: gesuchte Zahl leuchtet). */
import * as THREE from 'three';

const W = window;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLS = 10, FLIP_MS = 420, GOLD = '#F2C14E';

let box = null, renderer = null, scene, camera, trees = null, snow = null, ray = new THREE.Raycaster(), cv = null;
let st = null; // Zustand der aktuellen Runde
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();

/* ---------- Baum aus Kegeln, mit Farben je Ecke zu einem Modell zusammengefügt (eine Zeichnung für alle 100 Bäume) ---------- */
function part(geo, color, y) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.translate(0, y, 0);
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'color']) {
    const size = list[0].attributes[a].itemSize, total = list.reduce((s, g) => s + g.attributes[a].array.length, 0), arr = new Float32Array(total);
    let o = 0; for (const g of list) { arr.set(g.attributes[a].array, o); o += g.attributes[a].array.length; }
    out.setAttribute(a, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
function treeGeometry() {
  return merge([
    part(new THREE.CylinderGeometry(.07, .09, .18, 7), '#6B4226', .09),
    part(new THREE.ConeGeometry(.42, .42, 9), '#1F6B3A', .36),
    part(new THREE.ConeGeometry(.33, .36, 9), '#25803F', .58),
    part(new THREE.ConeGeometry(.22, .3, 9), '#2E9A4A', .78),
    part(new THREE.OctahedronGeometry(.07), GOLD, .97)
  ]);
}

/* ---------- Zahlen-Plaketten ---------- */
const texCache = new Map();
function badgeTex(n, kind) {
  const key = n + ':' + kind; if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = kind === 'gold' ? GOLD : kind === 'q' ? '#2B2420' : '#FFF8EC'; g.fill();
  g.lineWidth = 7; g.strokeStyle = kind === 'gold' ? '#FFF3C4' : kind === 'q' ? '#7A6A5C' : '#C9B79C'; g.stroke();
  g.fillStyle = kind === 'q' ? '#F6EBDD' : '#1B1410';
  g.font = `800 ${String(n).length > 2 ? 50 : 62}px "Inter Tight", "Manrope", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t); return t;
}

function setup() {
  cv = document.createElement('canvas'); cv.className = 'forest-cv'; cv.setAttribute('aria-hidden', 'true');
  // Fernseher: in den Fernseher-Rahmen unter die Einblendungen (Stern geklaut, Filmausschnitt). Handy: fest über dem Platzhalter.
  box = document.getElementById('tvbox');
  Object.assign(cv.style, { position: box ? 'absolute' : 'fixed', left: '0', top: '0', width: '0', height: '0', zIndex: box ? '4' : '5', display: 'none', touchAction: 'manipulation' });
  (box || document.body).appendChild(cv);
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, .1, 200);
  scene.add(new THREE.HemisphereLight('#FFF4E0', '#20324A', 1.6));
  const sun = new THREE.DirectionalLight('#FFE7C2', 1.5); sun.position.set(-3, 8, 6); scene.add(sun);
  cv.addEventListener('pointerdown', onTap);
}

/* Neue Runde: Bäume aufstellen, Kamera so weit zurück, dass der ganze Wald in den Platzhalter passt */
function build(slot) {
  const n = Math.max(1, Math.min(144, Number(slot.dataset.n) || 100)), rows = Math.ceil(n / COLS);
  if (trees) { scene.remove(trees); trees.geometry.dispose(); }
  if (snow) { scene.remove(snow); snow.geometry.dispose(); }
  if (st) st.list.forEach(t => t.sprite && scene.remove(t.sprite));
  if (st && st.burst) scene.remove(st.burst.pts);
  trees = new THREE.InstancedMesh(treeGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), n);
  trees.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  snow = new THREE.InstancedMesh(new THREE.CylinderGeometry(.4, .44, .05, 16), new THREE.MeshLambertMaterial({ color: '#EEF3F7' }), n);
  const list = [];
  for (let k = 0; k < n; k++) {
    const x = (k % COLS) - (COLS - 1) / 2, z = Math.floor(k / COLS) - (rows - 1) / 2;
    list.push({ k, x, z, open: false, n: null, t0: 0, pend: false, gold: false, sprite: null, ph: Math.random() * 6.28, spin0: 0 });
    tmpM.makeTranslation(x, .02, z); snow.setMatrixAt(k, tmpM);
  }
  scene.add(snow); scene.add(trees);
  st = { key: slot.dataset.forest, mode: slot.dataset.mode, list, rows, n, last: 0, gap: Number(slot.dataset.gap) || 100, target: Number(slot.dataset.target) || 0, burst: null, w: 0, h: 0, nextDeco: 0, revealAt: 0 };
  // Schon gedrehte Bäume (Handy hat neu geladen)
  const mine = (W.SQ && W.SQ.forest && W.SQ.forest.mine && W.SQ.forest.mine()) || {};
  for (const [k, v] of Object.entries(mine)) { const t = list[Number(k)]; if (t) { t.open = true; t.n = v; t.t0 = -1e9; showBadge(t, v === st.target ? 'gold' : 'w'); } }
}

function fit() {
  const a = st.w / Math.max(1, st.h);
  camera.aspect = a;
  // Blick schräg von vorn oben. Steiler auf schmalen Handys, damit sich die Reihen kaum verdecken.
  const tilt = st.mode === 'play' ? 1.12 : .82, dir = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
  const hw = (COLS - 1) / 2 + .48, hd = (st.rows - 1) / 2 + .48, pts = [];
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) for (const y of [0, 1.05]) pts.push(new THREE.Vector3(x, y, z));
  let d = 3;
  for (let i = 0; i < 120; i++) {
    camera.position.copy(dir).multiplyScalar(d); camera.lookAt(0, .35, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (pts.every(p => { const q = p.clone().project(camera); return Math.abs(q.x) < .985 && Math.abs(q.y) < .985; })) break;
    d *= 1.04;
  }
}

function showBadge(t, kind) {
  if (t.sprite) scene.remove(t.sprite);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex(t.n, kind), depthTest: false, transparent: true }));
  s.position.set(t.x, .42, t.z + .12); s.renderOrder = kind === 'gold' ? 3 : 2; s.userData.born = performance.now(); s.userData.kind = kind;
  scene.add(s); t.sprite = s; t.gold = kind === 'gold';
}

/* Goldene Funken, wenn der richtige Baum gefunden ist */
function burst(t) {
  const N = 90, pos = new Float32Array(N * 3), vel = [];
  for (let k = 0; k < N; k++) { pos[k * 3] = t.x; pos[k * 3 + 1] = .5; pos[k * 3 + 2] = t.z;
    const a = Math.random() * 6.28, u = Math.random(); vel.push([Math.cos(a) * (1 + u * 2), 2.5 + Math.random() * 3, Math.sin(a) * (1 + u * 2)]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: GOLD, size: .14, transparent: true, depthWrite: false }));
  scene.add(pts); st.burst = { pts, vel, t0: performance.now() };
}

/* ---------- Antippen (nur Handy) ---------- */
function onTap(e) {
  if (!st || st.mode !== 'play') return;
  e.preventDefault();
  const F = W.SQ && W.SQ.forest; if (!F || F.done()) return;
  const r = cv.getBoundingClientRect();
  ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
  const hit = ray.intersectObject(trees, false).find(h => !st.list[h.instanceId].open && !st.list[h.instanceId].pend);
  let t = hit ? st.list[hit.instanceId] : null;
  // Daneben getippt (zwischen zwei Bäume): den nächsten Baum am Boden nehmen
  if (!t) { const p = new THREE.Vector3(); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -.3), p)) {
    const c = Math.round(p.x + (COLS - 1) / 2), rw = Math.round(p.z + (st.rows - 1) / 2), k = rw * COLS + c;
    if (c >= 0 && c < COLS && rw >= 0 && rw < st.rows && st.list[k] && Math.abs(p.x - st.list[k].x) < .5 && Math.abs(p.z - st.list[k].z) < .5) t = st.list[k]; } }
  if (!t || t.open || t.pend) return;
  // Pause zwischen zwei Bäumen
  const now = performance.now(); if (now - st.last < st.gap) return;
  st.last = now; t.pend = true; t.t0 = now; t.spin0 = 0;
  const key = st.key;
  Promise.resolve(F.flip(t.k)).then(res => {
    if (!st || st.key !== key) return;
    t.pend = false;
    if (!res || res.error || typeof res.n !== 'number') { t.t0 = 0; t.back = performance.now(); return; }
    t.open = true; t.n = res.n;
    const gold = res.n === st.target || res.found;
    const wait = Math.max(0, FLIP_MS * .55 - (performance.now() - t.t0));
    setTimeout(() => { if (!st || st.key !== key) return; showBadge(t, gold ? 'gold' : 'w'); if (gold) { burst(t); F.found && F.found(); } }, wait);
  }).catch(() => { t.pend = false; t.t0 = 0; });
}

/* ---------- Bild für Bild ---------- */
function ease(x) { return 1 - Math.pow(1 - x, 3); }
function frame(now) {
  requestAnimationFrame(frame);
  const slot = document.querySelector('[data-forest]');
  if (!slot) { if (cv && cv.style.display !== 'none') cv.style.display = 'none'; return; }
  if (!renderer) setup();
  if (!st || st.key !== slot.dataset.forest || st.mode !== slot.dataset.mode) {
    const keep = st && st.key === slot.dataset.forest; const old = st;
    build(slot);
    if (keep && old && slot.dataset.mode === 'reveal') st.revealAt = now; else if (slot.dataset.mode === 'reveal') st.revealAt = now;
  }
  st.target = Number(slot.dataset.target) || st.target;
  const r = slot.getBoundingClientRect(), o = box ? box.getBoundingClientRect() : { left: 0, top: 0 };
  if (r.width < 10 || r.height < 10 || r.bottom < 0 || r.top > innerHeight) { cv.style.display = 'none'; return; }
  Object.assign(cv.style, { display: 'block', left: (r.left - o.left) + 'px', top: (r.top - o.top) + 'px', width: r.width + 'px', height: r.height + 'px', pointerEvents: st.mode === 'play' ? 'auto' : 'none' });
  if (Math.round(r.width) !== st.w || Math.round(r.height) !== st.h) { st.w = Math.round(r.width); st.h = Math.round(r.height); renderer.setSize(st.w, st.h, false); fit(); }

  // Fernseher: als Kulisse drehen sich immer wieder einzelne Bäume. Bei der Auflösung zeigt ein Baum in der Mitte die gesuchte Zahl.
  if (st.mode === 'deco' && now > st.nextDeco && !reduce) { const t = st.list[Math.floor(Math.random() * st.n)]; if (now - t.t0 > 1500) { t.t0 = now; t.deco = true; } st.nextDeco = now + 140 + Math.random() * 260; }
  if (st.mode === 'reveal' && st.target && !st.shown && now - st.revealAt > 300) {
    const t = st.list[Math.min(st.n - 1, Math.floor(st.rows / 2) * COLS + COLS / 2 - 1)];
    st.shown = true; t.t0 = now; t.open = true; t.n = st.target; setTimeout(() => { if (st && st.list.includes(t)) { showBadge(t, 'gold'); burst(t); } }, FLIP_MS * .55);
  }

  for (const t of st.list) {
    const a = (now - t.t0) / FLIP_MS, sway = reduce ? 0 : Math.sin(now / 900 + t.ph) * .035;
    let y = 0, spin = 0, sc = 1, z = t.z;
    if (t.open || t.pend || (t.deco && a < 1)) {
      const p = Math.min(1, Math.max(0, a));
      // Hüpfen und eine ganze Drehung, danach schrumpft der Baum nach hinten und gibt die Zahl frei
      y = Math.sin(Math.PI * Math.min(1, p * 1.1)) * .55; spin = ease(p) * Math.PI * 2;
      if (t.open) { sc = 1 - .62 * ease(Math.min(1, Math.max(0, (a - .45) / .55))); z = t.z - .28 * ease(Math.min(1, Math.max(0, (a - .45) / .55))); }
    } else if (t.back && now - t.back < 300) { const p = (now - t.back) / 300; spin = (1 - p) * Math.PI; }
    if (t.gold) { y += Math.abs(Math.sin(now / 260)) * .08; }
    tmpE.set(0, spin, sway); tmpQ.setFromEuler(tmpE); tmpS.set(sc, sc, sc); tmpP.set(t.x, y, z);
    tmpM.compose(tmpP, tmpQ, tmpS); trees.setMatrixAt(t.k, tmpM);
    if (t.sprite) { const b = Math.min(1, (now - t.sprite.userData.born) / 260), pop = b < 1 ? ease(b) * (1 + .25 * Math.sin(b * Math.PI)) : 1;
      const base = t.gold ? (st.mode === 'reveal' ? 2.2 : .82) + Math.sin(now / 200) * .05 : .7; t.sprite.scale.set(base * pop, base * pop, 1); }
  }
  trees.instanceMatrix.needsUpdate = true;
  if (st.burst) { const B = st.burst, dt = (now - B.t0) / 1000, P = B.pts.geometry.attributes.position;
    if (dt > 1.6) { scene.remove(B.pts); B.pts.geometry.dispose(); st.burst = null; }
    else { const t0 = st.list.find(t => t.gold) || { x: 0, z: 0 };
      for (let k = 0; k < B.vel.length; k++) { const v = B.vel[k]; P.array[k * 3] = t0.x + v[0] * dt; P.array[k * 3 + 1] = .5 + v[1] * dt - 4.5 * dt * dt; P.array[k * 3 + 2] = t0.z + v[2] * dt; }
      P.needsUpdate = true; B.pts.material.opacity = 1 - dt / 1.6; } }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
// Für Browser-Tests: wo Baum k gerade auf dem Bildschirm steht
W.SQForest = { screenOf(k) { if (!st || !cv) return null; const t = st.list[k], r = cv.getBoundingClientRect(), q = new THREE.Vector3(t.x, .45, t.z).project(camera);
  return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; } };
