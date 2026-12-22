// Who can own a speculative execution of a shared memo?
// Two holds, A and B, are ready to land except for requests keyed on the memo.
// Each landing reverts only its own flag. An execution is {value, children,
// what it read}. A landing ADOPTS a still-valid execution; it runs the memo
// again only if something the execution read has changed. `prev` is an input.
//
// owner   rerun    nobody: the request keeps only the value, the landing reruns
//         request  each request owns the execution it was asked from
//         branch   the branch that asks; its requests find one another's
//         hold     the hold; every branch it opened finds the same one
// deps    own      each execution knows what it read
//         shared   one membership on the memo for all of them: any read wakes all
// noprev  `prev` is not treated as an input
const DEPTH = Number(process.argv[2] ?? 6);
const KINDS = {
  string: { fn: r => ["A", "B", "C"].filter(k => r(k)).join("+") },
  withdraws: { fn: r => (r("A") ? (r("C") ? "c" : "x" + r("x")) : r("C") ? "x" + r("x") : "c0") },
  "prev string": { prev: true, fn: (r, p) => (r("A") ? (r("B") ? "both" : "inbox") : p + "!") }, // the reviewer's example
  object: { fn: r => ({ t: ["A", "B", "C"].filter(k => r(k)).join("+") }) },
  "withdraws, object": { fn: r => ({ t: KINDS.withdraws.fn(r) }) },
  "owns a child": { fn: (r, p, own) => own(["A", "B", "C"].filter(k => r(k)).join("+")) },
};
const TOPO = { "one request": [0], "two requests, one branch": [0, 0], "two branches": [0, 1] };
const key = v => (typeof v === "object" ? v.t : String(v));

function play(K, topo, owner, deps, usePrev, seq, stuck) {
  const src = { A: true, B: true, C: false, x: 1 }, ver = { A: 0, B: 0, C: 0, x: 0 };
  const m = { wrong: 0, again: 0, asks: 0, runs: 0, live: 0, dead: 0, dupKids: 0, unlanded: 0, obsolete: 0 };
  const obj = typeof K.fn(() => false, "", t => ({ t })) === "object";
  let committed = obj ? { t: "" } : "", cver = 0, member = new Set();
  const H = { A: null, B: null };
  const raw = (h, count) => {
    const reads = new Map(), kids = [];
    const v = K.fn(k => { reads.set(k, ver[k]); if (count) member.add(k); return k === h ? false : src[k]; }, committed, t => { const c = { t, dead: false }; kids.push(c); return c; });
    if (count) m.runs++;
    return { v, kids, reads, pv: cver };
  };
  const oracle = h => key(raw(h, false).v);
  const kill = e => e.kids.forEach(c => (c.dead = true));
  // The execution a request may reuse, by who owns it.
  const find = (h, i) => owner === "rerun" || owner === "request" ? null
    : H[h].find((r, j) => r && r.e && j < i && (owner === "hold" || topo[j] === topo[i]))?.e ?? null;
  const ask = (h, i, e) => {
    const old = H[h][i], k = key(e.v);
    if (old && old.key === k) m.again++;
    m.asks++; H[h][i] = { key: k, e, seen: e.v, answered: false, never: stuck && h === "A" && !old };
  };
  const live = () => { const s = new Set(); for (const h of "AB") if (H[h] && H[h] !== "landed") for (const r of H[h]) if (owner !== "rerun") s.add(r.e); m.live = Math.max(m.live, s.size); };
  const valid = (h, e) => [...e.reads].every(([k, v]) => k === h || ver[k] === v) && (!usePrev || !K.prev || e.pv === cver);
  // Something changed: rerun executions that may be stale, ask again where the answer differs.
  const wake = changed => {
    for (const h of "AB") { if (!H[h] || H[h] === "landed") continue;
      for (const e of new Set(H[h].map(r => r.e))) {
        const stale = deps === "own" ? !valid(h, e) : member.has(changed) || (usePrev && K.prev && changed === "prev");
        if (!stale) continue;
        const n = raw(h, true), same = n.v === e.v;
        const next = same ? { ...n, v: e.v, kids: e.kids } : n;
        H[h].forEach((r, i) => { if (r.e !== e) return; if (same) r.e = next; else ask(h, i, next); });
        if (!same) kill(e);
      } }
    live();
  };
  const set = (k, v) => { src[k] = v; ver[k]++; wake(k); };
  const land = h => {
    const rs = H[h]; if (!rs.every(r => r.answered)) return;
    const e = owner === "rerun" ? raw(h, true) : rs[0].e;
    // The frame has one answer for the memo. A request made from another one has a new input.
    let ok = true;
    rs.forEach((r, i) => { if (r.seen !== e.v) { ok = false; if (r.e !== e && r.e.kids.length) { m.dupKids++; kill(r.e); } ask(h, i, e); } });
    if (!ok) return live();
    if (rs.some(r => r.key !== oracle(h))) m.wrong++;
    if (obj && e.v.dead) m.dead++;
    H[h] = "landed"; src[h] = false; ver[h]++;
    if (committed !== e.v) { committed = e.v; cver++; }
    wake(h); wake("prev");
  };
  for (const h of "AB") { H[h] = []; topo.forEach((_, i) => ask(h, i, find(h, i) ?? raw(h, true))); }
  live();
  const step = e => {
    if (e === "C") return set("C", !src.C); if (e === "extra") return set("x", src.x + 1);
    const h = e[3]; if (H[h] === "landed") return;
    for (const r of H[h]) if (!r.never) r.answered = true;
    land(h);
  };
  for (const e of seq) step(e);
  for (let i = 0; i < 5; i++) for (const e of ["ansA", "ansB"]) step(e);
  for (const h of "AB") if (H[h] !== "landed") { if (!(stuck && h === "A")) m.unlanded = 1; else if (H[h].some(r => r.never && r.key !== oracle(h))) m.obsolete = 1; }
  return m;
}
const EV = ["C", "extra", "ansA", "ansB"], seqs = [[]];
for (let i = 0; i < seqs.length; i++) if (seqs[i].length < DEPTH) for (const e of EV) seqs.push([...seqs[i], e]);
const POL = [["rerun", "own", true], ["request", "own", true], ["branch", "own", true], ["hold", "own", true], ["hold", "shared", true], ["hold", "own", false]];
console.log(`${seqs.length} orders per row, each run once normally and once with A's first requests never answering. Percent of orders.`);
for (const t in TOPO) { console.log(`\n== ${t} per hold`);
  for (const k in KINDS) { console.log(k);
    for (const [o, d, p] of POL) {
      if (!p && !KINDS[k].prev) continue;
      if (d === "shared" && !p) continue;
      const s = { wrong: 0, again: 0, un: 0, ob: 0, dup: 0, dead: 0, asks: 0, runs: 0, live: 0 };
      for (const q of seqs) { const a = play(KINDS[k], TOPO[t], o, d, p, q, false), b = play(KINDS[k], TOPO[t], o, d, p, q, true);
        s.wrong += !!(a.wrong || b.wrong); s.again += !!a.again; s.un += a.unlanded; s.ob += b.obsolete; s.dup += !!a.dupKids; s.dead += !!a.dead; s.asks += a.asks; s.runs += a.runs; s.live = Math.max(s.live, a.live, b.live); }
      const pc = x => ((100 * x) / seqs.length).toFixed(0).padStart(3) + "%";
      console.log(`  ${(o + (d === "shared" ? ", shared deps" : "") + (p ? "" : ", noprev")).padEnd(18)} wrong ${pc(s.wrong)}  same question asked again ${pc(s.again)}  never lands ${pc(s.un)}  stuck on obsolete ${pc(s.ob)}  child built twice ${pc(s.dup)}  asks ${(s.asks / seqs.length).toFixed(1)}  runs ${(s.runs / seqs.length).toFixed(1)}  live ${s.live}${s.dead ? "  DEAD " + s.dead : ""}`);
    } } }
