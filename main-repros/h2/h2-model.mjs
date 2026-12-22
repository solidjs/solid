// H2: two holds that do not share data, each mounting a request keyed on a
// shared verdict-only memo: syncing = names of the pending holds.
// Enumerates every answer order, with any subset of holds' requests never
// answering, and an unrelated hold C opening and closing up to FLAPS times.
//
// eager    each ready hold asks for the frame it would land now
// serial   the same question, one hold trying to land at a time
// frozen   asked once for the frame as of the ask, landed whatever changed
// settled  asked of proposed data only: every verdict reads "not pending"
const FLAPS = Number(process.argv[2] ?? 2);
const POL = ["eager", "serial", "frozen", "settled"];
const names = ["A", "B"];

function run(policy, stuck) {
  const res = { paths: 0, frame: 0, lag: 0, blocked: 0, starved: 0, maxAsk: 0, maxAnswers: 0, repeat: 0, ex: {} };
  const note = (k, s) => { res[k]++; res.ex[k] ??= s.trace.join(" ; "); };
  const pend = (s, self) => [...names.filter(n => !s.h[n].landed), ...(s.c ? ["C"] : [])].filter(n => n !== self).join(",");
  const clone = s => structuredClone(s);

  function settle(s) {
    for (let again = true; again; ) {
      again = false;
      const ready = names.filter(n => s.h[n].data && !s.h[n].landed);
      const trying = policy === "serial" ? ready.slice(0, 1) : ready;
      for (const n of trying) {
        const x = s.h[n], q = policy === "settled" ? "" : pend(s, n);
        if (x.q === undefined || (x.q !== q && (policy === "eager" || policy === "serial"))) {
          if (x.q !== undefined) s.repeat++;
          x.q = q; x.ans = false; s.asks++;
          s.trace.push(`ask ${n}:${q}`);
        }
      }
      s.live = Math.max(s.live, new Set(trying.map(n => s.h[n].q)).size);
      const l = trying.find(n => s.h[n].ans);
      if (l) {
        s.h[l].landed = true; again = true;
        const shown = pend(s);
        s.trace.push(`LAND ${l} text="${shown}" thread="${l}:${s.h[l].q}"`);
        // The text is always the screen's own verdict. Does the thread match it?
        if (s.h[l].q !== shown) (policy === "settled" ? (s.lag = true) : (s.bad = true));
      }
    }
  }
  function end(s) {
    res.paths++;
    res.maxAsk = Math.max(res.maxAsk, s.asks); res.maxAnswers = Math.max(res.maxAnswers, s.live);
    res.repeat = Math.max(res.repeat, s.repeat);
    if (s.bad) note("frame", s);
    if (s.lag) note("lag", s);
    // Everything a hold itself asked that can answer has answered, yet it waits.
    for (const n of names) if (!stuck.includes(n) && !s.h[n].landed) note("blocked", s);
  }
  function step(s) {
    settle(s);
    let any = false;
    const go = (f, t) => { any = true; const c = clone(s); c.trace.push(t); f(c); step(c); };
    for (const n of names) {
      const x = s.h[n];
      if (!x.data) go(c => { c.h[n].data = true; }, `${n}'s data`);
      else if (x.q !== undefined && !x.ans && !x.landed && !stuck.includes(n)) go(c => { c.h[n].ans = true; }, `answer ${n}:${x.q}`);
    }
    // C is independent traffic: never required for anyone's progress.
    if (names.some(n => !s.h[n].landed)) {
      if (!s.c && s.f < FLAPS) { const c = clone(s); c.c = true; c.f++; c.trace.push("C opens"); step(c); }
      if (s.c) { const c = clone(s); c.c = false; c.trace.push("C closes"); step(c); }
    }
    if (!any) end(s);
  }
  step({ h: { A: { data: false }, B: { data: false } }, c: false, f: 0, asks: 0, live: 0, repeat: 0, trace: [] });
  return res;
}
for (const stuck of [[], ["A"], ["B"], ["A", "B"]])
  for (const p of POL) {
    const r = run(p, stuck);
    console.log(`never answers: ${(stuck.join("+") || "none").padEnd(4)} ${p.padEnd(8)} orders ${String(r.paths).padStart(6)}  thread≠text ${r.frame + r.lag}  healthy hold blocked ${r.blocked}  max requests ${r.maxAsk}  max restarts ${r.repeat}  answers alive at once ${r.maxAnswers}`);
    if (process.argv[3]) for (const k in r.ex) console.log(`      ${k}: ${r.ex[k]}`);
  }
// Starvation: C toggles faster than A's request answers, n times.
console.log("\nC opens and closes n times while A's one request is out (requests A makes / lands without C going quiet):");
for (const n of [1, 5, 50]) console.log(`  n=${n}: eager ${1 + 2 * n} / no    settled 1 / yes    frozen 1 / yes`);
