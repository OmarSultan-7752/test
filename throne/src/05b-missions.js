/* ================= guided missions + progressive unlocks ================= */
const mainArmy = () => armiesOf(P).filter(a => !a.caravan).sort((x, y) => strength(y.u) - strength(x.u))[0] || null;
function nearestSettle(pred) {
  const me = mainArmy(); if (!me) return null;
  return G.S.filter(s => !s.dead && pred(s)).sort((a, b) => dist(me.x, me.y, a.x, a.y) - dist(me.x, me.y, b.x, b.y))[0] || null;
}
const pt = s => s ? { x: s.x, y: s.y } : null;
function contractTarget() {
  const c = G.active[0]; if (!c) return null;
  if (c.type === 'hunt') return pt(armyById(c.aid));
  if (c.type === 'escort') return pt(armyById(c.cid));
  return pt(G.A.find(a => a.owner === c.x && !a.caravan));
}
function foundTarget() {
  const me = mainArmy(); if (!me) return null;
  let f = G.flags.foundSpot;
  if (!f || !isLand(f[0], f[1]) || ownerAt(f[0], f[1]) !== -1 || !farFromSettles(f[0], f[1], 4)) { f = freeSpot(me.x, me.y, 12, 4.2); G.flags.foundSpot = f; }
  return f ? { x: f[0], y: f[1] } : null;
}
const myTown = () => pt(settlesOf(P)[0]);

const MISSIONS = [
  { id: 'kill', ic: '🎯', t: 'اهزم لصوص الطريق', d: 'اضغط عليهم (🎯) في الخريطة. جيشك يروح لهم لحاله، وتبدأ المعركة.',
    target: () => pt(G.tut && armyById(G.tut.aid)), done: () => !(G.tut && armyById(G.tut.aid)), reward: 200 },
  { id: 'recruit', ic: '👥', t: 'جنّد متطوعين', d: 'اضغط القرية المضيئة ليتحرك جيشك لها. لما توصل يطلع تحت زر "جنّد".',
    target: () => pt(nearestSettle(x => x.type !== 'camp' && !hostile(P, x.owner))), done: () => !!G.flags.recruited, reward: 100 },
  { id: 'contract', ic: '📜', t: 'اقبل عقدًا', d: 'افتح تبويب 📜 العقود تحت، واختر أي عقد واضغط "قبول العقد".', hl: 'contracts',
    done: () => G.active.length > 0 || (G.flags.cdone || 0) > 0, reward: 0 },
  { id: 'cdone', ic: '🎯', t: 'أنجز العقد', d: 'اتبع العلامة على الخريطة (🎯 أو 📦). المكافأة ذهب وثقة.', target: contractTarget,
    done: () => (G.flags.cdone || 0) >= 1, reward: 0 },
  { id: 'found', ic: '🏘️', t: 'أسّس قريتك', d: () => `اضغط الأرض المضيئة (غير الملونة)، ثم زر "ابنِ قرية". تحتاج ${fmt(VILLAGE_COST.gold)} ذهب.`, target: foundTarget,
    done: () => settlesOf(P).length >= 1, reward: 0 },
  { id: 'market', ic: '🏪', t: 'ابنِ سوقًا', d: 'افتح 🏰 مدني ← قريتك ← "سوق". السوق يعطيك ذهب كل يوم.', hl: 'towns', target: myTown,
    done: () => settlesOf(P).some(s => s.b.market >= 1), reward: 150 },
  { id: 'barracks', ic: '⚔️', t: 'جهّز جيشك', d: 'في قريتك ابنِ ثكنة، ثم جنّد جنودًا.', hl: 'towns', target: myTown, done: () => !!G.flags.recruitedHome, reward: 150 },
  { id: 'camp', ic: '⛺', t: 'دمّر معسكر قطاع الطرق', d: 'اضغط المعسكر (⛺) بجيشك لحصاره. لازم جيشك يكون أقوى منه.',
    target: () => pt(nearestSettle(x => x.type === 'camp')), done: () => (G.flags.camps || 0) >= 1, reward: 400 },
  { id: 'trust', ic: '👑', t: 'اكسب ثقة الممالك', d: 'أنجز 3 عقود، وبعدها افتح 👑 الممالك: تحالف، حرب، أو انقلاب.', hl: 'realms',
    done: () => (G.flags.cdone || 0) >= 3, reward: 300 },
  { id: 'final', ic: '🌍', t: 'ملك العالم', d: () => { const all = G.S.filter(s => !s.dead && s.type !== 'camp').length; return `سيطر على ${Math.ceil(all * 0.6)} مدينة (عندك ${settlesOf(P).length} من ${all}). حارب، تحالف، أو انقلب.`; }, done: () => false, reward: 0 },
];
const missionIdx = id => MISSIONS.findIndex(m => m.id === id);
const curMission = () => MISSIONS[G.mission] || null;
const missionDesc = m => typeof m.d === 'function' ? m.d() : m.d;
const missionTarget = () => { const m = curMission(); return m && m.target ? m.target() : null; };

function checkMission() {
  if (!G || G.won || G.lost) return;
  for (let guard = 0; guard < 4; guard++) {
    const m = curMission();
    if (!m) return;
    if (m.id === 'cdone' && !G.active.length && (G.flags.cdone || 0) < 1) { G.mission = missionIdx('contract'); continue; }
    if (!m.done()) return;
    if (m.reward) G.R[P].gold += m.reward;
    EVQ.push({ type: 'toast', text: `✅ أنجزت المهمة: ${m.t}${m.reward ? ` (+${fmt(m.reward)} ذهب)` : ''}` });
    G.mission++;
  }
}

function isUnlocked(name) {
  if (name === 'map' || name === 'contracts') return true;
  const mi = G.mission || 0;
  if (name === 'towns') return settlesOf(P).length > 0 || mi > missionIdx('found');
  if (name === 'armies') return mi > missionIdx('market') || armiesOf(P).filter(a => !a.caravan).length >= 2;
  if (name === 'realms') return mi >= missionIdx('trust') || G.day >= 150 || (G.flags.cdone || 0) >= 2;
  return true;
}
