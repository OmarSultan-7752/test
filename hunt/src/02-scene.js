/* ================= scene: renderer objects, materials, the office ================= */
const canvas = $('#gl');
let renderer = null, scene, camera, ring, hintRings = [], hitMeshes = [];
const camS = { yaw: 0, pitch: 0.72, zoom: 1.0, zoomT: 1.0, vx: 0, vz: 0, tx: 0, tz: 0.4, goalX: 0, goalZ: 0.4 };
const MAT = {};
const mat = (c, o = {}) => { const k = c + JSON.stringify(o); return MAT[k] || (MAT[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0, ...o })); };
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
  GEO.circle = new THREE.CircleGeometry(1, 24);
  GEO.ring = new THREE.RingGeometry(0.75, 0.95, 32);
  GEO.torus = new THREE.TorusGeometry(1, 0.14, 8, 18);
  // a flat fan (the hunter's field of view): points along +z, half-angle 1, radius 1
  const pts = [0, 0, 0], idx = [], N = 16;
  for (let i = 0; i <= N; i++) { const a = -1 + 2 * i / N; pts.push(Math.sin(a), 0, Math.cos(a)); if (i < N) idx.push(0, i + 2, i + 1); }
  GEO.fan = new THREE.BufferGeometry(); GEO.fan.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); GEO.fan.setIndex(idx);
  return GEO;
}
function M(geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; }
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* Merge every static mesh into one mesh per material: ~1000 draw calls become ~40, so the big office runs on ordinary laptops. */
function bake(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  group.traverse(o => {
    if (!o.isMesh) return;
    let b = buckets.get(o.material); if (!b) { b = { pos: [], nor: [], uv: [], idx: [], off: 0 }; buckets.set(o.material, b); }
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv ? g.attributes.uv.array : null, cnt = p.length / 3;
    for (let i = 0; i < p.length; i++) { b.pos.push(p[i]); b.nor.push(n[i]); }
    for (let i = 0; i < cnt * 2; i++) b.uv.push(u ? u[i] : 0);
    if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) b.idx.push(ix[i] + b.off); } else for (let i = 0; i < cnt; i++) b.idx.push(i + b.off);
    b.off += cnt; g.dispose();
  });
  const out = new THREE.Group();
  buckets.forEach((b, m) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); geo.setIndex(b.idx);
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; out.add(mesh);
  });
  return out;
}

const LIVE = { lights: [], hands: [], leaves: [], steam: [], leds: [], clouds: [], tv: null };
function softTex() {
  return canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
}
function buildOffice() {
  const G = geos(), st = new THREE.Group(), live = new THREE.Group();
  const B = (c, x, y, z, w, h, d, o) => st.add(M(G.box, mat(c, o), x, y, z, w, h, d));
  const Cy = (c, x, y, z, r, h, o) => st.add(M(G.cyl, mat(c, o), x, y, z, r, h, r));
  const Sp = (c, x, y, z, a, b, d, o) => st.add(M(G.sphere, mat(c, o), x, y, z, a, b, d));
  const floorPlane = (w, d, x, tex) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0, 0); st.add(m); };
  const carpet = canvasTex(128, 128, (g) => { g.fillStyle = '#56809e'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#6190ae'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); }, 7, 5.5);
  const wood = canvasTex(256, 256, (g) => { g.fillStyle = '#c99a62'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#c2915a' : '#d0a06c'; g.fillRect(0, i * 32, 256, 32); g.fillStyle = 'rgba(80,45,20,.35)'; g.fillRect(0, i * 32, 256, 2); g.fillRect(((i * 97) % 256), i * 32, 2, 32); } }, 3.25, 5.5);
  const tile = canvasTex(128, 128, (g) => { g.fillStyle = '#e9f1ea'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#cfe3d6'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); }, 6, 10);
  floorPlane(28, 22, 0, carpet); floorPlane(13, 22, 20.5, wood); floorPlane(13, 22, -20.5, tile);
  B(0x5b3f78, 0, -0.3, 0, FLOOR.w + 1.2, 0.46, FLOOR.d + 1.2);               // base: the office is a little diorama
  B(0x46305f, 0, -0.75, 0, FLOOR.w + 2.4, 0.5, FLOOR.d + 2.4);
  // lighter aisles in the hall
  for (const [w, d, x, z] of [[27, 2.6, 0, 0], [2.4, 21, 0, 0], [24, 1.5, 0, LANE_Z.N], [24, 1.5, 0, LANE_Z.S]]) B(0x9fbdd1, x, 0.02, z, w, 0.03, d, { roughness: 0.95 });
  // walls: back wall in three colours, end walls, the two partitions with a doorway each
  const wallH = 3.6, hallW = mat(0xf2d3b3, { roughness: 0.9 }), eastW = mat(0xbcd8f0, { roughness: 0.9 }), westW = mat(0xc9ebc9, { roughness: 0.9 });
  st.add(M(G.box, hallW, 0, wallH / 2, -FLOOR.d / 2, 28, wallH, 0.4)); st.add(M(G.box, eastW, 20.5, wallH / 2, -FLOOR.d / 2, 13, wallH, 0.4)); st.add(M(G.box, westW, -20.5, wallH / 2, -FLOOR.d / 2, 13, wallH, 0.4));
  st.add(M(G.box, eastW, 27.2, 1.5, 0, 0.4, 3, FLOOR.d)); st.add(M(G.box, westW, -27.2, 1.5, 0, 0.4, 3, FLOOR.d));
  for (const sx of [-1, 1]) {
    const w = sx < 0 ? westW : eastW;
    for (const z of [-6.35, 6.35]) st.add(M(G.box, w, sx * HALL, 1.5, z, 0.3, 3, 9.3));
    B(0xc98a5b, sx * HALL, 2.8, 0, 0.36, 0.4, 3.4); B(0xc98a5b, sx * HALL, 1.5, -1.8, 0.38, 3, 0.2); B(0xc98a5b, sx * HALL, 1.5, 1.8, 0.38, 3, 0.2); // lintel + frame
  }
  B(0xc98a5b, 0, 0.18, -FLOOR.d / 2 + 0.22, FLOOR.w, 0.36, 0.1);
  // hall windows + string lights + clock
  for (const x of [-9, -3, 3, 9]) { B(0x8fd3ff, x, 2.0, -FLOOR.d / 2 + 0.24, 4.0, 1.5, 0.08, { emissive: 0x4aa8e8, emissiveIntensity: 0.55, roughness: 0.3 }); B(0xffffff, x, 2.0, -FLOOR.d / 2 + 0.28, 0.12, 1.5, 0.08); B(0xffffff, x, 2.0, -FLOOR.d / 2 + 0.28, 4.0, 0.1, 0.08); }
  const lightCols = [0xffe08a, 0xff9ec4, 0x9ee7ff], lm = lightCols.map(c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 }));
  for (let i = 0; i < 22; i++) { const x = -13.4 + i * 1.28, y = 3.2 - Math.sin(i * 0.5) * 0.12, m = M(G.sphere, lm[i % 3], x, y, -FLOOR.d / 2 + 0.38, 0.12, 0.12, 0.12); live.add(m); }
  LIVE.lights = lm;
  const clockFace = M(G.cyl, mat(0xffffff), 0, 3.0, -FLOOR.d / 2 + 0.3, 0.7, 0.08, 0.7); clockFace.rotation.x = Math.PI / 2; st.add(clockFace);
  const hands = [];
  for (const [len, w, h] of [[0.45, 0.05, 0.05], [0.28, 0.07, 0.04]]) { const piv = new THREE.Group(); piv.position.set(0, 3.0, -FLOOR.d / 2 + 0.36); piv.add(M(G.box, mat(0x222233), 0, len / 2, 0, w, len, h)); live.add(piv); hands.push(piv); }
  LIVE.hands = hands;
  // desks
  const chairCols = [0xff5d73, 0x3d8bff, 0x33c481, 0xffc233, 0x9b6bff];
  SEATS.slice(0, DESKS).forEach((s) => {
    const wd = mat(0xc88a52), leg = mat(0x7a4b2a);
    st.add(M(G.box, wd, s.x, 0.78, s.desk, 2.5, 0.12, 1.25));
    st.add(M(G.box, leg, s.x - 1.1, 0.38, s.desk, 0.1, 0.76, 1.1)); st.add(M(G.box, leg, s.x + 1.1, 0.38, s.desk, 0.1, 0.76, 1.1));
    // a low laptop instead of a tall monitor, so the person sitting behind it stays visible from the camera
    const lz = s.desk - s.dir * 0.15;
    B(0x2b2f3a, s.x, 0.83, lz, 0.9, 0.04, 0.55);
    const lid = M(G.box, mat(0x2b2f3a), s.x, 1.0, lz - s.dir * 0.25, 0.9, 0.34, 0.04); lid.rotation.x = -s.dir * 0.25; st.add(lid);
    const scr = M(G.box, mat(0x9fe8ff, { emissive: 0x3aa0d0, emissiveIntensity: 0.6 }), s.x, 1.0, lz - s.dir * 0.25 + s.dir * 0.03, 0.8, 0.27, 0.02); scr.rotation.x = -s.dir * 0.25; st.add(scr);
    B(0xe9e9f0, s.x, 0.86, s.desk + s.dir * 0.3, 0.6, 0.04, 0.22);
    if (rng() < 0.5) { Cy(pick([0xff8a5c, 0x55d98d, 0xffd23f]), s.x + 0.9, 0.9, s.desk + s.dir * 0.2, 0.09, 0.16); }
    if (rng() < 0.3) { Cy(0xb4623b, s.x - 0.9, 0.9, s.desk - s.dir * 0.3, 0.1, 0.18); Sp(0x4cc15a, s.x - 0.9, 1.08, s.desk - s.dir * 0.3, 0.14, 0.14, 0.14); }
    chair(st, s, pick(chairCols), s.desk > s.z ? -1 : 1);
  });
  function chair(g, s, col, backSide) {
    g.add(M(G.cyl, mat(0x2d3350), s.x, 0.18, s.z, 0.3, 0.36, 0.3)); g.add(M(G.cyl, mat(col), s.x, 0.55, s.z, 0.5, 0.12, 0.5));
    g.add(M(G.box, mat(0x2d3350), s.x, 0.8, s.z + backSide * 0.3, 0.5, 0.28, 0.08));
  }
  // plants (pots baked, leaves sway)
  const plant = (x, z, h = 1) => { Cy(0xb4623b, x, 0.3, z, 0.38, 0.6); for (const [dx, y, dz, r] of [[0, 0.95 * h, 0, 0.55], [0.15, 1.3 * h, -0.1, 0.38]]) { const l = M(G.sphere, mat(r > 0.5 ? 0x3fae4a : 0x57c860), x + dx, y, z + dz, r, r * 1.1 * (h > 1 ? 1.1 : 1), r); l.userData.base = [x + dx, y, z + dz]; live.add(l); LIVE.leaves.push(l); } };
  for (const [x, z, h] of [[-13.2, -9.8, 1.2], [13.2, -9.8, 1.2], [-13.2, 9.8, 1], [13.2, 9.8, 1], [-2.2, -10.3, 1], [2.2, 10.4, 1], [26, -9.8, 1.2], [26, 9.8, 1.1], [-26, 9.8, 1.2], [-26, -3.4, 1]]) plant(x, z, h);
  // printer, cooler, archive, coffee machine
  const PX = SIDE_X + 1.5;
  B(0xe9e9f0, PX, 0.7, LANE_Z.N, 1.2, 1.4, 1.5); B(0x555a6a, PX, 1.45, LANE_Z.N, 1.0, 0.18, 1.2);
  const led = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({ color: 0x57d68d, emissive: 0x22aa55, emissiveIntensity: 1 })); led.position.set(PX - 0.62, 1.0, LANE_Z.N + 0.5); led.scale.set(0.05, 0.08, 0.1); live.add(led); LIVE.leds.push(led);
  Cy(0xdff3ff, -PX, 0.6, LANE_Z.S, 0.45, 1.2); Sp(0x7ec9ff, -PX, 1.5, LANE_Z.S, 0.42, 0.42, 0.42, { transparent: true, opacity: 0.85 });
  B(0x8d949f, 0, 0.9, -10.3, 3.2, 1.8, 0.9); for (let i = 0; i < 4; i++) B(0xb9bfca, -1.1 + i * 0.75, 1.2, -9.82, 0.6, 1.2, 0.04);
  B(0x3a3a4a, 0, 0.7, 10.3, 1.5, 1.4, 0.9); B(0xff8a5c, 0, 1.5, 10.3, 1.1, 0.4, 0.8);
  for (const [x, z, c] of [[-6, 0, 0xff8aa1], [6, 0, 0x8ab6ff]]) Cy(c, x, 0.05, z, 1.4, 0.1);
  // ---- east wing: meeting room + lounge
  B(0xc88a52, 20.2, 0.8, -5.6, 8.0, 0.14, 1.6); for (const dx of [-3.4, 3.4]) B(0x7a4b2a, 20.2 + dx, 0.38, -5.6, 0.14, 0.76, 1.3);
  for (const x of EXN) { chair(st, { x, z: -3.9 }, 0x3d8bff, 1); chair(st, { x, z: -7.3 }, 0x3d8bff, -1); }
  B(0xffffff, 20.2, 2.0, -FLOOR.d / 2 + 0.26, 5.2, 2.2, 0.08); B(0x888d99, 20.2, 2.0, -FLOOR.d / 2 + 0.24, 5.5, 2.5, 0.06);
  for (const [dx, dy, w, c] of [[-1.5, 2.5, 1.2, 0xff4d8d], [0.2, 2.2, 1.8, 0x2ec4b6], [1.5, 1.7, 1.1, 0xffb800], [-1.0, 1.55, 2.0, 0x3d8bff]]) B(c, 20.2 + dx, dy, -FLOOR.d / 2 + 0.31, w, 0.07, 0.03);
  B(0xe7a35e, 20.2, 0.05, -5.6, 9.4, 0.06, 3.8);                                               // meeting rug
  for (const [x, z, c] of [[17.8, 5.0, 0xff8aa1], [22.6, 5.0, 0x7ec9ff]]) {
    B(c, x, 0.3, z, 3.4, 0.5, 1.3); B(c, x, 0.95, z + 0.58, 3.4, 1.0, 0.3); B(c, x - 1.6, 0.6, z, 0.2, 0.7, 1.3); B(c, x + 1.6, 0.6, z, 0.2, 0.7, 1.3);
    B(0xffffff, x - 0.85, 0.62, z - 0.05, 1.5, 0.16, 1.05, { roughness: 0.9 }); B(0xffffff, x + 0.85, 0.62, z - 0.05, 1.5, 0.16, 1.05, { roughness: 0.9 });
  }
  B(0xf2f2f2, 20.2, 0.42, 2.4, 2.2, 0.1, 1.0); for (const dx of [-0.9, 0.9]) B(0x7a4b2a, 20.2 + dx, 0.2, 2.4, 0.1, 0.4, 0.8);
  Cy(0xffd1dc, 20.2, 0.03, 3.4, 3.2, 0.05);
  B(0x2e7d4f, 21, 0.78, 8.6, 3.0, 0.12, 1.5); B(0xffffff, 21, 0.85, 8.6, 0.05, 0.02, 1.5); B(0xdddddd, 21, 1.0, 8.6, 0.04, 0.4, 1.5); for (const dx of [-1.3, 1.3]) B(0x333333, 21 + dx, 0.38, 8.6, 0.1, 0.76, 1.3);
  B(0xff5d73, 26.2, 1.0, 5.5, 1.0, 2.0, 1.1); B(0x222a3a, 26.2, 1.25, 5.5 - 0.56, 0.8, 1.1, 0.04); B(0xffffff, 26.2, 0.3, 5.5 - 0.56, 0.7, 0.3, 0.04);
  B(0x4d3a2c, 26.6, 1.1, -1.1, 0.5, 2.2, 1.6);
  // ---- west wing: kitchen
  B(0xe8e2d6, -19, 0.55, -10.3, 5.2, 1.1, 1.2); B(0x6a5acd, -19, 1.12, -10.3, 5.3, 0.1, 1.3); for (let i = 0; i < 4; i++) B(0xd8d0c0, -20.7 + i * 1.15, 0.5, -9.68, 1.05, 0.9, 0.04);
  for (const x of [-21, -17.5]) { B(0xf6efe0, x, 2.6, -10.55, 2.4, 1.0, 0.6); B(0xcfc6b2, x, 2.6, -10.24, 2.2, 0.9, 0.04); }
  B(0xd9dde6, -25, 1.3, -10.1, 1.4, 2.6, 1.2); B(0xaeb4c2, -25, 1.9, -9.48, 1.3, 0.04, 0.04); B(0x6b7280, -25.5, 1.5, -9.47, 0.06, 0.8, 0.06);
  B(0x3a3a4a, -17.8, 1.35, -10.2, 0.8, 0.45, 0.6); B(0x9fe8ff, -17.7, 1.35, -9.88, 0.4, 0.3, 0.03);
  B(0x8fd3ff, -23.2, 2.0, -FLOOR.d / 2 + 0.24, 3.0, 1.4, 0.08, { emissive: 0x4aa8e8, emissiveIntensity: 0.55, roughness: 0.3 }); B(0xffffff, -23.2, 2.0, -FLOOR.d / 2 + 0.28, 0.1, 1.4, 0.08);
  B(0xe9d6b0, -22, 0.78, 5, 2.4, 0.12, 1.4); for (const dx of [-1, 1]) B(0x7a4b2a, -22 + dx, 0.38, 5, 0.1, 0.76, 1.1);
  for (const [x, z] of [[-22.7, 6.1], [-21.3, 6.1], [-22.7, 3.9], [-21.3, 3.9]]) { Cy(0xff8a5c, x, 0.3, z, 0.28, 0.6); Cy(0xffffff, x, 0.62, z, 0.3, 0.06); }
  Cy(0xff5d73, -22, 0.9, 5, 0.18, 0.2); B(0x55d98d, -21.3, 0.86, 5.1, 0.4, 0.06, 0.3);
  Cy(0xffd1a8, -20.5, 0.03, 2, 2.5, 0.05);
  scene.add(bake(st));
  // steam above the coffee machine + cloud puffs outside
  const sm = new THREE.SpriteMaterial({ map: softTex(), transparent: true, depthWrite: false, opacity: 0.6 });
  for (let i = 0; i < 4; i++) { const s = new THREE.Sprite(sm.clone()); s.scale.set(0.5, 0.5, 1); s.userData.ph = i / 4; live.add(s); LIVE.steam.push(s); }
  const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xcfb8ff, emissiveIntensity: 0.35, roughness: 1 });
  for (let i = 0; i < 6; i++) { const c = new THREE.Group(); for (let k = 0; k < 4; k++) c.add(M(G.sphere, cm, (k - 1.5) * 1.5, Math.sin(k * 2) * 0.4, 0, 1.6 - Math.abs(k - 1.5) * 0.3, 1.1, 1.1)); c.position.set(-60 + i * 24, 7 + (i % 3) * 3, -26 - (i % 2) * 8); c.userData.sp = 0.25 + (i % 3) * 0.1; live.add(c); LIVE.clouds.push(c); }
  scene.add(live);
}
function animateWorld(t, dt) {
  LIVE.lights.forEach((m, i) => { m.emissiveIntensity = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 2.1); });
  if (LIVE.hands.length) { LIVE.hands[0].rotation.z = -t * 0.02; LIVE.hands[1].rotation.z = -t * 0.0017; }
  LIVE.leaves.forEach((l, i) => { const b = l.userData.base; l.position.x = b[0] + Math.sin(t * 1.3 + i) * 0.04; l.scale.y = (l.scale.x * 1.1) * (1 + Math.sin(t * 1.9 + i) * 0.03); });
  LIVE.leds.forEach(l => { l.material.emissiveIntensity = 0.5 + 0.5 * Math.abs(Math.sin(t * (G_.printing ? 9 : 1.2))); });
  LIVE.steam.forEach(s => { const p = (t * 0.35 + s.userData.ph) % 1; s.position.set(0.15 * Math.sin(p * 6 + s.userData.ph * 9), 1.9 + p * 1.3, 10.3); s.material.opacity = 0.55 * (1 - p); s.scale.setScalar(0.35 + p * 0.7); });
  LIVE.clouds.forEach(c => { c.position.x += c.userData.sp * dt; if (c.position.x > 70) c.position.x = -70; });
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
const hunterLook = () => ({ skin: pick(SKIN), shirt: 0x232c4a, pants: 0x151a2b, hair: 0x1a1a1a, style: 'fedora', shades: true, tie: true, hunter: true, capCol: 0x232c4a });
function buildChar(look) {
  const G = geos(), g = new THREE.Group(), skin = mat(look.skin), parts = {};
  parts.torso = M(G.torso, mat(look.shirt), 0, 1.0, 0); g.add(parts.torso);
  if (look.tie) g.add(M(G.box, mat(look.hunter ? 0xe63950 : 0xd33a4e), 0, 1.1, 0.34, 0.12, 0.5, 0.04));
  if (look.hunter) { g.add(M(G.sphere, mat(0xffd23f, { emissive: 0xaa8800, emissiveIntensity: 0.4 }), 0.2, 1.25, 0.35, 0.09, 0.09, 0.04)); }
  const head = new THREE.Group(); head.position.y = 1.72; g.add(head); parts.head = head;
  head.add(M(G.sphere, skin, 0, 0, 0, 0.52, 0.5, 0.5));
  head.add(M(G.sphere, skin, -0.52, 0, 0, 0.09, 0.12, 0.09)); head.add(M(G.sphere, skin, 0.52, 0, 0, 0.09, 0.12, 0.09));
  const wl = M(G.sphere, mat(0xffffff), -0.18, 0.06, 0.4, 0.11, 0.13, 0.08), wr = M(G.sphere, mat(0xffffff), 0.18, 0.06, 0.4, 0.11, 0.13, 0.08);
  head.add(wl); head.add(wr); parts.eyes = [wl, wr];
  const pl = M(G.sphere, mat(0x1b1b22), -0.18, 0.05, 0.47, 0.055, 0.075, 0.04), pr = M(G.sphere, mat(0x1b1b22), 0.18, 0.05, 0.47, 0.055, 0.075, 0.04);
  head.add(pl); head.add(pr); parts.pupils = [pl, pr];
  const mouth = M(G.sphere, mat(0x9a2f3f), 0, -0.2, 0.46, 0.14, 0.07, 0.05); head.add(mouth); parts.mouth = mouth;
  const hair = mat(look.hair);
  if (look.style === 'short') { const c = M(G.cap, hair, 0, 0.06, -0.03, 0.55, 0.5, 0.54); c.rotation.x = -0.3; head.add(c); }
  if (look.style === 'bun') { const c = M(G.cap, hair, 0, 0.06, -0.03, 0.55, 0.5, 0.54); c.rotation.x = -0.3; head.add(c); head.add(M(G.sphere, hair, 0, 0.58, -0.1, 0.2, 0.2, 0.2)); }
  if (look.style === 'curly') for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; head.add(M(G.sphere, hair, Math.cos(a) * 0.38, 0.4 + (i % 2) * 0.05, Math.sin(a) * 0.38 - 0.05, 0.2, 0.2, 0.2)); }
  if (look.style === 'cap') { const c = M(G.cap, mat(look.capCol), 0, 0.08, -0.02, 0.56, 0.52, 0.55); c.rotation.x = -0.2; head.add(c); head.add(M(G.box, mat(0xffffff), 0, 0.2, 0.52, 0.55, 0.05, 0.35)); }
  if (look.style === 'beanie') { head.add(M(G.cap, mat(look.capCol), 0, 0.1, 0, 0.57, 0.6, 0.56)); head.add(M(G.sphere, mat(0xffffff), 0, 0.68, 0, 0.12, 0.12, 0.12)); }
  if (look.style === 'fedora') { head.add(M(G.cap, mat(0x232c4a), 0, 0.14, 0, 0.56, 0.5, 0.56)); head.add(M(G.cyl, mat(0x232c4a), 0, 0.2, 0, 0.82, 0.05, 0.82)); head.add(M(G.cyl, mat(0xe63950), 0, 0.27, 0, 0.58, 0.07, 0.58)); }
  if (look.glasses) { const gm = mat(0x1b1b22); head.add(M(G.torus, gm, -0.18, 0.06, 0.46, 0.14, 0.14, 0.14)); head.add(M(G.torus, gm, 0.18, 0.06, 0.46, 0.14, 0.14, 0.14)); }
  if (look.shades) { const gm = mat(0x0b0b10, { roughness: 0.2 }); head.add(M(G.box, gm, -0.18, 0.06, 0.48, 0.28, 0.17, 0.05)); head.add(M(G.box, gm, 0.18, 0.06, 0.48, 0.28, 0.17, 0.05)); head.add(M(G.box, gm, 0, 0.08, 0.48, 0.1, 0.04, 0.04)); }
  const mkArm = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.46, 1.36, 0); p.add(M(G.arm, mat(look.shirt), 0, -0.26, 0)); const hand = M(G.sphere, skin, 0, -0.52, 0, 0.12, 0.12, 0.12); p.add(hand); g.add(p); return { p, hand }; };
  const al = mkArm(-1), ar = mkArm(1); parts.armL = al.p; parts.armR = ar.p;
  const mkLeg = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.17, 0.66, 0); p.add(M(G.leg, mat(look.pants), 0, -0.22, 0)); p.add(M(G.sphere, mat(0x2a2a33), 0, -0.45, 0.07, 0.15, 0.1, 0.22)); g.add(p); return p; };
  parts.legL = mkLeg(-1); parts.legR = mkLeg(1);
  const hold = new THREE.Group(); hold.position.set(0, -0.52, 0.12); ar.p.add(hold); parts.hold = hold;
  const paper = M(G.box, mat(0xffffff), 0, 0, 0.18, 0.4, 0.03, 0.52); paper.rotation.x = 0.3; paper.visible = false;
  const cup = M(G.cyl, mat(0xf2f2f2), 0, 0.02, 0.05, 0.08, 0.2, 0.08); cup.visible = false;
  const folder = M(G.box, mat(0xf2c14e), 0, 0, 0.18, 0.4, 0.06, 0.5); folder.visible = false;
  hold.add(paper); hold.add(cup); hold.add(folder); parts.items = { paper, cup, folder };
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const hit = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ visible: false })); hit.scale.set(0.95, 1.2, 0.95); hit.position.y = 1.2; g.add(hit);
  return { g, parts, hit };
}

/* ---- speech bubbles and markers (sprites) ---- */
const BTEX = {};
function bubbleTex(txt, kind = 'emoji') {
  const k = kind + txt; if (BTEX[k]) return BTEX[k];
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 112; const g = cv.getContext('2d');
  g.fillStyle = kind === 'alert' ? '#ff4d8d' : '#fff'; g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 4;
  g.beginPath(); g.roundRect ? g.roundRect(8, 6, 112, 78, 28) : g.rect(8, 6, 112, 78); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(48, 82); g.lineTo(64, 106); g.lineTo(80, 82); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === 'emoji') { g.font = '52px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.fillText(txt, 64, 48); }
  else { g.fillStyle = kind === 'alert' ? '#fff' : '#e63950'; g.font = 'bold 60px Arial, sans-serif'; g.fillText(txt, 64, 46); }
  const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return BTEX[k] = t;
}
function makeBubbleSprite() { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex('💬'), depthTest: false, transparent: true })); s.scale.set(1.15, 1.0, 1); s.renderOrder = 10; s.visible = false; return s; }
function markerSprite(color, label) {
  const cv = document.createElement('canvas'); cv.width = 96; cv.height = 110; const g = cv.getContext('2d');
  g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.moveTo(10, 36); g.lineTo(86, 36); g.lineTo(48, 100); g.closePath(); g.fill(); g.stroke();
  if (label) { g.fillStyle = '#fff'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(label, 48, 28); }
  const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(0.5, 0.57, 1); s.renderOrder = 9; return s;
}
