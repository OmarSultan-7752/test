/* ================= world: generation, territory, pathfinding ================= */
let G = null;

function hash2(ix, iy, salt) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, salt) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, salt), b = hash2(ix + 1, iy, salt), c = hash2(ix, iy + 1, salt), d = hash2(ix + 1, iy + 1, salt);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, salt) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { v += a * vnoise(x * f, y * f, salt + i * 17); a *= 0.5; f *= 2; }
  return v / 0.9375;
}

const NB4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function genTerrain(seed) {
  RNG = mulberry32(seed);
  const salt = ri(1, 100000);
  const elev = new Float32Array(W * H), moist = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = x / W, ny = y / H;
    const dx = (nx - 0.5) * 2, dy = (ny - 0.5) * 2;
    const fall = 1 - clamp(Math.pow(Math.hypot(dx * 0.95, dy * 1.05), 2.4), 0, 1);
    elev[y * W + x] = fbm(nx * 4.4, ny * 3.6, salt) * 0.62 + fall * 0.55;
    moist[y * W + x] = fbm(nx * 3.2 + 9, ny * 3.2 + 5, salt + 501);
  }
  const sorted = Array.from(elev).sort((a, b) => a - b);
  const thr = sorted[Math.floor(sorted.length * 0.46)];
  const map = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (elev[i] < thr) { map[i] = T.WATER; continue; }
    const rel = (elev[i] - thr) / (sorted[sorted.length - 1] - thr);
    if (rel < 0.035) map[i] = T.SAND;
    else if (rel > 0.8) map[i] = T.MOUNT;
    else if (rel > 0.62) map[i] = T.HILL;
    else if (moist[i] < 0.43) map[i] = T.SAND;
    else if (moist[i] > 0.58) map[i] = T.FOREST;
    else map[i] = T.PLAIN;
  }
  // keep only the biggest landmass so every region is reachable
  const comp = new Int32Array(W * H).fill(-1);
  let best = -1, bestN = 0, cid = 0;
  for (let i = 0; i < W * H; i++) {
    if (map[i] === T.WATER || comp[i] >= 0) continue;
    const st = [i]; comp[i] = cid; let n = 0;
    while (st.length) {
      const c = st.pop(); n++;
      const cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of NB4) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (map[j] !== T.WATER && comp[j] < 0) { comp[j] = cid; st.push(j); }
      }
    }
    if (n > bestN) { bestN = n; best = cid; }
    cid++;
  }
  for (let i = 0; i < W * H; i++) if (map[i] !== T.WATER && comp[i] !== best) map[i] = T.WATER;
  return map;
}

const tAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? T.WATER : G.map[y * W + x];
const isLand = (x, y) => tAt(x, y) !== T.WATER;
const settleAt = (x, y) => G.S.find(s => !s.dead && s.x === x && s.y === y) || null;
const settlesOf = f => G.S.filter(s => !s.dead && s.owner === f);
const armiesOf = f => G.A.filter(a => a.owner === f);
const armyById = id => G.A.find(a => a.id === id) || null;
const hostile = (a, b) => a !== b && (a >= 6 || b >= 6 ? !(a >= 6 && b >= 6) : G.rel[a][b] === 1);
const friendly = (a, b) => a === b || (a < 6 && b < 6 && G.rel[a][b] === 2);

function takeName() {
  if (!G.names.length) return 'قرية ' + (G.S.length + 1);
  return G.names.pop();
}

const START_B = {
  village: { farm: 2, house: 1, barracks: 0, clinic: 0, wall: 0, market: 0, mine: 0 },
  town: { farm: 3, house: 2, barracks: 1, clinic: 0, wall: 0, market: 1, mine: 0 },
  city: { farm: 4, house: 3, barracks: 2, clinic: 1, wall: 1, market: 2, mine: 1 },
  camp: { farm: 0, house: 0, barracks: 0, clinic: 0, wall: 0, market: 0, mine: 0 },
};
const START_POP = { village: [34, 48], town: [80, 110], city: [160, 220], camp: [12, 20] };
const START_GAR = { village: [5, 2, 0], town: [12, 6, 2], city: [26, 12, 6], camp: [9, 4, 0] };

function mkSettle(owner, type, x, y, name) {
  const [p0, p1] = START_POP[type], g = START_GAR[type];
  const s = {
    id: G.S.length, owner, type, x, y, name: name || takeName(), pop: ri(p0, p1), health: 80, mor: 70,
    b: { ...START_B[type] }, gar: { inf: g[0], arc: g[1], cav: g[2] }, siege: 0, dead: false, loot: 0,
  };
  if (owner === P) s.gar = { inf: 0, arc: 0, cav: 0 };
  G.S.push(s);
  return s;
}
function mkArmy(owner, x, y, u, leader) {
  const a = {
    id: G.nid++, owner, x, y, rx: x, ry: y, u: uCopy(u), morale: 80, lead: ri(1, 4),
    leader: leader || ('القائد ' + pick(LEADERS)), name: '', path: [], tgt: null, mp: 0, think: ri(0, 2), raided: false, home: null,
  };
  a.name = owner === BAND ? pick(BANDIT_NAMES) : 'جيش ' + a.leader.replace('القائد ', '');
  G.A.push(a);
  return a;
}

/* ---------- binary heap + A* ---------- */
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { let l = i * 2 + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
  get size() { return this.a.length; }
}
function stepCost(x, y, diag) { return TERR[tAt(x, y)].cost * (diag ? 1.414 : 1); }
function findPath(x0, y0, x1, y1) {
  if (x0 === x1 && y0 === y1) return [];
  if (!isLand(x1, y1) || !isLand(x0, y0)) return null;
  const g = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), closed = new Uint8Array(W * H);
  const open = new Heap(), s = y0 * W + x0, e = y1 * W + x1;
  g[s] = 0; open.push(0, s);
  let n = 0;
  while (open.size && n++ < 12000) {
    const [, c] = open.pop();
    if (closed[c]) continue;
    closed[c] = 1;
    if (c === e) break;
    const cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of NB8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (G.map[ny * W + nx] === T.WATER) continue;
      if (dx && dy && (G.map[cy * W + nx] === T.WATER || G.map[ny * W + cx] === T.WATER)) continue;
      const j = ny * W + nx;
      if (closed[j]) continue;
      const ng = g[c] + stepCost(nx, ny, dx && dy);
      if (ng < g[j]) {
        g[j] = ng; came[j] = c;
        const ddx = Math.abs(nx - x1), ddy = Math.abs(ny - y1);
        open.push(ng + (ddx + ddy - 0.586 * Math.min(ddx, ddy)) * 0.95, j);
      }
    }
  }
  if (came[e] < 0) return null;
  const path = []; let c = e;
  while (c !== s) { path.push([c % W, (c / W) | 0]); c = came[c]; }
  return path.reverse();
}

/* ---------- territory ---------- */
const TER_R = { city: 9, town: 6.5, village: 4.5, camp: 0 };
function computeOwner() {
  const own = new Int8Array(W * H).fill(-1);
  const sets = G.S.filter(s => !s.dead && s.type !== 'camp');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (G.map[y * W + x] === T.WATER) continue;
    let bestV = 1, bo = -1;
    for (const s of sets) {
      const v = eucl(x, y, s.x, s.y) / TER_R[s.type];
      if (v < bestV) { bestV = v; bo = s.owner; }
    }
    own[y * W + x] = bo;
  }
  G.owner = own;
  G.dirty = true;
}
const ownerAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? -1 : G.owner[y * W + x];

function farFromSettles(x, y, d) { return G.S.every(s => s.dead || eucl(x, y, s.x, s.y) >= d); }
function landTiles(filter) {
  const out = [];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const t = G.map[y * W + x];
    if (t === T.WATER || t === T.MOUNT) continue;
    if (!filter || filter(x, y, t)) out.push([x, y]);
  }
  return out;
}

function placeWorld() {
  const land = landTiles((x, y, t) => t !== T.HILL);
  // capitals: farthest-point sampling over random candidates
  const caps = [];
  const first = pick(land); caps.push(first);
  while (caps.length < 5) {
    let bestC = null, bestD = -1;
    for (let i = 0; i < 260; i++) {
      const c = pick(land);
      const d = Math.min(...caps.map(p => eucl(c[0], c[1], p[0], p[1])));
      if (d > bestD) { bestD = d; bestC = c; }
    }
    caps.push(bestC);
  }
  G.names = shuffle(PLACES.slice());
  const rulers = shuffle(RULERS.slice()), knames = shuffle(KNAMES.slice());
  for (let k = 0; k < 5; k++) {
    G.K.push({ id: k, name: knames[k], ruler: rulers[k], color: KCOL[k], alive: true, capital: 0, favor: 0, bribed: 0, nobles: ri(50, 80), warDays: 0 });
    const cap = mkSettle(k, 'city', caps[k][0], caps[k][1]);
    G.K[k].capital = cap.id;
    const n = ri(3, 4);
    const types = shuffle(['town', 'town', 'village', 'village']).slice(0, n);
    for (const type of types) {
      let spot = null;
      for (let tries = 0; tries < 80 && !spot; tries++) {
        const c = pick(land);
        const dcap = eucl(c[0], c[1], cap.x, cap.y);
        if (dcap < 6 || dcap > 15) continue;
        // belongs closest to its own capital
        const nearest = caps.reduce((bi, p, i) => eucl(c[0], c[1], p[0], p[1]) < eucl(c[0], c[1], caps[bi][0], caps[bi][1]) ? i : bi, 0);
        if (nearest !== k) continue;
        if (!farFromSettles(c[0], c[1], 5.5)) continue;
        spot = c;
      }
      if (spot) mkSettle(k, type, spot[0], spot[1]);
    }
    G.R[k] = { gold: ri(2600, 4200), food: 700, mat: 350, inc: { gold: 0, food: 0, mat: 0 } };
    const cx = cap.x, cy = cap.y;
    mkArmy(k, cx, cy, { inf: ri(16, 24), arc: ri(8, 12), cav: ri(4, 8) });
    const towns = settlesOf(k).filter(s => s.id !== cap.id);
    if (towns.length) { const t = pick(towns); mkArmy(k, t.x, t.y, { inf: ri(10, 14), arc: ri(5, 8), cav: ri(2, 4) }); }
  }
  // bandit camps
  for (let i = 0; i < 4; i++) {
    for (let tries = 0; tries < 200; tries++) {
      const c = pick(land);
      if (!farFromSettles(c[0], c[1], 9)) continue;
      const camp = mkSettle(BAND, 'camp', c[0], c[1], 'معسكر ' + pick(['الذئب', 'الأفعى', 'الصقر الأسود', 'الغراب', 'الظلال', 'الصحراء']));
      camp.loot = ri(300, 900);
      break;
    }
  }
}

function freeSpot(x, y, maxD, minFrom) {
  // nearest free land tile to (x,y) that is unclaimed and far from other settlements
  let best = null, bd = 1e9;
  for (let yy = Math.max(2, y - maxD); yy <= Math.min(H - 3, y + maxD); yy++) for (let xx = Math.max(2, x - maxD); xx <= Math.min(W - 3, x + maxD); xx++) {
    const t = G.map[yy * W + xx];
    if (t === T.WATER || t === T.MOUNT) continue;
    if (G.owner[yy * W + xx] !== -1) continue;
    if (!farFromSettles(xx, yy, minFrom)) continue;
    const d = eucl(xx, yy, x, y) + RNG() * 2 - (t === T.PLAIN ? 1.5 : 0);
    if (d < bd) { bd = d; best = [xx, yy]; }
  }
  return best;
}
