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
  const w = window.innerWidth, h = window.innerHeight; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
function pickAt(cx, cy) {
  const r = canvas.getBoundingClientRect(), nx = ((cx - r.left) / r.width) * 2 - 1, ny = -((cy - r.top) / r.height) * 2 + 1;
  const ray = new THREE.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, camera);
  const hits = ray.intersectObjects(hitMeshes.filter(h => !h.userData.char.out), false); return hits.length ? hits[0].object.userData.char : null;
}
const ZMIN = 0.4, ZMAX = 1.7;
function setupInput() {
  const ptr = new Map(); let moved = 0, pinch = 0, downAt = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 1) { moved = 0; downAt = performance.now(); } if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; } });
  canvas.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    if (ptr.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y; moved += Math.hypot(dx, dy);
      if (moved > 7 && G_.mode === 'hunt') { const k = baseDist() * camS.zoom * 0.0016; camS.goalX -= (dx * Math.cos(camS.yaw) - dy * Math.sin(camS.yaw)) * k; camS.goalZ -= (-dx * Math.sin(camS.yaw) - dy * Math.cos(camS.yaw)) * k; camS.goalX = clamp(camS.goalX, -22, 22); camS.goalZ = clamp(camS.goalZ, -7, 7); camS.tx = camS.goalX; camS.tz = camS.goalZ; }
    } else if (ptr.size === 2) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0) camS.zoom = clamp(camS.zoom * pinch / d, ZMIN, ZMAX); pinch = d; }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = e => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (p && ptr.size === 0 && moved <= 7 && performance.now() - downAt < 600) { if (G_.state === 'play' && G_.mode === 'hunt') select(pickAt(e.clientX, e.clientY)); } if (ptr.size < 2) pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); camS.zoom = clamp(camS.zoom * (e.deltaY > 0 ? 1.08 : 1 / 1.08), ZMIN, ZMAX); }, { passive: false });
  $('#bL').onclick = () => { camS.yaw = clamp(camS.yaw - 0.25, -0.9, 0.9); }; $('#bR').onclick = () => { camS.yaw = clamp(camS.yaw + 0.25, -0.9, 0.9); };
  $('#bIn').onclick = () => { camS.zoom = clamp(camS.zoom / 1.2, ZMIN, ZMAX); }; $('#bOut').onclick = () => { camS.zoom = clamp(camS.zoom * 1.2, ZMIN, ZMAX); };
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
let last = 0, clock = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!renderer) return;
  const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; clock += dt;
  step(dt);
  // hunt mode: keyboard panning
  if (G_.mode === 'hunt' && G_.state === 'play') {
    const ax = (P.keys.d || P.keys.ArrowRight ? 1 : 0) - (P.keys.a || P.keys.ArrowLeft ? 1 : 0), az = (P.keys.s || P.keys.ArrowDown ? 1 : 0) - (P.keys.w || P.keys.ArrowUp ? 1 : 0);
    if (ax || az) { const sp = 14 * dt * camS.zoom; camS.goalX = clamp(camS.goalX + ax * sp, -22, 22); camS.goalZ = clamp(camS.goalZ + az * sp, -7, 7); }
  }
  if (G_.state === 'menu') { camS.yaw = Math.sin(clock * 0.12) * 0.18; camS.zoom = 0.95; camS.goalX = Math.sin(clock * 0.07) * 8; camS.goalZ = 0.4; }
  const k = G_.mode === 'hide' && G_.state !== 'menu' ? 6 : 4;
  camS.tx += (camS.goalX - camS.tx) * Math.min(1, dt * k); camS.tz += (camS.goalZ - camS.tz) * Math.min(1, dt * k);
  animateWorld(clock, dt); updateCam(); renderer.render(scene, camera);
  if (G_.sel && G_.state === 'play' && G_.mode === 'hunt') placeTag(G_.sel); else $('#tag').hidden = true;
}
function init() {
  const seed = +(new URLSearchParams(location.search).get('seed') || 0); if (seed) rng = mulberry(seed);
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
    $('#menu').innerHTML = '<div class="sheet"><h2>جهازك ما يدعم الرسم ثلاثي الأبعاد</h2><p>جرّب متصفحًا ثانيًا مثل Chrome.</p></div>'; return;
  }
  renderer.setClearColor(0x2a1a3d); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x2a1a3d, 70, 150);
  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 300);
  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x7a5a8a, 0.78));
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.0); sun.position.set(-10, 24, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -36; sc.right = 36; sc.top = 24; sc.bottom = -24; sc.near = 4; sc.far = 70; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const warm = new THREE.PointLight(0xffb36b, 0.6, 48); warm.position.set(0, 6, 0); scene.add(warm);
  geos(); buildOffice();
  ring = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5; ring.visible = false; scene.add(ring);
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
  get impIndex() { return chars.findIndex(c => c.isImp); }, get info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
};
