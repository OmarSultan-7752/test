/* ================= rendering: terrain layer, flat + tilted camera, sprites, input ================= */
const cam = { x: W / 2, y: H / 2, s: 13, tilt: false };
const view = { w: 360, h: 600, dpr: 1 };
let cv = null, ctx = null, terr = null, terrD = null;
const MARK = []; // markers injected by the UI: {x, y, ic}
let MTARGET = null; // current mission target {x, y}
let onUserPan = null; // called when the player drags the map by hand
let sel = null;   // current selection: {k:'army'|'settle'|'tile', id|x,y}

function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
const BASE = { 1: [220, 195, 128], 2: [132, 180, 104], 3: [84, 138, 82], 4: [170, 160, 112], 5: [146, 148, 158] };

/* ---------- projection ---------- */
function proj(tx, ty) {
  const dx = tx - cam.x, dy = ty - cam.y;
  if (!cam.tilt) return [view.w / 2 + dx * cam.s, view.h / 2 + dy * cam.s];
  const k = cam.s * 0.7071;
  return [view.w / 2 + (dx - dy) * k, view.h / 2 + (dx + dy) * k * 0.5];
}
function unproj(sx, sy) {
  const px = sx - view.w / 2, py = sy - view.h / 2;
  if (!cam.tilt) return [cam.x + px / cam.s, cam.y + py / cam.s];
  const k = cam.s * 0.7071, u = px / k, v = py / (k * 0.5);
  return [cam.x + (u + v) / 2, cam.y + (v - u) / 2];
}
function clampCam() { cam.x = clamp(cam.x, 0, W); cam.y = clamp(cam.y, 0, H); cam.s = clamp(cam.s, 4, 46); }

/* ---------- terrain layer (drawn once, redrawn when ownership changes) ---------- */
function buildTerrain() {
  if (!terr) { terr = document.createElement('canvas'); terr.width = W * TILE; terr.height = H * TILE; }
  const c = terr.getContext('2d'), m = G.map;
  const wd = new Uint8Array(W * H).fill(9), q = [];
  for (let i = 0; i < W * H; i++) if (m[i] !== T.WATER) { wd[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of NB4) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (wd[j] > wd[i] + 1) { wd[j] = wd[i] + 1; q.push(j); } }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, t = m[i], jit = (hash2(x, y, 7) - 0.5) * 16;
    let col;
    if (t === T.WATER) { const f = Math.min(1, (wd[i] - 1) / 5); col = [88 - 62 * f, 172 - 86 * f, 206 - 66 * f]; }
    else col = BASE[t].map(v => v + jit);
    c.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
    c.fillRect(x * TILE, y * TILE, TILE, TILE);
    const o = G.owner[i];
    if (o >= 0 && t !== T.WATER) { const [r, g, b] = hex2rgb(facColor(o)); c.fillStyle = `rgba(${r},${g},${b},0.30)`; c.fillRect(x * TILE, y * TILE, TILE, TILE); }
  }
  // coast foam + territory borders
  c.lineWidth = 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, t = m[i];
    if (t === T.WATER) continue;
    const o = G.owner[i];
    for (const [dx, dy] of NB4) {
      const nx = x + dx, ny = y + dy, out = nx < 0 || ny < 0 || nx >= W || ny >= H;
      const nt = out ? T.WATER : m[ny * W + nx];
      const x0 = x * TILE, y0 = y * TILE;
      let sx, sy, ex, ey;
      if (dx === 1) { sx = x0 + TILE; sy = y0; ex = sx; ey = y0 + TILE; } else if (dx === -1) { sx = x0; sy = y0; ex = sx; ey = y0 + TILE; }
      else if (dy === 1) { sx = x0; sy = y0 + TILE; ex = x0 + TILE; ey = sy; } else { sx = x0; sy = y0; ex = x0 + TILE; ey = sy; }
      if (nt === T.WATER) { c.strokeStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke(); }
      else if (o >= 0 && G.owner[ny * W + nx] !== o) { c.strokeStyle = facColor(o); c.globalAlpha = 0.9; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke(); c.globalAlpha = 1; }
    }
  }
  // second layer: the same ground with trees, hills and mountains baked in, so the flat view draws two images per frame instead of thousands of shapes
  if (!terrD) { terrD = document.createElement('canvas'); terrD.width = terr.width; terrD.height = terr.height; }
  const d = terrD.getContext('2d'); d.clearRect(0, 0, terrD.width, terrD.height); d.drawImage(terr, 0, 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = m[y * W + x]; if (t >= T.FOREST || (t === T.SAND && hash2(x, y, 3) > 0.62)) drawDecor(d, x * TILE + TILE / 2, y * TILE + TILE / 2, TILE, x, y, t); }
  G.dirty = false;
}

/* ---------- sprites ---------- */
function outlineText(t, x, y, size, color, bold) {
  ctx.font = `${bold ? '700 ' : ''}${size}px 'IBM Plex Sans Arabic', sans-serif`;
  ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(t, x, y);
  ctx.fillStyle = color; ctx.fillText(t, x, y);
}
function drawSettle(s, sx, sy) {
  const u = clamp(cam.s * 1.15, 16, 54), col = facColor(s.owner);
  ctx.save(); ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(0, 1, u * 0.52, u * 0.2, 0, 0, 7); ctx.fill();
  const wall = '#d9cdb4', dark = '#8b7b5c', roof = '#9c4a3a';
  if (s.type === 'camp') {
    ctx.fillStyle = '#2b2b2b'; ctx.beginPath(); ctx.moveTo(-u * 0.4, 0); ctx.lineTo(0, -u * 0.55); ctx.lineTo(u * 0.4, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6a2020'; ctx.fillRect(-u * 0.06, -u * 0.55, u * 0.12, u * 0.5);
    ctx.fillStyle = '#d33'; ctx.fillRect(0, -u * 0.95, u * 0.3, u * 0.2);
    ctx.fillStyle = '#222'; ctx.fillRect(-1, -u * 0.95, 2, u * 0.45);
  } else if (s.type === 'village') {
    ctx.fillStyle = wall; ctx.fillRect(-u * 0.3, -u * 0.32, u * 0.6, u * 0.32);
    ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(-u * 0.38, -u * 0.32); ctx.lineTo(0, -u * 0.62); ctx.lineTo(u * 0.38, -u * 0.32); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(-u * 0.07, -u * 0.18, u * 0.14, u * 0.18);
  } else {
    const big = s.type === 'city', h = big ? 0.62 : 0.46, w = big ? 0.78 : 0.62;
    ctx.fillStyle = wall; ctx.fillRect(-u * w / 2, -u * h, u * w, u * h);
    ctx.fillStyle = dark; for (let i = 0; i < 5; i++) ctx.fillRect(-u * w / 2 + i * u * w / 4.4, -u * h - u * 0.07, u * w / 8, u * 0.08);
    const tw = u * 0.2;
    for (const sgn of big ? [-1, 0, 1] : [-1, 1]) { const tx = sgn * (u * w / 2 - tw / 2); ctx.fillStyle = '#e6dcc4'; ctx.fillRect(tx - tw / 2, -u * (h + 0.22), tw, u * (h + 0.22)); ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(tx - tw * 0.7, -u * (h + 0.22)); ctx.lineTo(tx, -u * (h + 0.48)); ctx.lineTo(tx + tw * 0.7, -u * (h + 0.22)); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, 0, u * 0.1, Math.PI, 0); ctx.fill();
    if (big) { ctx.fillStyle = '#e8c35a'; ctx.beginPath(); ctx.arc(0, -u * (h + 0.3), u * 0.1, 0, 7); ctx.fill(); }
  }
  // banner
  const top = s.type === 'camp' ? 0 : -u * (s.type === 'city' ? 1.1 : s.type === 'town' ? 0.95 : 0.8);
  if (s.type !== 'camp') { ctx.fillStyle = '#333'; ctx.fillRect(-1, top, 2, u * 0.34); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(1, top); ctx.lineTo(u * 0.34, top + u * 0.1); ctx.lineTo(1, top + u * 0.2); ctx.closePath(); ctx.fill(); }
  if (s.siege) { ctx.font = `${u * 0.5}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('🔥', 0, -u * 0.5); }
  ctx.restore();
  if (cam.s >= 11 || (sel && sel.k === 'settle' && sel.id === s.id)) outlineText(s.name, sx, sy + 14 + (cam.s > 24 ? 4 : 0), clamp(cam.s * 0.7, 10, 15), s.owner === P ? '#ffe08a' : '#fff', s.type !== 'village');
}
function drawArmy(a, sx, sy, now) {
  const r = clamp(cam.s * 0.5, 9, 21), col = facColor(a.owner), n = uTot(a.u);
  const selected = sel && sel.k === 'army' && sel.id === a.id;
  ctx.save(); ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(0, 2, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
  if (selected) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 160); ctx.beginPath(); ctx.ellipse(0, 2, r * 1.5, r * 0.62, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  // pole + shield disc
  ctx.fillStyle = '#3a2f22'; ctx.fillRect(-1.2, -r * 2.2, 2.4, r * 2.2);
  ctx.fillStyle = col; ctx.strokeStyle = a.owner === P ? '#fff4c8' : '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r, -r * 2.6); ctx.lineTo(r, -r * 2.6); ctx.lineTo(r, -r * 1.7); ctx.quadraticCurveTo(r, -r * 1.0, 0, -r * 0.7); ctx.quadraticCurveTo(-r, -r * 1.0, -r, -r * 1.7); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = a.owner === P ? '#2a1d00' : '#fff'; ctx.font = `700 ${Math.round(r * 0.95)}px 'IBM Plex Sans Arabic', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(a.caravan ? '🐪' : String(n), 0, -r * 1.8);
  ctx.textBaseline = 'alphabetic';
  if (a.owner === BAND && !a.caravan) { ctx.font = `${r}px sans-serif`; ctx.fillText('☠', 0, -r * 2.75); }
  ctx.restore();
}
function drawTree(c, x, y, u, shade) {
  c.fillStyle = '#4a3a22'; c.fillRect(x - u * 0.04, y - u * 0.08, u * 0.08, u * 0.1);
  c.fillStyle = shade; c.beginPath(); c.moveTo(x - u * 0.2, y - u * 0.06); c.lineTo(x, y - u * 0.5); c.lineTo(x + u * 0.2, y - u * 0.06); c.closePath(); c.fill();
}
function drawDecor(c, sx, sy, u, tx, ty, t) {
  const h = hash2(tx, ty, 3), h2 = hash2(tx, ty, 11);
  if (t === T.FOREST) { drawTree(c, sx - u * 0.18, sy + u * 0.05, u, '#2f6b3c'); drawTree(c, sx + u * 0.16, sy - u * 0.02, u, '#3a7d45'); if (h > 0.4) drawTree(c, sx, sy + u * 0.17, u, '#2a6236'); }
  else if (t === T.HILL) { c.fillStyle = 'rgba(95,86,52,.55)'; c.beginPath(); c.ellipse(sx - u * 0.12, sy + u * 0.08, u * 0.3, u * 0.17, 0, Math.PI, 0); c.fill(); c.beginPath(); c.ellipse(sx + u * 0.18, sy + u * 0.14, u * 0.24, u * 0.13, 0, Math.PI, 0); c.fill(); }
  else if (t === T.MOUNT) {
    const w = u * (0.42 + h * 0.12), ht = u * (0.62 + h2 * 0.2);
    c.fillStyle = '#6b6e78'; c.beginPath(); c.moveTo(sx - w, sy + u * 0.18); c.lineTo(sx, sy + u * 0.18 - ht); c.lineTo(sx + w, sy + u * 0.18); c.closePath(); c.fill();
    c.fillStyle = '#9fa3ad'; c.beginPath(); c.moveTo(sx, sy + u * 0.18 - ht); c.lineTo(sx + w, sy + u * 0.18); c.lineTo(sx + w * 0.15, sy + u * 0.18); c.closePath(); c.fill();
    c.fillStyle = '#f2f4f8'; c.beginPath(); c.moveTo(sx, sy + u * 0.18 - ht); c.lineTo(sx - w * 0.28, sy + u * 0.18 - ht * 0.68); c.lineTo(sx + w * 0.28, sy + u * 0.18 - ht * 0.68); c.closePath(); c.fill();
  } else if (t === T.SAND && h > 0.62) { c.strokeStyle = 'rgba(160,120,50,.5)'; c.lineWidth = 1.2; c.beginPath(); c.arc(sx, sy + u * 0.1, u * 0.22, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
}

/* ---------- main draw ---------- */
function draw(now) {
  if (!G || !ctx) return;
  if (G.dirty || !terr) buildTerrain();
  const dpr = view.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1b4f7a'; ctx.fillRect(0, 0, view.w, view.h);
  const k = cam.s * 0.7071;
  // the board
  if (cam.tilt) {
    const c = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => proj(x, y));
    ctx.fillStyle = '#3b2c1a'; ctx.beginPath(); ctx.moveTo(c[0][0], c[0][1] + 12); for (let i = 1; i < 4; i++) ctx.lineTo(c[i][0], c[i][1] + 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5a4430'; ctx.beginPath(); ctx.moveTo(c[3][0], c[3][1]); ctx.lineTo(c[2][0], c[2][1]); ctx.lineTo(c[2][0], c[2][1] + 12); ctx.lineTo(c[3][0], c[3][1] + 12); ctx.closePath(); ctx.fill();
    ctx.setTransform(dpr * k / TILE, dpr * k * 0.5 / TILE, -dpr * k / TILE, dpr * k * 0.5 / TILE, dpr * (view.w / 2 - k * cam.x + k * cam.y), dpr * (view.h / 2 - 0.5 * k * (cam.x + cam.y)));
  } else {
    ctx.setTransform(dpr * cam.s / TILE, 0, 0, dpr * cam.s / TILE, dpr * (view.w / 2 - cam.x * cam.s), dpr * (view.h / 2 - cam.y * cam.s));
  }
  ctx.imageSmoothingEnabled = cam.s < TILE;
  ctx.drawImage(cam.tilt ? terr : terrD, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // visible tile range
  const cs = [unproj(0, 0), unproj(view.w, 0), unproj(0, view.h), unproj(view.w, view.h)];
  const x0 = Math.max(0, Math.floor(Math.min(...cs.map(c => c[0])) - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(...cs.map(c => c[0])) + 1));
  const y0 = Math.max(0, Math.floor(Math.min(...cs.map(c => c[1])) - 1)), y1 = Math.min(H - 1, Math.ceil(Math.max(...cs.map(c => c[1])) + 1));

  // selected tile / free-land marker
  if (sel && sel.k === 'tile') {
    const p = [[sel.x, sel.y], [sel.x + 1, sel.y], [sel.x + 1, sel.y + 1], [sel.x, sel.y + 1]].map(([x, y]) => proj(x, y));
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  }
  // paths of my selected army
  if (sel && sel.k === 'army') {
    const a = armyById(sel.id);
    if (a && a.owner === P && a.path.length) {
      ctx.strokeStyle = 'rgba(255,235,150,.95)'; ctx.lineWidth = 3; ctx.setLineDash([2, 6]); ctx.lineCap = 'round';
      ctx.beginPath(); let [px, py] = proj(a.rx + 0.5, a.ry + 0.5); ctx.moveTo(px, py);
      for (const [x, y] of a.path) { [px, py] = proj(x + 0.5, y + 0.5); ctx.lineTo(px, py); }
      ctx.stroke(); ctx.setLineDash([]);
      const [ex, ey] = proj(a.path[a.path.length - 1][0] + 0.5, a.path[a.path.length - 1][1] + 0.5);
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(ex, ey, 5, 0, 7); ctx.fill();
    }
  }
  // decor (trees, hills, mountains) for visible tiles when zoomed in enough
  const items = [];
  if (cam.tilt && cam.s >= 9) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = G.map[y * W + x]; if (t >= T.FOREST || (t === T.SAND && hash2(x, y, 3) > 0.62)) items.push({ d: x + y, f: () => { const [sx, sy] = proj(x + 0.5, y + 0.5); drawDecor(ctx, sx, sy, cam.s, x, y, t); } }); }
  for (const s of G.S) {
    if (s.dead || s.x < x0 - 1 || s.x > x1 + 1 || s.y < y0 - 1 || s.y > y1 + 1) continue;
    items.push({ d: (cam.tilt ? s.x + s.y : s.y + s.x * 0.001) + 0.5, f: () => { const [sx, sy] = proj(s.x + 0.5, s.y + 0.6); drawSettle(s, sx, sy); } });
  }
  for (const a of G.A) {
    if (a.dead) continue;
    a.rx += (a.x - a.rx) * 0.16; a.ry += (a.y - a.ry) * 0.16;
    if (Math.abs(a.x - a.rx) < 0.01) a.rx = a.x; if (Math.abs(a.y - a.ry) < 0.01) a.ry = a.y;
    items.push({ d: (cam.tilt ? a.rx + a.ry : a.ry + a.rx * 0.001) + 0.9, f: () => { const [sx, sy] = proj(a.rx + 0.5, a.ry + 0.55); drawArmy(a, sx, sy, now); } });
  }
  items.sort((p, q) => p.d - q.d);
  for (const it of items) it.f();
  // the mission target: pulsing ring + bouncing arrow, or an arrow on the screen edge when it is off-screen
  if (MTARGET) {
    const [tx, ty] = proj(MTARGET.x + 0.5, MTARGET.y + 0.5), pulse = (now % 1100) / 1100;
    const mx = 34, mt = 96, mb = 150;
    const inside = tx > mx && tx < view.w - mx && ty > mt && ty < view.h - mb;
    if (inside) {
      const r = clamp(cam.s * 0.9, 16, 34) * (1 + pulse * 0.6);
      ctx.strokeStyle = `rgba(255,224,138,${1 - pulse})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(tx, ty, r, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(tx, ty, clamp(cam.s * 0.9, 16, 34) * 0.85, 0, 7); ctx.stroke();
      const bob = Math.sin(now / 200) * 6, ay = ty - clamp(cam.s * 2.6, 50, 92) + bob;
      ctx.font = '34px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText('⬇️', tx, ay); ctx.fillText('⬇️', tx, ay);
    } else {
      const cx = view.w / 2, cy = (mt + view.h - mb) / 2, dx = tx - cx, dy = ty - cy, ang = Math.atan2(dy, dx);
      const kx = (view.w / 2 - mx) / Math.max(1, Math.abs(dx)), ky = ((view.h - mb - mt) / 2) / Math.max(1, Math.abs(dy)), kk = Math.min(kx, ky, 1e9);
      const ex = cx + dx * kk, ey = cy + dy * kk, dd = Math.round(Math.hypot(MTARGET.x - cam.x, MTARGET.y - cam.y));
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
      ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -15); ctx.lineTo(-4, 0); ctx.lineTo(-10, 15); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.font = '700 13px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.75)';
      ctx.strokeText(dd + ' خطوة', ex - Math.cos(ang) * 30, ey - Math.sin(ang) * 30 + 5); ctx.fillStyle = '#fff'; ctx.fillText(dd + ' خطوة', ex - Math.cos(ang) * 30, ey - Math.sin(ang) * 30 + 5);
    }
  }
  // contract markers
  for (const m of MARK) {
    const [sx, sy] = proj(m.x + 0.5, m.y + 0.5), bob = Math.sin(now / 280) * 3;
    ctx.font = `${clamp(cam.s * 0.9, 16, 30)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(m.ic, sx, sy - clamp(cam.s * 2.1, 28, 60) + bob);
  }
}

/* ---------- picking ---------- */
function pickAt(sx, sy) {
  let best = null, bd = 1e9;
  const rA = clamp(cam.s * 0.5, 9, 21);
  for (const a of G.A) {
    if (a.dead) continue;
    const [px, py] = proj(a.rx + 0.5, a.ry + 0.55), cy = py - rA * 1.8, d = Math.hypot(sx - px, sy - cy);
    if (d < rA * 1.4 + 6 && d < bd) { bd = d; best = { k: 'army', a }; }
  }
  if (best) return best;
  const u = clamp(cam.s * 1.15, 16, 54);
  for (const s of G.S) {
    if (s.dead) continue;
    const [px, py] = proj(s.x + 0.5, s.y + 0.6), d = Math.hypot(sx - px, sy - (py - u * 0.35));
    if (d < u * 0.7 + 6 && d < bd) { bd = d; best = { k: 'settle', s }; }
  }
  return best;
}

/* ---------- camera input ---------- */
function setupInput(onTap) {
  const ptr = new Map(); let moved = 0, pinch = 0, downAt = 0;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    ptr.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (ptr.size === 1) { moved = 0; downAt = performance.now(); }
    if (ptr.size === 2) { const [p, q] = [...ptr.values()]; pinch = Math.hypot(p.x - q.x, p.y - q.y); moved = 99; }
  });
  cv.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    const nx = e.offsetX, ny = e.offsetY;
    if (ptr.size === 1) {
      moved += Math.hypot(nx - p.x, ny - p.y);
      if (moved > 6) { const [ax, ay] = unproj(p.x, p.y), [bx, by] = unproj(nx, ny); cam.x += ax - bx; cam.y += ay - by; clampCam(); if (onUserPan) onUserPan(); }
    } else if (ptr.size === 2) {
      p.x = nx; p.y = ny;
      const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) { cam.s *= d / pinch; clampCam(); }
      pinch = d;
    }
    p.x = nx; p.y = ny;
  });
  const up = e => {
    const p = ptr.get(e.pointerId); ptr.delete(e.pointerId);
    if (p && ptr.size === 0 && moved <= 6 && performance.now() - downAt < 600) onTap(e.offsetX, e.offsetY);
    if (ptr.size < 2) pinch = 0;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); const [bx, by] = unproj(e.offsetX, e.offsetY); cam.s *= e.deltaY < 0 ? 1.15 : 1 / 1.15; clampCam(); const [ax, ay] = unproj(e.offsetX, e.offsetY); cam.x += bx - ax; cam.y += by - ay; clampCam(); }, { passive: false });
}
function resizeCanvas() {
  if (!cv) return;
  const r = cv.parentElement.getBoundingClientRect();
  view.w = Math.max(100, r.width); view.h = Math.max(100, r.height);
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  const mp = view.w * view.h; if (mp * view.dpr * view.dpr > 2.6e6) view.dpr = Math.max(1, Math.sqrt(2.6e6 / mp));
  cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
  cv.style.width = view.w + 'px'; cv.style.height = view.h + 'px';
}
function centerOn(x, y, s) { cam.x = x + 0.5; cam.y = y + 0.5; if (s) cam.s = s; clampCam(); }
