/* ================= UI: HUD, mission banner, selection, screens, sheets, main loop ================= */
const el = {};
const ui = { screen: null, acc: 0, last: 0, started: false, sheetOpen: false, ev: null, wait: false, speed: 2, follow: false, followId: 0, mOpen: true, unl: {} };
const DAYMS = [0, 650, 300, 130];
const $ = s => document.querySelector(s);
let toastTimer = 0;
function toast(msg) {
  const t = el.toast; t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}
const rateTxt = v => { const r = Math.round(v); return `<small class="${r >= 0 ? 'plus' : 'minus'}"><span class="num">${r >= 0 ? '+' : '−'}${Math.abs(r)}</span></small>`; };
const bar = (v, cls = '') => `<div class="bar ${cls}"><div style="width:${clamp(v, 0, 100)}%"></div></div>`;
const unitsTxt = u => UT.filter(t => u[t] > 0).map(t => `${UNITS[t].ic}${u[t]}`).join(' ') || '—';
const relOf = k => G.rel[P][k];
const relChip = k => { const r = relOf(k); return `<span class="chip ${r === 1 ? 'war' : r === 2 ? 'ally' : ''}">${r === 1 ? '⚔️ حرب' : r === 2 ? '🤝 حلف' : '🕊️ سلم'}</span>`; };
const myTotalUnits = () => armiesOf(P).filter(a => !a.caravan).reduce((n, a) => n + uTot(a.u), 0) + settlesOf(P).reduce((n, s) => n + uTot(s.gar), 0);
const NAV_NAME = { towns: 'مدني', armies: 'جيوشي', realms: 'الممالك' };

/* ---------- time: it runs while you move (or while you choose to wait) ---------- */
function playerBusy() {
  return G.A.some(a => {
    if (a.owner !== P || a.caravan) return false;
    if (a.path.length > 0) return true;
    if (a.tgt && a.tgt.k === 'settle') { const s = G.S[a.tgt.id]; return !!s && !s.dead && dist(a.x, a.y, s.x, s.y) <= 1 && hostile(P, s.owner); }
    return false;
  });
}
const timeRunning = () => !!G && ui.started && !ui.sheetOpen && !ui.screen && (ui.wait || playerBusy());

/* ---------- top bar ---------- */
function renderTop() {
  if (!G) return;
  const R = G.R[P], inc = incomeOf(P), run = timeRunning();
  el.date.innerHTML = `اليوم ${dayOfYear()} · السنة ${yearOf()}${run ? '' : ' <span class="muted small">⏸ الوقت واقف</span>'}`;
  const showMat = isUnlocked('towns');
  el.res.innerHTML = `<span class="res">💰 <span class="num">${fmt(R.gold)}</span>${rateTxt(inc.gold)}</span><span class="res">🌾 <span class="num">${fmt(R.food)}</span>${rateTxt(inc.food)}</span>${showMat ? `<span class="res">🪵 <span class="num">${fmt(R.mat)}</span>${rateTxt(inc.mat)}</span>` : ''}`;
  el.bWait.classList.toggle('on', ui.wait);
  el.bSpeed.textContent = '×' + ui.speed;
  const m = curMission();
  document.querySelectorAll('#nav button').forEach(b => {
    const name = b.dataset.nav, un = isUnlocked(name);
    b.hidden = !un;
    if (un && !ui.unl[name] && name !== 'map' && name !== 'contracts') { ui.unl[name] = true; if (ui.started) { toast(`🔓 انفتح تبويب ${NAV_NAME[name]}`); b.classList.add('fresh'); setTimeout(() => b.classList.remove('fresh'), 6000); } }
    b.classList.toggle('on', (name === 'map' && !ui.screen) || name === ui.screen);
    b.classList.toggle('hl', !!(m && m.hl === name && ui.screen !== name));
  });
  const bd = document.querySelector('#nav [data-nav=contracts]');
  const old = bd.querySelector('.bd'); if (old) old.remove();
  if (G.active.length) { const b = document.createElement('span'); b.className = 'bd'; b.textContent = G.active.length; bd.appendChild(b); }
  el.bTilt.classList.toggle('on', cam.tilt);
}

/* ---------- mission banner ---------- */
function renderMission() {
  const m = curMission(), box = el.mission;
  if (!G || !m || ui.screen) { box.hidden = true; return; }
  box.hidden = false;
  let extra = '';
  if (m.id === 'found' && G.R[P].gold < VILLAGE_COST.gold) extra = `<div class="m-d minus">تنقصك ${fmt(VILLAGE_COST.gold - G.R[P].gold)} ذهب. اقبل عقودًا أكثر.</div>`;
  box.innerHTML = `<div class="m-h"><span class="mi">${m.ic}</span><b>${esc(m.t)}</b>${missionTarget() ? '<button class="m-go" data-mgo="1">📍 أرِني</button>' : ''}</div>${ui.mOpen ? `<div class="m-d">${esc(missionDesc(m))}</div>${extra}` : ''}`;
}
function updateMarks() {
  MARK.length = 0;
  if (!G) return;
  for (const c of G.active) {
    if (c.type === 'hunt') { const b = armyById(c.aid); if (b) MARK.push({ x: b.x, y: b.y, ic: '🎯' }); }
    if (c.type === 'escort') { const car = armyById(c.cid); if (car) MARK.push({ x: car.x, y: car.y, ic: '📦' }); const B = G.S[c.to]; if (B) MARK.push({ x: B.x, y: B.y, ic: '🏁' }); }
  }
  MTARGET = ui.screen ? null : missionTarget();
}

/* ---------- selection bar ---------- */
function select(o) { sel = o; renderSel(); }
function renderSel() {
  if (!G || !sel || ui.screen) { el.selbar.hidden = true; return; }
  let html = '';
  if (sel.k === 'army') { const a = armyById(sel.id); if (!a) { sel = null; el.selbar.hidden = true; return; } html = selArmy(a); }
  else if (sel.k === 'settle') { const s = G.S[sel.id]; if (!s || s.dead) { sel = null; el.selbar.hidden = true; return; } html = selSettle(s); }
  else html = selTile(sel.x, sel.y);
  el.selbar.innerHTML = html; el.selbar.hidden = false;
}
function volunteersHtml(a) {
  const s = G.S.find(x => !x.dead && x.type !== 'camp' && !hostile(P, x.owner) && dist(a.x, a.y, x.x, x.y) <= 1);
  if (!s) return '';
  const pool = Math.max(0, Math.floor(s.pop / 9) - (s.volTaken || 0)), cost = (t, n) => fmt(Math.round(UNITS[t].cost * n * 1.1));
  return `<div class="lines"><div><b>👥 متطوعون في ${esc(s.name)}</b> <span class="muted small">متاح الحين: ${pool}</span></div>
    <div class="acts"><button class="btn primary" data-vol="${s.id}:inf">🛡️ +5 مشاة 💰${cost('inf', 5)}</button><button class="btn" data-vol="${s.id}:arc">🏹 +5 رماة 💰${cost('arc', 5)}</button>${s.type !== 'village' ? `<button class="btn" data-vol="${s.id}:cav">🐎 +3 فرسان 💰${cost('cav', 3)}</button>` : ''}</div></div>`;
}
function selArmy(a) {
  const mine = a.owner === P && !a.caravan;
  const head = `<div class="sel-h"><span class="dot" style="background:${facColor(a.owner)}"></span><b>${esc(a.name)}</b><button class="x" data-sa="clear" aria-label="إغلاق">✕</button></div>`;
  if (mine) {
    const here = settleAt(a.x, a.y), mates = G.A.some(b => b !== a && b.owner === P && !b.caravan && b.x === a.x && b.y === a.y);
    const st = a.tgt && a.tgt.k === 'settle' ? `يحاصر/رايح لـ${esc(G.S[a.tgt.id].name)}` : a.tgt && a.tgt.k === 'army' ? 'يطارد عدوًا' : a.tgt && a.tgt.k === 'friend' ? 'يرافق قافلة' : a.path.length ? `في الطريق (${a.path.length} خطوة)` : 'واقف';
    const first = !G.flags.moved;
    return `${head}<div class="facts"><span class="fact">${unitsTxt(a.u)}</span><span class="fact">معنويات ${Math.round(a.morale)}%</span><span class="fact">${st}</span></div>
      ${volunteersHtml(a)}
      <div class="acts"><button class="btn" data-sa="stop">⏹ قف</button><button class="btn" data-sa="split">✂️ قسّم</button>${mates ? '<button class="btn" data-sa="merge">🔗 ادمج</button>' : ''}${here && here.owner === P ? '<button class="btn" data-sa="garrison">🏠 أدخل الحامية</button>' : ''}</div>
      <div class="hint">${first ? '👆 اضغط أي مكان في الخريطة لتحريك جيشك.' : 'اضغط مكانًا للتحرك، أو عدوًا لمهاجمته، أو مدينة معادية لحصارها.'}</div>`;
  }
  const me = mainArmy();
  const ratio = me ? strength(a.u) / Math.max(1, strength(me.u)) : 0;
  const cmp = !me ? '' : ratio > 1.3 ? '<span class="fact minus">أقوى منك بوضوح</span>' : ratio > 0.8 ? '<span class="fact">قوة متقاربة</span>' : '<span class="fact plus">أضعف منك</span>';
  return `${head}<div class="facts"><span class="fact">${esc(ownerName(a.owner))}</span><span class="fact">${uTot(a.u)} مقاتل</span>${cmp}${a.owner < 5 ? relChip(a.owner) : ''}</div>
    <div class="hint">${hostile(P, a.owner) ? 'عدو. اضغط جيشك أول ثم اضغط عليه لمهاجمته.' : 'ليس عدوًا الحين.'}</div>`;
}
function selSettle(s) {
  const own = s.owner === P;
  const head = `<div class="sel-h"><span class="dot" style="background:${facColor(s.owner)}"></span><b>${TYPE_IC[s.type]} ${esc(s.name)}</b><button class="x" data-sa="clear" aria-label="إغلاق">✕</button></div>`;
  const gar = own ? unitsTxt(s.gar) : `~${Math.round(uTot(s.gar) / 5) * 5} جندي`;
  return `${head}<div class="facts"><span class="fact">${TYPE_AR[s.type]}</span><span class="fact">${esc(ownerName(s.owner))}</span><span class="fact">👥 ${Math.floor(s.pop)}</span><span class="fact">حامية ${gar}</span>${s.siege ? '<span class="fact minus">🔥 تحت الحصار</span>' : ''}</div>
    <div class="acts">${own ? `<button class="btn primary" data-sa="open">افتح المدينة</button>` : ''}</div>
    ${!own && hostile(P, s.owner) ? '<div class="hint">اضغط جيشك أول ثم اضغط عليها لحصارها.</div>' : !own ? '<div class="hint">اضغط جيشك ثم اضغط هنا ليدخلها ويجنّد متطوعين.</div>' : ''}`;
}
function selTile(x, y) {
  const t = tAt(x, y), o = ownerAt(x, y);
  const head = `<div class="sel-h"><span class="dot" style="background:${o >= 0 ? facColor(o) : '#aaa'}"></span><b>${TERR[t].name}</b><button class="x" data-sa="clear" aria-label="إغلاق">✕</button></div>`;
  const why = t === T.WATER ? 'ماء' : Act.foundCheck(x, y);
  return `${head}<div class="facts"><span class="fact">${o >= 0 ? 'أرض ' + esc(ownerName(o)) : 'أرض فاضية'}</span><span class="fact">دفاع +${Math.round(TERR[t].def * 100)}%</span></div>
    ${t === T.WATER ? '' : `<div class="acts"><button class="btn primary" data-sa="found" ${why ? 'disabled' : ''}>🏘️ ابنِ قرية هنا (${fmt(VILLAGE_COST.gold)} ذهب)</button></div>${why ? `<div class="hint">${esc(why)}</div>` : ''}`}`;
}
function selAction(a) {
  const army = sel && sel.k === 'army' ? myArmy(sel.id) : null;
  let r = null;
  if (a === 'clear') { sel = null; renderSel(); return; }
  if (a === 'open' && sel && sel.k === 'settle') return openSettle(sel.id);
  if (a === 'found' && sel && sel.k === 'tile') r = Act.found(sel.x, sel.y);
  if (army) {
    if (a === 'stop') r = Act.stop(army.id);
    if (a === 'split') r = Act.split(army.id);
    if (a === 'merge') r = Act.merge(army.id);
    if (a === 'garrison') { r = Act.garrison(army.id); if (r.ok) sel = null; }
  }
  if (r) { toast(r.msg); afterAction(); }
}
function afterAction() { checkMission(); updateMarks(); renderTop(); renderSel(); renderMission(); if (ui.screen) renderScreen(); drainEvents(); }

/* ---------- map tap ---------- */
function ordered(a, r) { toast(r.msg); if (r.ok) { G.flags.moved = true; ui.follow = true; ui.followId = a.id; } afterAction(); }
function onMapTap(sx, sy) {
  if (!G || ui.screen || ui.sheetOpen) return;
  const hit = pickAt(sx, sy);
  const [fx, fy] = unproj(sx, sy), tx = clamp(Math.floor(fx), 0, W - 1), ty = clamp(Math.floor(fy), 0, H - 1);
  const mine = sel && sel.k === 'army' ? myArmy(sel.id) : null;
  if (mine) {
    if (hit && hit.k === 'army') {
      const b = hit.a;
      if (b.id === mine.id) { sel = null; renderSel(); return; }
      if (b.owner === P && !b.caravan) { select({ k: 'army', id: b.id }); return; }
      if (b.caravan) { ordered(mine, Act.follow(mine.id, b.id)); return; }
      if (hostile(P, b.owner)) { ordered(mine, Act.attack(mine.id, b.id)); return; }
      if (b.owner < 5) {
        const K = G.K[b.owner];
        openSheet(`<div class="big-ic">⚔️</div><h2>إعلان حرب؟</h2><p class="sub">هذا جيش ${esc(K.name)} وأنتم في ${relOf(b.owner) === 2 ? 'حلف' : 'سلم'}. الهجوم يعني حربًا معهم وكل جيوشهم.</p>
          <div class="choice"><button class="btn danger" data-war="${b.owner}:${b.id}">أعلن الحرب وهاجم</button><button class="btn" data-close="1">تراجع</button></div>`);
        return;
      }
    }
    if (hit && hit.k === 'settle') {
      const s = hit.s;
      if (hostile(P, s.owner)) { ordered(mine, Act.besiege(mine.id, s.id)); return; }
      ordered(mine, Act.move(mine.id, s.x, s.y)); return;
    }
    const r = Act.move(mine.id, tx, ty);
    ordered(mine, r);
    return;
  }
  if (hit && hit.k === 'army') select({ k: 'army', id: hit.a.id });
  else if (hit && hit.k === 'settle') select({ k: 'settle', id: hit.s.id });
  else select({ k: 'tile', x: tx, y: ty });
}

/* ---------- sheets ---------- */
function openSheet(html) {
  ui.sheetOpen = true; ui.wait = false;
  el.modal.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; el.modal.hidden = false;
  const f = el.modal.querySelector('button'); if (f) f.focus();
  renderTop(); renderMission();
}
function closeSheet() {
  el.modal.hidden = true; ui.sheetOpen = false; ui.ev = null; BT = null; ui.acc = 0;
  renderTop(); renderSel(); renderMission(); drainEvents();
}
function drainEvents() {
  while (EVQ.length) {
    const e = EVQ[0];
    if (e.type === 'toast') { EVQ.shift(); toast(e.text); continue; }
    if (ui.sheetOpen) return;
    EVQ.shift();
    if (e.type === 'battle') { if (openBattle(e)) return; continue; }
    if (e.type === 'event') showEvent(e); else if (e.type === 'report') showReport(e); else if (e.type === 'end') showEnd(e);
    return;
  }
}
function showEvent(e) {
  ui.ev = e;
  openSheet(`<div class="big-ic">${e.ic}</div><h2>${esc(e.title)}</h2><p class="sub">${esc(e.text)}</p><div class="choice">${e.opts.map((o, i) => `<button class="btn ${i === 0 ? 'primary' : ''}" data-ev="${i}">${esc(o.label)}</button>`).join('')}</div>`);
}
function showReport(e) {
  openSheet(`<div class="big-ic">${e.ic}</div><h2>${esc(e.title)}</h2><div class="lines">${e.lines.map(l => `<div>${esc(l)}</div>`).join('')}</div><div class="row-btns"><button class="btn primary" data-close="1">تمام</button></div>`);
}
function showEnd(e) {
  openSheet(`<div class="big-ic">${e.win ? '👑' : '🕯️'}</div><h2>${esc(e.title)}</h2><div class="lines">${e.lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>
    <div class="row-btns">${e.win ? '<button class="btn" data-close="1">كمّل اللعب</button>' : ''}<button class="btn primary" data-newgame="1">رحلة جديدة</button></div>`);
}
function showNews() {
  openSheet(`<h2>📰 الأخبار</h2><div class="list">${G.news.slice(0, 40).map(n => `<div class="news-i ${n.k}"><span>${n.ic}</span><div>${esc(n.t)}<div class="nd">اليوم ${n.d}</div></div></div>`).join('') || '<div class="empty">ما فيه أخبار بعد</div>'}</div><div class="row-btns"><button class="btn primary" data-close="1">إغلاق</button></div>`);
}
function showIntro() {
  openSheet(`<div class="big-ic">🗡️</div><h2>أنت قائد مرتزقة</h2><div class="lines">
    <div>عندك فرقة صغيرة (11 جندي) وشوية ذهب.</div>
    <div>أول مهمة سهلة: اهزم لصوص قريبين. اتبع <b>السهم ⬇️</b> وحرّك جيشك بالضغط على الخريطة.</div>
    <div>الوقت يمشي <b>بس وأنت تتحرك</b>، ولما تقف يوقف. خذ راحتك وفكّر.</div></div>
    <div class="row-btns"><button class="btn primary" data-close="1">يلا نبدأ</button></div>`);
}

/* ---------- settlement sheet ---------- */
function buildReason(s, k) {
  const B = BUILD[k], R = G.R[P];
  const used = Object.values(s.b).reduce((a, b) => a + b, 0);
  if (used >= SLOTS[s.type]) return 'ما فيه أماكن';
  if (k === 'wall' && s.b.wall >= 3) return 'أعلى مستوى';
  if (R.gold < B.gold) return 'الذهب ما يكفي';
  if (R.mat < B.mat) return 'المواد ما تكفي';
  return '';
}
function recruitReason(s, t) {
  const R = G.R[P];
  if (s.b.barracks < 1) return 'تحتاج ثكنة';
  if (uTot(s.gar) + 5 > Act.garCap(s)) return 'الحامية ممتلئة';
  if (s.pop < 20) return 'السكان قليل';
  if (R.gold < UNITS[t].cost * 5) return 'الذهب ما يكفي';
  return '';
}
function openSettle(id) {
  const s = G.S[id]; if (!s || s.dead) return;
  const e = settleEcon(s), used = Object.values(s.b).reduce((a, b) => a + b, 0), slots = SLOTS[s.type];
  const builds = Object.keys(BUILD).map(k => { const B = BUILD[k], why = buildReason(s, k); return `<button class="tile" data-build="${id}:${k}" ${why ? 'disabled' : ''}><span class="ico">${B.ic}</span><span class="tn">${B.name} <span class="num">×${s.b[k]}</span></span><span class="td">${why ? '🔒 ' + why : B.d}</span><span class="tc">💰${fmt(B.gold)} 🪵${B.mat}</span></button>`; }).join('');
  const rec = UT.map(t => { const why = recruitReason(s, t); return `<button class="tile" data-recruit="${id}:${t}" ${why ? 'disabled' : ''}><span class="ico">${UNITS[t].ic}</span><span class="tn">${UNITS[t].name} ×5</span><span class="td">${why ? '🔒 ' + why : 'قوة هجوم ' + UNITS[t].atk}</span><span class="tc">💰${fmt(UNITS[t].cost * 5)}</span></button>`; }).join('');
  const sgn = v => (Math.round(v) >= 0 ? '+' : '−') + Math.abs(Math.round(v));
  openSheet(`<div class="big-ic">${TYPE_IC[s.type]}</div><h2>${esc(s.name)}</h2>
    <div class="facts" style="justify-content:center"><span class="fact">${TYPE_AR[s.type]}</span><span class="fact">👥 ${Math.floor(s.pop)}/${popCap(s)}</span><span class="fact">🏗️ ${used}/${slots}</span></div>
    <div><div class="small muted">الصحة ${Math.round(s.health)}%</div>${bar(s.health, s.health < 45 ? 'bad' : '')}</div>
    <div class="facts" style="justify-content:center"><span class="fact">💰 <span class="num">${sgn(e.gold)}</span></span><span class="fact">🌾 <span class="num">${sgn(e.food - e.eat)}</span></span><span class="fact">🪵 <span class="num">${sgn(e.mat)}</span></span><span class="fact">حامية ${unitsTxt(s.gar)}</span></div>
    <h3>🏗️ البناء</h3><div class="tiles">${builds}</div>
    <h3>⚔️ التجنيد <span class="small muted">(الحامية ${uTot(s.gar)}/${Act.garCap(s)})</span></h3><div class="tiles">${rec}</div>
    <div class="row-btns"><button class="btn primary" data-formarmy="${id}" ${uTot(s.gar) < 3 ? 'disabled' : ''}>شكّل جيشًا من الحامية</button><button class="btn" data-close="1">إغلاق</button></div>`);
}

/* ---------- full-screen panels ---------- */
function openScreen(name) {
  if (ui.screen === name) { closeScreen(); return; }
  ui.screen = name; ui.wait = false; el.screen.hidden = false; renderScreen(); renderSel(); renderTop(); renderMission(); updateMarks();
}
function closeScreen() { ui.screen = null; el.screen.hidden = true; renderSel(); renderTop(); renderMission(); updateMarks(); }
function renderScreen() {
  if (!ui.screen || !G) return;
  const scroll = el.screen.scrollTop;
  el.screen.innerHTML = ({ towns: screenTowns, armies: screenArmies, realms: screenRealms, contracts: screenContracts }[ui.screen])();
  el.screen.scrollTop = scroll;
}
function screenTowns() {
  const mine = settlesOf(P), inc = incomeOf(P);
  const cards = mine.map(s => { const e = settleEcon(s); return `<div class="card"><div class="card-h"><span class="big">${TYPE_IC[s.type]}</span><div><b>${esc(s.name)}</b><span class="muted small">${TYPE_AR[s.type]} · 👥 ${Math.floor(s.pop)} · حامية ${uTot(s.gar)}</span></div><button class="btn primary" data-opensettle="${s.id}">افتح</button></div>
    ${bar(s.health, s.health < 45 ? 'bad' : '')}<div class="facts"><span class="fact">💰 <span class="num">${e.gold >= 0 ? '+' : ''}${Math.round(e.gold)}</span></span><span class="fact">🌾 <span class="num">${Math.round(e.food - e.eat) >= 0 ? '+' : ''}${Math.round(e.food - e.eat)}</span></span>${s.siege ? '<span class="fact minus">🔥 محاصرة</span>' : ''}<span class="fact">🏗️ ${Object.values(s.b).reduce((a, b) => a + b, 0)}/${SLOTS[s.type]}</span></div></div>`; }).join('');
  return `<div class="sec-h"><h2>🏰 مدني</h2><span class="muted small">${mine.length} مستوطنة</span></div>
    <div class="hint">هنا تدير مدنك: افتح مدينة وابنِ فيها (مزارع، أسواق، ثكنات) وجنّد جنودها.</div>
    <div class="facts"><span class="fact">💰 ${rateTxt(inc.gold)} يوميًا</span><span class="fact">🌾 ${rateTxt(inc.food)}</span><span class="fact">🪵 ${rateTxt(inc.mat)}</span><span class="fact">👥 ${fmt(mine.reduce((n, s) => n + s.pop, 0))}</span></div>
    ${cards || '<div class="empty">🏕️ ما عندك مدن بعد.<br>اضغط على أرض فاضية في الخريطة (غير ملونة) وقرّب جيشك منها، ثم ابنِ قرية بـ' + fmt(VILLAGE_COST.gold) + ' ذهب.</div>'}`;
}
function screenArmies() {
  const mine = armiesOf(P).filter(a => !a.caravan);
  const cards = mine.map(a => { const here = settleAt(a.x, a.y); return `<div class="card"><div class="card-h"><span class="big">⚔️</span><div><b>${esc(a.name)}</b><span class="muted small">${esc(a.leader)} · ${here ? 'في ' + esc(here.name) : 'في الميدان'}</span></div><button class="btn primary" data-showarmy="${a.id}">📍 أرِني</button></div>
    <div class="facts"><span class="fact">${unitsTxt(a.u)}</span><span class="fact">💪 ${strength(a.u)}</span><span class="fact">${a.path.length ? 'في الطريق' : 'واقف'}</span></div>${bar(a.morale, a.morale < 40 ? 'bad' : a.morale < 65 ? 'warn' : '')}<div class="small muted">المعنويات ${Math.round(a.morale)}% · رواتب ${uUpkeep(a.u).toFixed(1)}/يوم</div></div>`; }).join('');
  return `<div class="sec-h"><h2>⚔️ جيوشي</h2><span class="muted small">إجمالي ${myTotalUnits()} جندي</span></div><div class="hint">كل جيوشك هنا. اضغط "أرِني" لتروح لجيش في الخريطة.</div>${cards || '<div class="empty">ما عندك جيوش. جنّد في مدينة فيها ثكنة ثم شكّل جيشًا.</div>'}`;
}
function screenRealms() {
  const cards = G.K.map(K => {
    if (!K.alive) return `<div class="card" style="opacity:.55"><div class="card-h"><span class="big">💀</span><div><b>${esc(K.name)}</b><span class="muted small">سقطت</span></div><span></span></div></div>`;
    const r = relOf(K.id), sets = settlesOf(K.id), st = realmStrength(K.id);
    const info = Act.coupInfo(K.id);
    const acts = [];
    if (r === 1) acts.push(`<button class="btn" data-dip="peace:${K.id}">🕊️ اطلب السلام (${Math.round(Act.peaceChance(K.id) * 100)}%)</button>`);
    if (r === 0) { acts.push(`<button class="btn danger" data-dip="war:${K.id}">⚔️ أعلن الحرب</button>`); acts.push(`<button class="btn" data-dip="ally:${K.id}" ${K.favor < 30 ? 'disabled' : ''}>🤝 تحالف</button>`); }
    if (r === 2) { acts.push(`<button class="btn" data-dip="unally:${K.id}">💔 أنهِ الحلف</button>`); acts.push(`<button class="btn danger" data-dip="war:${K.id}">⚔️ حرب</button>`); }
    acts.push(`<button class="btn" data-dip="gift:${K.id}">🎁 هدية (500)</button>`);
    const coup = `<div class="lines"><div><b>👑 الانقلاب</b> <span class="muted small">اشترِ ولاء النبلاء ثم ادخل العاصمة بجيش قوي</span></div>
      <div class="small">ولاء النبلاء لك: <b>${Math.round(K.bribed * 100)}%</b> ${bar(K.bribed * 100, 'blue')}</div>
      <div class="small">جيشك في العاصمة: <b>${info.units}</b> · مدافعوها: <b>${info.theirs}</b> · فرصة النجاح: <b>${info.inside ? Math.round(info.chance * 100) + '%' : '—'}</b></div>
      <div class="acts"><button class="btn" data-dip="bribe:${K.id}">💰 اشترِ نبلاء (3,000)</button><button class="btn danger" data-dip="coup:${K.id}" ${info.inside && info.trusted ? '' : 'disabled'}>⚔️ نفّذ الانقلاب</button><button class="btn" data-showcap="${K.id}">📍 العاصمة</button></div>
      ${info.inside && !info.trusted ? '<div class="hint">تحتاج ثقة 10+ وأن تكون في سلم معهم.</div>' : !info.inside ? '<div class="hint">أدخل بجيشك إلى العاصمة أولًا (تبقى في سلم معهم).</div>' : ''}</div>`;
    return `<div class="card"><div class="card-h"><span class="dotc" style="background:${K.color}"></span><div><b>${esc(K.name)}</b><span class="muted small">${esc(K.ruler)} · ${sets.length} مدينة · قوة ${fmt(st)}</span></div>${relChip(K.id)}</div>
      <div class="small muted">ثقتهم فيك ${K.favor > 0 ? '+' : ''}${Math.round(K.favor)}</div>${bar(50 + K.favor / 2, K.favor < 0 ? 'bad' : '')}
      <div class="acts">${acts.join('')}</div>${coup}</div>`;
  }).join('');
  const myS = settlesOf(P).length, all = G.S.filter(s => !s.dead && s.type !== 'camp').length;
  return `<div class="sec-h"><h2>👑 الممالك</h2><span class="muted small">لفوزك: ${Math.ceil(all * 0.6)} مدينة (عندك ${myS} من ${all})</span></div>
    <div class="hint">خمس ممالك. تحالف معها أو حاربها، أو اشترِ نبلاءها وانقلب على ملكها.</div>${bar(myS / Math.max(1, all * 0.6) * 100)}${cards}`;
}
function contractCard(c, active) {
  const K = G.K[c.k];
  const left = active ? c.due - G.day : c.exp - G.day;
  let prog = '';
  if (active && c.type === 'war') prog = `<div class="small">الجيوش المهزومة: <b>${c.count || 0}/${c.need}</b></div>`;
  return `<div class="card ${active ? 'hero' : ''}"><div class="card-h"><span class="big">${c.type === 'hunt' ? '🎯' : c.type === 'escort' ? '📦' : '⚔️'}</span><div><b>${esc(c.title)}</b><span class="muted small">${esc(K.name)}</span></div><span class="chip">${left} يوم</span></div>
    <div class="small">${esc(c.desc)}</div>${prog}
    <div class="facts"><span class="fact">💰 ${fmt(c.reward)}</span><span class="fact">⭐ ثقة +${c.favor}</span></div>
    <div class="acts">${active ? `<button class="btn" data-cshow="${c.id}">📍 أرِني</button><button class="btn danger" data-cabandon="${c.id}">تخلَّ عنه</button>` : `<button class="btn primary" data-caccept="${c.id}">قبول العقد</button>${c.type === 'hunt' ? `<button class="btn" data-cspot="${c.id}">📍 المكان</button>` : ''}`}</div></div>`;
}
function screenContracts() {
  const act = G.active.map(c => contractCard(c, true)).join('');
  const off = G.offers.slice().sort((a, b) => a.k - b.k).map(c => contractCard(c, false)).join('');
  return `<div class="sec-h"><h2>📜 العقود</h2><span class="muted small">${G.active.length}/3 نشطة</span></div>
    <div class="hint">العقود مهام من الملوك مقابل ذهب وثقة. اختر واحدًا واضغط "قبول العقد"، وبعدها اتبع العلامة على الخريطة.</div>
    ${act ? `<h3>نشطة</h3>${act}` : ''}<h3>عروض الممالك</h3>${off || '<div class="empty">ما فيه عروض الحين. ارجع بعد كم يوم.</div>'}`;
}

/* ---------- delegated clicks ---------- */
function onDocClick(e) {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.bord) return battleOrder(d.bord);
  if (d.bauto) return battleAuto();
  if (d.bend) { closeSheet(); afterAction(); return; }
  if (d.close) return closeSheet();
  if (d.mgo) { const tg = missionTarget(); if (tg) { ui.follow = false; centerOn(tg.x, tg.y, Math.max(cam.s, 13)); } return; }
  if (d.ev !== undefined && ui.ev) { const ev = ui.ev; closeSheetKeep(); ev.opts[+d.ev].run(); afterAction(); closeSheetFinish(); return; }
  if (d.newgame) { clearSave(); closeSheet(); showStart(); return; }
  if (d.war) { const [k, id] = d.war.split(':').map(Number); const m = sel && sel.k === 'army' ? myArmy(sel.id) : null; Act.war(k); closeSheet(); if (m) { ordered(m, Act.attack(m.id, id)); } else afterAction(); return; }
  if (d.vol) { const [id, k] = d.vol.split(':'); const r = Act.volunteers(+id, k); toast(r.msg); afterAction(); return; }
  if (d.build) { const [id, k] = d.build.split(':'); const r = Act.build(+id, k); toast(r.msg); afterAction(); if (ui.sheetOpen) openSettle(+id); return; }
  if (d.recruit) { const [id, k] = d.recruit.split(':'); const r = Act.recruit(+id, k, 5); toast(r.msg); afterAction(); if (ui.sheetOpen) openSettle(+id); return; }
  if (d.formarmy) { const r = Act.formArmy(+d.formarmy); toast(r.msg); if (r.ok) { const a = G.A[G.A.length - 1]; sel = { k: 'army', id: a.id }; closeSheet(); centerOn(a.x, a.y); closeScreen(); } afterAction(); return; }
  if (d.opensettle) return openSettle(+d.opensettle);
  if (d.showarmy) { const a = armyById(+d.showarmy); if (a) { closeScreen(); sel = { k: 'army', id: a.id }; ui.follow = false; centerOn(a.x, a.y, Math.max(cam.s, 14)); renderSel(); } return; }
  if (d.showcap) { const K = G.K[+d.showcap], c = G.S[K.capital]; closeScreen(); ui.follow = false; centerOn(c.x, c.y, Math.max(cam.s, 14)); sel = { k: 'settle', id: c.id }; renderSel(); return; }
  if (d.dip) { const [act, k] = d.dip.split(':'); const r = Act[act](+k); toast(r.msg); afterAction(); return; }
  if (d.caccept) { const r = acceptContract(+d.caccept); toast(r.msg); afterAction(); return; }
  if (d.cabandon) { const r = Act.abandon(+d.cabandon); toast(r.msg); afterAction(); return; }
  if (d.cshow) { const c = G.active.find(x => x.id === +d.cshow); if (!c) return; let p = null; if (c.type === 'hunt') p = armyById(c.aid); if (c.type === 'escort') p = armyById(c.cid); if (c.type === 'war') p = G.A.find(a => a.owner === c.x); if (p) { closeScreen(); ui.follow = false; centerOn(p.x, p.y, Math.max(cam.s, 12)); } return; }
  if (d.cspot) { const c = G.offers.find(x => x.id === +d.cspot); if (c && c.spot) { closeScreen(); ui.follow = false; centerOn(c.spot[0], c.spot[1], Math.max(cam.s, 12)); } return; }
}
// events must apply before the sheet closes (they may queue new popups), so split the close in two steps
function closeSheetKeep() { el.modal.hidden = true; ui.sheetOpen = false; }
function closeSheetFinish() { ui.ev = null; ui.acc = 0; renderTop(); renderSel(); renderMission(); drainEvents(); }

/* ---------- game flow ---------- */
function runDay() {
  dayStep(); checkMission();
  updateMarks(); renderTop(); renderSel(); renderMission();
  if (ui.screen) renderScreen();
  drainEvents();
  if (G.day % 5 === 0) saveGame();
}
let drawAvg = 6, skipN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(250, now - (ui.last || now)); ui.last = now;
  if (G && ui.started) {
    if (timeRunning()) {
      ui.acc += dt;
      const ms = DAYMS[ui.speed]; let n = 0;
      while (ui.acc >= ms && n++ < 3) { ui.acc -= ms; runDay(); if (!G || !timeRunning()) break; }
    } else ui.acc = 0;
    if (ui.follow) {
      const a = armyById(ui.followId);
      if (a && a.path.length) { cam.x += (a.rx + 0.5 - cam.x) * 0.1; cam.y += (a.ry + 0.5 - cam.y) * 0.1; clampCam(); }
    }
    if (!ui.sheetOpen) {
      if (skipN > 0) skipN--;
      else { const t0 = performance.now(); draw(now); drawAvg = drawAvg * 0.8 + (performance.now() - t0) * 0.2; skipN = drawAvg > 30 ? 2 : drawAvg > 14 ? 1 : 0; }
    }
  }
}
function begin(first) {
  ui.started = true; ui.screen = null; ui.sheetOpen = false; ui.acc = 0; ui.wait = false; ui.speed = 2; ui.follow = false; ui.mOpen = true;
  $('#start').hidden = true; el.modal.hidden = true; el.screen.hidden = true; $('#app').hidden = false;
  EVQ.length = 0; G.interactive = true; G.flags = G.flags || {};
  if (G.mission === undefined) G.mission = 0;
  for (const n of ['towns', 'armies', 'realms']) ui.unl[n] = isUnlocked(n);
  requestAnimationFrame(() => {
    resizeCanvas();
    const me = mainArmy() || armiesOf(P)[0];
    if (me) { centerOn(me.x, me.y, 16); sel = { k: 'army', id: me.id }; } else { const s = settlesOf(P)[0]; if (s) centerOn(s.x, s.y, 14); sel = null; }
    updateMarks(); renderTop(); renderSel(); renderMission();
    if (first) showIntro(); else toast('تابعت رحلتك. حرّك جيشك أو اضغط ⏳ للانتظار');
  });
}
function showStart() { ui.started = false; $('#app').hidden = true; $('#start').hidden = false; $('#btnCont').hidden = !hasSave(); }
function startNew() {
  const name = $('#pname').value.trim() || 'القائد', seed = parseInt($('#pseed').value, 10);
  sel = null; newGame(name, isFinite(seed) && seed > 0 ? seed : undefined); G.dirty = true; terr = null; ui.unl = {};
  begin(true);
}

function initUI() {
  el.date = $('#date'); el.res = $('#res'); el.selbar = $('#selbar'); el.screen = $('#screen'); el.modal = $('#modal'); el.toast = $('#toast'); el.bTilt = $('#bTilt');
  el.mission = $('#mission'); el.bWait = $('#bWait'); el.bSpeed = $('#bSpeed');
  cv = $('#map'); ctx = cv.getContext('2d');
  setupInput(onMapTap);
  onUserPan = () => { ui.follow = false; };
  window.addEventListener('resize', resizeCanvas);
  document.addEventListener('click', onDocClick);
  el.selbar.addEventListener('click', e => { const b = e.target.closest('[data-sa]'); if (b && !b.disabled) selAction(b.dataset.sa); });
  el.mission.addEventListener('click', e => { if (e.target.closest('[data-mgo]')) return; ui.mOpen = !ui.mOpen; renderMission(); });
  el.bWait.addEventListener('click', () => { if (!G || !ui.started || ui.sheetOpen) return; ui.wait = !ui.wait; if (ui.wait) closeScreen(); renderTop(); });
  el.bSpeed.addEventListener('click', () => { ui.speed = ui.speed % 3 + 1; renderTop(); });
  document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => { if (!G || !ui.started) return; if (b.dataset.nav === 'map') closeScreen(); else openScreen(b.dataset.nav); }));
  $('#btnNews').addEventListener('click', () => { if (G && ui.started && !ui.sheetOpen) showNews(); });
  $('#bIn').addEventListener('click', () => { cam.s *= 1.3; clampCam(); });
  $('#bOut').addEventListener('click', () => { cam.s /= 1.3; clampCam(); });
  $('#bTilt').addEventListener('click', () => { cam.tilt = !cam.tilt; renderTop(); });
  $('#bCenter').addEventListener('click', () => {
    ui.follow = false;
    const a = sel && sel.k === 'army' ? armyById(sel.id) : mainArmy();
    const s = sel && sel.k === 'settle' ? G.S[sel.id] : null;
    const t = a || s || settlesOf(P)[0]; if (t) centerOn(t.x, t.y);
  });
  $('#btnNew').addEventListener('click', startNew);
  $('#btnCont').addEventListener('click', () => { if (loadGame()) { terr = null; begin(false); } });
  document.addEventListener('keydown', e => {
    if (!G || !ui.started) return;
    if (e.key === ' ' && !ui.sheetOpen) { e.preventDefault(); ui.wait = !ui.wait; renderTop(); }
    if (e.key === 'Escape') { if (ui.sheetOpen) { if (!(BT && !BT.res)) closeSheet(); } else if (ui.screen) closeScreen(); else { sel = null; renderSel(); } }
  });
  window.addEventListener('pagehide', () => { if (G && ui.started) saveGame(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G && ui.started) { saveGame(); ui.wait = false; renderTop(); } });
  showStart();
  requestAnimationFrame(frame);
}
initUI();
window.__throne = { get G() { return G; }, proj, get drawAvg() { return drawAvg; }, dayStep, Act, EVQ, cam, runDay, checkMission, MISSIONS, ui, select: o => { sel = o; renderSel(); } };
