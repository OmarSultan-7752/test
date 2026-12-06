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
const gauss = () => (rng() + rng() + rng() - 1.5) / 0.5;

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
  task() { beep(740, 0.07, 'triangle', 0.1); beep(990, 0.09, 'triangle', 0.1, 0.07); },
  alert() { beep(980, 0.1, 'square', 0.07); beep(760, 0.12, 'square', 0.07, 0.11); },
  caught() { beep(300, 0.18, 'sawtooth', 0.13); beep(220, 0.3, 'sawtooth', 0.12, 0.16); },
};

/* ================= the office layout: a hall in the middle and a wing on each side ================= */
const FLOOR = { w: 54, d: 22 }, HALL = 14;
const COLX = [-9.6, -6.4, -3.2, 3.2, 6.4, 9.6];
const LANE_Z = { N: -5.2, S: 5.2 };
const SIDE_X = 11.6;
// desk rows: the occupant sits on the lane side
const ROWS = [
  { desk: -7.5, seat: -6.3, lane: 'N', yaw: Math.PI, dir: 1 },
  { desk: -2.9, seat: -4.1, lane: 'N', yaw: 0, dir: -1 },
  { desk: 2.9, seat: 4.1, lane: 'S', yaw: Math.PI, dir: 1 },
  { desk: 7.5, seat: 6.3, lane: 'S', yaw: 0, dir: -1 },
];
const EXN = [17, 18.6, 20.2, 21.8, 23.4];           // east wing corridor stops
const WXN = [-17, -19, -21.5, -24];                  // west wing corridor stops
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
  // east wing (meeting room + lounge) through the doorway
  let prev = mk(SIDE_X, 0); for (const x of [HALL, ...EXN]) { const n = mk(x, 0); link(prev, n); prev = n; }
  // west wing (kitchen) through the doorway
  prev = mk(-SIDE_X, 0); for (const x of [-HALL, ...WXN]) { const n = mk(x, 0); link(prev, n); prev = n; }
  link(mk(-19, 0), mk(-19, -9));
})();
const POI = {
  print: { node: nodeAt[key(SIDE_X, LANE_Z.N)], at: [SIDE_X + 1.5, LANE_Z.N], label: 'الطابعة', item: 'paper', emoji: '📄' },
  water: { node: nodeAt[key(-SIDE_X, LANE_Z.S)], at: [-(SIDE_X + 1.5), LANE_Z.S], label: 'المبرّدة', item: 'cup', emoji: '💧' },
  cabinet: { node: nodeAt[key(0, -9)], at: [0, -10.2], label: 'الأرشيف', item: 'folder', emoji: '📁' },
  coffee: { node: nodeAt[key(0, 9)], at: [0, 10.2], label: 'القهوة', item: 'cup', emoji: '☕' },
  snack: { node: nodeAt[key(-19, -9)], at: [-19, -10.2], label: 'المطبخ', item: 'cup', emoji: '🍪' },
};
const SEATS = [];
for (const row of ROWS) for (const x of COLX) SEATS.push({ kind: 'desk', x, z: row.seat, yaw: row.yaw, desk: row.desk, dir: row.dir, access: nodeAt[key(x, LANE_Z[row.lane])] });
const DESKS = SEATS.length;
const MEET = EXN.map(x => { SEATS.push({ kind: 'meet', x, z: -3.9, yaw: Math.PI, access: nodeAt[key(x, 0)] }); return SEATS.length - 1; });
const LOUNGE = [17, 18.6, 21.8, 23.4].map(x => { SEATS.push({ kind: 'lounge', x, z: 4.3, yaw: Math.PI, access: nodeAt[key(x, 0)] }); return SEATS.length - 1; });

/* rectangles the player cannot walk through */
const COLL = [];
const box = (x, z, w, d) => COLL.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
SEATS.slice(0, DESKS).forEach(s => box(s.x, s.desk, 2.5, 1.25));
box(0, -10.3, 3.2, 0.9); box(0, 10.3, 1.5, 0.9); box(SIDE_X + 1.5, LANE_Z.N, 1.4, 1.5); box(-(SIDE_X + 1.5), LANE_Z.S, 1.0, 1.0);
for (const sx of [-1, 1]) { box(sx * HALL, -6.35, 0.3, 9.3); box(sx * HALL, 6.35, 0.3, 9.3); }
box(20.2, -5.6, 8.0, 1.6); box(20.2, 2.4, 2.2, 1.0); box(17.8, 5.0, 3.4, 1.3); box(22.6, 5.0, 3.4, 1.3);
box(21, 8.6, 3.0, 1.5); box(26.2, 5.5, 1, 1.1); box(-25, -10.1, 1.4, 1.2);
box(-19, -10.3, 5.2, 1.2); box(-22, 5, 2.4, 1.4);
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
function resolveMove(c, r) {
  c.x = clamp(c.x, -26.4, 26.4); c.z = clamp(c.z, -10.5, 10.5);
  for (const b of COLL) {
    const nx = clamp(c.x, b.x0, b.x1), nz = clamp(c.z, b.z0, b.z1), dx = c.x - nx, dz = c.z - nz, d = Math.hypot(dx, dz);
    if (d < r) {
      if (d > 1e-5) { c.x = nx + dx / d * r; c.z = nz + dz / d * r; }
      else { const l = c.x - b.x0, rr = b.x1 - c.x, t = c.z - b.z0, bt = b.z1 - c.z, m = Math.min(l, rr, t, bt); if (m === l) c.x = b.x0 - r; else if (m === rr) c.x = b.x1 + r; else if (m === t) c.z = b.z0 - r; else c.z = b.z1 + r; }
    }
  }
}

/* free movement helpers: can a body of radius r stand here / walk straight from a to b? */
const pointFree = (x, z, r) => x > -26.2 && x < 26.2 && z > -10.3 && z < 10.3 && !COLL.some(b => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
function segClear(x0, z0, x1, z1, r) {
  const dx = x1 - x0, dz = z1 - z0;
  for (const b of COLL) {
    let t0 = 0, t1 = 1, hit = true;
    const ps = [-dx, dx, -dz, dz], qs = [x0 - (b.x0 - r), (b.x1 + r) - x0, z0 - (b.z0 - r), (b.z1 + r) - z0];
    for (let i = 0; i < 4 && hit; i++) {
      const p = ps[i], q = qs[i];
      if (p === 0) { if (q < 0) hit = false; }
      else { const t = q / p; if (p < 0) { if (t > t1) hit = false; else if (t > t0) t0 = t; } else { if (t < t0) hit = false; else if (t < t1) t1 = t; } }
    }
    if (hit) return false;
  }
  return true;
}
/* how far a walker may drift off a node's exact spot (aisles are wide, desk lanes are tight) */
const JIT = NODES.map(n => Math.abs(n.x) >= SIDE_X ? { jx: 0, jz: n.z === 0 ? 1.0 : 0.3 } : n.z === 0 ? { jx: 0.7, jz: 1.5 } : n.x === 0 ? { jx: 1.2, jz: 0.5 } : { jx: 0.5, jz: 0.3 });
const nearChair = (x, z, d) => SEATS.some(s => Math.hypot(s.x - x, s.z - z) < d);
/* a random open spot you can walk to in a straight line from a node (or null) */
function spotNear(node, rad) {
  const n = NODES[node];
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * rad, x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d;
    if (pointFree(x, z, 0.55) && !nearChair(x, z, 0.95) && segClear(n.x, n.z, x, z, 0.4)) return [x - n.x, z - n.z];
  }
  return null;
}
function freeSpot() {
  for (let i = 0; i < 40; i++) {
    const x = (rng() * 2 - 1) * 24, z = (rng() * 2 - 1) * 9, nd = nearestNode(x, z), n = NODES[nd];
    if (pointFree(x, z, 0.7) && !nearChair(x, z, 1.1) && segClear(n.x, n.z, x, z, 0.4)) return { node: nd, off: [x - n.x, z - n.z], x, z };
  }
  return null;
}

/* which part of the building a point is in, and whether two people can see each other (walls block sight except through the doorways) */
const region = x => x < -HALL ? -1 : x > HALL ? 1 : 0;
const canSee = (a, b) => region(a.x) === region(b.x) || (Math.abs(a.z) < 2.6 && Math.abs(b.z) < 2.6);
