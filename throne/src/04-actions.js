/* ================= player actions + save/load ================= */
const VILLAGE_COST = { gold: 1200, mat: 80 };
const ok = msg => ({ ok: true, msg });
const no = msg => ({ ok: false, msg });
const myArmy = id => { const a = armyById(id); return a && a.owner === P && !a.caravan ? a : null; };

const Act = {
  move(aid, x, y) {
    const a = myArmy(aid); if (!a) return no('الجيش غير موجود');
    if (!isLand(x, y)) return no('هذا ماء، ما تقدر توصله');
    const s = settleAt(x, y);
    if (s && hostile(P, s.owner)) return Act.besiege(aid, s.id);
    if (!setPathTo(a, x, y)) return no('ما فيه طريق');
    a.tgt = { k: 'tile' };
    return ok(a.path.length ? `في الطريق (${a.path.length} خطوة)` : 'أنت هنا');
  },
  stop(aid) { const a = myArmy(aid); if (!a) return no('؟'); a.path = []; a.tgt = null; return ok('وقف الجيش'); },
  besiege(aid, sid) {
    const a = myArmy(aid), s = G.S[sid]; if (!a || !s || s.dead) return no('؟');
    if (!hostile(P, s.owner)) return no('هذي مو معادية لك');
    a.tgt = { k: 'settle', id: sid };
    if (dist(a.x, a.y, s.x, s.y) > 1 && !setPathTo(a, s.x, s.y)) { a.tgt = null; return no('ما فيه طريق'); }
    return ok(`رايح لحصار ${s.name}`);
  },
  attack(aid, tid) {
    const a = myArmy(aid), t = armyById(tid); if (!a || !t) return no('؟');
    if (!hostile(P, t.owner)) return no('مو عدو');
    a.tgt = { k: 'army', id: tid }; setPathTo(a, t.x, t.y);
    return ok(`تطارد ${t.name}`);
  },
  follow(aid, tid) {
    const a = myArmy(aid), t = armyById(tid); if (!a || !t) return no('؟');
    a.tgt = { k: 'friend', id: tid }; setPathTo(a, t.x, t.y);
    return ok(`ترافق ${t.name}`);
  },
  foundCheck(x, y) {
    if (!isLand(x, y) || tAt(x, y) === T.MOUNT) return 'ما تنفع للبناء';
    const o = ownerAt(x, y);
    if (o !== -1 && o !== P) return 'أرض تابعة لمملكة ثانية';
    if (!farFromSettles(x, y, 4)) return 'قريبة من مستوطنة ثانية';
    if (!G.A.some(a => a.owner === P && !a.caravan && dist(a.x, a.y, x, y) <= 3)) return 'قرّب أحد جيوشك منها (3 خطوات)';
    const R = G.R[P];
    if (R.gold < VILLAGE_COST.gold || R.mat < VILLAGE_COST.mat) return `تحتاج ${fmt(VILLAGE_COST.gold)} ذهب و${VILLAGE_COST.mat} مواد`;
    return '';
  },
  found(x, y) {
    const why = Act.foundCheck(x, y); if (why) return no(why);
    const R = G.R[P]; R.gold -= VILLAGE_COST.gold; R.mat -= VILLAGE_COST.mat;
    const s = mkSettle(P, 'village', x, y); s.pop = 30; s.health = 80; s.gar = { inf: 3, arc: 0, cav: 0 };
    if (G.flags.firstSettle === undefined) G.flags.firstSettle = G.day;
    computeOwner();
    news(`أسست قرية ${s.name}! أول خطوة نحو مملكتك.`, '🏘️', 'good');
    return ok('تم تأسيس ' + s.name);
  },
  build(sid, key) {
    const s = G.S[sid], B = BUILD[key], R = G.R[P];
    if (!s || s.owner !== P || !B) return no('؟');
    const used = Object.values(s.b).reduce((a, b) => a + b, 0);
    if (used >= SLOTS[s.type]) return no('ما فيه أماكن فاضية');
    if (key === 'wall' && s.b.wall >= 3) return no('أعلى مستوى للسور');
    if (R.gold < B.gold) return no('الذهب ما يكفي');
    if (R.mat < B.mat) return no('المواد ما تكفي');
    R.gold -= B.gold; R.mat -= B.mat; s.b[key]++;
    return ok(`بنيت ${B.name} في ${s.name}`);
  },
  garCap(s) { return 30 * s.b.barracks; },
  recruit(sid, t, n) {
    const s = G.S[sid], R = G.R[P]; if (!s || s.owner !== P) return no('؟');
    if (s.b.barracks < 1) return no('تحتاج ثكنة');
    if (uTot(s.gar) + n > Act.garCap(s)) return no('الحامية ممتلئة. ابنِ ثكنة ثانية.');
    if (s.pop < n * 2 + 10) return no('السكان قليل');
    const cost = UNITS[t].cost * n;
    if (R.gold < cost) return no('الذهب ما يكفي');
    R.gold -= cost; s.pop -= n; s.gar[t] += n; G.flags.recruitedHome = true;
    return ok(`جنّدت ${n} ${UNITS[t].name}`);
  },
  volunteers(sid, t) {
    const s = G.S[sid], R = G.R[P]; if (!s || s.dead) return no('؟');
    if (hostile(P, s.owner)) return no('هذي معادية');
    const army = G.A.find(x => x.owner === P && !x.caravan && dist(x.x, x.y, s.x, s.y) <= 1);
    if (!army) return no('قرّب جيشك من ' + s.name);
    if (t === 'cav' && s.type === 'village') return no('الفرسان يتجندون من المدن فقط');
    const n = t === 'cav' ? 3 : 5, cost = Math.round(UNITS[t].cost * n * 1.1);
    const pool = Math.floor(s.pop / 9) - (s.volTaken || 0);
    if (pool < n) return no('ما فيه متطوعين كفاية الحين. ارجع بعد كم يوم.');
    if (R.gold < cost) return no('الذهب ما يكفي (' + fmt(cost) + ')');
    R.gold -= cost; army.u[t] += n; s.volTaken = (s.volTaken || 0) + n; s.pop = Math.max(6, s.pop - n * 0.4);
    G.flags.recruited = true;
    return ok(`انضم ${n} ${UNITS[t].name} لجيشك`);
  },
  formArmy(sid) {
    const s = G.S[sid]; if (!s || s.owner !== P) return no('؟');
    if (uTot(s.gar) < 3) return no('الحامية قليلة');
    const a = mkArmy(P, s.x, s.y, s.gar); s.gar = { inf: 0, arc: 0, cav: 0 };
    a.name = 'جيش ' + s.name;
    return ok('تشكّل ' + a.name);
  },
  garrison(aid) {
    const a = myArmy(aid); if (!a) return no('؟');
    const s = settleAt(a.x, a.y);
    if (!s || s.owner !== P) return no('لازم تكون داخل إحدى مدنك');
    for (const t of UT) s.gar[t] += a.u[t];
    a.dead = true; G.A = G.A.filter(x => !x.dead);
    return ok('دخل الجيش حامية ' + s.name);
  },
  split(aid) {
    const a = myArmy(aid); if (!a) return no('؟');
    if (uTot(a.u) < 4) return no('الجيش صغير');
    const u = { inf: Math.floor(a.u.inf / 2), arc: Math.floor(a.u.arc / 2), cav: Math.floor(a.u.cav / 2) };
    for (const t of UT) a.u[t] -= u[t];
    const b = mkArmy(P, a.x, a.y, u); b.morale = a.morale;
    return ok('انقسم الجيش إلى اثنين');
  },
  merge(aid) {
    const a = myArmy(aid); if (!a) return no('؟');
    const mates = G.A.filter(b => b !== a && b.owner === P && !b.caravan && b.x === a.x && b.y === a.y);
    if (!mates.length) return no('ما فيه جيش ثاني معك');
    for (const b of mates) { for (const t of UT) a.u[t] += b.u[t]; a.morale = (a.morale + b.morale) / 2; b.dead = true; }
    G.A = G.A.filter(x => !x.dead);
    return ok('اندمجت الجيوش');
  },

  abandon(id) {
    const c = G.active.find(x => x.id === id); if (!c) return no('؟');
    failContract(c, 'تخلّيت عنه'); return ok('تخلّيت عن العقد');
  },

  /* ---- diplomacy ---- */
  war(k) {
    if (G.rel[P][k] === 1) return no('في حرب أصلًا');
    if (G.rel[P][k] === 2) { setRel(P, k, 0); }
    declareWar(P, k, ''); return ok('أعلنت الحرب');
  },
  peaceChance(k) {
    const K = G.K[k], ratio = realmStrength(k) / Math.max(60, realmStrength(P));
    return clamp(0.3 + 0.004 * warDays(P, k) - 0.18 * Math.min(ratio, 3) + K.favor / 250, 0.05, 0.9);
  },
  peace(k) {
    if (G.rel[P][k] !== 1) return no('مو في حرب');
    if (G.active.some(c => c.warSet && c.x === k)) return no('عندك عقد حرب ضدهم');
    if (RNG() < Act.peaceChance(k)) { makePeace(P, k); return ok('وافقوا على السلام'); }
    return no('رفضوا السلام. حاول بعد كم يوم.');
  },
  ally(k) {
    const K = G.K[k];
    if (G.rel[P][k] !== 0) return no('لازم تكون في سلام معهم');
    if (K.favor < 30) return no('ثقتهم فيك قليلة (تحتاج 30). نفّذ عقودًا أو أرسل هدايا.');
    setRel(P, k, 2); K.favor = Math.min(100, K.favor + 8); news(`تحالفت مع ${K.name}`, '🤝', 'good'); return ok('تحالفتم!');
  },
  unally(k) { if (G.rel[P][k] !== 2) return no('؟'); setRel(P, k, 0); G.K[k].favor -= 25; news(`أنهيت حلفك مع ${G.K[k].name}`, '🤝'); return ok('انتهى الحلف'); },
  gift(k) {
    const R = G.R[P]; if (R.gold < 500) return no('تحتاج 500 ذهب');
    R.gold -= 500; G.K[k].favor = Math.min(100, G.K[k].favor + 7);
    return ok('هديتك أعجبتهم');
  },
  bribe(k) {
    const R = G.R[P], K = G.K[k];
    if (K.bribed >= 0.9) return no('النبلاء كلهم معك تقريبًا');
    if (R.gold < 3000) return no('تحتاج 3,000 ذهب');
    R.gold -= 3000; K.bribed = Math.min(0.9, K.bribed + 0.15);
    return ok(`اشتريت ولاء مزيد من نبلاء ${K.name} (${Math.round(K.bribed * 100)}%)`);
  },
  coupInfo(k) {
    const K = G.K[k], cap = G.S[K.capital];
    const mine = G.A.filter(a => a.owner === P && !a.caravan && a.x === cap.x && a.y === cap.y);
    const units = mine.reduce((n, a) => n + uTot(a.u), 0);
    const theirs = uTot(cap.gar) + G.A.filter(a => a.owner === k && a.x === cap.x && a.y === cap.y).reduce((n, a) => n + uTot(a.u), 0);
    const ratio = units / Math.max(8, theirs);
    const chance = clamp(0.1 + 0.3 * Math.min(ratio, 2) + 0.45 * K.bribed, 0.05, 0.95);
    return { cap, mine, units, theirs, ratio, chance, inside: mine.length > 0, trusted: K.favor >= 10 && G.rel[P][k] !== 1 };
  },
  coup(k) {
    const K = G.K[k], info = Act.coupInfo(k);
    if (!K.alive) return no('المملكة سقطت');
    if (!info.inside) return no('لازم جيشك يكون داخل العاصمة');
    if (!info.trusted) return no('ما عندك ثقة كافية (10+) أو أنت في حرب معهم');
    const cap = info.cap;
    if (RNG() < info.chance) {
      cap.owner = P; cap.pop = Math.max(20, cap.pop * 0.9); cap.mor = 60; cap.siege = 0;
      for (const t of UT) cap.gar[t] = Math.floor(cap.gar[t] * (0.3 + 0.7 * K.bribed));
      let joined = 0, rebels = 0;
      for (const s of settlesOf(k)) {
        if (s.id === cap.id) continue;
        if (RNG() < K.bribed * 0.85) { s.owner = P; joined++; } else { s.owner = REB; rebels++; }
      }
      for (const a of G.A) if (a.owner === k) a.dead = true;
      G.A = G.A.filter(a => !a.dead);
      K.alive = false;
      for (let j = 0; j < 6; j++) if (j !== k) setRel(k, j, 0);
      for (const o of G.K) if (o.alive && o.id !== k) o.favor -= 15;
      G.offers = G.offers.filter(o => o.k !== k);
      for (const c of G.active.slice()) if (c.k === k) endContract(c);
      computeOwner();
      news(`انقلاب ناجح! سقطت ${K.name}، وانضمت ${joined} من مدنها لك، وانفصلت ${rebels} كمتمردين.`, '👑', 'good');
      EVQ.push({ type: 'report', ic: '👑', title: 'نجح الانقلاب!', lines: [`سقط ${K.ruler} وأصبحت ${cap.name} لك`, `${joined} مدينة انضمت إليك`, `${rebels} مدينة تمرّدت (استولِ عليها بالقوة)`], win: true });
      checkEnd();
      return ok('نجح الانقلاب');
    }
    for (const a of info.mine) { for (const t of UT) a.u[t] = Math.floor(a.u[t] * 0.35); a.morale = 30; if (uTot(a.u) <= 0) a.dead = true; }
    G.A = G.A.filter(a => !a.dead);
    for (const a of info.mine) { const p = findPath(a.x, a.y, a.x + 4, a.y); }
    K.bribed *= 0.5; K.favor = -100;
    declareWar(k, P, 'فشل الانقلاب');
    EVQ.push({ type: 'report', ic: '🗡️', title: 'فشل الانقلاب', lines: [`اكتُشفت المؤامرة وخسرت أغلب جنودك`, `${K.name} أعلنت عليك الحرب`], win: false });
    return no('فشل الانقلاب!');
  },
};

/* ---------- save / load ---------- */
function saveGame() {
  if (!G) return;
  try {
    const { owner, ...rest } = G;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...rest, map: Array.from(G.map).join('') }));
  } catch (e) { /* storage may be unavailable */ }
}
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY); if (!raw) return false;
    const o = JSON.parse(raw);
    o.map = Uint8Array.from(o.map.split('').map(Number));
    o.owner = null; o.dirty = true;
    G = o;
    for (const a of G.A) { a.rx = a.x; a.ry = a.y; }
    computeOwner();
    return true;
  } catch (e) { return false; }
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
