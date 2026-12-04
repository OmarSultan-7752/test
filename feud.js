/* أشهر جواب: لعبة استبيان لفريقين.
   المقدم يشوف كل الإجابات ويضغط على اللي يقولونها. الجوالات تشوف اللوحة بس بدون الإجابات المخفية
   (الإجابات المخفية ما تنرسل أبداً للجوالات).
   طرق تحديد من يبدأ الجولة (من الإعدادات): مواجهة، أو مزاد (كم تقدر تذكر في ثواني)، أو قرعة. */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const QS = window.FEUD_QUESTIONS || [];
  const TOPICS = window.FEUD_AUCTIONS || ["دول"];
  const KEY = "haroof3:feud";
  const SEEN_KEY = "haroof3:feudseen";
  const PHASES = ["face", "bid", "bidgo", "pick", "play", "steal", "end"];
  const BID_PHASES = ["bid", "bidgo", "pick"];

  let ctx = null;
  let state = null;
  let xFlashTimer = 0;
  const timer = { total: 0, left: 0, running: false, raf: 0, last: 0, lastWhole: 0 };

  const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const persist = () => { if (state) save(KEY, state); };
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const nm = (t) => ctx.teams()[t].n;
  const cur = () => QS[state.order[state.round]];
  const bidding = () => BID_PHASES.includes(state.phase);

  function valid(s) {
    return !!s && Array.isArray(s.order) && s.order.length >= 1 && s.order.every((i) => Number.isInteger(i) && QS[i]) &&
      Number.isInteger(s.round) && s.round >= 0 && s.round < s.order.length &&
      Array.isArray(s.scores) && s.scores.length === 2 && PHASES.includes(s.phase) &&
      Array.isArray(s.rev) && s.rev.length === QS[s.order[s.round]].a.length &&
      (s.ctrl === -1 || s.ctrl === 0 || s.ctrl === 1);
  }

  // مضاعفة الجولات الأخيرة: قبل الأخيرة ×2 والأخيرة ×3
  function multOf(round) {
    if (!state.mult || state.rounds < 3) return 1;
    if (round === state.rounds - 1) return 3;
    if (round === state.rounds - 2) return 2;
    return 1;
  }

  /* ---------- المؤقت (للمزاد) ---------- */
  function drawTimer() {
    const box = $("#fdTimer");
    if (!box) return;
    const on = state && state.phase === "bidgo" && timer.total > 0;
    box.hidden = !on;
    if (!on) return;
    $("#fdTimerText").textContent = timer.left > 0 ? Math.ceil(timer.left) : "انتهى الوقت";
    $("#fdTimerFill").style.width = Math.max(0, Math.min(100, (timer.left / timer.total) * 100)) + "%";
    box.classList.toggle("low", timer.left > 0 && timer.left <= 5);
    box.classList.toggle("done", timer.left <= 0);
  }
  function timerLoop(now) {
    if (!timer.running) return;
    timer.left = Math.max(0, timer.left - (now - timer.last) / 1000);
    timer.last = now;
    const whole = Math.ceil(timer.left);
    if (whole !== timer.lastWhole) { timer.lastWhole = whole; if (timer.left > 0 && whole <= 5) ctx.sound("tick"); }
    drawTimer();
    if (timer.left <= 0) { timer.running = false; ctx.sound("timeup"); ctx.sync(true); return; }
    timer.raf = requestAnimationFrame(timerLoop);
  }
  function timerStop() { timer.running = false; cancelAnimationFrame(timer.raf); }
  function timerStart(sec) {
    timerStop();
    timer.total = sec; timer.left = sec; timer.lastWhole = Math.ceil(sec);
    timer.running = true; timer.last = performance.now();
    timer.raf = requestAnimationFrame(timerLoop);
    drawTimer();
  }

  function resetRound() {
    timerStop(); timer.total = 0;
    state.rev = cur().a.map(() => false);
    state.strikes = 0;
    state.bank = 0;
    state.winner = -1;
    state.gain = 0;
    state.last = "";
    state.bid = 0; state.pend = 3; state.bidder = -1;
    state.topic = TOPICS[state.topics[state.round % state.topics.length] % TOPICS.length];
    if (state.fstart === "bid") { state.phase = "bid"; state.ctrl = -1; }
    else if (state.fstart === "lot") {
      state.phase = "play";
      state.ctrl = Math.random() < 0.5 ? 0 : 1;
      state.last = `🎲 القرعة طلعت على ${nm(state.ctrl)}`;
    } else { state.phase = "face"; state.ctrl = -1; }
  }

  /* ================= العرض عند المقدم ================= */
  function render() {
    if (!state) return;
    const tm = ctx.teams();
    [0, 1].forEach((t) => {
      $("#fdName" + t).textContent = tm[t].n;
      const sc = $("#fdScore" + t);
      if (sc.textContent !== String(state.scores[t])) {
        const grew = sc.textContent !== "" && +sc.textContent < state.scores[t];
        sc.textContent = state.scores[t];
        if (grew) { sc.classList.remove("bump"); void sc.offsetWidth; sc.classList.add("bump"); }
      }
      const on = (state.phase === "bid" || state.phase === "bidgo") ? state.bidder === t : state.ctrl === t && state.phase !== "end";
      $("#fdTeam" + t).classList.toggle("turn", on);
    });
    const m = multOf(state.round);
    $("#fdRound").textContent = `الجولة ${state.round + 1} من ${state.rounds}` + (m > 1 ? ` · ×${m}` : "");
    const q = cur();
    const isBid = bidding();
    $("#feud").classList.toggle("fd-bidding", isBid);
    $("#fdQ").textContent = isBid ? `🔨 مزاد: كم تقدر تذكر من «${state.topic}» في ${state.bidTime} ثانية؟` : q.q;
    $("#fdBank").textContent = String(state.bank * (state.phase === "end" ? m : 1));
    $("#fdMult").textContent = m > 1 ? `×${m}` : "";
    $$("#fdStrikes .fd-x").forEach((x, i) => x.classList.toggle("on", i < state.strikes));
    const ctrl = state.ctrl;
    let line = "";
    if (state.phase === "face") line = "المواجهة: كل فريق يعطي جواب، واللي جوابه أعلى ياخذ السيطرة";
    else if (state.phase === "bid") line = state.bidder < 0 ? "الفرق تزايد: مين يقول رقم أعلى؟" : `آخر مزايدة: ${nm(state.bidder)} على ${state.bid}`;
    else if (state.phase === "bidgo") line = `${nm(state.bidder)}: اذكروا ${state.bid} من «${state.topic}» قبل ما يخلص الوقت`;
    else if (state.phase === "pick") line = `${nm(state.bidder)} نجحوا! اختاروا مين يجاوب على السؤال`;
    else if (state.phase === "play") line = state.last ? `${state.last} · السيطرة لـ ${nm(ctrl)}` : `السيطرة لـ ${nm(ctrl)}`;
    else if (state.phase === "steal") line = `🥷 فرصة سرقة لـ ${nm(1 - ctrl)}: جواب واحد`;
    else line = state.last || "";
    $("#fdLine").textContent = line;

    renderBoard(q);
    renderBid();
    renderActions();
    drawTimer();
  }

  function renderBoard(q) {
    const board = $("#fdBoard");
    board.innerHTML = "";
    q.a.forEach(([txt, pts], i) => {
      const revd = state.rev[i];
      const miss = state.phase === "end" && !revd;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fd-slot" + (revd ? " on" : "") + (miss ? " miss" : "") + (state.justIdx === i ? " just" : "");
      b.dataset.i = String(i);
      b.disabled = revd || state.phase === "end";
      const n = document.createElement("span"); n.className = "fd-n"; n.textContent = String(i + 1);
      const t = document.createElement("span"); t.className = "fd-t"; t.textContent = txt;
      const p = document.createElement("span"); p.className = "fd-p"; p.textContent = String(pts);
      b.append(n, t, p);
      board.append(b);
    });
    state.justIdx = -1;
  }

  // لوحة المزاد: رقم المزايدة + من زايد
  function renderBid() {
    const box = $("#fdBid");
    box.hidden = !bidding();
    if (!bidding()) return;
    box.innerHTML = "";
    const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    if (state.phase === "bid") {
      const lab = mk("div", "fd-bid-l", state.bidder < 0 ? "ما فيه مزايدة بعد" : `${nm(state.bidder)} زايدوا على ${state.bid}`);
      const row = mk("div", "fd-bid-row");
      const minus = mk("button", "fd-step", "−"); minus.type = "button";
      const num = mk("div", "fd-bid-n", String(state.pend));
      const plus = mk("button", "fd-step", "+"); plus.type = "button";
      const plus5 = mk("button", "fd-step s5", "+٥"); plus5.type = "button";
      const floor = state.bidder < 0 ? 1 : state.bid + 1;
      minus.onclick = () => { state.pend = Math.max(floor, state.pend - 1); persist(); render(); ctx.sync(); };
      plus.onclick = () => { state.pend = Math.min(99, state.pend + 1); persist(); render(); ctx.sync(); };
      plus5.onclick = () => { state.pend = Math.min(99, state.pend + 5); persist(); render(); ctx.sync(); };
      row.append(minus, num, plus, plus5);
      const teams = mk("div", "fd-bid-teams");
      [0, 1].forEach((t) => {
        const b = mk("button", "team-btn " + (t === 0 ? "ta" : "tb"), `✋ ${nm(t)} يزايدون`);
        b.type = "button";
        b.disabled = state.pend < floor || state.bidder === t;
        b.onclick = () => bidBy(t);
        teams.append(b);
      });
      const hint = mk("p", "fd-bid-h", "اكتبوا الرقم اللي قاله الفريق ثم اضغطوا زر فريقه. اللي ما أحد زايد عليه يبدأ الوقت.");
      box.append(lab, row, teams, hint);
    } else if (state.phase === "bidgo") {
      box.append(mk("div", "fd-bid-big", `${state.bid}`), mk("div", "fd-bid-l", `${nm(state.bidder)}: اذكروا ${state.bid} من «${state.topic}»`));
    } else if (state.phase === "pick") {
      box.append(mk("div", "fd-bid-big ok", "✓"), mk("div", "fd-bid-l", `${nm(state.bidder)} وصلوا للعدد (${state.bid})`));
    }
  }

  function renderActions() {
    const act = $("#fdActions");
    act.innerHTML = "";
    const mk = (cls, label, fn, dis) => { const x = document.createElement("button"); x.type = "button"; x.className = cls; x.textContent = label; x.onclick = fn; if (dis) x.disabled = true; act.append(x); return x; };
    if (state.phase === "face") {
      mk("team-btn ta", `السيطرة لـ ${nm(0)}`, () => setControl(0));
      mk("team-btn tb", `السيطرة لـ ${nm(1)}`, () => setControl(1));
    } else if (state.phase === "bid") {
      mk("primary big", `وقّفنا ▶ ابدأ الوقت (${state.bidTime} ثانية)`, startBidTimer, state.bidder < 0);
    } else if (state.phase === "bidgo") {
      mk("team-btn ok", `✓ وصلوا للعدد`, bidSuccess);
      mk("team-btn bad", `✗ ما وصلوا`, bidFail);
    } else if (state.phase === "pick") {
      const b = state.bidder;
      mk("team-btn " + (b === 0 ? "ta" : "tb"), `السؤال عندنا (${nm(b)})`, () => setControl(b));
      mk("team-btn " + (b === 0 ? "tb" : "ta"), `السؤال عند ${nm(1 - b)}`, () => setControl(1 - b));
    } else if (state.phase === "play") {
      mk("fd-strike-btn", "✗ جواب غلط", strike);
    } else if (state.phase === "steal") {
      mk("fd-strike-btn", "✗ فشلت السرقة", strike);
    } else {
      const last = state.round + 1 >= state.rounds;
      mk("primary big", last ? "النتيجة النهائية 🏆" : "الجولة التالية ▶", nextRound);
    }
  }

  function flashX() {
    const x = $("#fdXFlash");
    x.hidden = false;
    x.classList.remove("show"); void x.offsetWidth; x.classList.add("show");
    clearTimeout(xFlashTimer);
    xFlashTimer = setTimeout(() => { x.hidden = true; }, 900);
  }

  /* ================= المزاد ================= */
  function bidBy(t) {
    if (!state || state.phase !== "bid") return;
    const floor = state.bidder < 0 ? 1 : state.bid + 1;
    if (state.pend < floor) return;
    state.bid = state.pend;
    state.bidder = t;
    state.pend = state.bid + 1;
    ctx.sound("turn");
    persist(); render(); ctx.sync(true);
  }
  function startBidTimer() {
    if (!state || state.phase !== "bid" || state.bidder < 0) return;
    state.phase = "bidgo";
    ctx.sound("open");
    timerStart(state.bidTime);
    persist(); render(); ctx.sync(true);
  }
  function bidSuccess() {
    if (!state || state.phase !== "bidgo") return;
    timerStop();
    state.phase = "pick";
    ctx.sound("correct");
    persist(); render(); ctx.sync(true);
  }
  function bidFail() {
    if (!state || state.phase !== "bidgo") return;
    timerStop();
    ctx.sound("wrong");
    const other = 1 - state.bidder;
    state.last = `${nm(state.bidder)} ما وصلوا للعدد، فالسؤال لـ ${nm(other)}`;
    state.ctrl = other;
    state.phase = "play";
    persist(); render(); ctx.sync(true);
  }

  /* ================= اللعب ================= */
  function setControl(t) {
    if (!state || !(state.phase === "face" || state.phase === "pick")) return;
    state.ctrl = t;
    state.phase = "play";
    state.last = state.last && state.last.startsWith("🎲") ? state.last : "";
    ctx.sound("turn");
    persist(); render(); ctx.sync(true);
  }

  function reveal(i) {
    if (!state || state.rev[i] || state.phase === "end" || bidding()) return;
    const pts = cur().a[i][1];
    state.rev[i] = true;
    state.bank += pts;
    state.justIdx = i;
    ctx.sound("correct");
    if (state.phase === "steal") return endRound(1 - state.ctrl, `🥷 ${nm(1 - state.ctrl)} سرقوا الجولة!`);
    if (state.rev.every(Boolean)) {
      if (state.phase === "face") { persist(); render(); ctx.sync(true); return; }
      return endRound(state.ctrl, `✅ ${nm(state.ctrl)} كشفوا كل الإجابات`);
    }
    persist(); render(); ctx.sync(true);
  }

  function strike() {
    if (!state) return;
    if (state.phase === "steal") {
      ctx.sound("wrong"); flashX();
      return endRound(state.ctrl, `${nm(1 - state.ctrl)} فشلت سرقتهم، والجولة لـ ${nm(state.ctrl)}`);
    }
    if (state.phase !== "play") return;
    state.strikes++;
    ctx.sound("wrong"); flashX();
    try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (_) {}
    if (state.strikes >= 3) state.phase = "steal";
    persist(); render(); ctx.sync(true);
  }

  function endRound(winner, msg) {
    const m = multOf(state.round);
    state.winner = winner;
    state.gain = state.bank * m;
    state.scores[winner] += state.gain;
    state.phase = "end";
    state.last = `${msg} · ${nm(winner)} +${state.gain}`;
    ctx.sound("win");
    try {
      const r = $("#fdTeam" + winner).getBoundingClientRect();
      const c = ctx.teams()[winner];
      ctx.fx.burst(r.left + r.width / 2, r.top + r.height / 2, [c.c, c.l, "#ffd77e", "#fff"], 34);
    } catch (_) {}
    persist(); render(); ctx.sync(true);
  }

  function nextRound() {
    if (!state || state.phase !== "end") return;
    if (state.round + 1 >= state.rounds) return showWin();
    state.round++;
    resetRound();
    ctx.sound("shuffle");
    persist(); render(); ctx.sync(true);
  }

  function showWin() {
    const [a, b] = state.scores;
    const tie = a === b;
    const w = a > b ? 0 : 1;
    const col = ctx.teams()[w];
    $("#fdWinTitle").textContent = tie ? "تعادل!" : `🏆 ${nm(w)} فازوا!`;
    $("#fdWinScore").textContent = `${nm(0)} ${a} : ${b} ${nm(1)}`;
    $("#fdWin").dataset.t = tie ? "" : String(w);
    $("#fdWin").hidden = false;
    state.over = true;
    ctx.sound("win");
    ctx.fx.confetti(tie ? ["#f6b93b", "#ffd77e", "#fff"] : [col.c, col.l, "#ffd77e", "#fff"]);
    persist(); ctx.sync(true);
  }

  /* ================= العرض لجوالات اللاعبين ================= */
  function timerView() {
    return state.phase === "bidgo" && timer.total > 0 ? [Math.round(timer.left * 10) / 10, timer.total, timer.running ? 1 : 0] : null;
  }
  function buildView() {
    if (!state) return { g: "feud", sc: [0, 0], tn: 0 };
    const q = cur();
    const end = state.phase === "end";
    const m = multOf(state.round);
    const isBid = bidding();
    let msg;
    if (state.over) msg = "انتهت المباراة";
    else if (state.phase === "face") msg = "المواجهة: من يقول أعلى جواب؟";
    else if (state.phase === "bid") msg = state.bidder < 0 ? "🔨 المزاد: زايدوا على العدد" : `🔨 ${nm(state.bidder)} على ${state.bid}`;
    else if (state.phase === "bidgo") msg = `⏱ ${nm(state.bidder)}: اذكروا ${state.bid}`;
    else if (state.phase === "pick") msg = `${nm(state.bidder)} نجحوا، يختارون مين يجاوب`;
    else if (state.phase === "play") msg = state.last ? `${state.last}` : `السيطرة لـ ${nm(state.ctrl)}`;
    else if (state.phase === "steal") msg = `🥷 ${nm(1 - state.ctrl)}: فرصة سرقة`;
    else msg = state.last || "";
    const ctrlT = isBid ? state.bidder : state.ctrl;
    return {
      g: "feud",
      tn: ctrlT < 0 ? 0 : ctrlT,
      sc: state.scores,
      ph: state.phase,
      msg: msg.slice(0, 90),
      tm: timerView(),
      fd: {
        q: (isBid ? `🔨 مزاد: ${state.topic}` : q.q).slice(0, 120),
        a: isBid ? [] : q.a.map(([t, p], i) => (state.rev[i] || end ? [t.slice(0, 24), p, state.rev[i] ? 1 : 0, t.length] : ["", 0, 0, t.length])),
        st: state.strikes,
        bk: state.bank * (end ? m : 1),
        rd: state.round + 1,
        rt: state.rounds,
        m,
        c: isBid ? state.bidder : state.ctrl,
        w: end ? state.winner : -1,
        ls: end ? (state.last || "").slice(0, 80) : "",
        bd: isBid ? { t: state.topic, n: state.bid, b: state.bidder, p: state.phase, s: state.bidTime } : null,
      },
    };
  }

  /* ================= واجهة عامة ================= */
  function show() { $("#feud").hidden = false; if (state) render(); }
  function hide() { $("#feud").hidden = true; }

  function start(o) {
    if (!QS.length) return false;
    const rounds = [3, 5, 7].includes(o && o.rounds) ? o.rounds : 5;
    const fstart = ["face", "bid", "lot"].includes(o && o.start) ? o.start : "face";
    const bidTime = [30, 45, 60].includes(o && o.bidTime) ? o.bidTime : 30;
    let seen = load(SEEN_KEY, {});
    if (!seen || typeof seen !== "object") seen = {};
    const idx = QS.map((_, i) => i);
    let fresh = idx.filter((i) => !seen[QS[i].q]);
    if (fresh.length < rounds) { idx.forEach((i) => { delete seen[QS[i].q]; }); fresh = idx.slice(); }
    const order = shuffle(fresh).slice(0, rounds);
    order.forEach((i) => { seen[QS[i].q] = 1; });
    save(SEEN_KEY, seen);
    // مواضيع المزاد: كل موضوع مرة وحدة قدر الإمكان، مع تفضيل اللي ما طلع قبل
    let tseen = load(SEEN_KEY + "t", {});
    if (!tseen || typeof tseen !== "object") tseen = {};
    const tIdx = TOPICS.map((_, i) => i);
    let tFresh = tIdx.filter((i) => !tseen[TOPICS[i]]);
    if (tFresh.length < rounds) { tIdx.forEach((i) => { delete tseen[TOPICS[i]]; }); tFresh = tIdx.slice(); }
    const topics = shuffle(tFresh).slice(0, rounds);
    topics.forEach((i) => { tseen[TOPICS[i]] = 1; });
    save(SEEN_KEY + "t", tseen);
    state = { order, round: 0, rounds, mult: !!(o && o.mult), fstart, bidTime, topics, scores: [0, 0], over: false, justIdx: -1 };
    resetRound();
    $("#fdWin").hidden = true;
    persist();
    show();
    ctx.sync(true);
    return true;
  }

  const hasGame = () => !!state;
  const hasProgress = () => !!state && !state.over && (state.scores[0] || state.scores[1] || state.round > 0 || state.rev.some(Boolean) || !["face", "bid", "play"].includes(state.phase) || state.bidder >= 0 || state.strikes > 0);
  function end() {
    timerStop();
    state = null;
    try { localStorage.removeItem(KEY); } catch (_) {}
    $("#fdWin").hidden = true;
  }
  const refresh = () => { if (state) render(); };

  function init(c) {
    ctx = c;
    const s = load(KEY, null);
    state = valid(s) ? s : null;
    if (state) {
      state.justIdx = -1;
      state.strikes = state.strikes || 0; state.bank = state.bank || 0;
      state.fstart = ["face", "bid", "lot"].includes(state.fstart) ? state.fstart : "face";
      state.bidTime = [30, 45, 60].includes(state.bidTime) ? state.bidTime : 30;
      state.topics = Array.isArray(state.topics) && state.topics.length ? state.topics : [0];
      state.topic = state.topic || TOPICS[0];
      state.bid = state.bid || 0; state.pend = state.pend || 3; state.bidder = Number.isInteger(state.bidder) ? state.bidder : -1;
      if (state.phase === "bidgo") timerStart(state.bidTime);   // بعد التحديث نعيد الوقت من أول
    }
    $("#fdBoard").addEventListener("click", (e) => {
      const b = e.target.closest(".fd-slot");
      if (!b || b.disabled || ctx.blocked()) return;
      reveal(+b.dataset.i);
    });
    $("#fdWinAgain").onclick = () => { const o = state; $("#fdWin").hidden = true; start({ rounds: o ? o.rounds : 5, mult: o ? o.mult : true, start: o ? o.fstart : "face", bidTime: o ? o.bidTime : 30 }); };
    $("#fdWinBoard").onclick = () => { $("#fdWin").hidden = true; };
    $("#fdWinSetup").onclick = () => { $("#fdWin").hidden = true; ctx.openSetup(); };
    $("#fdSettings").onclick = () => { if (!ctx.blocked()) ctx.openSetup(); };
    $("#fdEnd").onclick = () => {
      if (ctx.blocked()) return;
      ctx.confirm("ننهي اللعبة؟", "الجولات والنتيجة تنمسح وترجعون لشاشة الإعدادات.", "إي، أنهِ اللعبة", () => ctx.endGame());
    };
    $("#fdBell").onclick = () => { if (!ctx.blocked()) ctx.openBell(); };
    document.addEventListener("keydown", (e) => {
      if ($("#feud").hidden || ctx.blocked() || !state) return;
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (/^[1-8]$/.test(e.key)) { const i = +e.key - 1; if (cur().a[i]) reveal(i); }
      else if (e.key === "x" || e.key === "X") strike();
    });
  }

  if (/[?&]sjdebug=1/.test(location.search)) window.__fdt = { state: () => state, reveal, strike, setControl, nextRound, bidBy, startBidTimer, bidSuccess, bidFail };
  window.HaroofFeud = { init, start, show, hide, hasGame, hasProgress, end, refresh, buildView, count: QS.length };
})();
