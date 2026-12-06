/* ================= people: employees, hunters, the player, suspicion ================= */
const TELLS = {
  freeze: 'كان يتجمّد في الممر ويلتفت',
  speed: 'كان يمشي أسرع من البقية',
  noPrint: 'كان يروح للطابعة ويرجع بدون ورقة',
  hesitate: 'كان يتردد ويتلفت قبل ما يجلس',
  sway: 'كان يلتفت على الصياد وهو يشتغل',
  wander: 'كان يتمشّى بدون هدف',
};
const G_ = { mode: 'hunt', state: 'menu', round: 0, hearts: 3, time: 0, timeMax: 1, total: 0, best: { hunt: 0, hide: 0 }, left: 0, attempts: 0, friendsAlive: 0, friendsTotal: 0, hintUsed: false, ready: 0, reveal: 0, sel: null, focus: null, lost: false, printing: false, why: '', tellText: '', hiders: [] };
try { G_.best.hunt = +localStorage.getItem('dakhil-best-hunt') || 0; G_.best.hide = +localStorage.getItem('dakhil-best-hide') || 0; } catch (e) { /* storage may be blocked */ }
let chars = [], seatOcc = [], seatOwner = [], player = null;
const P = { keys: {}, joy: { x: 0, y: 0 }, run: false, busy: 0, busyPoi: null, tween: null, carryT: 0 };

/* the nearest thing a hidden player has to be careful about: the camera in hunt mode, the nearest hunter in hide mode */
function watchPos(c) {
  if (G_.mode === 'hunt') return { x: camera.position.x, z: camera.position.z };
  let b = null, bd = 12; for (const h of chars) if (h.role === 'hunter') { const d = Math.hypot(h.x - c.x, h.z - c.z); if (d < bd) { bd = d; b = h; } } return b;
}
function faceWatch(c) { const w = watchPos(c); if (w) c.yawT = Math.atan2(w.x - c.x, w.z - c.z); return !!w; }
function setCarry(c, item) { c.carry = item; for (const k in c.parts.items) c.parts.items[k].visible = k === item; }
function route(c, node) {
  const from = nearestNode(c.x, c.z), p = dijkstra(from, node);
  // a hunter standing between two nodes must not walk back to the nearer one first
  if (c.role === 'hunter' && p.length > 1) { const n1 = NODES[p[0]], n2 = NODES[p[1]]; if (Math.hypot(c.x - n2.x, c.z - n2.z) < Math.hypot(n1.x - n2.x, n1.z - n2.z)) p.shift(); }
  // drift off the exact node spot so nobody walks on rails, as far as the open floor allows
  const pts = p.map((n, idx) => {
    let x = NODES[n].x, z = NODES[n].z;
    if (idx > 0 && idx < p.length - 1 && c.role !== 'hunter') {
      const J = JIT[n];
      for (let k = 0; k < 4; k++) { const f = 1 - k * 0.3, ox = rnd(-J.jx, J.jx) * f, oz = rnd(-J.jz, J.jz) * f; if (pointFree(x + ox, z + oz, 0.5)) { x += ox; z += oz; break; } }
    }
    return [x, z];
  });
  // cut corners: skip every waypoint that has a clear straight line to a later one
  const out = []; let cx = c.x, cz = c.z, i = 0;
  while (i < pts.length) {
    let j = i; for (let k = pts.length - 1; k > i; k--) if (segClear(cx, cz, pts[k][0], pts[k][1], 0.42)) { j = k; break; }
    out.push(pts[j]); cx = pts[j][0]; cz = pts[j][1]; i = j + 1;
  }
  return out;
}
function say(c, tex, dur = 2.2) { c.say = dur; c.bub.material.map = tex; c.bub.material.needsUpdate = true; }

function newChar(o) {
  const built = buildChar(o.look);
  const c = {
    i: o.i, name: o.name || NAMES[o.i % NAMES.length], role: o.role || 'npc', lk: o.look, g: built.g, parts: built.parts, hit: built.hit,
    home: o.seat === undefined ? -1 : o.seat, cur: -1, isImp: !!o.isImp, friend: !!o.friend, tell: o.tell || {},
    x: o.x || 0, z: o.z || 0, yaw: o.yaw || 0, yawT: o.yaw || 0, sitting: false, steps: [], t: rnd(0, 20), speed: rnd(1.75, 2.0), spd: 0, wt: 0,
    frozen: 0, nextFreeze: rnd(2, 5), lookT: 0, lookTell: false, hesT: 0, carry: null, confused: 0, headY: 0, blinkT: rnd(1, 4), sip: 0, say: 0,
    sus: 0, base: o.role === 'hunter' ? 0 : rnd(0, 0.1), stillT: 0, sitT: 0, out: false, outT: 0, cleared: 0, cool: 0, focus: new Map(), chase: null, seatKind: '', held: 0,
  };
  if (c.isImp && c.tell.speed) c.speed *= c.tell.speed;
  if (c.role === 'hunter') c.speed = 1.95;
  built.hit.userData.char = c;
  c.bub = makeBubbleSprite(); scene.add(c.bub);
  if (c.home >= 0) { const s = SEATS[c.home]; c.x = s.x; c.z = s.z; c.yaw = c.yawT = s.yaw; c.sitting = true; c.cur = c.home; c.seatKind = s.kind; seatOcc[c.home] = c; seatOwner[c.home] = c; c.steps = [{ k: 'work', t: rnd(0.4, 9) }]; }
  scene.add(c.g); c.g.position.set(c.x, 0, c.z);
  return c;
}
function removeChars() { for (const c of chars) { scene.remove(c.g); scene.remove(c.bub); if (c.cone) scene.remove(c.cone); if (c.marker) scene.remove(c.marker); c.g.traverse(o => { if (o.isMesh && o.material && o.material.userData && o.material.userData.own) o.material.dispose(); }); } chars = []; hitMeshes = []; seatOcc = []; seatOwner = []; player = null; }

/* ---- what an employee does next ---- */
function planTask(c) {
  if (c.role === 'hunter') return planHunter(c);
  const r = rng(); let errand = r < 0.26 ? 'print' : r < 0.44 ? 'coffee' : r < 0.54 ? 'water' : r < 0.61 ? 'cabinet' : r < 0.68 ? 'snack' : r < 0.82 ? 'roam' : 'work';
  if (c.isImp && c.tell.wander && rng() < 0.4) errand = 'wander';
  const steps = [];
  if (errand === 'work') steps.push({ k: 'work', t: rnd(6, 12) });
  else if (errand === 'wander') steps.push({ k: 'stand' }, { k: 'go', node: ri(0, NODES.length - 1), odd: true }, { k: 'wait', t: rnd(1.0, 1.8), odd: true }, { k: 'seat' }, { k: 'work', t: rnd(2, 5) });
  else if (errand === 'roam') {
    // stretch the legs: an open spot somewhere in the office, a short phone call or a think, then back
    const sp = freeSpot(), a = rng() * Math.PI * 2;
    if (!sp) steps.push({ k: 'work', t: rnd(6, 12) });
    else steps.push({ k: 'work', t: rnd(3, 7) }, { k: 'stand' }, { k: 'go', node: sp.node, off: sp.off }, { k: 'wait', t: rnd(2, 4.5), legit: true, face: [sp.x + Math.sin(a) * 4, sp.z + Math.cos(a) * 4], say: pick(['📞', '🤔', '😌', '💡']) }, { k: 'seat' }, { k: 'work', t: rnd(3, 6) });
  } else {
    const P0 = POI[errand], noPaper = errand === 'print' && c.isImp && c.tell.noPrint, off = spotNear(P0.node, 0.7);
    steps.push({ k: 'work', t: rnd(4, 9) }, { k: 'stand' }, { k: 'go', node: P0.node, off }, { k: 'wait', t: rnd(2, 3.4), face: P0.at, legit: true, poi: errand });
    if (noPaper) steps.push({ k: 'sus', v: 0.75 }); else steps.push({ k: 'carry', item: P0.item });
    steps.push({ k: 'seat' }, { k: 'work', t: rnd(3, 6) }, { k: 'drop' });
  }
  c.steps = steps;
}
function planHunter(c) {
  const pois = Object.values(POI).map(p => p.node), r = rng(), hall = NODES.map((n, i) => i).filter(i => Math.abs(NODES[i].x) <= 12), node = r < 0.25 ? pick(pois) : r < 0.85 ? pick(hall) : ri(0, NODES.length - 1);
  const sp = rng() < 0.5 ? freeSpot() : null;
  c.steps = sp ? [{ k: 'go', node: sp.node, off: sp.off }, { k: 'scan', t: rnd(1.4, 2.6) }] : [{ k: 'go', node, off: spotNear(node, 1.2) }, { k: 'scan', t: rnd(1.4, 2.6) }];
}

function planHunter(c) {
  const pois = Object.values(POI).map(p => p.node), r = rng(), hall = NODES.map((n, i) => i).filter(i => Math.abs(NODES[i].x) <= 12), node = r < 0.25 ? pick(pois) : r < 0.85 ? pick(hall) : ri(0, NODES.length - 1);
  c.steps = [{ k: 'go', node }, { k: 'scan', t: rnd(1.4, 2.6) }];
}

/* ---- animation ---- */
function animate(c, dt, moving, typing, talk) {
  const p = c.parts, k = Math.min(1, dt * 10), lerp = (o, key, v, kk = k) => { o[key] += (v - o[key]) * kk; };
  if (c.sitting) {
    const kk = Math.min(1, dt * 12), lounge = c.seatKind === 'lounge';
    lerp(p.legL.rotation, 'x', -1.45, kk); lerp(p.legR.rotation, 'x', -1.45, kk);
    lerp(p.armL.rotation, 'x', typing ? -1.05 + Math.sin(c.t * 11) * 0.1 : lounge ? -0.9 : -0.4, kk);
    let ar = typing ? -1.05 + Math.sin(c.t * 11 + 1.7) * 0.1 : lounge ? -0.9 : -0.4;
    if (talk) ar = -1.1 + Math.sin(c.t * 7) * 0.5;
    else if (c.carry === 'cup' && c.sip > 0) ar = -2.3;
    lerp(p.armR.rotation, 'x', ar, kk); p.armL.rotation.z *= 0.8; p.armR.rotation.z *= 0.8;
    c.g.position.y = -0.3;
  } else if (moving) {
    c.wt += dt * c.spd * 5.4; const s = Math.sin(c.wt), amp = clamp(c.spd / 2, 0.6, 1.5);
    p.legL.rotation.x = s * 0.75 * amp; p.legR.rotation.x = -s * 0.75 * amp; p.armL.rotation.x = -s * 0.6 * amp; p.armR.rotation.x = c.carry ? -1.0 : s * 0.6 * amp;
    p.armL.rotation.z *= 0.8; p.armR.rotation.z *= 0.8;
    c.g.position.y = Math.abs(Math.sin(c.wt)) * 0.07 * amp;
  } else {
    lerp(p.legL.rotation, 'x', 0); lerp(p.legR.rotation, 'x', 0); lerp(p.armL.rotation, 'x', 0);
    lerp(p.armR.rotation, 'x', talk ? -1.15 + Math.sin(c.t * 7) * 0.5 : c.carry ? -1.0 : 0);
    lerp(p.armL.rotation, 'z', talk ? 0.2 + Math.sin(c.t * 5) * 0.15 : 0);
    c.g.position.y = Math.sin(c.t * 2.2) * 0.012;
  }
  p.torso.scale.y = 1 + Math.sin(c.t * 2.4 + c.i) * 0.018;
  p.mouth.scale.y = talk ? 0.07 * (0.6 + Math.abs(Math.sin(c.t * 10)) * 1.3) : 0.07;
  c.blinkT -= dt; const bl = c.blinkT < 0.12 && c.blinkT > 0 ? 0.12 : 1; if (c.blinkT < -0.1) c.blinkT = rnd(1.8, 5);
  p.eyes[0].scale.y = p.eyes[1].scale.y = 0.13 * bl; p.pupils[0].visible = p.pupils[1].visible = bl === 1;
}
function headLook(c, dt, lookAt) {
  let target;
  if (lookAt) { const d = angDiff(c.yawT, c.yaw); target = clamp(d, -1.3, 1.3); }
  else target = Math.sin(c.t * 0.9 + c.i) * 0.25 * (c.sitting ? 0.5 : 0.3);
  c.headY += (target - c.headY) * Math.min(1, dt * 7); c.parts.head.rotation.y = c.headY;
}

/* ---- seats ---- */
function sitAt(c, idx) { const s = SEATS[idx]; seatOcc[idx] = c; c.cur = idx; c.sitting = true; c.seatKind = s.kind; c.x = s.x; c.z = s.z; c.yaw = c.yawT = s.yaw; c.sitT = 0; }
function standUp(c) { if (c.cur >= 0 && seatOcc[c.cur] === c) seatOcc[c.cur] = null; c.cur = -1; c.sitting = false; c.seatKind = ''; }

/* ---- the update of one character ---- */
function update(c, dt) {
  c.t += dt;
  if (c.out) { c.outT += dt; const k = Math.max(0, 1 - c.outT * 2.2); c.g.scale.setScalar(k); c.g.rotation.y += dt * 9; c.g.visible = k > 0.01; c.bub.visible = false; if (c.marker) c.marker.visible = false; if (c.cone) c.cone.visible = false; return; }
  if (c.confused > 0) { c.confused -= dt; c.parts.head.rotation.z = Math.sin(c.t * 22) * 0.25; } else c.parts.head.rotation.z *= 0.8;
  if (c.cleared > 0) c.cleared -= dt;
  if (c.sip > 0) c.sip -= dt; else if (c.carry === 'cup' && c.sitting && rng() < dt * 0.25) c.sip = 1.1;
  const px = c.x, pz = c.z;
  let moving = false, typing = false, talk = false, lookAt = false, odd = 0, legit = false;
  c.hesT = 0; c.lookTell = false;
  if (c.role === 'player') { const r = updatePlayer(c, dt); moving = r.moving; typing = r.typing; legit = r.legit; lookAt = false; }
  else if (c.role === 'hunter' && c.chase) { moving = hunterChase(c, dt); lookAt = true; }
  else if (c.frozen > 0) { c.frozen -= dt; lookAt = faceWatch(c); }
  else {
    const st = c.steps[0];
    if (!st) planTask(c);
    else if (st.k === 'work') {
      if (!c.sitting) sitAt(c, c.home);
      const mode = st.mode || 'type'; typing = mode === 'type'; talk = mode === 'talk';
      st.t -= dt; c.yawT = SEATS[c.cur].yaw;
      if (talk && !c.say && rng() < dt * 0.5) say(c, bubbleTex(pick(['💬', '💡', '📊', '👍'])), 1.8);
      if (mode === 'rest' && !st.said) { st.said = 1; say(c, bubbleTex(pick(['😌', '☕', '🎵'])), 2.5); }
      if (c.isImp && c.tell.sway && c.role === 'npc' && mode === 'type') { c.lookT -= dt; if (c.lookT < -rnd(2.5, 4.5)) c.lookT = rnd(0.9, 1.6) * (0.6 + c.tell.sway); if (c.lookT > 0) { lookAt = faceWatch(c); c.lookTell = lookAt; } }
      if (st.t <= 0) c.steps.shift();
    } else if (st.k === 'stand') { standUp(c); c.steps.shift(); }
    else if (st.k === 'go') {
      if (!st.path) { st.path = route(c, st.node); if (st.off) { const l = st.path[st.path.length - 1]; st.path.push([l[0] + st.off[0], l[1] + st.off[1]]); } }
      moving = walk(c, st, dt); odd = st.odd ? 1 : 0;
      if (!st.path.length) c.steps.shift();
    } else if (st.k === 'seat') {
      let idx = st.seat === undefined ? c.home : st.seat;
      if (seatOcc[idx] && seatOcc[idx] !== c && !st.path) idx = c.home;
      const seat = SEATS[idx];
      if (!st.path) st.path = [...route(c, seat.access), [seat.x, seat.z]];
      if (st.path.length) { moving = walk(c, st, dt); if (!st.path.length && seatOcc[idx] && seatOcc[idx] !== c) { idx = c.home; st.seat = idx; st.path = [...route(c, SEATS[idx].access), [SEATS[idx].x, SEATS[idx].z]]; } }
      else {
        if (c.isImp && c.tell.hesitate && st.h === undefined) st.h = rng() < (c.tell.hesP === undefined ? 1 : c.tell.hesP) ? rnd(1.8, 2.8) : 0;
        if (st.h > 0) { st.h -= dt; c.hesT = 1; c.yawT = seat.yaw + Math.sin(c.t * 2.2) * 1.2; lookAt = st.h % 1.4 > 0.7 && faceWatch(c); }
        else { sitAt(c, idx); c.steps.shift(); }
      }
    } else if (st.k === 'wait') {
      st.t -= dt; legit = !!st.legit; odd = st.odd ? 1 : 0;
      if (st.face) c.yawT = Math.atan2(st.face[0] - c.x, st.face[1] - c.z);
      if (st.say && !st.said) { st.said = 1; say(c, bubbleTex(st.say), 2.4); }
      if (st.poi === 'print') G_.printing = true;
      if (st.t <= 0) c.steps.shift();
    } else if (st.k === 'chat') {
      st.t -= dt; legit = true; talk = true; const o = st.with;
      if (o && !o.out) c.yawT = Math.atan2(o.x - c.x, o.z - c.z);
      if (!c.say && rng() < dt * 0.9) say(c, bubbleTex(pick(['💬', '😄', '☕', '💡', '🎵'])), 1.6);
      if (st.t <= 0) c.steps.shift();
    } else if (st.k === 'carry') { setCarry(c, st.item); c.steps.shift(); }
    else if (st.k === 'drop') { setCarry(c, null); c.steps.shift(); }
    else if (st.k === 'sus') { c.sus = Math.max(c.sus, st.v); c.steps.shift(); }
    else if (st.k === 'scan') {
      st.t -= dt; c.yawT = (st.base === undefined ? (st.base = c.yaw) : st.base) + Math.sin(c.t * 1.7) * 1.1;
      if (st.t <= 0) c.steps.shift();
    } else c.steps.shift();
  }
  if (c.role !== 'hunter' && c.frozen > 0) odd = 0;
  // movement bookkeeping
  if (c.role !== 'player') c.spd = moving && dt > 0 ? Math.hypot(c.x - px, c.z - pz) / dt : 0;
  animate(c, dt, moving, typing, talk);
  c.yaw += angDiff(c.yawT, c.yaw) * Math.min(1, dt * 9);
  headLook(c, dt, lookAt || (c.role === 'hunter' && c.headT));
  if (c.role === 'hunter' && c.headT) { const d = clamp(angDiff(Math.atan2(c.headT.x - c.x, c.headT.z - c.z), c.yaw), -1.2, 1.2); c.headY += (d - c.headY) * Math.min(1, dt * 8); c.parts.head.rotation.y = c.headY; }
  if (c.role !== 'hunter') updateSus(c, dt, moving, odd, legit);
  c.g.position.x = c.x; c.g.position.z = c.z; c.g.rotation.y = c.yaw;
  if (c.say > 0) { c.say -= dt; c.bub.position.set(c.x, c.sitting ? 2.55 : 2.85, c.z); c.bub.visible = c.say > 0; } else if (c.confused > 0) { c.bub.visible = true; c.bub.position.set(c.x, 2.85, c.z); } else c.bub.visible = false;
  if (c.marker) { c.marker.position.set(c.x, (c.sitting ? 2.5 : 2.8) + Math.sin(c.t * 3) * 0.06, c.z); c.marker.visible = true; }
}
function walk(c, st, dt) {
  if (c.isImp && c.tell.freeze && c.role === 'npc') { c.nextFreeze -= dt; if (c.nextFreeze <= 0) { c.frozen = rnd(1.4, 2.4) * (0.6 + c.tell.freeze); c.nextFreeze = rnd(5, 9) / (0.4 + c.tell.freeze); return false; } }
  if (!st.path.length) return false;
  if (st.v === undefined) st.v = c.role === 'npc' ? rnd(0.92, 1.08) : 1;
  let [tx, tz] = st.path[0], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
  // round the corner instead of stopping on the waypoint
  if (st.path.length > 1 && d < 0.8 && segClear(c.x, c.z, st.path[1][0], st.path[1][1], 0.4)) { st.path.shift(); [tx, tz] = st.path[0]; dx = tx - c.x; dz = tz - c.z; d = Math.hypot(dx, dz); }
  const step = c.speed * st.v * dt;
  if (d <= step) { c.x = tx; c.z = tz; st.path.shift(); } else { c.x += dx / d * step; c.z += dz / d * step; c.yawT = Math.atan2(dx, dz); }
  return true;
}

/* ---- suspicion: how odd does this character look right now? (0 = normal, 1+ = obviously off) ---- */
function updateSus(c, dt, moving, odd, legit) {
  let s = 0;
  if (c.frozen > 0) s += 0.8;
  if (c.lookTell) s += 0.4;
  if (c.hesT) s += 0.45;
  if (odd) s += 0.32;
  if (c.role === 'player' ? c.spd > 2.5 : (moving && c.speed > 2.1)) s += c.role === 'player' ? 0.6 : 0.4;
  if (!moving && !c.sitting && !legit && !c.carry) { c.stillT += dt; if (c.stillT > 2.6) s += 0.32; } else c.stillT = 0;
  if (c.sitting) { c.sitT += dt; if (c.sitT > 28 && c.seatKind === 'desk') s += 0.1; if (c.sitT > 22 && c.seatKind !== 'desk') s += 0.1; } else c.sitT = 0;
  if (s > 0) c.sus = Math.min(1.5, c.sus + s * dt);
  else c.sus = Math.max(0, c.sus - (legit || c.carry ? 0.3 : 0.12) * dt);
}

/* ---- hunters ---- */
function hunterSee(h, dt) {
  const range = 9.5, half = 0.95, thr = G_.thr;
  let top = null, topF = 0, headT = null, headP = 0.12;
  for (const c of chars) {
    if (c.role === 'hunter' || c.out) continue;
    const dx = c.x - h.x, dz = c.z - h.z, d = Math.hypot(dx, dz);
    const inCone = d < range && Math.abs(angDiff(Math.atan2(dx, dz), h.yaw)) < half && canSee(h, c);
    const seen = inCone || (d < 1.3 && canSee(h, c));
    let f = h.focus.get(c) || 0;
    if (seen && c.cleared <= 0) {
      const p = c.sus + c.base, g = p - thr;
      if (g > 0) f += g * 1.7 * (1 - 0.35 * d / range) * dt; else f -= 0.2 * dt;
      if (p > headP) { headP = p; headT = c; }
    } else f -= 0.3 * dt;
    f = clamp(f, 0, 1.2); h.focus.set(c, f);
    if (f > topF) { topF = f; top = c; }
  }
  h.headT = headT; h.topF = topF; h.top = top;
  if (topF > 0.45 && !h.say) say(h, bubbleTex('👀'), 0.6);
  return topF >= 1 ? top : null;
}
function hunterChase(h, dt) {
  const ch = h.chase, t = ch.t;
  if (t.out || t.cleared > 0) { h.chase = null; h.steps = []; return false; }
  const d = Math.hypot(t.x - h.x, t.z - h.z);
  if (d < 1.7) {
    if (ch.wind === 0) say(h, bubbleTex('!', 'alert'), 1.0);
    ch.wind += dt; h.yawT = Math.atan2(t.x - h.x, t.z - h.z);
    if (ch.wind > 0.8) { h.chase = null; h.cool = 3.2; h.steps = []; h.focus.clear(); hunterAccuse(h, t); }
    return false;
  }
  ch.rt -= dt; if (!ch.path || ch.rt <= 0) { ch.rt = 0.7; ch.path = route(h, nearestNode(t.x, t.z)); }
  const target = ch.path.length ? ch.path[0] : [t.x, t.z], dx = target[0] - h.x, dz = target[1] - h.z, dd = Math.hypot(dx, dz), step = 2.6 * dt;
  if (dd <= step) { h.x = target[0]; h.z = target[1]; if (ch.path.length) ch.path.shift(); } else { h.x += dx / dd * step; h.z += dz / dd * step; h.yawT = Math.atan2(dx, dz); }
  h.spd = 2.6; return true;
}
function updateHunters(dt) {
  for (const h of chars) {
    if (h.role !== 'hunter') continue;
    if (h.cool > 0) h.cool -= dt;
    if (G_.state === 'play' && G_.ready <= 0 && !h.chase && h.cool <= 0) {
      h.radar = (h.radar || 0) - dt;
      if (h.radar <= 0) {                                   // sense something odd nearby and drift toward it
        h.radar = 0.6; let best = null, bp = G_.thr + 0.3;
        for (const c of chars) { if (c.role === 'hunter' || c.out || c.cleared > 0 || !canSee(h, c) || Math.hypot(c.x - h.x, c.z - h.z) > 17) continue; const p = c.sus + c.base; if (p > bp) { bp = p; best = c; } }
        if (best && h.invest !== best) { h.invest = best; h.steps = [{ k: 'go', node: nearestNode(best.x, best.z) }, { k: 'scan', t: 2 }]; }
        else if (!best) h.invest = null;
      }
      let t = hunterSee(h, dt);
      if (!t && G_.attempts > 0 && G_.time < G_.timeMax * 0.55 && rng() < dt * 0.055) {   // running out of time: take a guess at someone in view
        const pool = chars.filter(c => c.role !== 'hunter' && !c.out && c.cleared <= 0 && canSee(h, c) && Math.hypot(c.x - h.x, c.z - h.z) < 11);
        if (pool.length) t = pick(pool);
      }
      if (t && G_.attempts > 0) { h.chase = { t, wind: 0, path: null, rt: 0 }; h.steps = []; }
    } else if (!h.chase) { h.headT = null; h.topF = 0; }
    if (h.cone) {
      h.cone.visible = !h.out; h.cone.position.set(h.x, 0.06, h.z); h.cone.rotation.y = h.yaw; h.cone.scale.set(9.5, 1, 9.5);
      const hot = h.chase || h.topF > 0.45; h.cone.material.color.setHex(hot ? 0xff4d4d : 0xffd23f); h.cone.material.opacity = hot ? 0.32 : 0.2;
    }
  }
}

/* ---- the human hider ---- */
const FREE = i => seatOwner[i] === undefined && !seatOcc[i];
function playerAction() {
  const c = player; if (!c || c.out || P.busy > 0) return null;
  if (c.sitting) return { label: 'قم', fn: () => standUp(c) };
  let best = null, bd = 2.3;
  for (const k in POI) { const p = POI[k], d = Math.hypot(p.at[0] - c.x, p.at[1] - c.z); if (d < bd) { bd = d; best = { label: p.label + ' ' + p.emoji, fn: () => { P.busy = 1.5; P.busyPoi = k; c.yawT = Math.atan2(p.at[0] - c.x, p.at[1] - c.z); G_.printing = k === 'print'; } }; } }
  if (best) return best;
  let bs = -1; bd = 1.75;
  SEATS.forEach((s, i) => { if (seatOcc[i] || (seatOwner[i] && seatOwner[i] !== c)) return; const d = Math.hypot(s.x - c.x, s.z - c.z); if (d < bd) { bd = d; bs = i; } });
  if (bs >= 0) return { label: 'اجلس', fn: () => { const s = SEATS[bs]; P.tween = { fx: c.x, fz: c.z, tx: s.x, tz: s.z, t: 0, seat: bs }; } };
  return null;
}
function updatePlayer(c, dt) {
  const r = { moving: false, typing: false, legit: false };
  if (G_.state !== 'play' && G_.state !== 'reveal') return r;
  let fx = (P.keys.d || P.keys.ArrowRight ? 1 : 0) - (P.keys.a || P.keys.ArrowLeft ? 1 : 0) + P.joy.x, fy = (P.keys.w || P.keys.ArrowUp ? 1 : 0) - (P.keys.s || P.keys.ArrowDown ? 1 : 0) - P.joy.y;
  const mag = Math.hypot(fx, fy); if (mag > 1) { fx /= mag; fy /= mag; }
  if (P.tween) { const tw = P.tween; tw.t += dt / 0.35; const k = Math.min(1, tw.t); c.x = tw.fx + (tw.tx - tw.fx) * k; c.z = tw.fz + (tw.tz - tw.fz) * k; if (k >= 1) { sitAt(c, tw.seat); P.tween = null; } r.moving = true; return r; }
  if (P.busy > 0) { P.busy -= dt; r.legit = true; if (P.busyPoi === 'print') G_.printing = true; if (P.busy <= 0) { const p = POI[P.busyPoi]; setCarry(c, p.item); P.carryT = 12; G_.printing = false; sfx.task(); } return r; }
  if (P.carryT > 0) { P.carryT -= dt; if (P.carryT <= 0) setCarry(c, null); }
  if (c.sitting) {
    r.typing = c.seatKind === 'desk'; r.legit = false;
    if (mag > 0.4) standUp(c);
    else return r;
  }
  if (mag < 0.05) { c.spd = 0; r.legit = false; return r; }
  const sy = camS.yaw, dirx = Math.cos(sy) * fx - Math.sin(sy) * fy, dirz = -Math.sin(sy) * fx - Math.cos(sy) * fy;
  const run = P.run || P.keys.Shift, sp = run ? 3.4 : 2.0;      // fx,fy already have length <= 1 so a gentle joystick push walks slower
  c.x += dirx * sp * dt; c.z += dirz * sp * dt; c.spd = sp;
  resolveMove(c, 0.36);
  for (const o of chars) { if (o === c || o.out) continue; const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz); if (d < 0.62 && d > 1e-4) { const push = (0.62 - d) * 0.6; c.x += dx / d * push; c.z += dz / d * push; } }
  c.yawT = Math.atan2(dirx, dirz); r.moving = true; if (P.carryT > 0) r.legit = false;
  return r;
}
