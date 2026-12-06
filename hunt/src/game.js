'use strict';
const THREE = window.THREE;
const $ = s => document.querySelector(s);

/* ================= helpers ================= */
let rng = Math.random;
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = (a, b) => a + rng() * (b - a);
const ri = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(rng() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ================= sound ================= */
let AC = null;
function beep(f, d = 0.12, type = 'sine', vol = 0.14, when = 0) {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime + when, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  win() { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.18, 'triangle', 0.17, i * 0.09)); },
  wrong() { beep(170, 0.26, 'sawtooth', 0.12); beep(120, 0.3, 'sawtooth', 0.1, 0.1); },
  lose() { [392, 330, 262, 196].forEach((f, i) => beep(f, 0.22, 'triangle', 0.15, i * 0.14)); },
  tick() { beep(920, 0.05, 'square', 0.05); },
  pick() { beep(660, 0.06, 'triangle', 0.09); },
  start() { [392, 523, 659].forEach((f, i) => beep(f, 0.12, 'triangle', 0.13, i * 0.07)); },
};

/* ================= the office (a small navigation graph) ================= */
const FLOOR = { w: 28, d: 22 };
const COLX = [-9.6, -6.4, -3.2, 3.2, 6.4, 9.6];
const LANE_Z = { N: -5.2, S: 5.2 };
const SIDE_X = 11.6;
// desk rows: occupant sits on the lane side, back to the lane's far side
const ROWS = [
  { desk: -7.5, seat: -6.3, lane: 'N', yaw: Math.PI, dir: 1 },
  { desk: -2.9, seat: -4.1, lane: 'N', yaw: 0, dir: -1 },
  { desk: 2.9, seat: 4.1, lane: 'S', yaw: Math.PI, dir: 1 },
  { desk: 7.5, seat: 6.3, lane: 'S', yaw: 0, dir: -1 },
];
const NODES = [], ADJ = [];
const addNode = (x, z) => { NODES.push({ x, z }); ADJ.push([]); return NODES.length - 1; };
const link = (a, b) => { ADJ[a].push(b); ADJ[b].push(a); };
const nodeAt = {};
const key = (x, z) => x + ',' + z;
function mk(x, z) { const k = key(x, z); if (nodeAt[k] === undefined) nodeAt[k] = addNode(x, z); return nodeAt[k]; }
(function buildGraph() {
  const laneXs = [-SIDE_X, ...COLX.slice(0, 3), 0, ...COLX.slice(3), SIDE_X];
  for (const lz of [LANE_Z.N, LANE_Z.S]) for (let i = 0; i < laneXs.length - 1; i++) link(mk(laneXs[i], lz), mk(laneXs[i + 1], lz));
  const mainXs = [-SIDE_X, -7, -3.5, 0, 3.5, 7, SIDE_X];
  for (let i = 0; i < mainXs.length - 1; i++) link(mk(mainXs[i], 0), mk(mainXs[i + 1], 0));
  link(mk(0, -9), mk(0, LANE_Z.N)); link(mk(0, LANE_Z.N), mk(0, 0)); link(mk(0, 0), mk(0, LANE_Z.S)); link(mk(0, LANE_Z.S), mk(0, 9));
  for (const sx of [-SIDE_X, SIDE_X]) { link(mk(sx, LANE_Z.N), mk(sx, 0)); link(mk(sx, 0), mk(sx, LANE_Z.S)); }
})();
const POI = {
  print: { node: nodeAt[key(SIDE_X, 0)], at: [SIDE_X + 1.5, 0], label: 'الطابعة' },
  water: { node: nodeAt[key(-SIDE_X, 0)], at: [-(SIDE_X + 1.5), 0], label: 'مبرّدة الماء' },
  cabinet: { node: nodeAt[key(0, -9)], at: [0, -10.2], label: 'الأرشيف' },
  coffee: { node: nodeAt[key(0, 9)], at: [0, 10.2], label: 'القهوة' },
};
const SEATS = [];
for (const row of ROWS) for (const x of COLX) SEATS.push({ x, z: row.seat, yaw: row.yaw, desk: row.desk, dir: row.dir, access: nodeAt[key(x, LANE_Z[row.lane])] });
function dijkstra(from, to) {
  const dist = NODES.map(() => Infinity), prev = NODES.map(() => -1), done = NODES.map(() => false);
  dist[from] = 0;
  for (let n = 0; n < NODES.length; n++) {
    let u = -1; for (let i = 0; i < NODES.length; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    done[u] = true; if (u === to) break;
    for (const v of ADJ[u]) { const w = Math.hypot(NODES[u].x - NODES[v].x, NODES[u].z - NODES[v].z); if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; } }
  }
  const path = []; for (let u = to; u >= 0; u = prev[u]) path.push(u); return path.reverse();
}
function nearestNode(x, z) { let b = 0, bd = 1e9; NODES.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; b = i; } }); return b; }

/* ================= scene ================= */
const canvas = $('#gl');
let renderer = null, scene, camera, hitMeshes = [], ring, hintRings = [];
const camS = { yaw: 0.0, pitch: 1.0, zoom: 1.0, tx: 0, tz: 0.4, goalX: 0, goalZ: 0.4 };
const MAT = {};
const mat = (c, o = {}) => { const k = c + JSON.stringify(o); return MAT[k] || (MAT[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0, ...o })); };
const GEO = {};
function geos() {
  if (GEO.sphere) return GEO;
  GEO.sphere = new THREE.SphereGeometry(1, 18, 14);
  GEO.torso = new THREE.CapsuleGeometry(0.36, 0.4, 4, 12);
  GEO.arm = new THREE.CapsuleGeometry(0.1, 0.3, 4, 8);
  GEO.leg = new THREE.CapsuleGeometry(0.14, 0.28, 4, 8);
  GEO.box = new THREE.BoxGeometry(1, 1, 1);
  GEO.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  GEO.cone = new THREE.ConeGeometry(1, 1, 12);
  GEO.cap = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  GEO.circle = new THREE.CircleGeometry(1, 20);
  GEO.ring = new THREE.RingGeometry(0.75, 0.95, 32);
  GEO.torus = new THREE.TorusGeometry(1, 0.14, 8, 18);
  return GEO;
}
function M(geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; }

function carpetTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#56809e'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#6190ae'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64);
  const t = new THREE.CanvasTexture(c); t.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(FLOOR.w / 4, FLOOR.d / 4); return t;
}
function buildOffice() {
  const G = geos(), g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.w, FLOOR.d), new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; g.add(floor);
  // aisles (lighter stripes)
  const stripe = (w, d, x, z) => { const s = M(G.box, mat(0x9fbdd1, { roughness: 0.95 }), x, 0.02, z, w, 0.03, d); g.add(s); };
  stripe(FLOOR.w - 1, 2.6, 0, 0); stripe(2.4, FLOOR.d - 1, 0, 0); stripe(FLOOR.w - 4, 1.5, 0, LANE_Z.N); stripe(FLOOR.w - 4, 1.5, 0, LANE_Z.S);
  // walls (cutaway: back and left only)
  const wallMat = mat(0xf2d3b3, { roughness: 0.9 }), trim = mat(0xc98a5b);
  g.add(M(G.box, wallMat, 0, 1.6, -FLOOR.d / 2, FLOOR.w, 3.2, 0.4));
  g.add(M(G.box, wallMat, -FLOOR.w / 2, 0.9, 0, 0.4, 1.8, FLOOR.d));
  g.add(M(G.box, mat(0x5b3f78), 0, -0.62, 0, FLOOR.w + 1.2, 1.1, FLOOR.d + 1.2)); // thick base: the office is a small diorama
  g.add(M(G.box, trim, 0, 0.18, -FLOOR.d / 2 + 0.22, FLOOR.w, 0.36, 0.1)); g.add(M(G.box, trim, -FLOOR.w / 2 + 0.22, 0.18, 0, 0.1, 0.36, FLOOR.d));
  // windows on the back wall + a clock
  for (const x of [-9, -3, 3, 9]) { g.add(M(G.box, mat(0x8fd3ff, { emissive: 0x4aa8e8, emissiveIntensity: 0.55, roughness: 0.3 }), x, 1.9, -FLOOR.d / 2 + 0.24, 4.0, 1.5, 0.08)); g.add(M(G.box, mat(0xffffff), x, 1.9, -FLOOR.d / 2 + 0.28, 0.12, 1.5, 0.08)); }
  // string lights along the back wall
  for (let i = 0; i < 20; i++) { const x = -12.8 + i * 1.35, y = 3.0 - Math.sin(i * 0.5) * 0.12; g.add(M(G.sphere, mat(pick([0xffe08a, 0xff9ec4, 0x9ee7ff]), { emissive: 0xffd36b, emissiveIntensity: 0.9 }), x, y, -FLOOR.d / 2 + 0.36, 0.12, 0.12, 0.12)); }
  // desks + chairs + monitors
  for (const s of SEATS) {
    const wood = mat(0xc88a52), leg = mat(0x7a4b2a);
    g.add(M(G.box, wood, s.x, 0.78, s.desk, 2.5, 0.12, 1.25));
    g.add(M(G.box, leg, s.x - 1.1, 0.38, s.desk, 0.1, 0.76, 1.1)); g.add(M(G.box, leg, s.x + 1.1, 0.38, s.desk, 0.1, 0.76, 1.1));
    const mon = M(G.box, mat(0x2b2f3a), s.x, 1.25, s.desk - s.dir * 0.2, 0.95, 0.6, 0.07); mon.rotation.y = s.dir > 0 ? 0 : Math.PI; g.add(mon);
    const scr = M(G.box, mat(0x9fe8ff, { emissive: 0x3aa0d0, emissiveIntensity: 0.6 }), s.x, 1.25, s.desk - s.dir * 0.2 + s.dir * 0.045, 0.85, 0.5, 0.02); g.add(scr);
    g.add(M(G.cyl, mat(0x2b2f3a), s.x, 0.9, s.desk - s.dir * 0.2, 0.12, 0.2, 0.12));
    g.add(M(G.box, mat(0xe9e9f0), s.x, 0.86, s.desk + s.dir * 0.3, 0.6, 0.04, 0.22));
    // chair
    const chair = new THREE.Group(); chair.position.set(s.x, 0, s.z);
    chair.add(M(G.cyl, mat(0x2d3350), 0, 0.18, 0, 0.3, 0.36, 0.3)); chair.add(M(G.cyl, mat(pick([0xff5d73, 0x3d8bff, 0x33c481, 0xffc233, 0x9b6bff])), 0, 0.55, 0, 0.5, 0.12, 0.5));
    const back = M(G.box, mat(0x2d3350), 0, 1.0, -s.dir * -0.0, 0.7, 0.8, 0.1); back.position.z = (s.desk > s.z ? -1 : 1) * 0.28; chair.add(back);
    g.add(chair);
  }
  // props
  const plant = (x, z, h = 1) => { g.add(M(G.cyl, mat(0xb4623b), x, 0.3, z, 0.38, 0.6, 0.38)); g.add(M(G.sphere, mat(0x3fae4a), x, 0.95 * h, z, 0.55, 0.6 * h, 0.55)); g.add(M(G.sphere, mat(0x57c860), x + 0.15, 1.3 * h, z - 0.1, 0.38, 0.4, 0.38)); };
  plant(-13.2, -9.8, 1.2); plant(13.2, -9.8, 1.2); plant(-13.2, 9.8); plant(13.2, 9.8); plant(-2.2, -10.3); plant(2.2, 10.4);
  const PX = SIDE_X + 1.5;
  g.add(M(G.box, mat(0xe9e9f0), PX, 0.7, 0, 1.2, 1.4, 1.5)); g.add(M(G.box, mat(0x555a6a), PX, 1.45, 0, 1.0, 0.18, 1.2)); g.add(M(G.box, mat(0x57d68d, { emissive: 0x22aa55, emissiveIntensity: 0.9 }), PX - 0.62, 1.0, 0.5, 0.05, 0.08, 0.1)); // printer
  g.add(M(G.cyl, mat(0xdff3ff), -PX, 0.6, 0, 0.45, 1.2, 0.45)); g.add(M(G.sphere, mat(0x7ec9ff, { transparent: true, opacity: 0.85 }), -PX, 1.5, 0, 0.42, 0.42, 0.42)); // cooler
  g.add(M(G.box, mat(0x8d949f), 0, 0.9, -10.3, 3.2, 1.8, 0.9)); for (let i = 0; i < 4; i++) g.add(M(G.box, mat(0xb9bfca), -1.1 + i * 0.75, 1.2, -9.82, 0.6, 1.2, 0.04)); // archive
  g.add(M(G.box, mat(0x3a3a4a), 0, 0.7, 10.3, 1.5, 1.4, 0.9)); g.add(M(G.box, mat(0xff8a5c), 0, 1.5, 10.3, 1.1, 0.4, 0.8)); // coffee machine
  for (const [x, z, c] of [[-6, 0, 0xff8aa1], [6, 0, 0x8ab6ff]]) { g.add(M(G.cyl, mat(c), x, 0.05, z, 1.4, 0.1, 1.4)); } // rugs on the main aisle
  scene.add(g);
}

/* ================= characters ================= */
const SKIN = [0xffd2a8, 0xf2b98f, 0xd89a6b, 0xa86e46, 0x7a4a2d];
const SHIRT = [0xff5d73, 0x3d8bff, 0x33c481, 0xffc233, 0x9b6bff, 0xff8a3d, 0x2ec4b6, 0xe85d9e];
const PANTS = [0x2c3e66, 0x3b3b4f, 0x5a4632, 0x234d4a, 0x4a2c5a];
const HAIR = [0x2b1b12, 0x5a3a22, 0xc98a3f, 0xe8c15a, 0x1a1a1a, 0xb0452f, 0x7a7a7a];
const SHIRT_NAME = { [SHIRT[0]]: 'أحمر', [SHIRT[1]]: 'أزرق', [SHIRT[2]]: 'أخضر', [SHIRT[3]]: 'أصفر', [SHIRT[4]]: 'بنفسجي', [SHIRT[5]]: 'برتقالي', [SHIRT[6]]: 'تركوازي', [SHIRT[7]]: 'وردي' };
const NAMES = ['ماجد', 'سارة', 'خالد', 'نورة', 'فهد', 'ريم', 'سلطان', 'لمى', 'ناصر', 'هند', 'يوسف', 'دانة', 'بدر', 'جود', 'تركي', 'شهد', 'عمر', 'رزان', 'زياد', 'منيرة', 'سعود', 'أسيل', 'نواف', 'العنود'];
function makeLook(i) {
  return { skin: pick(SKIN), shirt: SHIRT[i % SHIRT.length], pants: pick(PANTS), hair: pick(HAIR), style: pick(['short', 'short', 'bun', 'cap', 'beanie', 'bald', 'curly']), glasses: rng() < 0.28, tie: rng() < 0.22, capCol: pick([0xff3b30, 0x2f6bff, 0x222222, 0x23b36a]) };
}
function buildChar(look) {
  const G = geos(), g = new THREE.Group(), skin = mat(look.skin);
  const parts = {};
  g.add(M(G.torso, mat(look.shirt), 0, 1.0, 0));
  if (look.tie) g.add(M(G.box, mat(0xd33a4e), 0, 1.1, 0.34, 0.12, 0.5, 0.04));
  const head = new THREE.Group(); head.position.y = 1.72; g.add(head); parts.head = head;
  head.add(M(G.sphere, skin, 0, 0, 0, 0.52, 0.5, 0.5));
  head.add(M(G.sphere, skin, -0.52, 0, 0, 0.09, 0.12, 0.09)); head.add(M(G.sphere, skin, 0.52, 0, 0, 0.09, 0.12, 0.09));
  head.add(M(G.sphere, mat(0xffffff), -0.18, 0.06, 0.4, 0.11, 0.13, 0.08)); head.add(M(G.sphere, mat(0xffffff), 0.18, 0.06, 0.4, 0.11, 0.13, 0.08));
  const pl = M(G.sphere, mat(0x1b1b22), -0.18, 0.05, 0.47, 0.055, 0.075, 0.04), pr = M(G.sphere, mat(0x1b1b22), 0.18, 0.05, 0.47, 0.055, 0.075, 0.04);
  head.add(pl); head.add(pr); parts.pupils = [pl, pr];
  const mouth = M(G.sphere, mat(0x9a2f3f), 0, -0.2, 0.46, 0.14, 0.07, 0.05); head.add(mouth); parts.mouth = mouth;
  head.add(M(G.sphere, mat(0xff9aa8, { transparent: true, opacity: 0.5 }), -0.3, -0.1, 0.42, 0.08, 0.05, 0.03)); head.add(M(G.sphere, mat(0xff9aa8, { transparent: true, opacity: 0.5 }), 0.3, -0.1, 0.42, 0.08, 0.05, 0.03));
  const hair = mat(look.hair);
  if (look.style === 'short') { const c = M(G.cap, hair, 0, 0.06, -0.03, 0.55, 0.5, 0.54); c.rotation.x = -0.3; head.add(c); }
  if (look.style === 'bun') { const c = M(G.cap, hair, 0, 0.06, -0.03, 0.55, 0.5, 0.54); c.rotation.x = -0.3; head.add(c); head.add(M(G.sphere, hair, 0, 0.58, -0.1, 0.2, 0.2, 0.2)); }
  if (look.style === 'curly') for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; head.add(M(G.sphere, hair, Math.cos(a) * 0.38, 0.4 + (i % 2) * 0.05, Math.sin(a) * 0.38 - 0.05, 0.2, 0.2, 0.2)); }
  if (look.style === 'cap') { const cm = mat(look.capCol); const c = M(G.cap, cm, 0, 0.08, -0.02, 0.56, 0.52, 0.55); c.rotation.x = -0.2; head.add(c); head.add(M(G.box, mat(0xffffff), 0, 0.2, 0.52, 0.55, 0.05, 0.35)); }
  if (look.style === 'beanie') { head.add(M(G.cap, mat(look.capCol), 0, 0.1, 0, 0.57, 0.6, 0.56)); head.add(M(G.sphere, mat(0xffffff), 0, 0.68, 0, 0.12, 0.12, 0.12)); }
  if (look.glasses) { const gm = mat(0x1b1b22); const a = M(G.torus, gm, -0.18, 0.06, 0.46, 0.14, 0.14, 0.14), b = M(G.torus, gm, 0.18, 0.06, 0.46, 0.14, 0.14, 0.14); head.add(a); head.add(b); }
  const mkArm = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.46, 1.36, 0); p.add(M(G.arm, mat(look.shirt), 0, -0.26, 0)); const hand = M(G.sphere, skin, 0, -0.52, 0, 0.12, 0.12, 0.12); p.add(hand); g.add(p); return { p, hand }; };
  const al = mkArm(-1), ar = mkArm(1); parts.armL = al.p; parts.armR = ar.p; parts.handR = ar.hand;
  const mkLeg = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.17, 0.66, 0); p.add(M(G.leg, mat(look.pants), 0, -0.22, 0)); p.add(M(G.sphere, mat(0x2a2a33), 0, -0.45, 0.07, 0.15, 0.1, 0.22)); g.add(p); return p; };
  parts.legL = mkLeg(-1); parts.legR = mkLeg(1);
  const shadow = M(G.circle, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.03, 0, 0.62, 0.62, 0.62); shadow.rotation.x = -Math.PI / 2; g.add(shadow);
  // carried things
  const hold = new THREE.Group(); hold.position.set(0, -0.52, 0.12); ar.p.add(hold); parts.hold = hold;
  const paper = M(G.box, mat(0xffffff), 0, 0, 0.18, 0.4, 0.03, 0.52); paper.rotation.x = 0.3; paper.visible = false;
  const cup = M(G.cyl, mat(0xf2f2f2), 0, 0.02, 0.05, 0.08, 0.2, 0.08); cup.visible = false;
  const folder = M(G.box, mat(0xf2c14e), 0, 0, 0.18, 0.4, 0.06, 0.5); folder.visible = false;
  hold.add(paper); hold.add(cup); hold.add(folder); parts.items = { paper, cup, folder };
  const hit = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ visible: false })); hit.scale.set(0.95, 1.2, 0.95); hit.position.y = 1.2; g.add(hit);
  return { g, parts, hit };
}

/* ================= people logic ================= */
const TELLS = {
  freeze: 'كان يتجمّد في الممر ويلتفت عليك',
  speed: 'كان يمشي بسرعة مختلفة عن البقية',
  noPrint: 'كان يروح للطابعة ويرجع بدون ورقة',
  hesitate: 'كان يتردد ويتلفت قبل ما يجلس',
  sway: 'كان يلتفت عليك وهو يشتغل',
  wander: 'كان يتمشّى بدون هدف',
};
let chars = [];
function newChar(i, seatIdx, look, isImp, tell) {
  const built = buildChar(look), seat = SEATS[seatIdx];
  const c = {
    i, name: NAMES[i % NAMES.length], look, g: built.g, parts: built.parts, hit: built.hit, seatIdx, isImp, tell: tell || {},
    x: seat.x, z: seat.z, yaw: seat.yaw, yawT: seat.yaw, sitting: true, steps: [{ k: 'work', t: rnd(0.4, 9) }], t: rnd(0, 20), speed: rnd(1.75, 2.0) * (isImp && tell && tell.speed ? tell.speed : 1),
    frozen: 0, nextFreeze: rnd(2, 5), look: null, lookT: 0, carry: null, confused: 0, bubble: null, headY: 0,
  };
  c.look = look; built.hit.userData.char = c;
  return c;
}
const camPos = () => ({ x: camera.position.x, z: camera.position.z });
function faceCam(c) { const p = camPos(); c.yawT = Math.atan2(p.x - c.x, p.z - c.z); }
function setCarry(c, item) { c.carry = item; for (const k in c.parts.items) c.parts.items[k].visible = k === item; }
function route(c, node) {
  const from = nearestNode(c.x, c.z), p = dijkstra(from, node);
  return p.map((n, idx) => [NODES[n].x + (idx === 0 || idx === p.length - 1 ? 0 : rnd(-0.35, 0.35)), NODES[n].z + (idx === 0 || idx === p.length - 1 ? 0 : rnd(-0.35, 0.35))]);
}
function planTask(c) {
  const steps = [], seat = SEATS[c.seatIdx], r = rng();
  let errand = r < 0.34 ? 'print' : r < 0.6 ? 'coffee' : r < 0.78 ? 'water' : r < 0.9 ? 'cabinet' : 'work';
  if (c.isImp && c.tell.wander && rng() < 0.4) errand = 'wander';
  if (errand === 'work') steps.push({ k: 'work', t: rnd(6, 12) });
  else if (errand === 'wander') { steps.push({ k: 'stand' }, { k: 'go', node: ri(0, NODES.length - 1) }, { k: 'wait', t: rnd(0.8, 1.6) }, { k: 'seat' }, { k: 'work', t: rnd(2, 5) }); }
  else {
    const item = { print: 'paper', coffee: 'cup', water: 'cup', cabinet: 'folder' }[errand];
    steps.push({ k: 'work', t: rnd(4, 9) }, { k: 'stand' }, { k: 'go', node: POI[errand].node }, { k: 'wait', t: rnd(2, 3.4), face: POI[errand].at });
    if (!(errand === 'print' && c.isImp && c.tell.noPrint)) steps.push({ k: 'carry', item });
    steps.push({ k: 'seat' }, { k: 'work', t: rnd(3, 6) }, { k: 'drop' });
  }
  c.steps = steps;
}
function walkAnim(c, dt, moving) {
  const p = c.parts;
  if (moving) {
    c.wt = (c.wt || 0) + dt * c.speed * 5.4; const s = Math.sin(c.wt);
    p.legL.rotation.x = s * 0.75; p.legR.rotation.x = -s * 0.75; p.armL.rotation.x = -s * 0.6; p.armR.rotation.x = c.carry ? -1.0 : s * 0.6;
    c.g.position.y = Math.abs(Math.sin(c.wt)) * 0.07;
  } else {
    p.legL.rotation.x += (0 - p.legL.rotation.x) * Math.min(1, dt * 10); p.legR.rotation.x += (0 - p.legR.rotation.x) * Math.min(1, dt * 10);
    p.armL.rotation.x += (0 - p.armL.rotation.x) * Math.min(1, dt * 10); p.armR.rotation.x += ((c.carry ? -1.0 : 0) - p.armR.rotation.x) * Math.min(1, dt * 10);
    c.g.position.y = Math.sin(c.t * 2.2) * 0.012;
  }
}
function sitAnim(c, dt, typing) {
  const p = c.parts, k = Math.min(1, dt * 12);
  p.legL.rotation.x += (-1.45 - p.legL.rotation.x) * k; p.legR.rotation.x += (-1.45 - p.legR.rotation.x) * k;
  const ty = typing ? -1.05 + Math.sin(c.t * 11) * 0.1 : -0.4;
  p.armL.rotation.x += (ty - p.armL.rotation.x) * k; p.armR.rotation.x += ((typing ? -1.05 + Math.sin(c.t * 11 + 1.7) * 0.1 : -0.4) - p.armR.rotation.x) * k;
  c.g.position.y = -0.3;
}
function headLook(c, dt, lookCam) {
  let target = 0;
  if (lookCam) { faceCam(c); const d = angDiff(c.yawT, c.yaw); target = clamp(d, -1.3, 1.3); c.yawT = c.yaw + (d - target); }
  else target = Math.sin(c.t * 0.9 + c.i) * 0.25 * (c.sitting ? 0.5 : 0.3);
  c.headY += (target - c.headY) * Math.min(1, dt * 7);
  c.parts.head.rotation.y = c.headY;
}
function update(c, dt) {
  c.t += dt;
  if (c.confused > 0) { c.confused -= dt; c.parts.head.rotation.z = Math.sin(c.t * 22) * 0.25; } else c.parts.head.rotation.z *= 0.8;
  let moving = false, typing = false, lookCam = false;
  if (c.frozen > 0) {
    c.frozen -= dt; faceCam(c); lookCam = true; walkAnim(c, dt, false);
  } else {
    const st = c.steps[0];
    if (!st) planTask(c);
    else if (st.k === 'work') {
      if (!c.sitting) { c.x = SEATS[c.seatIdx].x; c.z = SEATS[c.seatIdx].z; c.sitting = true; c.yawT = SEATS[c.seatIdx].yaw; }
      typing = true; st.t -= dt; c.yawT = SEATS[c.seatIdx].yaw;
      if (c.isImp && c.tell.sway) { c.lookT -= dt; if (c.lookT < -rnd(2.5, 4.5)) c.lookT = rnd(0.9, 1.6) * (0.6 + c.tell.sway); if (c.lookT > 0) lookCam = true; }
      if (st.t <= 0) c.steps.shift();
    } else if (st.k === 'stand') { c.sitting = false; c.steps.shift(); }
    else if (st.k === 'go') {
      if (!st.path) st.path = route(c, st.node);
      moving = walk(c, st, dt);
      if (!st.path.length) c.steps.shift();
    } else if (st.k === 'seat') {
      const seat = SEATS[c.seatIdx];
      if (!st.path) st.path = [...route(c, seat.access), [seat.x, seat.z]];
      if (st.path.length) { moving = walk(c, st, dt); }
      else {
        if (c.isImp && c.tell.hesitate && st.h === undefined) st.h = rnd(1.8, 2.8);
        if (st.h > 0) { st.h -= dt; c.yawT = seat.yaw + Math.sin(c.t * 2.2) * 1.2; lookCam = st.h % 1.4 > 0.7; }
        else { c.sitting = true; c.yawT = seat.yaw; c.steps.shift(); }
      }
    } else if (st.k === 'wait') {
      st.t -= dt; if (st.face) c.yawT = Math.atan2(st.face[0] - c.x, st.face[1] - c.z);
      if (st.t <= 0) c.steps.shift();
    } else if (st.k === 'carry') { setCarry(c, st.item); c.steps.shift(); }
    else if (st.k === 'drop') { setCarry(c, null); c.steps.shift(); }
    if (c.sitting && !moving) sitAnim(c, dt, typing); else walkAnim(c, dt, moving);
  }
  if (c.sitting) { c.parts.legL.rotation.x += 0; }
  c.yaw += angDiff(c.yawT, c.yaw) * Math.min(1, dt * 9);
  headLook(c, dt, lookCam);
  c.g.position.x = c.x; c.g.position.z = c.z; c.g.rotation.y = c.yaw;
  if (c.bubble) { c.bubble.position.set(c.x, 2.9, c.z); c.bubble.visible = c.confused > 0; }
}
function walk(c, st, dt) {
  // freeze tell while walking
  if (c.isImp && c.tell.freeze) { c.nextFreeze -= dt; if (c.nextFreeze <= 0) { c.frozen = rnd(1.4, 2.4) * (0.6 + c.tell.freeze); c.nextFreeze = rnd(5, 9) / (0.4 + c.tell.freeze); return false; } }
  if (!st.path.length) return false;
  const [tx, tz] = st.path[0], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), step = c.speed * dt;
  if (d <= step) { c.x = tx; c.z = tz; st.path.shift(); } else { c.x += dx / d * step; c.z += dz / d * step; c.yawT = Math.atan2(dx, dz); }
  return true;
}

/* ================= rounds ================= */
const ROUNDS = [
  { n: 9, time: 100, tells: { freeze: 1.0 }, tip: 'ركّز على اللي يتصرف مو مثل البقية' },
  { n: 13, time: 95, tells: { freeze: 0.45, speed: 1.2 }, tip: 'تفاصيل صغيرة تفضحه' },
  { n: 17, time: 90, tells: { noPrint: true, sway: 0.5 }, tip: 'راقب الطابعة' },
  { n: 20, time: 85, tells: { hesitate: true, speed: 1.14, wander: true }, tip: 'مين ما عنده شغل؟' },
  { n: 23, time: 80, tells: 'random', tip: 'الجولة الأخيرة: علامتين خفيفتين' },
];
const G_ = { state: 'menu', round: 0, hearts: 3, time: 0, total: 0, best: 0, imp: null, hintUsed: false, ready: 0, reveal: 0, sel: null, lastTellText: '', roundScore: 0 };
try { G_.best = +localStorage.getItem('dakhil-best') || 0; } catch (e) { /* storage may be blocked */ }

function clearChars() { for (const c of chars) scene.remove(c.g); chars = []; hitMeshes = []; }
function spawn(n, tells) {
  clearChars();
  const seatOrder = shuffle([...SEATS.keys()]).slice(0, n + 1), looks = shuffle([...Array(24).keys()]).slice(0, n + 1);
  const impIdx = ri(0, n);
  for (let i = 0; i <= n; i++) {
    const c = newChar(looks[i], seatOrder[i], makeLook(looks[i]), i === impIdx, i === impIdx ? tells : null);
    const sprite = makeBubble('؟!'); scene.add(sprite); c.bubble = sprite; sprite.visible = false;
    scene.add(c.g); chars.push(c); hitMeshes.push(c.hit);
    if (c.isImp) G_.imp = c;
  }
}
function makeBubble(text) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect ? g.roundRect(6, 6, 116, 70, 26) : g.rect(6, 6, 116, 70); g.fill(); g.beginPath(); g.moveTo(52, 74); g.lineTo(64, 92); g.lineTo(74, 74); g.fill();
  g.fillStyle = '#e63950'; g.font = 'bold 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 42);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); s.scale.set(1.6, 1.2, 1); s.renderOrder = 10; return s;
}
function resolveTells(spec) {
  if (spec !== 'random') return { ...spec };
  const names = shuffle(['freeze', 'speed', 'noPrint', 'hesitate', 'sway', 'wander']).slice(0, 2), t = {};
  for (const k of names) t[k] = k === 'speed' ? 1.13 : k === 'freeze' || k === 'sway' ? 0.35 : true;
  return t;
}
function tellText(t) { return Object.keys(t).map(k => TELLS[k]).join('، ') + '.'; }

function banner(html, ms = 1800) {
  const b = $('#banner'); b.innerHTML = html; b.hidden = false; clearTimeout(banner.t); banner.t = setTimeout(() => { b.hidden = true; }, ms);
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 1800); }

function startGame() { G_.total = 0; G_.round = 0; startRound(0); }
function startRound(i) {
  G_.round = i; const R = ROUNDS[i];
  const tells = resolveTells(R.tells); G_.tells = tells; G_.lastTellText = tellText(tells);
  spawn(R.n, tells);
  G_.state = 'play'; G_.hearts = 3; G_.time = R.time; G_.hintUsed = false; G_.ready = 1.4; G_.sel = null; G_.reveal = 0;
  $('#menu').hidden = true; $('#hud').hidden = false; $('#ctl').hidden = false; $('#card').hidden = true; $('#tag').hidden = true;
  camS.goalX = 0; camS.goalZ = 0.4;
  banner(`الجولة ${i + 1} من ${ROUNDS.length}<small>${R.n + 1} موظف… واحد منهم دخيل. ${R.tip}</small>`, 2600);
  sfx.start(); hud();
}
function hud() {
  $('#rnd').innerHTML = `الجولة ${G_.round + 1}<small>/ ${ROUNDS.length}</small>`;
  $('#hearts').textContent = '❤️'.repeat(G_.hearts) + '🖤'.repeat(3 - G_.hearts);
  $('#score').innerHTML = `${G_.total}<small>نقطة</small>`;
  const R = ROUNDS[G_.round], pct = clamp(G_.time / R.time, 0, 1) * 100;
  $('#timebar').firstElementChild.style.width = pct + '%'; $('#timebar').classList.toggle('low', G_.time < 15);
  $('#tl').textContent = '⏱ ' + Math.max(0, Math.ceil(G_.time));
  $('#bHint').disabled = G_.hintUsed || G_.state !== 'play';
}
function select(c) {
  if (G_.state !== 'play') return;
  G_.sel = c; sfx.pick();
  if (!c) { $('#card').hidden = true; $('#tag').hidden = true; ring.visible = false; return; }
  const col = '#' + c.look.shirt.toString(16).padStart(6, '0');
  $('#card').hidden = false;
  $('#card').innerHTML = `<span class="sw" style="background:${col}"></span><div><b>${c.name}</b><span>قميص ${SHIRT_NAME[c.look.shirt] || ''} · هل هذا هو الدخيل؟</span></div><button class="big" id="bAcc">اتّهمه 🔎</button>`;
  $('#bAcc').onclick = () => accuse(c);
}
function accuse(c) {
  if (G_.state !== 'play' || !c) return;
  if (c.isImp) return win();
  G_.hearts--; G_.time = Math.max(0, G_.time - 6); c.confused = 2.4; sfx.wrong();
  banner(`مو هو! <small>${c.name} موظف عادي… خسرت 6 ثواني</small>`, 1300);
  select(null);
  if (G_.hearts <= 0) return lose('انتهت محاولاتك');
  hud();
}
function win() {
  G_.state = 'reveal'; G_.reveal = 2.4;
  const R = ROUNDS[G_.round], pts = 500 + Math.round(G_.time) * 5 + G_.hearts * 100; G_.roundScore = pts; G_.total += pts;
  sfx.win(); banner(`مسكته! 🎉<small>${G_.imp.name} كان الدخيل · +${pts} نقطة</small>`, 2300);
  $('#card').hidden = true; ring.visible = false; G_.sel = null; hud();
  G_.imp.confused = 0; G_.focus = G_.imp;
}
function lose(why) {
  G_.state = 'reveal'; G_.reveal = 1.6; G_.lost = true; sfx.lose();
  $('#card').hidden = true; G_.sel = null; G_.focus = G_.imp; hud();
  banner(`${why} 😵<small>الدخيل هو ${G_.imp.name}</small>`, 1900);
}
function showResult(win) {
  const m = $('#menu'); m.hidden = false; $('#hud').hidden = true; $('#ctl').hidden = true; $('#tag').hidden = true; $('#card').hidden = true; $('#banner').hidden = true;
  G_.state = 'menu';
  const last = G_.round >= ROUNDS.length - 1;
  if (win && last) {
    if (G_.total > G_.best) { G_.best = G_.total; try { localStorage.setItem('dakhil-best', String(G_.best)); } catch (e) { /* ignore */ } }
    m.innerHTML = `<div class="sheet"><h1>كفو! 🏆</h1><p>كشفت الدخيل في كل الجولات.</p><div class="stats"><span class="stat">النقاط: ${G_.total}</span><span class="stat">أفضل نتيجة: ${G_.best}</span></div><div class="btns"><button class="big yellow" id="bAgain">العب من جديد</button></div></div>`;
    $('#bAgain').onclick = startGame;
  } else if (win) {
    m.innerHTML = `<div class="sheet"><h2>أحسنت! الجولة ${G_.round + 1} ✅</h2><div class="stats"><span class="stat">النقاط: ${G_.total}</span><span class="stat">أفضل نتيجة: ${G_.best}</span></div><p>الجولة الجاية فيها موظفين أكثر والعلامات أخفّ.</p><div class="btns"><button class="big yellow" id="bNext">الجولة ${G_.round + 2} ←</button></div></div>`;
    $('#bNext').onclick = () => startRound(G_.round + 1);
  } else {
    m.innerHTML = `<div class="sheet"><h2>فاتتك هالمرة 😵</h2><p>الدخيل هو <b>${G_.imp.name}</b>.</p><div class="note">💡 العلامة اللي كانت تفضحه: ${G_.lastTellText}</div><div class="stats"><span class="stat">النقاط: ${G_.total}</span></div><div class="btns"><button class="big yellow" id="bRetry">عيد الجولة ${G_.round + 1}</button><button class="big ghost" id="bHome">القائمة</button></div></div>`;
    $('#bRetry').onclick = () => startRound(G_.round); $('#bHome').onclick = showMenu;
  }
}
function showMenu() {
  const m = $('#menu'); m.hidden = false; $('#hud').hidden = true; $('#ctl').hidden = true; $('#card').hidden = true; $('#tag').hidden = true; G_.state = 'menu';
  m.innerHTML = `<div class="sheet"><h1>الدخيل</h1><p>في المكتب موظفين يشتغلون، وواحد منهم <b>لاعب متنكّر</b> يحاول يتصرف مثلهم. أنت الصياد.</p>
    <div class="how"><div><b>1</b><span>راقب الموظفين: يطبعون، يشربون قهوة، ويرجعون لمكاتبهم.</span></div><div><b>2</b><span>اللي يتصرف مو مثل البقية هو المشبوه. اضغط عليه ثم «اتّهمه».</span></div><div><b>3</b><span>عندك 3 محاولات، وكل غلطة تخسّرك 6 ثواني.</span></div></div>
    <div class="btns"><button class="big yellow" id="bPlay">ابدأ اللعب</button></div>${G_.best ? `<p>أفضل نتيجة: ${G_.best}</p>` : ''}</div>`;
  $('#bPlay').onclick = () => { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* ignore */ } startGame(); };
}

/* ================= main loop ================= */
function step(dt) {
  for (const c of chars) update(c, dt);
  if (G_.state === 'play') {
    if (G_.ready > 0) G_.ready -= dt;
    else {
      G_.time -= dt;
      if (G_.time <= 0) { G_.time = 0; lose('انتهى الوقت'); }
      if (G_.time < 10 && Math.floor(G_.time) !== Math.floor(G_.time + dt)) sfx.tick();
    }
    hud();
  } else if (G_.state === 'reveal') {
    G_.reveal -= dt;
    if (G_.reveal <= 0) showResult(!G_.lost), G_.lost = false;
  }
  // reveal ring / hints / selection ring
  const foc = G_.state === 'reveal' ? G_.focus : G_.sel;
  if (foc) { ring.visible = true; ring.position.set(foc.x, 0.06, foc.z); ring.scale.setScalar(1 + Math.sin(performance.now() / 160) * 0.08); ring.material.color.set(G_.state === 'reveal' ? 0xff4d8d : 0xffd23f); } else ring.visible = false;
  if (G_.state === 'reveal' && G_.focus) { camS.goalX = G_.focus.x * 0.6; camS.goalZ = G_.focus.z * 0.6; }
  for (const h of hintRings) if (h.until > performance.now() && h.c) { h.m.visible = true; h.m.position.set(h.c.x, 0.07, h.c.z); h.m.scale.setScalar(1.1 + Math.sin(performance.now() / 120) * 0.12); } else h.m.visible = false;
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!renderer) return;
  const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
  step(dt);
  camS.tx += (camS.goalX - camS.tx) * Math.min(1, dt * 4); camS.tz += (camS.goalZ - camS.tz) * Math.min(1, dt * 4);
  updateCam(); renderer.render(scene, camera);
  if (G_.sel && G_.state === 'play') placeTag(G_.sel); else $('#tag').hidden = true;
}
function placeTag(c) {
  const v = new THREE.Vector3(c.x, 3.0, c.z).project(camera), r = canvas.getBoundingClientRect();
  const tag = $('#tag'); tag.hidden = false; tag.textContent = c.name; tag.style.left = ((v.x + 1) / 2 * r.width) + 'px'; tag.style.top = ((1 - v.y) / 2 * r.height) + 'px';
}

/* ================= camera + input ================= */
function baseDist() {
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight), vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  const visW = clamp(14 + (aspect - 0.45) * 12, 14, 30), distW = (visW / 2) / Math.tan(hf / 2), distH = 12.5 / Math.tan(vf / 2);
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
  const hits = ray.intersectObjects(hitMeshes, false); return hits.length ? hits[0].object.userData.char : null;
}
function setupInput() {
  const ptr = new Map(); let moved = 0, pinch = 0, downAt = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 1) { moved = 0; downAt = performance.now(); } if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; } });
  canvas.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    if (ptr.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y; moved += Math.hypot(dx, dy);
      if (moved > 7) { const k = baseDist() * camS.zoom * 0.0016; camS.goalX -= (dx * Math.cos(camS.yaw) - dy * Math.sin(camS.yaw)) * k; camS.goalZ -= (-dx * Math.sin(camS.yaw) - dy * Math.cos(camS.yaw)) * k; camS.goalX = clamp(camS.goalX, -11, 11); camS.goalZ = clamp(camS.goalZ, -7, 7); camS.tx = camS.goalX; camS.tz = camS.goalZ; }
    } else if (ptr.size === 2) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0) camS.zoom = clamp(camS.zoom * pinch / d, 0.45, 1.3); pinch = d; }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = e => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (p && ptr.size === 0 && moved <= 7 && performance.now() - downAt < 600) { const c = pickAt(e.clientX, e.clientY); if (G_.state === 'play') select(c); } if (ptr.size < 2) pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); camS.zoom = clamp(camS.zoom * (e.deltaY > 0 ? 1.08 : 1 / 1.08), 0.45, 1.3); }, { passive: false });
  $('#bL').onclick = () => { camS.yaw = clamp(camS.yaw - 0.3, -1.2, 1.2); }; $('#bR').onclick = () => { camS.yaw = clamp(camS.yaw + 0.3, -1.2, 1.2); };
  $('#bIn').onclick = () => { camS.zoom = clamp(camS.zoom / 1.2, 0.45, 1.3); }; $('#bOut').onclick = () => { camS.zoom = clamp(camS.zoom * 1.2, 0.45, 1.3); };
  $('#bHint').onclick = () => {
    if (G_.hintUsed || G_.state !== 'play') return;
    G_.hintUsed = true; G_.time = Math.max(1, G_.time - 8);
    const group = shuffle(chars.filter(c => !c.isImp)).slice(0, 4).concat([G_.imp]);
    group.forEach((c, i) => { hintRings[i].c = c; hintRings[i].until = performance.now() + 4500; });
    toast('الدخيل واحد من الخمسة المحاطين'); hud();
  };
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { last = 0; });
}

/* ================= boot ================= */
function init() {
  const seed = +(new URLSearchParams(location.search).get('seed') || 0); if (seed) rng = mulberry(seed);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (e) {
    $('#menu').innerHTML = '<div class="sheet"><h2>جهازك ما يدعم الرسم ثلاثي الأبعاد</h2><p>جرّب متصفحًا ثانيًا مثل Chrome.</p></div>'; return;
  }
  renderer.setClearColor(0x2a1a3d);
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x2a1a3d, 60, 120);
  camera = new THREE.PerspectiveCamera(38, 1, 0.5, 200);
  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x7a5a8a, 0.85));
  const sun = new THREE.DirectionalLight(0xfff2dd, 0.95); sun.position.set(-8, 18, 10); scene.add(sun);
  const warm = new THREE.PointLight(0xffb36b, 0.7, 40); warm.position.set(0, 6, 0); scene.add(warm);
  geos(); buildOffice();
  ring = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5; ring.visible = false; scene.add(ring);
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0x55d98d, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 5; m.visible = false; scene.add(m); hintRings.push({ m, c: null, until: 0 }); }
  setupInput(); resize();
  spawn(10, {}); G_.imp.isImp = false; G_.imp = null; // ambient office behind the menu
  for (let i = 0; i < 40; i++) step(0.25);
  showMenu();
  requestAnimationFrame(frame);
}
init();
window.__hunt = {
  get chars() { return chars; }, get G() { return G_; }, get camS() { return camS; }, ROUNDS, TELLS, step, startGame, startRound, accuse, select, SEATS, NODES, POI,
  screenPos(i) { const c = chars[i], v = new THREE.Vector3(c.x, 1.3, c.z).project(camera), r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
  get impIndex() { return chars.findIndex(c => c.isImp); },
};
