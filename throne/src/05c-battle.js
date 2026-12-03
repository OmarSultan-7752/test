/* ================= the battle screen: watch, and give one order per round ================= */
let BT = null;
const ANIM_MS = 2300;
const ORDERS = [
  { id: 'attack', ic: '⚔️', t: 'هجوم', d: 'ضرر أكبر وخسائر أكبر' },
  { id: 'hold', ic: '🛡️', t: 'ثبات', d: 'خسائر أقل وضرر أقل' },
  { id: 'flank', ic: '🐎', t: 'التفاف', d: 'الفرسان يضربون من الجنب', need: 'cav' },
  { id: 'volley', ic: '🏹', t: 'وابل سهام', d: 'الرماة يمطرون العدو', need: 'arc' },
];
function orderMod(order, u) {
  const atk = u.inf * UNITS.inf.atk + u.arc * UNITS.arc.atk + u.cav * UNITS.cav.atk || 1;
  if (order === 'attack') return { dmg: 1.35, take: 1.2 };
  if (order === 'hold') return { dmg: 0.85, take: 0.7 };
  if (order === 'flank') return { dmg: 1 + 1.15 * (u.cav * UNITS.cav.atk / atk), take: 1.05 };
  if (order === 'volley') return { dmg: 1 + 0.9 * (u.arc * UNITS.arc.atk / atk), take: 0.9 };
  return NEUTRAL;
}
function foeOrder(u) {
  const r = RNG();
  if (u.cav > 0 && r < 0.15) return 'flank';
  if (u.arc > 0 && r < 0.3) return 'volley';
  return r < 0.72 ? 'attack' : 'hold';
}

function openBattle(ev) {
  const a = armyById(ev.aid), b = armyById(ev.bid);
  if (!a || !b || a.dead || b.dead || !hostile(a.owner, b.owner) || dist(a.x, a.y, b.x, b.y) > 1) return false;
  const me = a.owner === P && !a.caravan ? a : b, foe = me === a ? b : a;
  const st = battleSetup(me, foe);
  BT = { st, me, foe, round: 0, max: 4, busy: false, res: null, anim: null, start: { me: uTot(me.u), foe: uTot(foe.u) }, shown: { me: uTot(me.u), foe: uTot(foe.u) }, ground: TERR[tAt(me.x, me.y)] };
  BT.t = tAt(me.x, me.y);
  openSheet(`<h2>⚔️ معركة</h2><div class="small muted" style="text-align:center">${esc(me.name)} ضد ${esc(foe.name)} (${esc(ownerName(foe.owner))})</div>
    <canvas id="bcv" width="680" height="300" style="width:100%;height:auto;border-radius:14px;display:block"></canvas><div id="bpanel"></div>`);
  battlePanel();
  requestAnimationFrame(battleLoop);
  return true;
}
function battleLoop() { if (!BT) return; drawBattle(performance.now()); requestAnimationFrame(battleLoop); }

function battlePanel() {
  const B = BT, el = document.getElementById('bpanel'); if (!B || !el) return;
  const st = B.st, mine = B.me.u;
  if (B.res) { el.innerHTML = battleResultHtml(); return; }
  const side = (label, u, m, cls) => `<div class="bside"><b>${label} <span class="num">${uTot(u)}</span></b>${bar(m, cls)}<small class="muted">${unitsTxt(u)} · معنويات ${Math.round(m)}%</small></div>`;
  const orders = ORDERS.filter(o => !o.need || mine[o.need] > 0).map(o => `<button class="btn ord" data-bord="${o.id}" ${B.busy ? 'disabled' : ''}><b>${o.ic} ${o.t}</b><small>${o.d}</small></button>`).join('');
  el.innerHTML = `<div class="bsides">${side('🟦 جيشك', B.me.u, st.A.m, 'blue')}${side('🟥 العدو', B.foe.u, st.B.m, 'bad')}</div>
    <div class="hint" style="text-align:center">${B.busy ? 'القتال شغال…' : `الجولة ${B.round + 1} من ${B.max}: اختر أمرًا لجيشك`}</div>
    <div class="orders">${orders}<button class="btn ord" data-bord="retreat" ${B.busy ? 'disabled' : ''}><b>🏳️ انسحاب</b><small>تنقذ جنودك وتخسر المعركة</small></button></div>
    <div class="row-btns"><button class="btn" data-bauto="1" ${B.busy ? 'disabled' : ''}>⏩ قتال تلقائي</button></div>`;
}
function battleResultHtml() {
  const r = BT.res, me = BT.me;
  const title = r.won ? 'انتصرت!' : r.lost ? 'خسرت المعركة' : 'معركة غير حاسمة';
  return `<div class="big-ic">${r.won ? '🏆' : r.lost ? '💀' : '⚔️'}</div><h2>${title}</h2>
    <div class="lines"><div>خسائرك: ${lostTxt(r.lm)}</div><div>خسائر العدو: ${lostTxt(r.lf)}</div><div>بقي لك ${uTot(me.u)} جندي · معنويات ${Math.round(me.morale)}%</div>${r.gold ? `<div>الغنائم: 💰 ${fmt(r.gold)}</div>` : ''}${r.lost && !me.dead ? '<div>جيشك انسحب لأقرب مدينة</div>' : ''}</div>
    <div class="row-btns"><button class="btn primary" data-bend="1">تمام</button></div>`;
}
function battleOrder(order) {
  const B = BT; if (!B || B.busy || B.res) return;
  const st = B.st;
  if (order === 'retreat') { applyLoss(st.A.u, 0.08); st.A.m = Math.min(st.A.m, 10); return battleEnd(); }
  const fo = foeOrder(st.b.u), before = { me: uTot(st.a.u), foe: uTot(st.b.u) };
  clashMod(st.A, st.B, orderMod(order, st.a.u), orderMod(fo, st.b.u));
  B.round++;
  B.anim = { t0: performance.now(), from: before, to: { me: uTot(st.a.u), foe: uTot(st.b.u) }, mine: order, foe: fo };
  B.busy = true; battlePanel();
  setTimeout(() => {
    if (!BT || BT !== B) return;
    B.busy = false; B.shown = { ...B.anim.to }; B.anim = null;
    const br = battleBroke(st);
    if (br.brA || br.brB || B.round >= B.max) battleEnd(); else battlePanel();
  }, ANIM_MS);
}
function battleAuto() {
  const B = BT; if (!B || B.busy || B.res) return;
  const st = B.st;
  while (B.round < B.max) {
    const br = battleBroke(st); if (br.brA || br.brB) break;
    clashMod(st.A, st.B, orderMod('attack', st.a.u), orderMod(foeOrder(st.b.u), st.b.u)); B.round++;
  }
  B.shown = { me: uTot(st.a.u), foe: uTot(st.b.u) };
  battleEnd();
}
function battleEnd() {
  const B = BT, st = B.st, br = battleBroke(st);
  if (!br.brA && !br.brB) { // the side that is weaker now breaks, so every battle ends with a result
    const sa = strength(st.a.u) * (st.A.m + 20), sb = strength(st.b.u) * (st.B.m + 20);
    if (sa >= sb) st.B.m = Math.min(st.B.m, 20); else st.A.m = Math.min(st.A.m, 20);
  }
  B.res = battleFinish(st, true);
  G.A = G.A.filter(a => !a.dead && uTot(a.u) > 0);
  B.shown = { me: uTot(B.me.u), foe: uTot(B.foe.u) };
  battlePanel();
}

/* ---------- the little animated field ---------- */
function drawSoldier(c, x, y, type, col, dir, t, hit) {
  c.save(); c.translate(x, y); c.scale(1.75, 1.75);
  if (hit) c.translate((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
  if (type === 'cav') {
    c.fillStyle = '#5a3d24'; c.beginPath(); c.ellipse(0, 5, 11, 6, 0, 0, 7); c.fill();
    c.fillRect(dir * 8 - 2, -3, 4, 9); c.fillRect(-9, 9, 3, 6); c.fillRect(5, 9, 3, 6);
  }
  c.fillStyle = col; c.fillRect(-4, -9, 8, 12);
  c.fillStyle = '#f0c9a0'; c.beginPath(); c.arc(0, -13, 4, 0, 7); c.fill();
  c.fillStyle = '#2a2a2a'; c.fillRect(-4.5, -17, 9, 3);
  if (type === 'inf') { c.fillStyle = '#d8d8d8'; c.fillRect(dir * 5, -9, 5 * dir < 0 ? -2 : 2, 12); c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(dir * -4, -5); c.lineTo(dir * -4 + dir * -9, -14); c.stroke(); }
  if (type === 'arc') { c.strokeStyle = '#6b4a2a'; c.lineWidth = 2; c.beginPath(); c.arc(dir * 7, -4, 7, dir > 0 ? -1.2 : Math.PI - 1.2, dir > 0 ? 1.2 : Math.PI + 1.2); c.stroke(); }
  if (type === 'cav') { c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(dir * 2, -8); c.lineTo(dir * 18, -12); c.stroke(); }
  c.restore();
}
function squad(u, shown, startTotal) {
  const scale = Math.max(1, Math.ceil(startTotal / 25));
  const n = Math.max(shown > 0 ? 1 : 0, Math.round(shown / scale));
  const tot = uTot(u) || 1, list = [];
  for (const t of ['cav', 'arc', 'inf']) { const k = Math.round(n * u[t] / tot); for (let i = 0; i < k; i++) list.push(t); }
  while (list.length < n) list.push('inf');
  return list.slice(0, n);
}
function drawBattle(now) {
  const cvb = document.getElementById('bcv'); if (!cvb || !BT) return;
  const c = cvb.getContext('2d'), w = cvb.width, h = cvb.height, B = BT;
  const sky = c.createLinearGradient(0, 0, 0, h * 0.45); sky.addColorStop(0, '#7fb4e6'); sky.addColorStop(1, '#cfe6f7');
  c.fillStyle = sky; c.fillRect(0, 0, w, h * 0.45);
  const gcol = { 1: '#d3b873', 2: '#7fb261', 3: '#5a8f55', 4: '#a79e70', 5: '#8e919b' }[B.t] || '#7fb261';
  c.fillStyle = gcol; c.fillRect(0, h * 0.42, w, h * 0.58);
  c.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 14; i++) c.fillRect((i * 97) % w, h * 0.5 + (i * 41) % (h * 0.45), 26, 3);
  // timeline of the animation
  let phase = 0, k = 0;
  if (B.anim) { k = Math.min(1, (now - B.anim.t0) / ANIM_MS); phase = k < 0.34 ? 0 : k < 0.78 ? 1 : 2; }
  const reach = !B.anim ? 0 : phase === 0 ? k / 0.34 : phase === 1 ? 1 : 1 - (k - 0.78) / 0.22 * 0.7;
  const shock = phase === 1;
  const cnt = (s, from, to) => B.anim ? Math.round(from + (to - from) * (k < 0.5 ? 0 : Math.min(1, (k - 0.5) / 0.4))) : s;
  const meN = B.anim ? cnt(B.shown.me, B.anim.from.me, B.anim.to.me) : B.shown.me, foeN = B.anim ? cnt(B.shown.foe, B.anim.from.foe, B.anim.to.foe) : B.shown.foe;
  const scaleStart = Math.max(B.start.me, B.start.foe);
  const side = (u, n, left) => {
    const list = squad(u, n, scaleStart), rows = 5, cols = Math.ceil(list.length / rows) || 1;
    const baseX = left ? 60 + reach * 190 : w - 60 - reach * 190, dir = left ? 1 : -1;
    list.forEach((t, i) => {
      const col = Math.floor(i / rows), row = i % rows;
      const x = baseX - dir * col * 34 + (shock ? Math.sin(now / 55 + i) * 4 : 0), y = h * 0.43 + row * 34 + (t === 'cav' ? 2 : 0) + (col % 2) * 6;
      drawSoldier(c, x, y, t, left ? '#2b78e4' : '#d1495b', dir, now, shock && col === 0);
    });
  };
  // draw back rows first so the front overlaps naturally
  side(B.me.u, meN, true); side(B.foe.u, foeN, false);
  if (shock) { c.strokeStyle = '#fff3b0'; c.lineWidth = 3; for (let i = 0; i < 12; i++) { const x = w / 2 + (Math.random() - 0.5) * 90, y = h * 0.43 + Math.random() * 150; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (Math.random() - 0.5) * 18, y - 8 - Math.random() * 10); c.stroke(); } }
  if (B.anim) {
    c.font = '34px sans-serif'; c.textAlign = 'center';
    const ic = o => ({ attack: '⚔️', hold: '🛡️', flank: '🐎', volley: '🏹' }[o] || '');
    c.fillText(ic(B.anim.mine), 90, 48); c.fillText(ic(B.anim.foe), w - 90, 48);
  }
}
