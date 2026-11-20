/* Show-Effekte für den Fernseher. Die Handys laden davon nichts.
   - Bühnenlicht: animierter Farbverlauf nach ShaderGradient (github.com/ruucm/shadergradient, MIT).
     Dessen Shader (Rauschen verformt eine Ebene, die Höhe mischt drei Farben) läuft hier direkt in three.js,
     ohne React. Er erscheint bei Spielkarte, Pause und Finale, während der Fragen bleibt das ruhige Foto.
   - Logo: goldener 3D-Stern aus Gaussian Splats mit Spark (github.com/sparkjsdev/spark, MIT).
     Er fliegt in der Lobby und im Finale aus Funken zusammen.
   - Flammenrahmen (Flame Wrap) und Funkenregen (Blaze) aus Canvas UI (github.com/DavidHDev/canvas-ui).
     Was brennt, bestimmt views.js mit data-flame="Farbe" (data-flame-h: s, m oder l für die Flammenhöhe).
   Ohne WebGL2, bei „Bewegung reduzieren“ oder mit dem Schalter „Effekte aus“ bleibt die Show wie vorher. */
import * as THREE from 'three';
import { createFlameWrap } from '/vendor/canvas-ui/flame-wrap.js';
import { createBlaze } from '/vendor/canvas-ui/blaze.js';

const box = document.getElementById('tvbox');
const region = document.getElementById('r-tv');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const webgl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let on = webgl2 && (store.get('sq-fx') || (reduce ? 'off' : 'on')) === 'on';
let V = null;

const GRADIENT_PHASES = ['intro', 'break', 'final'];
const FIRE = '#FF8A3D';

// Farbe für Flammen: Farbton behalten, aber so hell machen, dass auch dunkle Teamfarben leuchten
function fireRGB(hex) {
  const v = /^var\((--[\w-]+)\)$/.exec(String(hex || '').trim()); // Teamfarben kommen als CSS-Variable
  if (v) hex = getComputedStyle(document.documentElement).getPropertyValue(v[1]);
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim()); if (!m) return [1, .45, .12];
  const n = parseInt(m[1], 16), c = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255], mx = Math.max(...c, .01);
  return c.map(v => Math.min(1, v / mx * .92 + .08));
}
const scale = () => Math.max(.5, box.clientWidth / 1280);
const rel = el => { const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }; };
function place(cv, r) { const s = cv.style; s.left = r.x + 'px'; s.top = r.y + 'px'; s.width = r.w + 'px'; s.height = r.h + 'px'; }

/* ---------- Bühnenlicht (ShaderGradient, Voreinstellung „Halo“) ---------- */
const NOISE = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
vec3 fade(vec3 t){return t*t*t*(t*(t*6.0-15.0)+10.0);}
float cnoise(vec3 P){
  vec3 Pi0=floor(P),Pi1=Pi0+vec3(1.0);Pi0=mod289(Pi0);Pi1=mod289(Pi1);
  vec3 Pf0=fract(P),Pf1=Pf0-vec3(1.0);
  vec4 ix=vec4(Pi0.x,Pi1.x,Pi0.x,Pi1.x),iy=vec4(Pi0.yy,Pi1.yy),iz0=Pi0.zzzz,iz1=Pi1.zzzz;
  vec4 ixy=permute(permute(ix)+iy),ixy0=permute(ixy+iz0),ixy1=permute(ixy+iz1);
  vec4 gx0=ixy0*(1.0/7.0),gy0=fract(floor(gx0)*(1.0/7.0))-0.5;gx0=fract(gx0);
  vec4 gz0=vec4(0.5)-abs(gx0)-abs(gy0),sz0=step(gz0,vec4(0.0));gx0-=sz0*(step(0.0,gx0)-0.5);gy0-=sz0*(step(0.0,gy0)-0.5);
  vec4 gx1=ixy1*(1.0/7.0),gy1=fract(floor(gx1)*(1.0/7.0))-0.5;gx1=fract(gx1);
  vec4 gz1=vec4(0.5)-abs(gx1)-abs(gy1),sz1=step(gz1,vec4(0.0));gx1-=sz1*(step(0.0,gx1)-0.5);gy1-=sz1*(step(0.0,gy1)-0.5);
  vec3 g000=vec3(gx0.x,gy0.x,gz0.x),g100=vec3(gx0.y,gy0.y,gz0.y),g010=vec3(gx0.z,gy0.z,gz0.z),g110=vec3(gx0.w,gy0.w,gz0.w);
  vec3 g001=vec3(gx1.x,gy1.x,gz1.x),g101=vec3(gx1.y,gy1.y,gz1.y),g011=vec3(gx1.z,gy1.z,gz1.z),g111=vec3(gx1.w,gy1.w,gz1.w);
  vec4 norm0=taylorInvSqrt(vec4(dot(g000,g000),dot(g010,g010),dot(g100,g100),dot(g110,g110)));g000*=norm0.x;g010*=norm0.y;g100*=norm0.z;g110*=norm0.w;
  vec4 norm1=taylorInvSqrt(vec4(dot(g001,g001),dot(g011,g011),dot(g101,g101),dot(g111,g111)));g001*=norm1.x;g011*=norm1.y;g101*=norm1.z;g111*=norm1.w;
  float n000=dot(g000,Pf0),n100=dot(g100,vec3(Pf1.x,Pf0.yz)),n010=dot(g010,vec3(Pf0.x,Pf1.y,Pf0.z)),n110=dot(g110,vec3(Pf1.xy,Pf0.z));
  float n001=dot(g001,vec3(Pf0.xy,Pf1.z)),n101=dot(g101,vec3(Pf1.x,Pf0.y,Pf1.z)),n011=dot(g011,vec3(Pf0.x,Pf1.yz)),n111=dot(g111,Pf1);
  vec3 fxyz=fade(Pf0);vec4 nz=mix(vec4(n000,n100,n010,n110),vec4(n001,n101,n011,n111),fxyz.z);vec2 nyz=mix(nz.xy,nz.zw,fxyz.y);
  return 2.2*mix(nyz.x,nyz.y,fxyz.x);
}`;
const gradient = (() => {
  let wrap = null, renderer, scene, camera, mat, raf = 0, shown = false, time = 0, last = 0, colors = '';
  function init() {
    wrap = document.createElement('div'); wrap.className = 'sg'; wrap.setAttribute('aria-hidden', 'true');
    const cv = document.createElement('canvas'); wrap.appendChild(cv);
    box.insertBefore(wrap, document.getElementById('fx'));
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1));
    scene = new THREE.Scene();
    // Kamera wie in ShaderGradient: Azimut 180°, Polarwinkel 90°, Abstand 3,6, Brennweite 45°
    camera = new THREE.PerspectiveCamera(45, 16 / 9, .1, 100); camera.position.set(0, 0, -3.6); camera.lookAt(0, 0, 0);
    mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uSpeed: { value: .4 }, uNoiseDensity: { value: 1.3 }, uNoiseStrength: { value: 4 },
        uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uC3: { value: new THREE.Color() }, uBright: { value: 1.05 } },
      vertexShader: NOISE + /* glsl */`
        uniform float uTime, uSpeed, uNoiseDensity, uNoiseStrength;
        varying vec3 vPos;
        void main(){
          float distortion = 0.75 * cnoise(0.43 * position * uNoiseDensity + uTime * uSpeed);
          vec3 pos = position + normal * distortion * uNoiseStrength;
          vPos = pos;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uC1, uC2, uC3; uniform float uBright, uTime;
        varying vec3 vPos;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 c = mix(mix(uC1, uC2, smoothstep(-3.0, 3.0, vPos.x)), uC3, vPos.z);
          // wie im Original: Farben gelten als linear und werden für den Bildschirm aufgehellt (sRGB)
          c = pow(clamp(c * uBright, 0.0, 1.0), vec3(1.0 / 2.2));
          c += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.045; // Filmkorn wie grain: 'on'
          gl_FragColor = vec4(c, 1.0);
        }`
    });
    // Ebene 10 × 10 mit 192 Unterteilungen, gedreht und verschoben wie die Vorlage
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 10, 1, 192), mat);
    mesh.position.set(-1.4, 0, 0); mesh.rotation.set(0, THREE.MathUtils.degToRad(10), THREE.MathUtils.degToRad(50));
    scene.add(mesh);
    wrap.addEventListener('transitionend', () => { if (!shown) stop(); });
  }
  function size() { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; const c = renderer.domElement;
    if (c.__w !== w || c.__h !== h) { c.__w = w; c.__h = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); } }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - last < 30) return; // etwa 30 Bilder pro Sekunde reichen für einen weichen Verlauf
    time += Math.min(.1, (t - last) / 1000); last = t;
    size(); mat.uniforms.uTime.value = time; renderer.render(scene, camera);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function set(show, theme) {
    if (show && !wrap) init();
    if (!wrap) return;
    const cols = (theme && theme.gradient) || ['#7A1712', '#E8B04B', '#173A2A'];
    if (cols.join() !== colors) { colors = cols.join(); ['uC1', 'uC2', 'uC3'].forEach((k, i) => mat.uniforms[k].value.set(cols[i])); }
    if (show === shown) return;
    shown = show; wrap.classList.toggle('on', show);
    if (!show) setTimeout(() => { if (!shown) stop(); }, 1400); // falls kein transitionend kommt
    if (show && !raf) { last = performance.now() - 40; raf = requestAnimationFrame(frame); }
  }
  return { set };
})();

/* ---------- 3D-Logo: goldener Stern aus Gaussian Splats (Spark) ---------- */
const logo = (() => {
  let S = null, loading = null, cv, renderer, scene, camera, star, dust, tStar, tDust, raf = 0, target = null, start = 0, themeKey = '';
  const load = () => loading || (loading = import('/vendor/spark/spark.module.min.js').then(m => { S = m; init(); }).catch(e => { console.warn('3D-Logo nicht verfügbar', e); }));
  function init() {
    cv = document.createElement('canvas'); cv.className = 'logo3d-cv'; cv.setAttribute('aria-hidden', 'true'); box.appendChild(cv);
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: true, premultipliedAlpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, .05, 50); camera.position.set(0, 0, 5.4); camera.lookAt(0, 0, 0);
    scene.add(new S.SparkRenderer({ renderer }));
    tStar = S.dyno.dynoFloat(0); tDust = S.dyno.dynoFloat(0);
  }
  // Facettierter fünfzackiger Stern: 10 Dreiecke je Seite von der erhöhten Mitte zu Spitzen und Kerben.
  // Das Licht ist in die Splat-Farben eingebacken (Splats werden nicht beleuchtet).
  function makeStar(hex) {
    const base = new THREE.Color(hex), pale = base.clone().lerp(new THREE.Color('#FFF6DA'), .55), deep = base.clone().multiplyScalar(.38);
    const L = new THREE.Vector3(-.45, .65, .62).normalize(), half = L.clone().add(new THREE.Vector3(0, 0, 1)).normalize();
    return new S.SplatMesh({ constructSplats: splats => {
      const P = Array.from({ length: 10 }, (_, k) => { const a = Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? .43 : 1; return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0); });
      const c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
      const sc = new THREE.Vector3(.016, .016, .003), col = new THREE.Color();
      for (const side of [1, -1]) {
        const C = new THREE.Vector3(0, 0, .3 * side);
        for (let k = 0; k < 10; k++) {
          const A = P[k], B = P[(k + 1) % 10];
          e1.subVectors(A, C); e2.subVectors(B, C); n.crossVectors(e1, e2).normalize(); if (n.z * side < 0) n.negate();
          q.setFromUnitVectors(Z, n);
          const diff = Math.max(0, n.dot(L)), spec = Math.pow(Math.max(0, n.dot(half)), 28);
          for (let j = 0; j < 2600; j++) {
            let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
            c.copy(C).addScaledVector(e1, u).addScaledVector(e2, v);
            const edge = 1 - u - v; // Nähe zur Kante zwischen Spitze und Kerbe
            col.copy(deep).lerp(base, .25 + .75 * diff).lerp(pale, spec * .9);
            if (edge < .04) col.lerp(pale, .6); // helle Grate
            if (Math.random() < .035) col.lerp(new THREE.Color(1, 1, 1), .85); // Glitzer
            splats.pushSplat(c, sc, q, 1, col);
          }
        }
      }
    } });
  }
  // Sternenstaub, der um den Stern kreist
  function makeDust(hex) {
    const a = new THREE.Color(hex), w = new THREE.Color('#FFF6DA');
    return new S.SplatMesh({ constructSplats: splats => {
      const c = new THREE.Vector3(), q = new THREE.Quaternion(), col = new THREE.Color(), sc = new THREE.Vector3();
      for (let j = 0; j < 1400; j++) {
        const ang = Math.random() * Math.PI * 2, r = 1.25 + Math.pow(Math.random(), 2) * .55;
        c.set(Math.cos(ang) * r, (Math.random() - .5) * .22, Math.sin(ang) * r);
        sc.setScalar(.004 + Math.random() * .01);
        col.copy(a).lerp(w, Math.random());
        splats.pushSplat(c, sc, q, .9, col);
      }
    } });
  }
  // Einflug: jeder Splat startet weit draußen und fliegt versetzt an seinen Platz, dazu ein Glanzstreifen
  function assemble(mesh, tU, shine) {
    const d = S.dyno;
    mesh.objectModifier = d.dynoBlock({ gsplat: d.Gsplat }, { gsplat: d.Gsplat }, ({ gsplat }) => {
      const fx = new d.Dyno({
        inTypes: { gsplat: d.Gsplat, t: 'float' }, outTypes: { gsplat: d.Gsplat },
        globals: () => [d.unindent(`
          vec3 hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(vec3(p.x * p.y * p.z, p.x + p.y * p.z, p.x * p.y + p.z)); }
        `)],
        statements: ({ inputs, outputs }) => d.unindentLines(`
          ${outputs.gsplat} = ${inputs.gsplat};
          float t = ${inputs.t};
          vec3 c = ${inputs.gsplat}.center;
          vec3 h = hash3(c * 7.31 + 3.7);
          float k = clamp((t - h.x * 1.1 - length(c.xy) * 0.25) / 1.3, 0.0, 1.0);
          k = 1.0 - pow(1.0 - k, 3.0);
          vec3 from = normalize(h - 0.5 + vec3(0.0, 0.0, 0.001)) * (3.0 + 3.0 * h.y);
          ${outputs.gsplat}.center = mix(from, c, k);
          ${outputs.gsplat}.scales = ${inputs.gsplat}.scales * mix(2.2, 1.0, k);
          ${outputs.gsplat}.rgba.a = ${inputs.gsplat}.rgba.a * smoothstep(0.0, 0.35, k);
          ${shine ? `float band = exp(-pow((c.x * 0.8 + c.y * 0.6) - (mod(t * 0.55, 3.6) - 1.8), 2.0) * 22.0);
          ${outputs.gsplat}.rgba.rgb += band * 0.55 * k;` : `${outputs.gsplat}.rgba.a *= 0.55 + 0.45 * sin(t * (2.0 + 4.0 * h.z) + h.y * 6.2832);`}
        `)
      });
      return { gsplat: fx.apply({ gsplat, t: tU }).gsplat };
    });
    mesh.updateGenerator();
  }
  function build(theme) {
    const hex = (theme && (theme.star || theme.accent)) || '#E8B04B', key = hex;
    if (key === themeKey && star) return;
    themeKey = key;
    [star, dust].forEach(m => { if (m) { scene.remove(m); m.dispose(); } });
    star = makeStar(hex); dust = makeDust(hex);
    assemble(star, tStar, true); assemble(dust, tDust, false);
    scene.add(star, dust);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!target || !target.isConnected) return hide();
    const r = rel(target); if (!r.w) return;
    // Leinwand größer als der Platzhalter, damit Staub und Einflug nicht abgeschnitten werden
    const m = r.w * .45, R = { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m };
    place(cv, R);
    if (cv.__w !== R.w || cv.__h !== R.h) { cv.__w = R.w; cv.__h = R.h; renderer.setSize(R.w, R.h, false); camera.aspect = R.w / R.h; camera.updateProjectionMatrix(); }
    const t = (now - start) / 1000;
    tStar.value = t; tDust.value = t;
    star.rotation.set(.14 * Math.sin(t * .5), .55 * Math.sin(t * .7), 0);
    star.position.y = .05 * Math.sin(t * 1.1);
    dust.rotation.set(.35, t * .35, .12);
    star.updateVersion(); dust.updateVersion();
    renderer.render(scene, camera);
  }
  function hide() { cancelAnimationFrame(raf); raf = 0; target = null; if (cv) cv.style.display = 'none'; }
  async function set(el, theme) {
    if (!el) { if (target) hide(); return; }
    if (el === target) return;
    target = el; await load(); if (!S || target !== el) return;
    build(theme);
    start = performance.now(); cv.style.display = '';
    if (!raf) raf = requestAnimationFrame(frame);
  }
  return { set };
})();

/* ---------- Flammenrahmen (Canvas UI Flame Wrap) ---------- */
const flames = (() => {
  const live = new Map(); // Element -> { inst, cv, key, r }
  const dummy = document.createElement('canvas'); // Quelle für html-in-canvas bleibt leer: Flammen liegen nur um das Element
  let raf = 0;
  const SIZES = { s: { h: 44, i: .55, sp: .9, ss: .28 }, m: { h: 88, i: .62, sp: 1.3, ss: .32 }, l: { h: 160, i: .7, sp: 1.6, ss: .36 } };
  function opts(el) {
    const k = scale(), z = SIZES[el.dataset.flameH] || SIZES.m, r = el.getBoundingClientRect();
    const br = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    return { color: fireRGB(el.dataset.flame || FIRE), intensity: z.i, height: z.h * k, spread: 10 * k, radius: Math.min(br || 14 * k, r.height / 2),
      speed: .3, sparks: z.sp, sparkSize: z.ss, smoke: .6, rim: 2, melt: 3 * k, turbulenceReach: 20 * k };
  }
  function frameOf(el, o) { const r = rel(el), pad = 46 * scale(); return { x: r.x - pad, y: r.y - o.height - pad, w: r.w + 2 * pad, h: r.h + o.height + 2 * pad }; }
  function add(el) {
    const cv = document.createElement('canvas'); cv.className = 'flame'; cv.setAttribute('aria-hidden', 'true'); box.appendChild(cv);
    const o = opts(el), r = frameOf(el, o); place(cv, r);
    const inst = createFlameWrap({ source: dummy, content: el, output: cv }, o);
    if (!inst) { cv.remove(); return; }
    live.set(el, { inst, cv, key: el.dataset.flame + el.dataset.flameH + (V && V.theme), r });
  }
  function drop(el) { const f = live.get(el); if (!f) return; f.inst.destroy(); f.cv.remove(); live.delete(el); }
  function frame() {
    raf = live.size ? requestAnimationFrame(frame) : 0;
    for (const [el, f] of live) {
      if (!el.isConnected) { drop(el); continue; }
      const o = opts(el), r = frameOf(el, o);
      if (Math.abs(r.x - f.r.x) + Math.abs(r.y - f.r.y) + Math.abs(r.w - f.r.w) + Math.abs(r.h - f.r.h) > .5) { f.r = r; place(f.cv, r); f.inst.setOptions(o); f.inst.resize(); }
    }
  }
  function sync() {
    const want = on ? [...region.querySelectorAll('[data-flame]')].filter(el => el.getClientRects().length).slice(0, 5) : [];
    for (const [el, f] of live) if (!want.includes(el) || f.key !== el.dataset.flame + el.dataset.flameH + (V && V.theme)) drop(el);
    want.forEach(el => { if (!live.has(el)) add(el); });
    if (live.size && !raf) raf = requestAnimationFrame(frame);
  }
  return { sync };
})();

/* ---------- Funkenregen im Finale (Canvas UI Blaze) ---------- */
const blaze = (() => {
  let cv = null, inst = null;
  function set(show, theme) {
    if (!show) { if (inst) { inst.destroy(); inst = null; } if (cv) { cv.remove(); cv = null; } return; }
    if (inst) return;
    cv = document.createElement('canvas'); cv.className = 'blaze'; cv.setAttribute('aria-hidden', 'true');
    box.insertBefore(cv, document.getElementById('r-tv'));
    const c = fireRGB((theme && theme.accent) || FIRE);
    inst = createBlaze({ source: document.createElement('canvas'), content: region, output: cv },
      { height: .75, sparks: 1.1, sparkDensity: 1.3, layers: 5, smoke: .5, glow: 1.6, speed: .8, sparkColor: c, smokeColor: [Math.min(1, c[0] + .1), c[1] * .6, c[2] * .4] });
    if (!inst) { cv.remove(); cv = null; }
  }
  return { set };
})();

/* ---------- Zusammenspiel mit dem Fernseher ---------- */
function update() {
  box.classList.toggle('fx3d', on);
  const theme = V && V.themes && V.themes[V.theme];
  const phase = V ? V.phase : 'lobby';
  gradient.set(on && GRADIENT_PHASES.includes(phase), theme);
  logo.set(on ? region.querySelector('.logo3d') : null, theme);
  blaze.set(on && phase === 'final', theme);
  flames.sync();
}
document.addEventListener('sq:tv', e => { V = e.detail; update(); });
if (window.SQ && SQ.lastTV) { V = SQ.lastTV; update(); }

// Schalter unten rechts (erscheint wie Ton und Vollbild bei Mausbewegung)
const tools = document.querySelector('.tv-tools');
if (tools && webgl2) {
  const b = document.createElement('button'); b.className = 'btn sm'; b.type = 'button';
  const paint = () => { b.innerHTML = `${SQ.ic('spark')} Effekte ${on ? 'an' : 'aus'}`; b.setAttribute('aria-pressed', String(on)); };
  b.addEventListener('click', () => { on = !on; store.set('sq-fx', on ? 'on' : 'off'); paint(); update(); });
  tools.prepend(b); paint();
}
