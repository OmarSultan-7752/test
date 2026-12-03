/* ================= simulation ================= */
let EVQ = []; // pending popups for the UI: events, battle reports, endings

function news(text, ic = '📜', kind = 'info') {
  G.news.unshift({ d: G.day, t: text, ic, k: kind });
  if (G.news.length > 90) G.news.length = 90;
}
const popCap = s => POPCAP[s.type] + s.b.house * 25;
function settleEcon(s) {
  const b = s.b, h = s.health / 100;
  return {
    gold: s.pop * 0.09 * h + b.market * 16 + (s.type === 'city' ? 8 : 0),
    food: b.farm * 9 + s.pop * 0.05,
    eat: s.pop * 0.11,
    mat: b.mine * 6 + (s.type === 'city' ? 3 : s.type === 'town' ? 1.5 : 0.5),
  };
}
function incomeOf(f) {
  let gi = 0, fi = 0, mi = 0, up = 0, eat = 0;
  for (const s of G.S) {
    if (s.dead || s.owner !== f) continue;
    const e = settleEcon(s); gi += e.gold; fi += e.food; mi += e.mat; eat += e.eat; up += uUpkeep(s.gar); eat += uTot(s.gar) * 0.1;
  }
  for (const a of G.A) if (a.owner === f && !a.caravan) { up += uUpkeep(a.u); eat += uTot(a.u) * 0.1; }
  return { gold: gi - up, food: fi - eat, mat: mi };
}
const fname = f => f < 5 ? G.K[f].name : f === P ? 'أنت' : f === BAND ? 'قطاع الطرق' : 'المتمردون';
const ownerName = f => f < 5 ? G.K[f].name : f === P ? 'مملكتك' : f === BAND ? 'قطاع الطرق' : 'المتمردين';
const yearOf = () => Math.floor(G.day / 360) + 1;
const dayOfYear = () => (G.day % 360) + 1;

function setRel(a, b, v) { G.rel[a][b] = v; G.rel[b][a] = v; }
function declareWar(a, b, why) {
  if (G.rel[a][b] === 1) return;
  setRel(a, b, 1); G.warStart[a + '-' + b] = G.warStart[b + '-' + a] = G.day;
  if (a === P || b === P) { const k = a === P ? b : a; G.K[k].favor = Math.min(G.K[k].favor, -20); news(`${a === P ? 'أعلنت' : G.K[k].name + ' أعلنت'} الحرب ${a === P ? 'على ' + G.K[k].name : 'عليك'}${why ? ' (' + why + ')' : ''}`, '⚔️', 'bad'); }
  else news(`${G.K[a].name} أعلنت الحرب على ${G.K[b].name}`, '⚔️');
}
function makePeace(a, b) {
  if (G.rel[a][b] !== 1) return;
  setRel(a, b, 0);
  if (a === P || b === P) news(`تم السلام مع ${G.K[a === P ? b : a].name}`, '🕊️', 'good');
  else news(`${G.K[a].name} و${G.K[b].name} عقدتا السلام`, '🕊️');
}
const warDays = (a, b) => G.day - (G.warStart[a + '-' + b] || G.day);

/* ---------- new game ---------- */
function newGame(pname, seed) {
  seed = seed || Math.floor(Math.random() * 1e9);
  const map = genTerrain(seed);
  G = {
    v: 1, seed, pname: pname || 'القائد', day: 0, nid: 1, map, owner: null, dirty: true,
    R: [], K: [], rel: Array.from({ length: 6 }, () => Array(6).fill(0)), S: [], A: [], offers: [], active: [], news: [],
    warStart: {}, stats: { battles: 0, won: 0, lost: 0, kills: 0, captured: 0 }, flags: {}, names: [], won: false, lost: false,
  };
  placeWorld();
  computeOwner();
  G.R[P] = { gold: 1800, food: 260, mat: 160, inc: { gold: 0, food: 0, mat: 0 } };
  // one early war so there is something to do from day one
  const a = ri(0, 4); let b = (a + ri(1, 4)) % 5;
  setRel(a, b, 1); G.warStart[a + '-' + b] = G.warStart[b + '-' + a] = 0;
  // player start: a wandering band near a random kingdom capital
  const k0 = ri(0, 4), cap = G.S[G.K[k0].capital];
  let start = null;
  for (let tries = 0; tries < 300 && !start; tries++) {
    const x = cap.x + ri(-8, 8), y = cap.y + ri(-8, 8);
    const d = eucl(x, y, cap.x, cap.y);
    if (d < 4 || d > 9 || !isLand(x, y) || tAt(x, y) === T.MOUNT || settleAt(x, y)) continue;
    start = [x, y];
  }
  start = start || [cap.x + 1, cap.y + 1];
  const pa = mkArmy(P, start[0], start[1], { inf: 7, arc: 3, cav: 1 }, 'القائد ' + G.pname);
  pa.name = 'فرقة المرتزقة'; pa.lead = 3;
  G.interactive = false; G.mission = 0; G.tut = null;
  for (let tries = 0; tries < 300 && !G.tut; tries++) {
    const x = start[0] + ri(-9, 9), y = start[1] + ri(-9, 9), d = eucl(x, y, start[0], start[1]);
    if (d < 6 || d > 9.5 || !isLand(x, y) || tAt(x, y) === T.MOUNT || tAt(x, y) === T.HILL || settleAt(x, y) || ownerAt(x, y) >= 0 && false) continue;
    if (!findPath(start[0], start[1], x, y)) continue;
    const tb = mkArmy(BAND, x, y, { inf: 4, arc: 2, cav: 0 }); tb.noAI = true; tb.name = 'لصوص الطريق'; tb.lead = 1; G.tut = { aid: tb.id };
  }
  genContracts();
  news(`بدأت رحلتك من قرب ${G.S[G.K[k0].capital].name}. عندك فرقة صغيرة وذهب قليل، وطموحك كبير.`, '🗡️');
  return G;
}

/* ---------- economy ---------- */
function economy() {
  for (let f = 0; f <= 5; f++) {
    if (f < 5 && !G.K[f].alive) continue;
    const R = G.R[f]; let gi = 0, fi = 0, mi = 0, up = 0, eat = 0;
    for (const s of G.S) {
      if (s.dead || s.owner !== f) continue;
      const e = settleEcon(s); gi += e.gold; fi += e.food; mi += e.mat; eat += e.eat;
      up += uUpkeep(s.gar); eat += uTot(s.gar) * 0.1;
    }
    for (const a of G.A) if (a.owner === f && !a.caravan) { up += uUpkeep(a.u); eat += uTot(a.u) * 0.1; }
    R.gold += gi - up; R.food += fi - eat; R.mat += mi;
    R.inc = { gold: gi - up, food: fi - eat, mat: mi };
    if (R.food < 0) { R.food = 0; starve(f); }
    if (R.gold < 0) { desertion(f); if (R.gold < -600) R.gold = -600; }
  }
  for (const s of G.S) {
    if (s.dead || s.type === 'camp') continue;
    const f = s.owner, R = f <= 5 ? G.R[f] : null, fed = R ? R.food > 0 : true;
    const cap = popCap(s);
    if (!s.siege) {
      if (fed && s.pop < cap) s.pop += Math.max(0.12, s.pop * 0.008 * (s.health / 100));
      s.mor = Math.min(70, s.mor + 2);
    }
    if (s.pop > cap) s.pop -= (s.pop - cap) * 0.02;
    if (s.volTaken > 0 && G.day % 4 === 0) s.volTaken--;
    const target = 72 + s.b.clinic * 9 - (R && R.food <= 0 ? 25 : 0);
    s.health += clamp(target - s.health, -1.5, 1.5);
    if (s.health < 35) s.pop -= s.pop * 0.012;
    s.pop = Math.max(6, s.pop);
    s.health = clamp(s.health, 0, 100);
    if (f !== P && f !== BAND && uTot(s.gar) < s.pop * 0.07 && RNG() < 0.25) s.gar.inf++;
  }
}
function starve(f) {
  for (const s of G.S) if (!s.dead && s.owner === f) s.pop *= 0.985;
  for (const a of G.A) if (a.owner === f) a.morale = Math.max(10, a.morale - 3);
  if (f === P && G.day - (G.flags.starveNews || -99) > 8) { G.flags.starveNews = G.day; news('المجاعة! خزينة الطعام فاضية، والناس والجنود يعانون. ابنِ مزارع.', '🌾', 'bad'); }
}
function desertion(f) {
  const cut = u => { for (const t of UT) { const x = u[t] * 0.03; u[t] -= Math.floor(x) + (RNG() < x % 1 ? 1 : 0); u[t] = Math.max(0, u[t]); } };
  for (const a of G.A) if (a.owner === f && !a.caravan) { cut(a.u); a.morale = Math.max(10, a.morale - 2); if (uTot(a.u) <= 0) a.dead = true; }
  for (const s of G.S) if (!s.dead && s.owner === f) cut(s.gar);
  if (f === P && G.day - (G.flags.payNews || -99) > 8) { G.flags.payNews = G.day; news('ما معك ذهب للرواتب! الجنود يهربون. اجمع فلوس أو قلّل الجيش.', '💸', 'bad'); }
}

/* ---------- combat core ---------- */
function dmgOf(X, Y) {
  const tot = uTot(Y.u) || 1;
  let atk = 0;
  for (const t of UT) {
    const n = X.u[t]; if (!n) continue;
    let mult = 0;
    for (const t2 of UT) mult += (Y.u[t2] / tot) * COUNTER[t][t2];
    atk += n * UNITS[t].atk * mult;
  }
  return atk * (0.55 + 0.45 * X.m / 100) * (1 + 0.07 * X.lead) * rr(0.85, 1.15) * 0.26;
}
const hpOf = Y => (Y.u.inf * UNITS.inf.hp + Y.u.arc * UNITS.arc.hp + Y.u.cav * UNITS.cav.hp) * (1 + Y.defB) + 1;
function applyLoss(u, frac) {
  const lost = { inf: 0, arc: 0, cav: 0 };
  for (const t of UT) {
    const x = u[t] * frac; let l = Math.floor(x) + (RNG() < x - Math.floor(x) ? 1 : 0);
    l = Math.min(u[t], l); u[t] -= l; lost[t] = l;
  }
  return lost;
}
function clash(A, B) {
  const dA = dmgOf(A, B), dB = dmgOf(B, A);
  const fB = Math.min(0.8, dA / hpOf(B)), fA = Math.min(0.8, dB / hpOf(A));
  applyLoss(B.u, fB); applyLoss(A.u, fA);
  A.m = clamp(A.m - 5 - 45 * fA + (fB > fA ? 6 : 0), 0, 100);
  B.m = clamp(B.m - 5 - 45 * fB + (fA > fB ? 6 : 0), 0, 100);
}
const sumLost = (before, u) => ({ inf: before.inf - u.inf, arc: before.arc - u.arc, cav: before.cav - u.cav });
const lostTxt = l => UT.filter(t => l[t] > 0).map(t => UNITS[t].ic + l[t]).join(' ') || 'لا شي';

const NEUTRAL = { dmg: 1, take: 1 };
function battleSetup(a, b) {
  G.stats.battles++;
  const terA = TERR[tAt(a.x, a.y)].def, terB = TERR[tAt(b.x, b.y)].def;
  return {
    a, b, bA: uCopy(a.u), bB: uCopy(b.u),
    A: { u: a.u, m: a.morale, lead: a.lead, defB: a.path.length ? 0 : terA },
    B: { u: b.u, m: b.morale, lead: b.lead, defB: b.path.length ? 0 : terB },
  };
}
function clashMod(A, B, mA, mB) {
  const dA = dmgOf(A, B) * mA.dmg, dB = dmgOf(B, A) * mB.dmg;
  const fB = Math.min(0.8, dA / hpOf(B) * mB.take), fA = Math.min(0.8, dB / hpOf(A) * mA.take);
  applyLoss(B.u, fB); applyLoss(A.u, fA);
  A.m = clamp(A.m - 5 - 45 * fA + (fB > fA ? 6 : 0), 0, 100);
  B.m = clamp(B.m - 5 - 45 * fB + (fA > fB ? 6 : 0), 0, 100);
}
function battleBroke(st) {
  const dA = uTot(st.a.u) <= 0, dB = uTot(st.b.u) <= 0;
  return {
    brA: dA || st.A.m < 25 || uTot(st.a.u) < uTot(st.bA) * 0.25,
    brB: dB || st.B.m < 25 || uTot(st.b.u) < uTot(st.bB) * 0.25,
  };
}
function battleFinish(st, interactive) {
  const { a, b } = st;
  a.morale = st.A.m; b.morale = st.B.m;
  const lA = sumLost(st.bA, a.u), lB = sumLost(st.bB, b.u);
  const deadA = uTot(a.u) <= 0, deadB = uTot(b.u) <= 0;
  const brokeA = !deadA && (a.morale < 25 || uTot(a.u) < uTot(st.bA) * 0.25), brokeB = !deadB && (b.morale < 25 || uTot(b.u) < uTot(st.bB) * 0.25);
  let winner = null, loser = null;
  if (deadA || (brokeA && !brokeB)) { winner = b; loser = a; } else if (deadB || (brokeB && !brokeA)) { winner = a; loser = b; }
  const killsA = uTot(st.bB) - uTot(b.u), killsB = uTot(st.bA) - uTot(a.u);
  G.stats.kills += (a.owner === P ? killsA : 0) + (b.owner === P ? killsB : 0);
  if (deadA) a.dead = true; if (deadB) b.dead = true;
  let gold = 0;
  if (winner) {
    winner.morale = Math.min(100, winner.morale + 10); winner.lead = Math.min(8, winner.lead + (RNG() < 0.15 ? 1 : 0));
    const kills = loser === a ? killsA : killsB;
    gold = kills * 8;
    if (winner.owner <= 5) G.R[winner.owner].gold += gold;
    if (!loser.dead) retreat(loser);
    onDefeat(winner, loser);
  } else { a.morale = Math.max(a.morale, 20); b.morale = Math.max(b.morale, 20); }
  const me = a.owner === P ? a : b.owner === P ? b : null;
  const res = { winner, loser, lA, lB, gold, me };
  if (me) {
    const foe = me === a ? b : a, lm = me === a ? lA : lB, lf = me === a ? lB : lA;
    const won = winner === me, lost = loser === me;
    if (won) G.stats.won++; if (lost) G.stats.lost++;
    res.won = won; res.lost = lost; res.lm = lm; res.lf = lf; res.foe = foe;
    if (!interactive) EVQ.push({ type: 'report', ic: won ? '🏆' : lost ? '💀' : '⚔️', title: won ? 'انتصرت في المعركة!' : lost ? 'خسرت المعركة' : 'معركة غير حاسمة',
      lines: [`ضد ${foe.name} (${ownerName(foe.owner)})`, `خسائرك: ${lostTxt(lm)}`, `خسائر العدو: ${lostTxt(lf)}`, `بقي لك ${uTot(me.u)} جندي ومعنوياتك ${Math.round(me.morale)}%`], win: won });
  }
  return res;
}
function battleArmies(a, b) {
  const st = battleSetup(a, b);
  for (let r = 0; r < 2 && uTot(a.u) > 0 && uTot(b.u) > 0; r++) clashMod(st.A, st.B, NEUTRAL, NEUTRAL);
  return battleFinish(st, false);
}
function retreat(a) {
  a.tgt = null; a.mp = 0; a.morale = Math.max(a.morale, 35);
  let dest = null, bd = 1e9;
  for (const s of G.S) {
    if (s.dead) continue;
    if (a.owner === BAND ? s.type !== 'camp' || s.owner !== BAND : !friendly(a.owner, s.owner)) continue;
    const d = dist(a.x, a.y, s.x, s.y);
    if (d > 0 && d < bd) { bd = d; dest = s; }
  }
  a.path = dest ? (findPath(a.x, a.y, dest.x, dest.y) || []) : [];
}
function onDefeat(winner, loser) {
  if (winner.owner !== P) return;
  for (const c of G.active) {
    if (c.type === 'hunt' && c.aid === loser.id) c.done = true;
    if (c.type === 'war' && loser.owner === c.x) { c.count = (c.count || 0) + 1; if (c.count >= c.need) c.done = true; }
  }
}

function siegeRound(a, s, raidOnly) {
  const mil = Math.floor(s.pop * 0.03);
  const du = { inf: s.gar.inf + mil, arc: s.gar.arc, cav: s.gar.cav };
  const def = Math.min(3, s.b.wall) * 0.2 + ({ village: 0.05, town: 0.15, city: 0.3, camp: 0.05 })[s.type] + TERR[tAt(s.x, s.y)].def * 0.5 + 0.1;
  const A = { u: a.u, m: a.morale, lead: a.lead, defB: 0 }, B = { u: du, m: s.mor, lead: 2, defB: def };
  const bA = uTot(a.u), bD = uTot(du);
  clash(A, B);
  a.morale = A.m; s.mor = B.m;
  const lostInf = (s.gar.inf + mil) - du.inf;
  const gShare = (s.gar.inf + mil) > 0 ? s.gar.inf / (s.gar.inf + mil) : 0;
  const lostGar = Math.round(lostInf * gShare);
  s.gar.inf = Math.max(0, s.gar.inf - lostGar); s.gar.arc = du.arc; s.gar.cav = du.cav;
  s.pop = Math.max(5, s.pop - (lostInf - lostGar));
  s.health = Math.max(10, s.health - 0.6); s.siege = (s.siege || 0) + 1;
  if (a.owner === P) G.stats.kills += Math.max(0, bD - uTot(du));
  if (uTot(a.u) <= 0) { a.dead = true; return 'dead'; }
  const remain = uTot(s.gar) + Math.floor(s.pop * 0.03);
  const fallen = remain <= 3 || s.mor < 12;
  if (fallen && !raidOnly) { capture(s, a); return 'captured'; }
  if (raidOnly) return fallen ? 'plunder' : 'repelled';
  if (a.morale < 20) { s.siege = 0; retreat(a); return 'repulsed'; }
  if (a.owner === P) {
    EVQ.push({ type: 'toast', text: `حصار ${s.name}: بقي ${remain} مدافع. جيشك ${uTot(a.u)} بمعنويات ${Math.round(a.morale)}%` });
  }
  return 'ongoing';
}
function raid(a, s) {
  const r = siegeRound(a, s, true);
  if (r === 'dead') return;
  if (r === 'plunder' || (r === 'repelled' && strength(a.u) > strength(s.gar) * 1.3)) {
    const R = s.owner <= 5 ? G.R[s.owner] : null;
    const stolen = R ? Math.min(Math.round(R.gold * 0.1), 400) : 0;
    if (R) R.gold -= stolen;
    s.pop = Math.max(6, s.pop * 0.95);
    const camp = G.S.find(c => c.id === a.home && !c.dead); if (camp) camp.loot += stolen;
    if (s.owner === P) { news(`قطاع الطرق نهبوا ${s.name} وسرقوا ${stolen} ذهب!`, '🏴‍☠️', 'bad'); EVQ.push({ type: 'toast', text: `🏴‍☠️ غارة على ${s.name}` }); }
  }
  a.raided = true; s.siege = 0; retreat(a);
}
function destroyCamp(s, a) {
  s.dead = true; G.stats.captured++;
  if (a.owner === P) G.flags.camps = (G.flags.camps || 0) + 1;
  const gold = s.loot + 200;
  if (a.owner <= 5) G.R[a.owner].gold += gold;
  if (a.owner === P) { news(`دمّرت ${s.name} وغنمت ${fmt(gold)} ذهب`, '🏆', 'good'); EVQ.push({ type: 'report', ic: '🏴‍☠️', title: 'سقط معسكر قطاع الطرق', lines: [s.name, `الغنائم: ${fmt(gold)} ذهب`], win: true }); }
  for (const b of G.A) if (b.home === s.id) b.home = null;
  a.tgt = null; a.path = [];
}
function capture(s, a) {
  if (s.type === 'camp') { destroyCamp(s, a); return; }
  const old = s.owner, newO = a.owner;
  const lootG = Math.round(Math.min(old <= 5 ? G.R[old].gold * 0.15 : 200, 2500) + s.pop * 3);
  if (newO <= 5) G.R[newO].gold += lootG;
  if (old <= 5) G.R[old].gold = Math.max(0, G.R[old].gold - Math.round(lootG * 0.6));
  s.owner = newO; s.pop = Math.max(8, s.pop * 0.72); s.siege = 0; s.mor = 60; s.health = Math.max(30, s.health - 15);
  for (const k of Object.keys(s.b)) s.b[k] = Math.floor(s.b[k] * 0.7);
  const keep = { inf: 0, arc: 0, cav: 0 };
  for (const t of UT) { keep[t] = Math.floor(a.u[t] * 0.2); a.u[t] -= keep[t]; }
  s.gar = keep; a.tgt = null; a.path = [];
  G.stats.captured += newO === P ? 1 : 0;
  if (newO === P && G.flags.firstSettle === undefined) G.flags.firstSettle = G.day;
  if (newO === P) { news(`سقطت ${s.name}! أصبحت لك. غنمت ${fmt(lootG)} ذهب.`, '🏰', 'good'); EVQ.push({ type: 'report', ic: '🏰', title: `سقطت ${s.name}`, lines: [`كانت تابعة لـ${ownerName(old)}`, `الغنائم: ${fmt(lootG)} ذهب`, 'اتركها تتعافى وابنِ فيها'], win: true }); }
  else if (old === P) { news(`خسرت ${s.name} لصالح ${ownerName(newO)}!`, '💔', 'bad'); EVQ.push({ type: 'report', ic: '💔', title: `سقطت ${s.name}`, lines: [`استولى عليها ${ownerName(newO)}`], win: false }); }
  else news(`${ownerName(newO)} استولت على ${s.name} من ${ownerName(old)}`, '🏰');
  if (old < 5 && G.K[old].capital === s.id) reassignCapital(old);
  computeOwner();
  checkKingdoms();
}
function reassignCapital(k) {
  const sets = settlesOf(k).filter(x => x.type !== 'camp');
  if (!sets.length) return;
  sets.sort((x, y) => y.pop - x.pop);
  G.K[k].capital = sets[0].id; if (sets[0].type !== 'city') sets[0].type = 'city';
  news(`${G.K[k].name} نقلت عاصمتها إلى ${sets[0].name}`, '👑');
}
function checkKingdoms() {
  for (const K of G.K) {
    if (!K.alive) continue;
    if (settlesOf(K.id).length === 0) {
      K.alive = false;
      for (const a of G.A) if (a.owner === K.id) a.dead = true;
      for (let j = 0; j < 6; j++) if (j !== K.id) setRel(K.id, j, 0);
      G.offers = G.offers.filter(o => o.k !== K.id);
      for (const c of G.active.slice()) if (c.k === K.id) failContract(c, 'سقطت المملكة صاحبة العقد');
      news(`سقطت ${K.name} نهائيًا!`, '💀', 'bad');
    }
  }
}

/* ---------- armies: movement ---------- */
function armySpeed(a) {
  if (a.caravan) return 1.0;
  const n = uTot(a.u) || 1;
  const spd = (a.u.inf * UNITS.inf.spd + a.u.arc * UNITS.arc.spd + a.u.cav * UNITS.cav.spd) / n;
  return 1.7 * Math.min(1.25, spd);
}
function setPathTo(a, x, y) {
  const p = findPath(a.x, a.y, x, y);
  if (!p) return false;
  a.path = p; return true;
}
function moveArmies() {
  for (const a of G.A) {
    if (a.dead) continue;
    // keep tracking moving targets
    const tg = a.tgt;
    if (tg && (tg.k === 'army' || tg.k === 'friend')) {
      const t = armyById(tg.id);
      if (!t || t.dead) { a.tgt = null; a.path = []; }
      else if ((G.day + a.id) % 2 === 0 || !a.path.length) { if (dist(a.x, a.y, t.x, t.y) > 0) setPathTo(a, t.x, t.y); }
    } else if (tg && tg.k === 'settle') {
      const s = G.S[tg.id];
      if (!s || s.dead) { a.tgt = null; a.path = []; }
      else if (!a.path.length && dist(a.x, a.y, s.x, s.y) > (hostile(a.owner, s.owner) ? 1 : 0)) setPathTo(a, s.x, s.y);
    }
    if (!a.path.length) { a.mp = 0; continue; }
    a.mp += armySpeed(a);
    while (a.path.length) {
      const [nx, ny] = a.path[0];
      const cost = stepCost(nx, ny, nx !== a.x && ny !== a.y);
      if (a.mp < cost) break;
      const s = settleAt(nx, ny);
      if (s && hostile(a.owner, s.owner)) { a.path = []; break; }
      a.mp -= cost; a.x = nx; a.y = ny; a.path.shift();
    }
    if (!a.path.length) {
      a.mp = 0;
      if (a.tgt && a.tgt.k === 'tile') a.tgt = null;
      if (a.owner === BAND && a.raided) { const camp = G.S.find(c => c.id === a.home && !c.dead); if (!camp || dist(a.x, a.y, camp.x, camp.y) <= 1) a.raided = false; }
    }
  }
}

/* ---------- combat phase ---------- */
function combatPhase() {
  const live = () => G.A.filter(a => !a.dead && uTot(a.u) > 0);
  const done = new Set();
  const L = live();
  for (const a of L) {
    if (done.has(a.id) || a.dead) continue;
    let foe = null, bd = 9;
    for (const b of L) {
      if (b === a || done.has(b.id) || b.dead || !hostile(a.owner, b.owner)) continue;
      const d = dist(a.x, a.y, b.x, b.y);
      if (d <= 1 && d < bd) { bd = d; foe = b; }
    }
    if (!foe) continue;
    // bandits avoid clearly stronger armies, and nobody picks fights with a caravan unless bandit
    if (a.owner === BAND && strength(a.u) < 0.6 * strength(foe.u) && !foe.caravan) { retreat(a); continue; }
    const me = a.owner === P && !a.caravan ? a : foe.owner === P && !foe.caravan ? foe : null;
    if (G.interactive && me) { EVQ.push({ type: 'battle', aid: a.id, bid: foe.id }); done.add(a.id); done.add(foe.id); continue; }
    battleArmies(a, foe); done.add(a.id); done.add(foe.id);
  }
  for (const a of live()) {
    if (a.dead || done.has(a.id)) continue;
    let s = null;
    for (const x of G.S) { if (!x.dead && hostile(a.owner, x.owner) && dist(a.x, a.y, x.x, x.y) <= 1) { s = x; break; } }
    if (!s) continue;
    if (a.owner === BAND) { if (s.type !== 'camp' && !a.raided) raid(a, s); continue; }
    const intends = a.tgt && a.tgt.k === 'settle' && a.tgt.id === s.id;
    if (a.owner === P ? !intends : false) continue;
    if (a.owner !== P && !intends && !(a.path.length === 0)) continue;
    siegeRound(a, s, false);
  }
  // release sieges nobody maintains
  for (const s of G.S) {
    if (s.dead || !s.siege) continue;
    const still = G.A.some(a => !a.dead && hostile(a.owner, s.owner) && dist(a.x, a.y, s.x, s.y) <= 1 && a.owner !== BAND);
    if (!still) s.siege = 0;
  }
  G.A = G.A.filter(a => !a.dead && uTot(a.u) > 0);
}

/* ---------- AI ---------- */
const realmStrength = f => G.A.filter(a => a.owner === f && !a.caravan).reduce((n, a) => n + strength(a.u), 0) + settlesOf(f).reduce((n, s) => n + strength(s.gar), 0);
const defStrength = s => (strength(s.gar) + s.pop * 0.4) * (1 + Math.min(3, s.b.wall) * 0.2 + ({ village: 0.05, town: 0.15, city: 0.3, camp: 0.05 })[s.type]);

function aiRecruit(k) {
  const R = G.R[k], sets = settlesOf(k);
  if (!sets.length) return;
  const mine = G.A.filter(a => a.owner === k && !a.caravan);
  const total = mine.reduce((n, a) => n + uTot(a.u), 0) + sets.reduce((n, s) => n + uTot(s.gar), 0);
  if (R.gold < 900 + total * 7 || R.food < 80) return;
  const n = clamp(Math.floor((R.gold - 600) / 170), 4, 22);
  const u = { inf: Math.round(n * 0.5), arc: Math.round(n * 0.3), cav: Math.round(n * 0.2) };
  R.gold -= uCost(u);
  const maxArmies = 2 + Math.floor(sets.length / 2);
  const cap = G.S[G.K[k].capital];
  const weak = sets.filter(s => s.type !== 'camp').sort((x, y) => defStrength(x) - defStrength(y))[0];
  if (weak && defStrength(weak) < 160 && RNG() < 0.5) { for (const t of UT) weak.gar[t] += u[t]; return; }
  const here = mine.filter(a => dist(a.x, a.y, cap.x, cap.y) <= 1 && !a.path.length);
  if (mine.length < maxArmies) mkArmy(k, cap.x, cap.y, u);
  else if (here.length) { const a = here.sort((x, y) => strength(x.u) - strength(y.u))[0]; for (const t of UT) a.u[t] += u[t]; }
  else for (const t of UT) cap.gar[t] += u[t];
}
function aiExpand(k) {
  const R = G.R[k], sets = settlesOf(k);
  if (R.gold < 2200 || sets.length >= 9 || G.day % 20 !== k % 20) return;
  const from = pick(sets);
  const spot = freeSpot(from.x, from.y, 9, 4.5);
  if (!spot) return;
  R.gold -= 1500; R.mat -= 100;
  const s = mkSettle(k, 'village', spot[0], spot[1]);
  s.gar = { inf: 4, arc: 1, cav: 0 };
  computeOwner();
  if (spot && dist(spot[0], spot[1], 0, 0) >= 0) news(`${G.K[k].name} أسست قرية جديدة: ${s.name}`, '🏘️');
}
function aiDiplomacy(k) {
  if (G.day % 4 !== k % 4) return;
  const K = G.K[k];
  const wars = G.K.filter(o => o.alive && o.id !== k && G.rel[k][o.id] === 1);
  const warP = G.rel[k][P] === 1;
  for (const o of wars) if (warDays(k, o.id) > 45 && RNG() < 0.06) makePeace(k, o.id);
  if (warP && warDays(k, P) > 60 && RNG() < 0.04 && K.favor > -80) makePeace(k, P);
  if (wars.length === 0 && !warP && G.day > 40 && RNG() < 0.03) {
    const mySets = settlesOf(k);
    const cands = [];
    for (const o of G.K) {
      if (!o.alive || o.id === k || G.rel[k][o.id] === 2) continue;
      const near = settlesOf(o.id).some(s => mySets.some(m => eucl(m.x, m.y, s.x, s.y) < 22));
      if (near && realmStrength(k) > realmStrength(o.id) * 0.9) cands.push(o.id);
    }
    const ps = settlesOf(P);
    if (ps.length >= 2 && G.day - (G.flags.firstSettle || 1e9) > 150 && G.rel[k][P] !== 2 && ps.some(s => mySets.some(m => eucl(m.x, m.y, s.x, s.y) < 24)) && K.favor < 10 && realmStrength(k) > realmStrength(P) * 1.2) cands.push(P);
    if (cands.length) {
      const t = pick(cands);
      declareWar(k, t, t === P ? 'أطماع حدودية' : '');
      if (t === P) EVQ.push({ type: 'event', ic: '⚔️', title: `${K.name} تعلن الحرب عليك`, text: `${K.ruler} يرى أن مملكتك الناشئة هدف سهل. جهّز دفاعاتك!`, opts: [{ label: 'مستعدون', run() {} }] });
    }
  }
}
function aiArmyThink(a) {
  const k = a.owner;
  if (a.caravan || a.path.length || a.tgt) return;
  if ((G.day + a.think) % 3 !== 0) return;
  const here = settleAt(a.x, a.y);
  // merge idle friendly armies standing together
  const mates = G.A.filter(b => b !== a && !b.dead && b.owner === k && !b.caravan && b.x === a.x && b.y === a.y && !b.path.length && !b.tgt && b.id < a.id);
  for (const b of mates) { for (const t of UT) a.u[t] += b.u[t]; a.morale = (a.morale + b.morale) / 2; b.dead = true; }
  const myStr = strength(a.u);
  // 1. intercept a nearby enemy army
  let foe = null, bd = 99;
  for (const b of G.A) {
    if (b.dead || !hostile(k, b.owner) || b.caravan || b.noAI) continue;
    const d = dist(a.x, a.y, b.x, b.y);
    const nearOwn = G.S.some(s => !s.dead && s.owner === k && dist(s.x, s.y, b.x, b.y) <= 8);
    if (d < bd && (d <= 8 || nearOwn)) { bd = d; foe = b; }
  }
  if (foe && myStr >= 0.9 * strength(foe.u)) { a.tgt = { k: 'army', id: foe.id }; setPathTo(a, foe.x, foe.y); return; }
  // 2. besiege the most promising hostile settlement
  const targets = G.S.filter(s => !s.dead && hostile(k, s.owner) && !(s.owner === BAND && s.type !== 'camp'));
  let best = null, bs = 1e9;
  for (const s of targets) {
    const ds = defStrength(s);
    if (myStr < 1.5 * ds) continue;
    if (s.type === 'camp' && !G.S.some(o => !o.dead && o.owner === k && eucl(o.x, o.y, s.x, s.y) < 14)) continue;
    const sc = dist(a.x, a.y, s.x, s.y) + ds / 14;
    if (sc < bs) { bs = sc; best = s; }
  }
  if (best && (G.R[k].food > 40)) { a.tgt = { k: 'settle', id: best.id }; setPathTo(a, best.x, best.y); return; }
  // 3. otherwise return home to gather
  if (!here || here.owner !== k) {
    const home = G.S[G.K[k].capital];
    if (home && dist(a.x, a.y, home.x, home.y) > 1) { a.tgt = { k: 'tile' }; setPathTo(a, home.x, home.y); }
  }
}
function aiBandits() {
  const camps = G.S.filter(s => !s.dead && s.owner === BAND && s.type === 'camp');
  if (G.day % 40 === 20 && camps.length < 3) {
    const spot = freeSpot(ri(8, W - 8), ri(6, H - 6), 8, 7);
    if (spot) {
      const c = mkSettle(BAND, 'camp', spot[0], spot[1], 'معسكر ' + pick(['الذئب', 'الأفعى', 'الصقر الأسود', 'الغراب', 'الظلال', 'الصحراء', 'الرماد']));
      c.loot = ri(300, 900); c.gar = { inf: 12, arc: 6, cav: 1 };
      camps.push(c);
    }
  }
  for (const c of camps) {
    c.pop = Math.min(30, c.pop + 0.02);
    if (G.day % 6 === c.id % 6 && uTot(c.gar) < 34) c.gar[RNG() < 0.7 ? 'inf' : 'arc']++;
    if (G.day % 25 === c.id % 25 && RNG() < 0.6 && G.A.filter(b => b.home === c.id && !b.dead).length < 2) {
      const n = clamp(Math.floor(uTot(c.gar) * 0.6), 6, 22);
      const u = { inf: Math.ceil(n * 0.6), arc: Math.floor(n * 0.3), cav: Math.floor(n * 0.1) };
      for (const t of UT) c.gar[t] = Math.max(0, c.gar[t] - u[t]);
      const b = mkArmy(BAND, c.x, c.y, u); b.home = c.id;
    }
  }
  for (const a of G.A) {
    if (a.dead || a.owner !== BAND || a.noAI || a.path.length || a.tgt) continue;
    if ((G.day + a.think) % 3 !== 0) continue;
    const myStr = strength(a.u);
    let best = null, bs = 1e9;
    for (const s of G.S) {
      if (s.dead || s.type === 'camp' || s.owner === BAND) continue;
      const d = dist(a.x, a.y, s.x, s.y);
      if (d > 16 || defStrength(s) > myStr * 0.9) continue;
      const sc = d + defStrength(s) / 10 + RNG() * 4;
      if (sc < bs) { bs = sc; best = s; }
    }
    if (best && !a.raided) { a.tgt = { k: 'settle', id: best.id }; setPathTo(a, best.x, best.y); }
    else { const camp = G.S.find(c => c.id === a.home && !c.dead); if (camp && dist(a.x, a.y, camp.x, camp.y) > 1) setPathTo(a, camp.x, camp.y); }
  }
}
function aiTurn() {
  for (let k = 0; k < 5; k++) {
    if (!G.K[k].alive) continue;
    if ((G.day + k) % 3 === 0) aiRecruit(k);
    aiExpand(k);
    aiDiplomacy(k);
  }
  for (const a of G.A) if (!a.dead && a.owner < 5) aiArmyThink(a);
  aiBandits();
  // rebels keep a little garrison
}

/* ---------- contracts ---------- */
function makeOffer(k) {
  const sets = settlesOf(k); if (!sets.length) return null;
  const enemies = G.K.filter(x => x.alive && x.id !== k && G.rel[k][x.id] === 1 && G.A.some(a => a.owner === x.id && !a.caravan));
  const types = ['hunt', 'escort']; if (enemies.length) types.push('war', 'war');
  const type = pick(types);
  const o = { id: G.nid++, k, type, exp: G.day + ri(14, 24), state: 'offer' };
  if (type === 'hunt') {
    const from = pick(sets);
    let spot = null;
    for (let i = 0; i < 60 && !spot; i++) { const x = from.x + ri(-10, 10), y = from.y + ri(-10, 10), d = eucl(x, y, from.x, from.y); if (d < 6 || d > 11 || !isLand(x, y) || tAt(x, y) === T.MOUNT) continue; spot = [x, y]; }
    if (!spot) return null;
    const pu = armiesOf(P).filter(a => !a.caravan).reduce((n, a) => n + uTot(a.u), 0) + settlesOf(P).reduce((n, x) => n + uTot(x.gar), 0);
    o.size = clamp(Math.round(Math.max(8, pu) * rr(0.5, 0.85)), 6, 28); o.spot = spot; o.reward = 330 + o.size * 40; o.favor = 10; o.days = 40;
    o.title = `اقضِ على ${pick(BANDIT_NAMES)}`; o.desc = `قطاع طرق (${o.size} مقاتل) يخربون أراضي ${G.K[k].name} قرب ${from.name}.`;
  } else if (type === 'escort') {
    const A = pick(sets);
    const others = G.S.filter(s => !s.dead && s.type !== 'camp' && s.id !== A.id && (s.owner === k || (s.owner < 5 && G.rel[k][s.owner] !== 1)) && dist(A.x, A.y, s.x, s.y) >= 12);
    if (!others.length) return null;
    const B = pick(others), p = findPath(A.x, A.y, B.x, B.y);
    if (!p) return null;
    o.from = A.id; o.to = B.id; o.len = p.length; o.reward = 520 + Math.round(p.length * 16); o.favor = 10; o.days = Math.round(p.length / 1.0 * 1.35 + 14);
    o.title = `رافق قافلة إلى ${B.name}`; o.desc = `قافلة تجارية من ${A.name} إلى ${B.name}. المخاطر: كمائن قطاع الطرق.`;
  } else {
    const x = pick(enemies).id;
    o.x = x; o.need = 2; o.reward = 1000 + ri(0, 600); o.favor = 12; o.days = 45;
    o.title = `حارب مع ${G.K[k].name}`; o.desc = `اهزم ${o.need} جيوش من ${G.K[x].name}. سيصبحون أعداءك خلال العقد.`;
  }
  return o;
}
function genContracts() {
  G.offers = G.offers.filter(o => o.exp > G.day);
  for (const K of G.K) {
    if (!K.alive || K.favor <= -60) continue;
    let guard = 0;
    while (G.offers.filter(o => o.k === K.id).length < 2 && guard++ < 6) { const o = makeOffer(K.id); if (o) G.offers.push(o); }
  }
}
function acceptContract(id) {
  const o = G.offers.find(x => x.id === id);
  if (!o) return { ok: false, msg: 'العقد انتهى' };
  if (G.active.length >= 3) return { ok: false, msg: 'عندك 3 عقود نشطة. أنهِ واحد أول.' };
  if (!G.A.some(a => a.owner === P)) return { ok: false, msg: 'ما عندك جيش' };
  G.offers = G.offers.filter(x => x !== o);
  const c = { ...o, state: 'active', due: G.day + o.days, done: false, count: 0 };
  if (c.type === 'hunt') {
    const u = { inf: Math.ceil(c.size * 0.6), arc: Math.floor(c.size * 0.3), cav: Math.floor(c.size * 0.1) };
    const b = mkArmy(BAND, c.spot[0], c.spot[1], u); b.name = c.title.replace('اقضِ على ', ''); b.noAI = true; c.aid = b.id;
  } else if (c.type === 'escort') {
    const A = G.S[c.from], B = G.S[c.to];
    const car = mkArmy(c.k, A.x, A.y, { inf: 4, arc: 2, cav: 0 }, 'قائد القافلة');
    car.caravan = true; car.name = 'قافلة تجارية'; car.morale = 100;
    car.path = findPath(A.x, A.y, B.x, B.y) || []; car.tgt = { k: 'tile' }; c.cid = car.id; c.ambush = false;
  } else {
    if (G.rel[P][c.x] === 0) { setRel(P, c.x, 1); c.warSet = true; G.warStart[P + '-' + c.x] = G.warStart[c.x + '-' + P] = G.day; }
    G.K[c.x].favor -= 8;
  }
  G.active.push(c);
  news(`قبلت عقد: ${c.title}`, '📜');
  return { ok: true, msg: 'تم قبول العقد' };
}
function endContract(c) {
  G.active = G.active.filter(x => x !== c);
  if (c.warSet && G.rel[P][c.x] === 1) { setRel(P, c.x, 0); }
}
function failContract(c, why) {
  G.K[c.k].favor -= 8; endContract(c);
  if (c.type === 'escort') { const car = armyById(c.cid); if (car) car.dead = true; }
  news(`فشل العقد: ${c.title} (${why})`, '📜', 'bad');
  EVQ.push({ type: 'toast', text: `📜 فشل العقد: ${why}` });
}
function completeContract(c) {
  G.R[P].gold += c.reward; G.K[c.k].favor = Math.min(100, G.K[c.k].favor + c.favor); endContract(c);
  G.flags.cdone = (G.flags.cdone || 0) + 1;
  news(`أنجزت عقد: ${c.title}. ربحت ${fmt(c.reward)} ذهب!`, '✅', 'good');
  EVQ.push({ type: 'report', ic: '✅', title: 'أنجزت العقد', lines: [c.title, `المكافأة: ${fmt(c.reward)} ذهب`, `ثقة ${G.K[c.k].name} فيك ارتفعت`], win: true });
  if (c.type === 'escort') { const car = armyById(c.cid); if (car) car.dead = true; }
}
function updateContracts() {
  if (G.day % 8 === 0) genContracts();
  for (const c of G.active.slice()) {
    if (c.done) { completeContract(c); continue; }
    if (G.day > c.due) { failContract(c, 'انتهى الوقت'); continue; }
    if (c.type === 'hunt') {
      const b = armyById(c.aid);
      if (!b) failContract(c, 'قضى عليهم غيرك');
    } else if (c.type === 'escort') {
      const car = armyById(c.cid);
      if (!car || car.dead) { failContract(c, 'دُمّرت القافلة'); continue; }
      const B = G.S[c.to];
      if (dist(car.x, car.y, B.x, B.y) <= 0 || (!car.path.length && dist(car.x, car.y, B.x, B.y) <= 1)) { c.done = true; completeContract(c); continue; }
      if (!c.ambush && car.path.length && car.path.length < c.len * 0.6) {
        c.ambush = true;
        const ahead = car.path[Math.min(car.path.length - 1, 4)];
        const u = { inf: ri(9, 14), arc: ri(4, 7), cav: ri(1, 3) };
        const b = mkArmy(BAND, ahead[0], ahead[1], u); b.name = 'كمين قطاع الطرق'; b.noAI = true;
        if (G.A.some(a => a.owner === P && dist(a.x, a.y, car.x, car.y) <= 8)) news('كمين! قطاع طرق أمام القافلة', '🏴‍☠️', 'bad');
      }
    }
  }
}

/* ---------- random events for the player ---------- */
function rollEvents() {
  const mine = settlesOf(P);
  const R = G.R[P];
  if (mine.length && RNG() < 1 / 150) {
    const s = pick(mine);
    EVQ.push({ type: 'event', ic: '🤒', title: `وباء في ${s.name}`, text: 'مرض ينتشر بين الأهالي. تقدر تفرض عزل صحي بتكلفة، أو تتجاهله.', opts: [
      { label: 'عزل صحي (−300 ذهب)', run() { if (R.gold >= 300) { R.gold -= 300; s.health -= 12; s.pop *= 0.985; news(`عزلت ${s.name} وخفّفت الوباء`, '🩺'); } else { s.health -= 38; s.pop *= 0.93; news('ما معك ذهب للعزل. الوباء ضرب!', '🤒', 'bad'); } } },
      { label: 'تجاهل', run() { s.health -= 38; s.pop *= 0.93; news(`الوباء ضرب ${s.name}`, '🤒', 'bad'); } },
    ] });
  }
  if (mine.length && RNG() < 1 / 120) { const v = ri(120, 300); R.food += v; news(`حصاد وفير! +${v} طعام`, '🌾', 'good'); }
  if (mine.length && R.food > 100 && RNG() < 1 / 200) {
    const s = pick(mine);
    EVQ.push({ type: 'event', ic: '🚶', title: 'لاجئون يطلبون المأوى', text: `مجموعة لاجئين وصلت ${s.name} وتطلب البقاء. يزيدون السكان، لكن يستهلكون طعامًا.`, opts: [
      { label: 'استقبلهم (−60 طعام)', run() { s.pop += 16; R.food = Math.max(0, R.food - 60); news(`استقبلت لاجئين في ${s.name}`, '🚶', 'good'); } },
      { label: 'ارفض', run() {} },
    ] });
  }
  const friend = G.K.find(k => k.alive && k.favor >= 25 && G.rel[P][k.id] === 0);
  if (friend && RNG() < 1 / 80 && !G.flags['ally' + friend.id]) {
    G.flags['ally' + friend.id] = 1;
    EVQ.push({ type: 'event', ic: '🤝', title: `${friend.ruler} يعرض عليك حلفًا`, text: 'الحلف يمنع الحرب بينكم ويجلب هدايا دورية، لكنه يعني عداء أعدائهم أحيانًا.', opts: [
      { label: 'أقبل الحلف', run() { setRel(P, friend.id, 2); friend.favor = Math.min(100, friend.favor + 10); news(`تحالفت مع ${friend.name}`, '🤝', 'good'); } },
      { label: 'أعتذر', run() {} },
    ] });
  }
  const bully = G.K.find(k => k.alive && G.rel[P][k.id] === 0 && k.favor < 10 && mine.length && G.day - (G.flags.firstSettle || 1e9) > 100 && realmStrength(k.id) > realmStrength(P) * 1.8 && settlesOf(k.id).some(s => mine.some(m => eucl(m.x, m.y, s.x, s.y) < 24)));
  if (bully && RNG() < 1 / 220) {
    EVQ.push({ type: 'event', ic: '💰', title: `${bully.ruler} يطلب جزية`, text: 'يطالبك بـ 700 ذهب مقابل ترك أراضيك بسلام. لو رفضت، قد يعلنها حربًا.', opts: [
      { label: 'ادفع (−700 ذهب)', run() { R.gold = Math.max(0, R.gold - 700); bully.favor += 8; news(`دفعت جزية لـ${bully.name}`, '💰'); } },
      { label: 'ارفض', run() { if (RNG() < 0.5) declareWar(bully.id, P, 'رفضت الجزية'); } },
    ] });
  }
  if (G.A.some(a => a.owner === P) && RNG() < 1 / 110) {
    const name = 'القائد ' + pick(LEADERS);
    EVQ.push({ type: 'event', ic: '🗡️', title: 'مقاتلون يعرضون خدماتهم', text: `${name} ومعه فرقة محاربين يبي ينضم لجيشك مقابل 600 ذهب.`, opts: [
      { label: 'وظّفهم (−600 ذهب)', run() { if (R.gold >= 600) { R.gold -= 600; const a = G.A.find(x => x.owner === P); if (a) { a.u.inf += 6; a.u.arc += 3; a.u.cav += 1; news(`انضم ${name} بفرقته لجيشك`, '🗡️', 'good'); } } } },
      { label: 'لا شكرًا', run() {} },
    ] });
  }
}

/* ---------- end conditions ---------- */
function checkEnd() {
  if (G.won || G.lost) return;
  const all = G.S.filter(s => !s.dead && s.type !== 'camp');
  const mine = all.filter(s => s.owner === P);
  const share = all.length ? mine.length / all.length : 0;
  const kAlive = G.K.filter(k => k.alive).length;
  if ((share >= 0.6 && mine.length >= 6) || (kAlive === 0 && mine.length)) {
    G.won = true;
    EVQ.push({ type: 'end', win: true, title: 'ملك العالم!', lines: [`سيطرت على ${mine.length} من ${all.length} مدينة وقرية`, `في ${G.day} يوم (${Math.floor(G.day / 360)} سنة)`, `معارك: ${G.stats.battles} · انتصارات: ${G.stats.won}`] });
  } else if (!mine.length && !G.A.some(a => a.owner === P && uTot(a.u) > 0) && G.R[P].gold < 400) {
    G.lost = true;
    EVQ.push({ type: 'end', win: false, title: 'انتهت المسيرة', lines: ['سقط جيشك ونفد ذهبك ولا أرض لك', `صمدت ${G.day} يوم`, 'ابدأ رحلة جديدة وخذ العبرة'] });
  }
}

/* ---------- the day tick ---------- */
function dayStep() {
  G.day++;
  economy();
  aiTurn();
  moveArmies();
  combatPhase();
  updateContracts();
  rollEvents();
  // allies send gifts
  if (G.day % 10 === 0) for (const K of G.K) if (K.alive && G.rel[P][K.id] === 2) { G.R[P].gold += 120; }
  // kingdoms slowly warm up to or forget the player
  if (G.day % 30 === 0) for (const K of G.K) K.favor += K.favor > 0 ? -1 : K.favor < 0 ? 1 : 0;
  for (const K of G.K) if (K.alive && G.rel[K.id][P] === 1) K.warDays++;
  checkKingdoms();
  checkEnd();
}
