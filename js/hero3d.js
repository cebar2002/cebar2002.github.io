import * as THREE from 'three';
import { GLTFLoader } from './loaders/GLTFLoader.js';
import { MeshoptDecoder } from './libs/meshopt_decoder.module.js';
import { OBJLoader } from './loaders/OBJLoader.js';

const box = document.getElementById('hero3d');
const typedEl = document.getElementById('typed');
const hint = document.getElementById('hint');
const nametag = document.getElementById('nametag');
const bubbleEl = document.getElementById('bubble');
const OPTS = Object.assign({ floor: 'patch', avatarX: 0.5, avatarXNarrow: 0.5, narrowAt: 960, zoom: 1.6 }, window.HERO_OPTS || {});
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ---------------- speech bubble: auto-typed phrases ---------------- */
const PHRASES = window.HERO_PHRASES || [
  'I build gameplay systems',
  'I build cross-server events',
  'I build NPC AI',
  'I build vehicle physics',
  'I build data persistence',
  '22M+ visits across my games \u{1F680}',
  'Need a programmer? DM me on Discord!',
];
let pi = 0, ci = 0, deleting = false, typeTimer = null;
function typeTick() {
  const p = PHRASES[pi];
  if (!deleting) {
    ci++;
    typedEl.textContent = p.slice(0, ci);
    if (p[ci - 1] !== ' ') typeSfx();
    if (ci >= p.length) { deleting = true; typeTimer = setTimeout(typeTick, 30000); return; }   // each line stays ~30 s (a click skips ahead)
    typeTimer = setTimeout(typeTick, 55);
  } else {
    ci--;
    typedEl.textContent = p.slice(0, Math.max(ci, 0));
    if (ci <= 0) { deleting = false; pi = (pi + 1) % PHRASES.length; typeTimer = setTimeout(typeTick, 250); return; }
    typeTimer = setTimeout(typeTick, 28);
  }
}
function nextPhrase() {
  clearTimeout(typeTimer);
  pi = (pi + 1) % PHRASES.length; ci = 0; deleting = false;
  typeTick();
}
if (reduce) typedEl.textContent = PHRASES[0];
else setTimeout(typeTick, 500);


/* ---------------- sound (synthesized with Web Audio: no files, no licensing) ---------------- */
let actx = null, master = null;
let muted = false;
try { muted = localStorage.getItem('cebar-muted') === '1'; } catch (e) {}
function audio() {                       // created on the first click (browsers block audio before a gesture)
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    actx = new AC(); master = actx.createGain(); master.gain.value = 0.5; master.connect(actx.destination);
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(type, freq, start, dur, vol, endFreq) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, start);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g); g.connect(master); o.start(start); o.stop(start + dur + 0.02);
}
let lastCoinSfx = 0;
function coinSfx(vol = 1) {               // bright metallic "ting" (bell partials), slightly random pitch
  if (muted || !actx) return;
  const now = actx.currentTime;
  if (now - lastCoinSfx < 0.045) return;  // don't stack dozens of pings in the same instant
  lastCoinSfx = now;
  const f = 1900 + Math.random() * 700;
  tone('sine', f, now, 0.28, 0.22 * vol);
  tone('sine', f * 2.76, now, 0.16, 0.08 * vol);
  tone('triangle', f * 1.5, now + 0.06, 0.22, 0.12 * vol);
}
function burstSfx() {                     // quick "cha-ching" when the coins pop out
  if (muted || !audio()) return;
  const now = actx.currentTime;
  [0, 0.07, 0.14].forEach((d, i) => {
    const f = [1568, 2093, 2637][i];
    tone('triangle', f, now + d, 0.25, 0.16);
    tone('sine', f * 2.01, now + d, 0.12, 0.05);
  });
}
function bubbleOnScreen() {
  if (document.visibilityState !== 'visible') return false;
  const r = box.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight;
}
let typeN = 0;
// unlock audio on the visitor's first interaction anywhere (browsers require a gesture)
['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, function unlock() {
  if (!muted) audio();
  removeEventListener(ev, unlock);
}, { once: true }));
function typeSfx() {                      // soft "blop" per letter, like little bubbles popping
  if (muted || !actx || actx.state !== 'running' || !bubbleOnScreen()) return;
  if (typeN++ % 2) return;                // every other letter, so it stays light
  const now = actx.currentTime;
  const f = 520 + Math.random() * 260;
  tone('sine', f, now, 0.06, 0.12, f * 2.1);   // fast upward sweep = bubble
}

/* ---------------- 3D scene ---------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) { box.classList.add('nogl'); }

if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  box.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const FOG = 0x131d2e;
  // no fog: the baseplate fades out with a radial alpha mask instead
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);  // level, no perspective: flat side view

  scene.add(new THREE.HemisphereLight(0xcfdcff, 0x0b1018, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(3, 7, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x4da3ff, 2.2); rim.position.set(-5, 4, -5); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0x8c5aff, 1.0); rim2.position.set(5, 3, -5); scene.add(rim2);
  // "torch" that follows the cursor across the baseplate
  const torch = new THREE.PointLight(0x4da3ff, 30, 12, 1.6); torch.position.set(0, 1.6, 2); scene.add(torch);

  /* --- studded baseplate (no visible edge: it fades out all around) --- */
  const STUD = 0.62;                                    // one Roblox stud for this avatar
  const WIDE = OPTS.floor === 'wide';
  const SIZE = WIDE ? 70 : 9;                           // 'wide': baseplate covers the whole page
  const floorGeo = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1);
  floorGeo.rotateX(-Math.PI / 2);
  const studs = new THREE.TextureLoader().load('images/studs-normal.png');
  studs.wrapS = studs.wrapT = THREE.RepeatWrapping;
  studs.repeat.set(SIZE / (STUD * 2), SIZE / (STUD * 2)); // texture holds 2x2 studs
  studs.anisotropy = 8;
  const fc = document.createElement('canvas'); fc.width = fc.height = 256;
  const fg = fc.getContext('2d');
  let fgr;
  if (WIDE) {   // solid toward the camera, fades out toward the horizon
    fgr = fg.createLinearGradient(0, 0, 0, 256);
    fgr.addColorStop(0, '#000'); fgr.addColorStop(0.42, '#000'); fgr.addColorStop(0.5, '#fff'); fgr.addColorStop(1, '#fff');
  } else {
    fgr = fg.createRadialGradient(128, 128, 8, 128, 128, 128);
    fgr.addColorStop(0, '#fff'); fgr.addColorStop(0.35, '#ccc'); fgr.addColorStop(1, '#000');
  }
  fg.fillStyle = fgr; fg.fillRect(0, 0, 256, 256);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1f2a3b, roughness: 0.55, metalness: 0.15,
    normalMap: studs, normalScale: new THREE.Vector2(1.2, 1.2),
    alphaMap: new THREE.CanvasTexture(fc), transparent: true,
  });
  scene.add(new THREE.Mesh(floorGeo, floorMat));

  /* --- soft contact shadow under the feet --- */
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const sg = sc.getContext('2d'); const sgr = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
  sgr.addColorStop(0, 'rgba(0,0,0,0.6)'); sgr.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = sgr; sg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; scene.add(shadow);

  /* --- avatar --- */
  const rig = new THREE.Group(); scene.add(rig);      // jump / spin
  const holder = new THREE.Group(); rig.add(holder);  // body yaw
  let head = null, H = 3.2;

  const texLoader = new THREE.TextureLoader();
  const texCache = {};
  const tex = (name) => {
    if (!texCache[name]) {
      const t = texLoader.load('images/avatar/' + name + '.jpg');
      t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = 4;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      texCache[name] = t;
    }
    return texCache[name];
  };

  /* --- Robux burst on click (coins pop out, bounce once, sink into the floor) --- */
  let coinGeo = null;
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffb21e, emissive: 0x3d2400, roughness: 0.32, metalness: 0.45 });
  new OBJLoader().load('models/robux.obj', (obj) => {
    obj.traverse((o) => { if (o.isMesh && !coinGeo) coinGeo = o.geometry; });
    if (!coinGeo) return;
    coinGeo.computeBoundingBox();
    const c = new THREE.Vector3(); coinGeo.boundingBox.getCenter(c); coinGeo.translate(-c.x, -c.y, -c.z);
    const sz = new THREE.Vector3(); coinGeo.boundingBox.getSize(sz);
    coinGeo.scale(0.42 / sz.y, 0.42 / sz.y, 0.42 / sz.y);   // ~0.42 units tall, about a hand's size
    coinGeo.computeVertexNormals();
  });
  const coins = [];
  function burst() {
    if (!coinGeo) return;
    const n = 12;
    for (let i = 0; i < n; i++) {
      let c = coins.find((k) => !k.alive);
      if (!c) { if (coins.length > 48) return; c = { mesh: new THREE.Mesh(coinGeo, coinMat), v: new THREE.Vector3(), w: new THREE.Vector3() }; scene.add(c.mesh); coins.push(c); }
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 1.6 + Math.random() * 1.8;
      c.mesh.position.set(0, rig.position.y + H * 0.5, 0.7);
      c.mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
      c.mesh.scale.setScalar(1); c.mesh.visible = true;
      c.v.set(Math.cos(a) * sp, 4.2 + Math.random() * 2.6, 0.6 + Math.abs(Math.sin(a)) * 1.8);
      c.w.set((Math.random() - 0.5) * 6, 6 + Math.random() * 8, (Math.random() - 0.5) * 3);
      c.t = 0; c.hops = 0; c.alive = true;
    }
  }
  const cp = new THREE.Vector3();
  function updateCoins(dt) {
    for (const c of coins) {
      if (!c.alive) continue;
      const m = c.mesh;
      c.v.y -= 14 * dt;
      m.position.addScaledVector(c.v, dt);
      if (m.position.y < 0.18 && c.v.y < 0) {   // hop off the baseplate and keep going outward
        m.position.y = 0.18;
        if (!c.hops) coinSfx(1); else if (c.hops < 3) coinSfx(0.5);
        c.hops = (c.hops || 0) + 1;
        c.v.y = Math.max(-c.v.y * 0.62, 2.6);
        c.v.z *= 0.8;
        const sx = Math.sign(c.v.x) || 1;
        c.v.x = sx * Math.max(Math.abs(c.v.x) * 1.05, 1.9);
      }
      m.rotation.x += c.w.x * dt; m.rotation.y += c.w.y * dt; m.rotation.z += c.w.z * dt;
      cp.copy(m.position).project(camera);
      if (Math.abs(cp.x) > 1.15 || cp.y < -1.15 || (c.t = (c.t || 0) + dt) > 8) { c.alive = false; c.t = 0; m.visible = false; }
    }
  }

  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('models/avatar.glb', (gltf) => {
    const model = gltf.scene;
    const hidden = [];
    model.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'Handle7Mtl') { hidden.push(o); return; } // pickaxe removed
      if (o.isMesh) {
        o.material = new THREE.MeshStandardMaterial({ map: tex(o.material.name), roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide });
      }
    });
    hidden.forEach((o) => o.parent && o.parent.remove(o));
    head = model.getObjectByName('head');
    const b = new THREE.Box3().setFromObject(model);
    H = b.max.y - b.min.y;
    model.position.y -= b.min.y;
    model.rotation.y = Math.PI;              // face the camera
    holder.add(model);
    fit();
    box.classList.add('ready');
  }, undefined, () => box.classList.add('nogl'));

  let avatarFrac = 0.5;
  function fit() {
    const w = box.clientWidth, h = box.clientHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    let viewH = H * OPTS.zoom;                                // avatar fills ~57% of the height
    if (aspect < 0.9) viewH *= 0.9 / aspect;              // narrow screens: zoom out
    const cy = H * 0.5;
    const ax = w > OPTS.narrowAt ? OPTS.avatarX : OPTS.avatarXNarrow;   // where the avatar sits horizontally (0..1)
    const viewW = viewH * aspect, d = (0.5 - ax) * viewW;
    camera.left = -viewW / 2 + d; camera.right = viewW / 2 + d;
    avatarFrac = ax;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    const tilt = THREE.MathUtils.degToRad(14);           // just enough to see the studs, no perspective
    camera.position.set(0, cy + Math.sin(tilt) * 20, Math.cos(tilt) * 20);
    camera.lookAt(0, cy, 0);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', fit);
  fit();

  /* --- pointer: head look + torch position --- */
  const target = { yaw: 0, pitch: 0 }, cur = { yaw: 0, pitch: 0, body: 0 };
  const torchTarget = new THREE.Vector3(0, 0.9, 2.2);
  let lastMove = -1e9;
  addEventListener('pointermove', (e) => {
    const r = box.getBoundingClientRect();
    if (e.clientY > r.bottom + 200) return;
    // head looks toward the cursor (relative to the avatar's head on screen)
    const hx = r.left + r.width * avatarFrac, hy = r.top + r.height * 0.32;
    target.yaw = THREE.MathUtils.clamp((e.clientX - hx) / (r.width * 0.45), -1, 1) * 0.7;
    target.pitch = THREE.MathUtils.clamp((e.clientY - hy) / (r.height * 0.6), -1, 1) * 0.35;
    // torch follows the cursor along the baseplate
    const wx = camera.left + ((e.clientX - r.left) / r.width) * (camera.right - camera.left);
    torchTarget.set(THREE.MathUtils.clamp(wx, -8, 8), 1.0, 1.6);
    lastMove = performance.now();
  }, { passive: true });

  /* --- click: jump + spin + next phrase --- */
  let jumpT = -1;
  box.addEventListener('click', () => {
    if (hint) hint.classList.add('gone');
    if (!reduce) nextPhrase();
    if (!reduce && jumpT < 0) jumpT = 0;
    if (!reduce) { burst(); burstSfx(); }
  });

  /* --- sound toggle (top-right corner of the scene) --- */
  const st = document.createElement('style');
  st.textContent = '.snd{position:absolute;right:max(16px,calc(50% - 580px));top:16px;z-index:3;width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:50%;'
    + 'background:rgba(22,27,34,.6);border:1px solid rgba(255,255,255,.08);color:#9aa4b2;cursor:pointer;backdrop-filter:blur(6px);transition:color .2s,border-color .2s}'
    + '.snd:hover{color:#e6e9ee;border-color:rgba(77,163,255,.5)}.snd svg{width:18px;height:18px}'
    + '#snd-slot .snd{position:static;width:38px;height:38px}'
    // mobile: no blue tap flash or long-press selection on the 3D scene
    + '.hero3d,.hero3d *,.snd{-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}'
    + '.hero3d{touch-action:manipulation}';
  document.head.appendChild(st);
  const snd = document.createElement('button');
  snd.className = 'snd'; snd.type = 'button';
  const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';
  const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';
  const paintSnd = () => { snd.innerHTML = muted ? ICON_OFF : ICON_ON; snd.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); snd.title = snd.getAttribute('aria-label'); };
  paintSnd();
  snd.addEventListener('click', (e) => {
    e.stopPropagation();
    muted = !muted; paintSnd();
    try { localStorage.setItem('cebar-muted', muted ? '1' : '0'); } catch (er) {}
    if (!muted) { audio(); coinSfx(0.8); }
  });
  (document.getElementById('snd-slot') || box).appendChild(snd);   // top bar if the page has a slot

  /* --- loop --- */
  const tmpV = new THREE.Vector3();
  let visible = true, last = performance.now(), t = 0;
  new IntersectionObserver((es) => { const v = es[0].isIntersecting; if (v && !visible) { last = performance.now(); requestAnimationFrame(loop); } visible = v; }).observe(box);

  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
    const idle = !fine || now - lastMove > 4000;
    if (idle) {
      target.yaw = Math.sin(t * 0.5) * 0.35;
      target.pitch = Math.sin(t * 0.33) * 0.08;
      torchTarget.set(Math.sin(t * 0.4) * 4, 0.9, 2.2);
    }
    const k = 1 - Math.pow(0.001, dt);
    cur.yaw += (target.yaw - cur.yaw) * k;
    cur.pitch += (target.pitch - cur.pitch) * k;
    cur.body += (target.yaw * 0.35 - cur.body) * k * 0.6;
    torch.position.lerp(torchTarget, k * 0.8);

    holder.rotation.y = cur.body;
    if (head) head.rotation.set(cur.pitch, cur.yaw - cur.body, 0);

    let y = reduce ? 0 : Math.sin(t * 1.8) * 0.025;
    rig.rotation.y = 0;
    if (jumpT >= 0) {
      jumpT += dt / 0.75;
      const p = Math.min(jumpT, 1);
      y += Math.sin(p * Math.PI) * H * 0.28;
      rig.rotation.y = (1 - Math.pow(1 - p, 3)) * Math.PI * 2;
      if (p >= 1) jumpT = -1;
    }
    rig.position.y = y;
    updateCoins(dt);
    const sh = 1 - Math.min(y / (H * 0.35), 0.6); shadow.scale.setScalar(sh); shadow.material.opacity = sh;

    // overhead nametag + bubble follow the head (Roblox-style)
    if (head) {
      head.getWorldPosition(tmpV); tmpV.y += H * 0.5;
      tmpV.project(camera);
      const bw = box.clientWidth, bh = box.clientHeight;
      const sx = (tmpV.x * 0.5 + 0.5) * bw, sy = (-tmpV.y * 0.5 + 0.5) * bh;
      nametag.style.transform = 'translate(' + sx + 'px,' + sy + 'px) translate(-50%,-100%)';
      const bx = Math.min(sx + Math.min(150, bw * 0.22), bw - bubbleEl.offsetWidth - 8);
      bubbleEl.style.left = Math.max(8, bx) + 'px'; bubbleEl.style.top = (sy + (bx < sx + 60 ? -64 : 40)) + 'px';
    }
    renderer.render(scene, camera);
    if (visible && !reduce) requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
