// Two holds A and B are ready to land except for one request each, keyed on a
// shared memo over optimistic flags. A landing reverts only its own flag, so
// the memo has a different prospective answer per hold. How long must that
// answer live, as opposed to the request it launched? Frames stay exact: a
// hold lands only on the answer to the question its own landing frame asks.
//
// keep     the hold keeps the memo's answer (value, children) until landing
// scratch  the answer lives for the asking pass only; the request remembers the
//          value it was asked with, and the hold's reads still notify it
// mark     as scratch, but the request remembers only "an input changed"
// union    as scratch, but both holds' reads share one membership on the memo,
//          as one hold bit on a link would: either hold's read wakes both
// late     as scratch, but nothing notifies; checked when the request answers
const DEPTH = Number(process.argv[2] ?? 6);
const STRAT = ["keep", "scratch", "union", "mark", "late"];
const EV = ["C", "extra", "ansA", "ansB"];

const text = (read) => ["A", "B", "C"].filter(k => read(k)).join("+");
const KINDS = {
  string: { fn: r => text(r) },
  boolean: { fn: r => r("A") || r("B") || r("C") },
  conditional: { fn: r => (r("A") ? text(r) : text(r) + "/x" + r("x")) },
  object: { fn: r => ({ t: text(r) }) },
  "object+equals": { fn: r => ({ t: text(r) }), eq: (a, b) => a.t === b.t },
  "prev-stable object": { fn: (r, prev) => { const t = text(r); return prev && prev.t === t ? prev : { t }; } },
  "owns a child": { fn: (r, prev, own) => own(text(r)) },
};
const keyOf = v => (typeof v === "object" ? v.t : String(v));

function play(kind, strat, seq, stuck) {
  const { fn, eq = Object.is } = KINDS[kind];
  const src = { A: true, B: true, C: false, x: 1 }, m = { wrong: 0, repeat: 0, asks: 0, runs: 0, disposedInUse: 0, blocked: 0, swap: 0, kept: 0, cleanups: 0 };
  let committed = kind.includes("object") ? { t: "" } : undefined;
  const hold = { A: null, B: null }, firstKey = { A: null };
  const compute = h => {
    m.runs++;
    const reads = new Map();
    const read = k => { const v = k === h ? false : src[k]; reads.set(k, v); return v; };
    const kids = [];
    const v = fn(read, committed, t => { const c = { t, dead: false }; kids.push(c); return c; });
    return { v, kids, reads };
  };
  const drop = a => { for (const k of a.kids) if (!k.dead) { k.dead = true; m.cleanups++; } };
  const ask = (h, a) => {
    const k = keyOf(a.v), old = hold[h];
    if (old && old.key === k) m.repeat++; // the same question is already out or answered
    if (old && old.a) drop(old.a);
    m.asks++; firstKey[h] ??= k;
    hold[h] = { key: k, seen: a.v, reads: a.reads, answered: false, a: strat === "keep" ? a : null };
    if (strat !== "keep") drop(a);
  };
  const recheck = h => {
    const o = hold[h]; if (!o || o === "landed") return;
    // Only a changed input the hold's own pass read is a reason to look.
    const watched = strat === "union" ? new Map([...["A", "B"].flatMap(k => hold[k] && hold[k] !== "landed" ? [...hold[k].reads] : []), ...o.reads]) : o.reads;
    const changed = [...watched].some(([k, v]) => k !== h && src[k] !== v);
    if (!changed && !(strat !== "keep" && o.checking)) return;
    if (strat === "mark") return ask(h, compute(h));
    const a = compute(h);
    if (eq(o.seen, a.v)) { o.reads = a.reads; if (strat !== "keep") drop(a); else drop(a); return; }
    ask(h, a);
  };
  const land = h => {
    const o = hold[h];
    if (strat === "late") { recheck(h); if (hold[h] !== o) return false; }
    let v = o.seen;
    if (strat !== "keep") { // the memo runs again in the landing frame
      const a = compute(h); v = a.v; o.reads = a.reads;
      if (!eq(o.seen, a.v)) { ask(h, a); return false; } // the request's input is new: ask again
      if (eq === Object.is && typeof v === "object" && v !== o.seen) m.swap++;
    }
    if (typeof o.seen === "object" && o.seen.dead) m.disposedInUse++;
    const oracle = compute(h); m.runs--; drop(oracle); m.cleanups -= oracle.kids.length;
    if (keyOf(oracle.v) !== o.key) m.wrong++;
    src[h] = false; committed = v; hold[h] = "landed";
    return true;
  };
  const other = h => (h === "A" ? "B" : "A");
  const count = () => { const l = ["A", "B"].filter(h => hold[h]?.a).length; m.kept = Math.max(m.kept, l); };
  ask("A", compute("A")); ask("B", compute("B")); count();
  let lands = 0;
  for (const e of [...seq, "ansA", "ansB", "ansA", "ansB", "ansA", "ansB"]) {
    if (e === "C") src.C = !src.C; else if (e === "extra") src.x++;
    else { const h = e[3], o = hold[h];
      if (o === "landed" || o.answered && 0) continue;
      if (stuck && h === "A" && o.key === firstKey.A && m.asks && !o.fresh && o.first !== false) { if (o.key === firstKey.A) continue; }
      o.answered = true; if (land(h)) { lands++; if (strat !== "late") recheck(other(h)); } count(); continue; }
    if (strat !== "late") { recheck("A"); recheck("B"); }
    count();
  }
  // Stuck run: A's first question never answers. If A's question has since changed, A must land.
  if (stuck && hold.A !== "landed") { const now = compute("A"); m.runs--; if (keyOf(now.v) !== firstKey.A) m.blocked = 1; }
  if (!stuck && (hold.A !== "landed" || hold.B !== "landed")) m.unlanded = 1;
  return m;
}
const seqs = [[]]; for (let i = 0; i < seqs.length; i++) if (seqs[i].length < DEPTH) for (const e of EV) seqs.push([...seqs[i], e]);
console.log(`${seqs.length} orders per cell. Columns count orders in which it happened at least once.`);
for (const kind in KINDS) {
  console.log("\n" + kind);
  for (const s of STRAT) {
    const t = { wrong: 0, repeat: 0, never: 0, dead: 0, blocked: 0, asks: 0, runs: 0, cleanups: 0, kept: 0 };
    for (const q of seqs) { const a = play(kind, s, q, false), b = play(kind, s, q, true);
      t.wrong += !!a.wrong; t.repeat += !!a.repeat; t.never += !!a.unlanded; t.dead += !!a.disposedInUse; t.blocked += b.blocked;
      t.asks += a.asks; t.runs += a.runs; t.cleanups += a.cleanups; t.kept = Math.max(t.kept, a.kept); }
    const n = seqs.length, pc = x => (100 * x / n).toFixed(0).padStart(3) + "%";
    console.log(`  ${s.padEnd(8)} wrong frame ${pc(t.wrong)}  repeats a question ${pc(t.repeat)}  never lands ${pc(t.never)}  stuck on an obsolete question ${pc(t.blocked)}  requests ${(t.asks / n).toFixed(1)}  runs ${(t.runs / n).toFixed(1)}  cleanups ${(t.cleanups / n).toFixed(1)}  kept ${t.kept}`);
  }
}
