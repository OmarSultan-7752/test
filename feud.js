/* أشهر جواب: لعبة استبيان لفريقين.
   المقدم يشوف كل الإجابات ويضغط على اللي يقولونها. الجوالات تشوف اللوحة بس بدون الإجابات المخفية
   (الإجابات المخفية ما تنرسل أبداً للجوالات). */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const QS = window.FEUD_QUESTIONS || [];
  const KEY = "haroof3:feud";
  const SEEN_KEY = "haroof3:feudseen";

  let ctx = null;
  let state = null;
  let xFlashTimer = 0;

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
  const PHASES = ["face", "play", "steal", "end"];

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

  function resetRound() {
    state.phase = "face";
    state.ctrl = -1;
    state.rev = cur().a.map(() => false);
    state.strikes = 0;
    state.bank = 0;
    state.winner = -1;
    state.gain = 0;
    state.last = "";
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
      $("#fdTeam" + t).classList.toggle("turn", state.ctrl === t && state.phase !== "end");
    });
    const m = multOf(state.round);
    $("#fdRound").textContent = `الجولة ${state.round + 1} من ${state.rounds}` + (m > 1 ? ` · ×${m}` : "");
    const q = cur();
    $("#fdQ").textContent = q.q;
    $("#fdBank").textContent = String(state.bank * (state.phase === "end" ? m : 1));
    $("#fdMult").textContent = m > 1 ? `×${m}` : "";
    $$("#fdStrikes .fd-x").forEach((x, i) => x.classList.toggle("on", i < state.strikes));
    const ctrl = state.ctrl;
    let line = "";
    if (state.phase === "face") line = "المواجهة: كل فريق يعطي جواب، واللي جوابه أعلى ياخذ السيطرة";
    else if (state.phase === "play") line = `السيطرة لـ ${nm(ctrl)}`;
    else if (state.phase === "steal") line = `🥷 فرصة سرقة لـ ${nm(1 - ctrl)}: جواب واحد`;
    else line = state.last || "";
    $("#fdLine").textContent = line;

    // اللوحة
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

    // الأزرار
    const act = $("#fdActions");
    act.innerHTML = "";
    const mk = (cls, label, fn) => { const x = document.createElement("button"); x.type = "button"; x.className = cls; x.textContent = label; x.onclick = fn; act.append(x); return x; };
    if (state.phase === "face") {
      mk("team-btn ta", `السيطرة لـ ${nm(0)}`, () => setControl(0));
      mk("team-btn tb", `السيطرة لـ ${nm(1)}`, () => setControl(1));
    } else if (state.phase === "play") {
      mk("fd-strike-btn", "✗ جواب غلط", strike);
    } else if (state.phase === "steal") {
      mk("fd-strike-btn", "✗ فشلت السرقة", strike);
    } else {
      const last = state.round + 1 >= state.rounds;
      mk("primary big", last ? "النتيجة النهائية 🏆" : "الجولة التالية ▶", nextRound);
    }
  }
  function $$(s, r = document) { return [...r.querySelectorAll(s)]; }

  function flashX() {
    const x = $("#fdXFlash");
    x.hidden = false;
    x.classList.remove("show"); void x.offsetWidth; x.classList.add("show");
    clearTimeout(xFlashTimer);
    xFlashTimer = setTimeout(() => { x.hidden = true; }, 900);
  }

  /* ================= اللعب ================= */
  function setControl(t) {
    if (!state || state.phase !== "face") return;
    state.ctrl = t;
    state.phase = "play";
    ctx.sound("turn");
    persist(); render(); ctx.sync(true);
  }

  function reveal(i) {
    if (!state || state.rev[i] || state.phase === "end") return;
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
  function buildView() {
    if (!state) return { g: "feud", sc: [0, 0], tn: 0 };
    const q = cur();
    const end = state.phase === "end";
    const m = multOf(state.round);
    let msg;
    if (state.over) msg = "انتهت المباراة";
    else if (state.phase === "face") msg = "المواجهة: من يقول أعلى جواب؟";
    else if (state.phase === "play") msg = `السيطرة لـ ${nm(state.ctrl)}`;
    else if (state.phase === "steal") msg = `🥷 ${nm(1 - state.ctrl)}: فرصة سرقة`;
    else msg = state.last || "";
    return {
      g: "feud",
      tn: state.ctrl < 0 ? 0 : state.ctrl,
      sc: state.scores,
      ph: state.phase,
      msg: msg.slice(0, 90),
      fd: {
        q: q.q.slice(0, 120),
        a: q.a.map(([t, p], i) => (state.rev[i] || end ? [t.slice(0, 24), p, state.rev[i] ? 1 : 0, t.length] : ["", 0, 0, t.length])),
        st: state.strikes,
        bk: state.bank * (end ? m : 1),
        rd: state.round + 1,
        rt: state.rounds,
        m,
        c: state.ctrl,
        w: end ? state.winner : -1,
        ls: end ? (state.last || "").slice(0, 80) : "",
      },
    };
  }

  /* ================= واجهة عامة ================= */
  function show() { $("#feud").hidden = false; if (state) render(); }
  function hide() { $("#feud").hidden = true; }

  function start(o) {
    if (!QS.length) return false;
    const rounds = [3, 5, 7].includes(o && o.rounds) ? o.rounds : 5;
    let seen = load(SEEN_KEY, {});
    if (!seen || typeof seen !== "object") seen = {};
    const idx = QS.map((_, i) => i);
    let fresh = idx.filter((i) => !seen[QS[i].q]);
    if (fresh.length < rounds) { idx.forEach((i) => { delete seen[QS[i].q]; }); fresh = idx.slice(); }
    const order = shuffle(fresh).slice(0, rounds);
    order.forEach((i) => { seen[QS[i].q] = 1; });
    save(SEEN_KEY, seen);
    state = { order, round: 0, rounds, mult: !!(o && o.mult), scores: [0, 0], over: false, justIdx: -1 };
    resetRound();
    $("#fdWin").hidden = true;
    persist();
    show();
    ctx.sync(true);
    return true;
  }

  const hasGame = () => !!state;
  const hasProgress = () => !!state && !state.over && (state.scores[0] || state.scores[1] || state.round > 0 || state.rev.some(Boolean) || state.phase !== "face");
  function end() {
    state = null;
    try { localStorage.removeItem(KEY); } catch (_) {}
    $("#fdWin").hidden = true;
  }
  const refresh = () => { if (state) render(); };

  function init(c) {
    ctx = c;
    const s = load(KEY, null);
    state = valid(s) ? s : null;
    if (state) { state.justIdx = -1; state.strikes = state.strikes || 0; state.bank = state.bank || 0; }
    $("#fdBoard").addEventListener("click", (e) => {
      const b = e.target.closest(".fd-slot");
      if (!b || b.disabled || ctx.blocked()) return;
      reveal(+b.dataset.i);
    });
    $("#fdWinAgain").onclick = () => { const o = state; $("#fdWin").hidden = true; start({ rounds: o ? o.rounds : 5, mult: o ? o.mult : true }); };
    $("#fdWinBoard").onclick = () => { $("#fdWin").hidden = true; };
    $("#fdWinSetup").onclick = () => { $("#fdWin").hidden = true; ctx.openSetup(); };
    $("#fdSettings").onclick = () => { if (!ctx.blocked()) ctx.openSetup(); };
    $("#fdEnd").onclick = () => {
      if (ctx.blocked()) return;
      ctx.confirm("ننهي اللعبة؟", "الجولات والنتيجة تنمسح وترجعون لشاشة الإعدادات.", "إي، أنهِ اللعبة", () => ctx.endGame());
    };
    $("#fdBell").onclick = () => { if (!ctx.blocked()) ctx.openBell(); };
    document.addEventListener("keydown", (e) => {
      if ($("#feud").hidden || ctx.blocked()) return;
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (/^[1-8]$/.test(e.key)) { const i = +e.key - 1; if (state && cur().a[i]) reveal(i); }
      else if (e.key === "x" || e.key === "X") strike();
    });
  }

  if (/[?&]sjdebug=1/.test(location.search)) window.__fdt = { state: () => state, reveal, strike, setControl, nextRound };
  window.HaroofFeud = { init, start, show, hide, hasGame, hasProgress, end, refresh, buildView, count: QS.length };
})();
