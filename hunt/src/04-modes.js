/* ================= modes: hunt (you are the hunter) and hide (you are a hidden player) ================= */
const HUNT_ROUNDS = [
  { total: 16, hiders: 1, time: 100, tells: { freeze: 1.0 }, tip: 'ركّز على اللي يتصرف مو مثل البقية' },
  { total: 18, hiders: 1, time: 95, tells: { freeze: 0.45, speed: 1.2 }, tip: 'تفاصيل صغيرة تفضحه' },
  { total: 20, hiders: 1, time: 90, tells: { noPrint: true, sway: 0.5 }, tip: 'راقب الطابعة' },
  { total: 22, hiders: 2, time: 105, tells: { hesitate: true, speed: 1.14, wander: true }, tip: 'هالمرة اثنين متنكرين!' },
  { total: 24, hiders: 3, time: 120, tells: 'random', tip: 'الجولة الأخيرة: ثلاثة، وعلاماتهم خفيفة' },
];
const HIDE_ROUNDS = [
  { total: 20, friends: 2, hunters: 1, attempts: 3, time: 75, tip: 'امشِ طبيعي، لا تركض قدام الصياد' },
  { total: 22, friends: 3, hunters: 2, attempts: 3, time: 90, tip: 'صيادين اثنين: انتبه للمخروط الأصفر' },
  { total: 24, friends: 4, hunters: 2, attempts: 4, time: 100, tip: 'الجولة الأخيرة: اصمد للنهاية' },
];
const rounds = () => G_.mode === 'hunt' ? HUNT_ROUNDS : HIDE_ROUNDS;

function resolveTells(spec) {
  if (spec !== 'random') return { ...spec };
  const names = shuffle(['freeze', 'speed', 'noPrint', 'hesitate', 'sway', 'wander']).slice(0, 2), t = {};
  for (const k of names) t[k] = k === 'speed' ? 1.13 : k === 'freeze' || k === 'sway' ? 0.35 : true;
  return t;
}
function makeCone() {
  const m = new THREE.Mesh(GEO.fan, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = 2; scene.add(m); return m;
}
function register(c) { scene.add(c.g); chars.push(c); hitMeshes.push(c.hit); return c; }

function spawnHunt(total, hiders, tellSpec) {
  removeChars();
  const seats = shuffle([...Array(DESKS).keys()]).slice(0, total), looks = shuffle([...Array(24).keys()]).slice(0, total);
  const imps = new Set(shuffle([...Array(total).keys()]).slice(0, hiders)), used = {};
  for (let i = 0; i < total; i++) {
    const imp = imps.has(i), tell = imp ? resolveTells(tellSpec) : null;
    if (tell) for (const k in tell) used[k] = 1;
    register(newChar({ i: looks[i], look: makeLook(looks[i]), seat: seats[i], isImp: imp, tell }));
  }
  G_.tellText = Object.keys(used).map(k => TELLS[k]).join('، ') + '.';
  G_.hiders = chars.filter(c => c.isImp);
}
function spawnHide(R) {
  removeChars();
  const total = R.total, seats = shuffle([...Array(DESKS).keys()]).slice(0, total), looks = shuffle([...Array(24).keys()]).slice(0, total);
  for (let i = 0; i < total; i++) {
    const me = i === 0, fr = i >= 1 && i <= R.friends;
    const c = newChar({ i: looks[i], look: makeLook(looks[i]), seat: seats[i], role: me ? 'player' : 'npc', isImp: me || fr, friend: fr, name: me ? 'أنت' : undefined, tell: fr ? { hesitate: true, hesP: 0.3 } : null });
    register(c);
    if (me) { player = c; c.marker = markerSprite('#ffd23f', 'أنت'); scene.add(c.marker); }
    else if (fr) { c.marker = markerSprite('#55d98d'); scene.add(c.marker); }
  }
  const starts = [nearestNode(-7, 0), nearestNode(7, 0)];
  for (let h = 0; h < R.hunters; h++) {
    const n = NODES[starts[h % 2]], c = newChar({ i: 30 + h, look: hunterLook(), role: 'hunter', name: 'صياد', x: n.x, z: n.z, yaw: 0 });
    c.speed = 1.95; c.cone = makeCone(); register(c);
  }
  G_.hiders = chars.filter(c => c.isImp);
}

/* ---- the director: meetings, chats and breaks so the office feels alive ---- */
const DIR = { t: 5 };
function director(dt) {
  DIR.t -= dt; if (DIR.t > 0) return; DIR.t = rnd(8, 15);
  const npcs = chars.filter(c => c.role === 'npc' && !c.out);
  if (npcs.filter(c => !c.sitting || c.cur !== c.home).length > npcs.length * 0.3) return;     // never empty the desks: at most ~30% away at once
  const avail = chars.filter(c => c.role === 'npc' && !c.out && c.sitting && c.cur === c.home && c.steps[0] && c.steps[0].k === 'work' && c.steps[0].t > 3 && c.frozen <= 0);
  if (avail.length < 3) return;
  const r = rng(), take = n => shuffle(avail).slice(0, n);
  if (r < 0.4) {
    const free = shuffle(MEET.filter(i => !seatOcc[i])), people = take(Math.min(free.length, ri(3, 4))), T = rnd(10, 15);
    people.forEach((c, k) => { c.steps = [{ k: 'stand' }, { k: 'seat', seat: free[k] }, { k: 'work', mode: 'talk', t: T }, { k: 'stand' }, { k: 'seat' }, { k: 'work', t: rnd(3, 6) }]; });
  } else if (r < 0.75) {
    const [a, b] = take(2), n = nodeAt[key(pick([-7, -3.5, 3.5, 7]), 0)], T = rnd(5, 8), zo = rnd(-1.1, 1.1), xo = rnd(-0.9, 0.9);
    a.steps = [{ k: 'stand' }, { k: 'go', node: n, off: [xo - 0.6, zo] }, { k: 'chat', t: T, with: b }, { k: 'seat' }, { k: 'work', t: rnd(3, 6) }];
    b.steps = [{ k: 'stand' }, { k: 'go', node: n, off: [xo + 0.6, zo] }, { k: 'chat', t: T, with: a }, { k: 'seat' }, { k: 'work', t: rnd(3, 6) }];
  } else {
    const free = shuffle(LOUNGE.filter(i => !seatOcc[i])), people = take(Math.min(free.length, ri(1, 2)));
    people.forEach((c, k) => { c.steps = [{ k: 'stand' }, { k: 'seat', seat: free[k] }, { k: 'work', mode: 'rest', t: rnd(9, 14) }, { k: 'stand' }, { k: 'seat' }, { k: 'work', t: rnd(3, 6) }]; });
  }
}

/* ---- messages ---- */
function banner(html, ms = 1800) { const b = $('#banner'); b.innerHTML = html; b.hidden = false; clearTimeout(banner.t); banner.t = setTimeout(() => { b.hidden = true; }, ms); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 1800); }
const colHex = n => '#' + n.toString(16).padStart(6, '0');
const saveBest = () => { try { localStorage.setItem('dakhil-best-' + G_.mode, String(G_.best[G_.mode])); } catch (e) { /* ignore */ } };

/* ---- starting rounds ---- */
function startGame(mode) { G_.mode = mode; G_.total = 0; startRound(0); }
function startRound(i) {
  G_.round = i; const R = rounds()[i];
  G_.state = 'play'; G_.timeMax = G_.time = R.time; G_.hintUsed = false; G_.sel = null; G_.slow = false; G_.follow = false; camS.vx = camS.vz = 0; G_.reveal = 0; G_.focus = null; G_.lost = false; G_.why = '';
  P.keys = {}; P.joy.x = P.joy.y = 0; P.busy = 0; P.tween = null; P.carryT = 0; DIR.t = 15;
  if (G_.mode === 'hunt') {
    spawnHunt(R.total, R.hiders, R.tells); G_.hearts = 3; G_.left = R.hiders; G_.ready = 1.4;
    camS.goalX = camS.tx = 0; camS.goalZ = camS.tz = 0.4; camS.zoom = camS.zoomT = 1.0; camS.yaw = 0;
    banner(`الجولة ${i + 1} من ${rounds().length}<small>${R.total} موظف… ${R.hiders > 1 ? R.hiders + ' منهم متنكرين' : 'واحد منهم متنكّر'}. ${R.tip}</small>`, 2600);
  } else {
    spawnHide(R); G_.attempts = R.attempts; G_.friendsTotal = G_.friendsAlive = R.friends; G_.ready = 3.2; G_.thr = 0.32;
    camS.yaw = 0; camS.zoom = camS.zoomT = 0.8; camS.goalX = camS.tx = player.x; camS.goalZ = camS.tz = player.z;
    banner(`الجولة ${i + 1} من ${rounds().length}<small>أنت وأصدقاؤك (الأخضر) متنكرين بين الموظفين. ${R.tip}</small>`, 3000);
  }
  $('#menu').hidden = true; $('#hud').hidden = false; $('#card').hidden = true; $('#tag').hidden = true;
  $('#ctl').hidden = G_.mode !== 'hunt'; $('#hideui').hidden = G_.mode !== 'hide';
  sfx.start(); hud();
}
function hud() {
  const R = rounds()[G_.round] || rounds()[0], hunt = G_.mode === 'hunt';
  $('#rnd').innerHTML = `الجولة ${G_.round + 1}<small>/ ${rounds().length}</small>`;
  $('#hearts').textContent = hunt ? '❤️'.repeat(G_.hearts) + '🖤'.repeat(3 - G_.hearts) : '🔍 ' + G_.attempts;
  $('#left').innerHTML = hunt ? `🎯 ${G_.left}<small>متنكّر</small>` : `👥 ${G_.friendsAlive}/${G_.friendsTotal}<small>أصدقاء</small>`;
  $('#score').innerHTML = `${G_.total}<small>نقطة</small>`;
  const pct = clamp(G_.time / G_.timeMax, 0, 1) * 100;
  $('#timebar').firstElementChild.style.width = pct + '%'; $('#timebar').classList.toggle('low', G_.time < 15);
  $('#tl').textContent = '⏱ ' + Math.max(0, Math.ceil(G_.time));
  $('#bHint').disabled = G_.hintUsed || G_.state !== 'play';
}
function hudHide() {
  if (!player) return;
  let watched = 0; for (const h of chars) if (h.role === 'hunter') watched = Math.max(watched, h.focus.get(player) || 0);
  const s = clamp(player.sus, 0, 1.2) / 1.2;
  const bar = $('#susbar'); bar.firstElementChild.style.width = (s * 100) + '%'; bar.classList.toggle('hot', player.sus > G_.thr || watched > 0.4);
  $('#susbox').classList.toggle('watched', watched > 0.45);
  const a = playerAction(), b = $('#bAct'); b.disabled = !a; b.textContent = a ? a.label + ' (E)' : 'تفاعل (E)'; b.onclick = a ? () => { a.fn(); } : null;
}

/* ---- hunt mode: accusing ---- */
function select(c) {
  if (G_.state !== 'play' || G_.mode !== 'hunt') return;
  G_.sel = c; sfx.pick();
  if (!c) { $('#card').hidden = true; $('#tag').hidden = true; ring.visible = false; G_.follow = false; return; }
  $('#card').hidden = false;
  $('#card').innerHTML = `<span class="sw" style="background:${colHex(c.lk.shirt)}"></span><div><b>${c.name}</b><span>قميص ${SHIRT_NAME[c.lk.shirt] || ''} · هل هذا هو المتنكّر؟</span></div><div class="acts"><button class="big" id="bAcc">اتّهمه 🔎</button><button class="big ghost" id="bFol">🎯 تتبّع</button></div>`;
  $('#bAcc').onclick = () => accuse(c);
  const fol = $('#bFol'), setFol = () => { fol.classList.toggle('on', !!G_.follow); fol.textContent = G_.follow ? '🎯 يتتبّع' : '🎯 تتبّع'; };
  fol.onclick = () => { G_.follow = !G_.follow; setFol(); }; setFol();
}
function accuse(c) {
  if (G_.state !== 'play' || G_.mode !== 'hunt' || !c || c.out) return;
  if (c.isImp) {
    c.out = true; G_.left--; sfx.win(); select(null);
    if (G_.left <= 0) return winHunt();
    banner(`مسكته! 🎉<small>${c.name} كان متنكّر · باقي ${G_.left}</small>`, 1600); hud(); return;
  }
  G_.hearts--; G_.time = Math.max(0, G_.time - 6); c.confused = 2.4; sfx.wrong();
  banner(`مو هو! <small>${c.name} موظف عادي… خسرت 6 ثواني</small>`, 1300); select(null);
  if (G_.hearts <= 0) return loseHunt('انتهت محاولاتك');
  hud();
}
function winHunt() {
  const R = rounds()[G_.round], pts = 350 * R.hiders + Math.round(G_.time) * 5 + G_.hearts * 100; G_.roundScore = pts; G_.total += pts;
  G_.state = 'reveal'; G_.reveal = 2.2; G_.lost = false; sfx.win(); banner(`مسكتهم كلهم! 🎉<small>+${pts} نقطة</small>`, 2200); $('#card').hidden = true; G_.sel = null; hud();
}
function loseHunt(why) {
  G_.state = 'reveal'; G_.reveal = 2.0; G_.lost = true; sfx.lose(); $('#card').hidden = true; G_.sel = null;
  G_.focus = G_.hiders.find(h => !h.out) || null; banner(`${why} 😵<small>المتنكّر ${G_.focus ? G_.focus.name : ''} كان بينكم</small>`, 2000); hud();
}

/* ---- hide mode: the hunters accuse ---- */
function hunterAccuse(h, t) {
  if (G_.state !== 'play' || G_.mode !== 'hide') return;
  if (t.isImp) {
    t.out = true; sfx.caught();
    if (t === player) return endHide(false, 'مسكوك!');
    G_.friendsAlive--; banner(`مسكوا ${t.name}! 😬<small>باقي ${G_.friendsAlive} من أصدقائك</small>`, 1500);
  } else {
    G_.attempts--; t.confused = 2.6; t.cleared = 12; sfx.wrong(); say(t, bubbleTex('؟!', 'text'), 2);
    toast(G_.attempts > 0 ? `الصياد غلط! بقي له ${G_.attempts} محاولات` : 'الصيادين استنفدوا محاولاتهم!');
    if (G_.attempts <= 0) return endHide(true, 'الصيادين استنفدوا محاولاتهم');
  }
  hud();
}
function endHide(win, why) {
  if (G_.state !== 'play') return;
  G_.state = 'reveal'; G_.reveal = win ? 2.0 : 1.8; G_.lost = !win; G_.why = why;
  const pts = win ? 400 + G_.friendsAlive * 150 + Math.round(G_.time) * 3 : 0; G_.roundScore = pts; G_.total += pts;
  if (win) { sfx.win(); banner(`نجوت! 🎉<small>${why} · +${pts} نقطة</small>`, 2000); } else { sfx.lose(); banner(`${why} 😵`, 1800); G_.focus = chars.find(c => c.role === 'hunter' && c.top === player) || null; }
  P.keys = {}; hud();
}

/* ---- results & menu ---- */
function hideGameUi() { for (const s of ['#hud', '#ctl', '#hideui', '#tag', '#card', '#banner']) $(s).hidden = true; }
function showResult(win) {
  const m = $('#menu'); m.hidden = false; hideGameUi(); G_.state = 'menu';
  const last = G_.round >= rounds().length - 1, best = G_.best[G_.mode];
  if (win && last) {
    if (G_.total > best) { G_.best[G_.mode] = G_.total; saveBest(); }
    m.innerHTML = `<div class="sheet"><h1>كفو! 🏆</h1><p>${G_.mode === 'hunt' ? 'كشفت كل المتنكرين في كل الجولات.' : 'نجوت أنت وأصدقاؤك في كل الجولات.'}</p><div class="stats"><span class="stat">النقاط: ${G_.total}</span><span class="stat">أفضل نتيجة: ${G_.best[G_.mode]}</span></div><div class="btns"><button class="big yellow" id="bAgain">العب من جديد</button><button class="big ghost" id="bHome">القائمة</button></div></div>`;
    $('#bAgain').onclick = () => startGame(G_.mode); $('#bHome').onclick = showMenu;
  } else if (win) {
    m.innerHTML = `<div class="sheet"><h2>أحسنت! الجولة ${G_.round + 1} ✅</h2><div class="stats"><span class="stat">النقاط: ${G_.total}</span><span class="stat">أفضل نتيجة: ${best}</span></div><p>${G_.mode === 'hunt' ? 'الجولة الجاية فيها موظفين أكثر والعلامات أخفّ.' : 'الجولة الجاية فيها صيادين أكثر.'}</p><div class="btns"><button class="big yellow" id="bNext">الجولة ${G_.round + 2} ←</button></div></div>`;
    $('#bNext').onclick = () => startRound(G_.round + 1);
  } else {
    const hunt = G_.mode === 'hunt', left = G_.hiders.filter(h => !h.out).map(h => h.name).join('، ');
    m.innerHTML = `<div class="sheet"><h2>${hunt ? 'فاتتك هالمرة 😵' : 'انكشفت 😵'}</h2><p>${hunt ? `المتنكّر: <b>${left || '—'}</b>.` : G_.why}</p>${hunt ? `<div class="note">💡 العلامة اللي كانت تفضحه: ${G_.tellText}</div>` : '<div class="note">💡 مفتاح اللعب: مشِ طبيعي، خذ أغراض من الطابعة والقهوة، ولا تقف ساكن أو تركض قدام الصياد.</div>'}<div class="stats"><span class="stat">النقاط: ${G_.total}</span></div><div class="btns"><button class="big yellow" id="bRetry">عيد الجولة ${G_.round + 1}</button><button class="big ghost" id="bHome">القائمة</button></div></div>`;
    $('#bRetry').onclick = () => startRound(G_.round); $('#bHome').onclick = showMenu;
  }
}
function showHow(mode) {
  const m = $('#menu'); m.hidden = false; hideGameUi();
  const hunt = mode === 'hunt';
  m.innerHTML = `<div class="sheet"><h2>${hunt ? '🕵️ أنت الصياد' : '🥸 أنت المختبئ'}</h2><div class="how">${hunt ?
    `<div><b>1</b><span>راقب الموظفين: يطبعون، يشربون قهوة، ويجتمعون.</span></div><div><b>2</b><span>المتنكّر يتصرف مو مثلهم. اضغط عليه ثم «اتّهمه».</span></div><div><b>3</b><span>عندك 3 محاولات، وكل غلطة تخسّرك 6 ثواني. <b>اسحب</b> الشاشة للتنقل و<b>العجلة</b> للتقريب (أو WASD).</span></div>` :
    `<div><b>1</b><span>أنت (السهم الأصفر) وأصدقاؤك (الأخضر) متنكرين بين الموظفين.</span></div><div><b>2</b><span>تحرّك بـ <b>WASD</b> أو الأسهم، و<b>E</b> للجلوس أو أخذ ورقة وقهوة. <b>Shift</b> للجري (يلفت النظر!).</span></div><div><b>3</b><span>الصياد له مخروط أصفر يشوف فيه. لا تركض ولا تقف ساكن قدامه. شريط «الشك» يوضح كيف تبان.</span></div><div><b>4</b><span>اصمد حتى ينتهي الوقت، أو حتى تنتهي محاولات الصيادين.</span></div>`}</div><div class="btns"><button class="big yellow" id="bGo">يلا نبدأ</button><button class="big ghost" id="bBack">رجوع</button></div></div>`;
  $('#bGo').onclick = () => { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* ignore */ } startGame(mode); };
  $('#bBack').onclick = showMenu;
}
function showMenu() {
  const m = $('#menu'); m.hidden = false; hideGameUi(); G_.state = 'menu';
  m.innerHTML = `<div class="sheet"><h1>الدخيل</h1><p>مكتب فيه موظفين يشتغلون، وبينهم لاعبون متنكّرون يحاولون يتصرفون مثلهم.</p>
    <div class="modes"><button class="mode" id="mHunt"><span>🕵️</span><b>أنا الصياد</b><small>اكشف المتنكرين بين الموظفين${G_.best.hunt ? ' · أفضل ' + G_.best.hunt : ''}</small></button>
    <button class="mode" id="mHide"><span>🥸</span><b>أنا المختبئ</b><small>تحرّك بين الموظفين وتخفّى من الصيادين${G_.best.hide ? ' · أفضل ' + G_.best.hide : ''}</small></button></div>
    <div class="note">قريبًا: اللعب مع الأصدقاء أونلاين · التنكر بأشكال وأغراض · تقليد الأصوات</div></div>`;
  $('#mHunt').onclick = () => showHow('hunt'); $('#mHide').onclick = () => showHow('hide');
}

/* ---- the simulation step ---- */
function step(dt) {
  G_.printing = false;
  const wdt = G_.mode === 'hunt' && G_.state === 'play' && (G_.slow || P.keys.Shift) ? dt * 0.4 : dt;      // slow motion slows the people, not the clock
  director(wdt);
  for (const c of chars) update(c, wdt);
  updateHunters(wdt);
  if (G_.state === 'play') {
    if (G_.ready > 0) G_.ready -= dt;
    else {
      G_.time -= dt;
      if (G_.mode === 'hide') G_.thr = 0.32 - 0.14 * (1 - clamp(G_.time / G_.timeMax, 0, 1));
      if (G_.time <= 0) { G_.time = 0; if (G_.mode === 'hunt') loseHunt('انتهى الوقت'); else endHide(true, 'صمدت للنهاية'); }
      if (G_.time < 10 && Math.floor(G_.time) !== Math.floor(G_.time + dt)) sfx.tick();
    }
    hud(); if (G_.mode === 'hide') hudHide();
  } else if (G_.state === 'reveal') {
    G_.reveal -= dt;
    if (G_.reveal <= 0) { const w = !G_.lost; G_.lost = false; showResult(w); }
  }
  // selection / reveal ring and hint rings
  const foc = G_.state === 'reveal' ? G_.focus : G_.sel, now = performance.now();
  if (foc && G_.mode === 'hunt') { ring.visible = true; ring.position.set(foc.x, 0.06, foc.z); ring.scale.setScalar(1 + Math.sin(now / 160) * 0.08); ring.material.color.set(G_.state === 'reveal' ? 0xff4d8d : 0xffd23f); } else ring.visible = false;
  if (G_.state === 'reveal' && G_.focus) { camS.goalX = G_.focus.x * 0.6; camS.goalZ = G_.focus.z * 0.6; }
  for (const h of hintRings) if (h.until > now && h.c && !h.c.out) { h.m.visible = true; h.m.position.set(h.c.x, 0.07, h.c.z); h.m.scale.setScalar(1.1 + Math.sin(now / 120) * 0.12); } else h.m.visible = false;
  if (G_.mode === 'hide' && player && G_.state !== 'menu') { camS.goalX = player.x; camS.goalZ = clamp(player.z, -8, 8); }
}
function useHint() {
  if (G_.hintUsed || G_.state !== 'play' || G_.mode !== 'hunt') return;
  G_.hintUsed = true; G_.time = Math.max(1, G_.time - 8);
  const target = G_.hiders.find(h => !h.out), group = shuffle(chars.filter(c => !c.isImp && !c.out)).slice(0, 4).concat([target]);
  group.forEach((c, i) => { hintRings[i].c = c; hintRings[i].until = performance.now() + 4500; });
  toast('أحد المتنكرين واحد من الخمسة المحاطين'); hud();
}
