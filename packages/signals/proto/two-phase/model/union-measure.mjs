// Cost of union (re-evaluate every reaching hold's frame on a U wake) vs per-hold
// read sets (re-evaluate only frames whose reads include the change).
// k holds, hold i writes x_i (async memo m_i over x_i). One effect, k bindings
// b_i = x_i ? m_i : (i === 0 && tick ? "t" + t : "-"), grouped (one effect).
const PEND = Symbol();
// b_i = x_i ? (i === 0 ? m_0 + t : m_i) : "-": only hold 0's frame reads t (behind its own branch)
function evalB(i, w, ans, reads) { reads.add("x" + i); if (w["x" + i]) { if (i === 0) reads.add("t"); reads.add("m" + i); return ans.has("m" + i) ? "a" : PEND; } return "-"; }
function evalEff(k, w, ans) { const reads = new Set(); for (let i = 0; i < k; i++) if (evalB(i, w, ans, reads) === PEND) return { pend: true, reads }; return { pend: false, reads }; }
function sim(k, ticks, mode) {
  const C = { t: 0 }; for (let i = 0; i < k; i++) C["x" + i] = 0;
  const ans = new Set(); let holds = []; let evals = 0, peakLinks = 0, peakState = 0;
  const R = new Map(); let U = new Set(), bits = new Map();
  const W = h => ({ ...C, ["x" + h]: 1 });
  const evalFrame = h => { evals++; const r = evalEff(k, W(h), ans); R.set(h, r.reads); bits.set(h, r.pend); };
  const rebuild = () => { U = new Set(); for (const r of R.values()) r.forEach(x => U.add(x)); };
  const wake = ch => {
    if (mode === "union") { if (!U.has(ch)) return; for (const h of holds) evalFrame(h); }
    else for (const h of holds) if (R.get(h).has(ch)) evalFrame(h);
    rebuild(); measure();
  };
  const measure = () => {
    // union: U bits per link (2 bits on existing links) + one pending bit per (hold, effect)
    // identity: one dependency record per (hold, source read)
    const linksUnion = U.size, linksId = [...R.values()].reduce((a, r) => a + r.size, 0);
    peakLinks = Math.max(peakLinks, mode === "union" ? linksUnion : linksId);
    peakState = Math.max(peakState, holds.length);
  };
  for (let i = 0; i < k; i++) { holds.push(i); evalFrame(i); rebuild(); }
  // ticks: an ordinary signal only hold 0's frame reads
  for (let n = 0; n < ticks; n++) { C.t++; wake("t"); }
  // answers in order; each hold lands once ready, which changes x_i in every other frame
  for (let i = 0; i < k; i++) {
    ans.add("m" + i); wake("m" + i);
    for (const h of [...holds]) if (!bits.get(h)) { holds = holds.filter(x => x !== h); R.delete(h); bits.delete(h); C["x" + h] = 1; rebuild(); wake("x" + h); }
  }
  return { evals, peakLinks };
}
console.log("k  ticks | union evals  identity evals | peak dep records: union (links with U bit)  identity (per-hold records)");
for (const k of [1, 2, 4, 8, 16, 32]) for (const ticks of [0, 100]) {
  const u = sim(k, ticks, "union"), d = sim(k, ticks, "id");
  console.log(`${String(k).padStart(2)} ${String(ticks).padStart(5)} | ${String(u.evals).padStart(11)} ${String(d.evals).padStart(15)} | ${String(u.peakLinks).padStart(10)} ${String(d.peakLinks).padStart(12)}`);
}
