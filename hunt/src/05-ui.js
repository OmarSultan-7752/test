/* ================= camera, input, main loop, boot ================= */
function baseDist() {
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight), vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  const visW = clamp(26 + (aspect - 0.45) * 6, 24, 36), distW = (visW / 2) / Math.tan(hf / 2), distH = 12.5 / Math.tan(vf / 2);
  return Math.max(distW, aspect > 1 ? distH : 0, 12);
}
function updateCam() {
  const d = baseDist() * camS.zoom, cp = Math.cos(camS.pitch), sp = Math.sin(camS.pitch);
  camera.position.set(camS.tx + d * cp * Math.sin(camS.yaw), d * sp, camS.tz + d * cp * Math.cos(camS.yaw));
  camera.lookAt(camS.tx, 0.9, camS.tz);
}
function resize() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, [1.5, 1.2, 1.0][Q.level])); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
const _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _v = new THREE.Vector3();
function ndc(cx, cy) { const r = canvas.getBoundingClientRect(); return { x: ((cx - r.left) / r.width) * 2 - 1, y: -((cy - r.top) / r.height) * 2 + 1 }; }
function groundAt(cx, cy) { camera.updateMatrixWorld(); _ray.setFromCamera(ndc(cx, cy), camera); const p = new THREE.Vector3(); return _ray.ray.intersectPlane(_plane, p) ? p : null; }
/* the person under the cursor: a direct hit first, otherwise whoever is closest on screen within a generous radius */
function pickAt(cx, cy) {
  _ray.setFromCamera(ndc(cx, cy), camera);
  const hits = _ray.intersectObjects(hitMeshes.filter(h => !h.userData.char.out), false); if (hits.length) return hits[0].object.userData.char;
  const r = canvas.getBoundingClientRect(); let best = null, bs = 1;
  for (const c of chars) {
    if (c.out || c.role === 'player') continue;
    const y0 = c.g.position.y, a = _v.set(c.x, y0 + 0.1, c.z).project(camera), ax = (a.x + 1) / 2 * r.width + r.left, ay = (1 - a.y) / 2 * r.height + r.top;
    const bb = _v.set(c.x, y0 + 1.9, c.z).project(camera), bx = (bb.x + 1) / 2 * r.width + r.left, by = (1 - bb.y) / 2 * r.height + r.top;
    const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, t = clamp(((cx - ax) * vx + (cy - ay) * vy) / L2, 0, 1), d = Math.hypot(cx - (ax + vx * t), cy - (ay + vy * t));
    const rad = Math.sqrt(L2) * 0.32 + 16, sc = d / rad; if (sc < bs) { bs = sc; best = c; }
  }
  return best;
}
const ZMIN = 0.4, ZMAX = 1.7; let zoomAnchor = null;
const mouse = { x: 0, y: 0, in: false };
function setupInput() {
  const ptr = new Map(); let moved = 0, pinch = 0, downAt = 0, grab = null, dragging = false, lastT = 0;
  const hunting = () => G_.mode === 'hunt' && G_.state !== 'menu';
  const zoomBy = (f, cx, cy) => {
    camS.zoomT = clamp(camS.zoomT * f, ZMIN, ZMAX);
    if (hunting() && cx !== undefined) { const w = groundAt(cx, cy); if (w) zoomAnchor = { x: cx, y: cy, w }; } else zoomAnchor = null;
  };
  canvas.addEventListener('pointerdown', e => {
    ptrDownN = ptr.size + 1; canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 1) { moved = 0; dragging = false; downAt = performance.now(); camS.vx = camS.vz = 0; grab = hunting() ? groundAt(e.clientX, e.clientY) : null; }
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; dragging = false; }
  });
  canvas.addEventListener('pointermove', e => {
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = true;
    const p = ptr.get(e.pointerId); if (!p) return;
    if (ptr.size === 1) {
      moved += Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (moved > 6 && hunting()) {
        if (!dragging) { dragging = true; G_.follow = false; grab = groundAt(e.clientX, e.clientY); lastT = performance.now(); }
        else {
          // grab the floor: whatever was under the cursor stays under the cursor
          updateCam(); const w = groundAt(e.clientX, e.clientY), now = performance.now(), dtm = Math.max(8, now - lastT) / 1000; lastT = now;
          if (w && grab) {
            const dx = grab.x - w.x, dz = grab.z - w.z, nx = clamp(camS.tx + dx, -22, 22), nz = clamp(camS.tz + dz, -7, 7);
            camS.vx = camS.vx * 0.6 + (nx - camS.tx) / dtm * 0.4; camS.vz = camS.vz * 0.6 + (nz - camS.tz) / dtm * 0.4;
            camS.tx = camS.goalX = nx; camS.tz = camS.goalZ = nz; updateCam();
          }
        }
      }
    } else if (ptr.size === 2) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0) { camS.zoomT = clamp(camS.zoomT * pinch / d, ZMIN, ZMAX); camS.zoom = camS.zoomT; } pinch = d; }
    p.x = e.clientX; p.y = e.clientY;
  });
  canvas.addEventListener('pointerleave', () => { mouse.in = false; });
  const up = e => {
    const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); ptrDownN = ptr.size;
    if (p && ptr.size === 0) {
      if (moved <= 6 && performance.now() - downAt < 700) { if (G_.state === 'play' && G_.mode === 'hunt') select(pickAt(e.clientX, e.clientY)); }
      else if (dragging && performance.now() - lastT > 90) camS.vx = camS.vz = 0;     // stopped before letting go: no glide
      dragging = false; grab = null;
    }
    if (ptr.size < 2) pinch = 0;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoomBy(e.deltaY > 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY); }, { passive: false });
  $('#bL').onclick = () => { camS.yaw = clamp(camS.yaw - 0.25, -0.9, 0.9); }; $('#bR').onclick = () => { camS.yaw = clamp(camS.yaw + 0.25, -0.9, 0.9); };
  $('#bIn').onclick = () => zoomBy(1 / 1.25); $('#bOut').onclick = () => zoomBy(1.25);
  $('#bSlow').onclick = () => { G_.slow = !G_.slow; $('#bSlow').classList.toggle('on', G_.slow); };
  $('#bHint').onclick = useHint;
  // keyboard
  const norm = k => k.length === 1 ? k.toLowerCase() : k;
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = norm(e.key); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k) && G_.state === 'play') e.preventDefault();
    P.keys[k] = true;
    if (G_.state !== 'play') return;
    if (G_.mode === 'hide' && (k === 'e' || k === ' ' || k === 'Enter')) { const a = playerAction(); if (a) a.fn(); }
    if (G_.mode === 'hunt' && (k === 'Enter' || k === ' ') && G_.sel) accuse(G_.sel);
    if (G_.mode === 'hunt' && k === 'h') useHint();
    if (G_.mode === 'hunt' && k === 'f' && G_.sel) { G_.follow = !G_.follow; const f = $('#bFol'); if (f) { f.classList.toggle('on', G_.follow); f.textContent = G_.follow ? '🎯 يتتبّع' : '🎯 تتبّع'; } }
    if (G_.mode === 'hunt' && k === 'Tab') { e.preventDefault(); cycleSel(e.shiftKey ? -1 : 1); }
  });
  window.addEventListener('keyup', e => { P.keys[norm(e.key)] = false; if (e.key === 'Shift') P.keys.Shift = false; });
  window.addEventListener('blur', () => { P.keys = {}; });
  // on-screen controls for touch
  const joy = $('#joy'), knob = $('#knob'); let jid = null;
  const joyMove = e => { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy; const m = Math.hypot(dx, dy), R = r.width / 2; if (m > R) { dx = dx / m * R; dy = dy / m * R; } P.joy.x = dx / R; P.joy.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`; };
  joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); joyMove(e); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === jid) joyMove(e); });
  const joyEnd = e => { if (e.pointerId !== jid) return; jid = null; P.joy.x = P.joy.y = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
  const run = $('#bRun'); run.addEventListener('pointerdown', () => { P.run = true; }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) run.addEventListener(ev, () => { P.run = false; });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { last = 0; });
}
function placeTag(c) {
  const v = new THREE.Vector3(c.x, 3.0, c.z).project(camera), r = canvas.getBoundingClientRect();
  const tag = $('#tag'); tag.hidden = false; tag.textContent = c.name; tag.style.left = ((v.x + 1) / 2 * r.width) + 'px'; tag.style.top = ((1 - v.y) / 2 * r.height) + 'px';
}
function cycleSel(dir) {
  const list = chars.filter(c => !c.out && c.role !== 'player' && c.role !== 'hunter').sort((p, q) => p.x - q.x || p.z - q.z); if (!list.length) return;
  const i = list.indexOf(G_.sel); select(list[(i + dir + list.length * 2) % list.length]);
}
/* adaptive quality: if the machine struggles, lower the pixel density and refresh shadows less often */
const Q = { level: 0, ema: 0.016, n: 0, shEvery: 1, frameNo: 0 };
function setQuality(l) {
  Q.level = l; Q.shEvery = [1, 2, 3][l];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, [1.5, 1.2, 1.0][l])); resize();
}
let hoverRing = null, hover = null;
let last = 0, clock = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!renderer) return;
  const raw = (now - (last || now)) / 1000, dt = Math.min(0.05, raw); last = now; clock += dt;
  if (raw > 0 && raw < 0.5) { Q.ema += (raw - Q.ema) * 0.05; if (++Q.n % 90 === 0 && Q.ema > 0.027 && Q.level < 2) { setQuality(Q.level + 1); Q.ema = 0.016; } }
  step(dt);
  const hunting = G_.mode === 'hunt' && G_.state === 'play';
  // hunt mode: keyboard panning, follow-the-selected and glide after a drag
  if (hunting) {
    const ax = (P.keys.d || P.keys.ArrowRight ? 1 : 0) - (P.keys.a || P.keys.ArrowLeft ? 1 : 0), az = (P.keys.s || P.keys.ArrowDown ? 1 : 0) - (P.keys.w || P.keys.ArrowUp ? 1 : 0);
    if (ax || az) { const sp = 14 * dt * camS.zoom; camS.goalX = clamp(camS.goalX + ax * sp, -22, 22); camS.goalZ = clamp(camS.goalZ + az * sp, -7, 7); G_.follow = false; }
    else if (G_.follow && G_.sel && !G_.sel.out) { camS.goalX = clamp(G_.sel.x, -22, 22); camS.goalZ = clamp(G_.sel.z, -7, 7); }
    if (Math.abs(camS.vx) + Math.abs(camS.vz) > 0.05) {
      camS.goalX = clamp(camS.goalX + camS.vx * dt, -22, 22); camS.goalZ = clamp(camS.goalZ + camS.vz * dt, -7, 7);
      const f = Math.exp(-4.5 * dt); camS.vx *= f; camS.vz *= f;
    }
  }
  if (G_.state === 'menu') { camS.yaw = Math.sin(clock * 0.12) * 0.18; camS.zoom = camS.zoomT = 0.95; camS.goalX = Math.sin(clock * 0.07) * 8; camS.goalZ = 0.4; }
  // zoom glides to its target; under a mouse wheel the spot under the cursor stays put
  if (Math.abs(camS.zoomT - camS.zoom) > 0.0005) {
    camS.zoom += (camS.zoomT - camS.zoom) * Math.min(1, dt * 11);
    if (zoomAnchor && hunting) { updateCam(); const w = groundAt(zoomAnchor.x, zoomAnchor.y); if (w) { camS.tx = camS.goalX = clamp(camS.tx + zoomAnchor.w.x - w.x, -22, 22); camS.tz = camS.goalZ = clamp(camS.tz + zoomAnchor.w.z - w.z, -7, 7); } }
  } else { camS.zoom = camS.zoomT; zoomAnchor = null; }
  const k = G_.mode === 'hide' && G_.state !== 'menu' ? 6 : 5;
  const ease = 1 - Math.exp(-k * dt); camS.tx += (camS.goalX - camS.tx) * ease; camS.tz += (camS.goalZ - camS.tz) * ease;
  animateWorld(clock, dt); updateCam();
  // hover highlight: the person who would be picked if you clicked now
  hover = hunting && mouse.in && !ptrDown() ? pickAt(mouse.x, mouse.y) : null;
  canvas.style.cursor = G_.mode === 'hunt' && G_.state === 'play' ? (hover ? 'pointer' : ptrDown() ? 'grabbing' : 'grab') : '';
  if (hover && hover !== G_.sel) { hoverRing.visible = true; hoverRing.position.set(hover.x, 0.05, hover.z); hoverRing.scale.setScalar(1 + Math.sin(clock * 6) * 0.05); } else hoverRing.visible = false;
  if (++Q.frameNo % Q.shEvery === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  if (G_.sel && hunting) placeTag(G_.sel); else if (hover && hunting) placeTag(hover); else $('#tag').hidden = true;
}
let ptrDownN = 0; const ptrDown = () => ptrDownN > 0;
function init() {
  const seed = +(new URLSearchParams(location.search).get('seed') || 0); if (seed) rng = mulberry(seed);
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
    $('#menu').innerHTML = '<div class="sheet"><h2>جهازك ما يدعم الرسم ثلاثي الأبعاد</h2><p>جرّب متصفحًا ثانيًا مثل Chrome.</p></div>'; return;
  }
  renderer.setClearColor(0x2a1a3d); renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x2a1a3d, 70, 150);
  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 300);
  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x7a5a8a, 0.78));
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.0); sun.position.set(-10, 24, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -36; sc.right = 36; sc.top = 24; sc.bottom = -24; sc.near = 4; sc.far = 70; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const warm = new THREE.PointLight(0xffb36b, 0.6, 48); warm.position.set(0, 6, 0); scene.add(warm);
  geos(); buildOffice();
  ring = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5; ring.visible = false; scene.add(ring);
  hoverRing = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.8, depthTest: false })); hoverRing.rotation.x = -Math.PI / 2; hoverRing.renderOrder = 5; hoverRing.visible = false; scene.add(hoverRing);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0x55d98d, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 5; m.visible = false; scene.add(m); hintRings.push({ m, c: null, until: 0 }); }
  setupInput(); resize();
  spawnHunt(13, 0, {}); G_.hiders = [];                      // ambient office behind the menu
  for (let i = 0; i < 60; i++) step(0.25);
  showMenu();
  requestAnimationFrame(frame);
}
init();
window.__hunt = {
  get chars() { return chars; }, get G() { return G_; }, get camS() { return camS; }, get player() { return player; }, P, HUNT_ROUNDS, HIDE_ROUNDS, TELLS, SEATS, NODES, POI, COLL, MEET, LOUNGE, DESKS,
  get scene() { return scene; }, get camera() { return camera; }, step, startGame, startRound, accuse, select, hunterAccuse, playerAction, seatOcc, dijkstra, nearestNode, resolveMove, setRng(s) { rng = mulberry(s); },
  screenPos(i) { const c = typeof i === 'number' ? chars[i] : i, v = new THREE.Vector3(c.x, 1.3, c.z).project(camera), r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
  Q, mouse, pickAt, groundAt, segClear, pointFree, get hover() { return hover; }, get impIndex() { return chars.findIndex(c => c.isImp); }, get info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
};
