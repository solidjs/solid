// Cost of union vs per-hold identity. The union strategy keeps NO per-hold read
// sets: U is rebuilt only by re-evaluating every open frame (on a U wake, and when a
// hold leaves). Identity keeps R(h) per hold and re-evaluates only frames whose
// reads include the change. k holds, hold i writes x_i (async memo m_i over x_i);
// one grouped effect, bindings b_i = x_i ? (i === 0 ? m_0 + t : m_i) : "-".
// Order "fwd" answers m_0..m_{k-1}; "rev" answers m_{k-1}..m_0.
const PEND = Symbol();
function evalB(i, w, ans, reads) { reads.add("x" + i); if (w["x" + i]) { if (i === 0) reads.add("t"); reads.add("m" + i); return ans.has("m" + i) ? "a" : PEND; } return "-"; }
function evalEff(k, w, ans) { const reads = new Set(); for (let i = 0; i < k; i++) if (evalB(i, w, ans, reads) === PEND) return { pend: true, reads }; return { pend: false, reads }; }
function sim(k, ticks, mode, order) {
  const C = { t: 0 }; for (let i = 0; i < k; i++) C["x" + i] = 0;
  const ans = new Set(); let holds = []; let evals = 0, peak = 0;
  const R = new Map(); let U = new Set(); const bits = new Map();
  const W = h => ({ ...C, ["x" + h]: 1 });
  const evalFrame = h => { evals++; const r = evalEff(k, W(h), ans); bits.set(h, r.pend); return r.reads; };
  const unionAll = () => { U = new Set(); for (const h of holds) evalFrame(h).forEach(x => U.add(x)); };
  const rebuildId = () => { U = new Set(); for (const r of R.values()) r.forEach(x => U.add(x)); };
  const note = () => (peak = Math.max(peak, mode === "union" ? U.size : [...R.values()].reduce((a, r) => a + r.size, 0)));
  const wake = ch => {
    if (mode === "union") { if (U.has(ch)) unionAll(); }
    else { for (const h of holds) if (R.get(h).has(ch)) R.set(h, evalFrame(h)); rebuildId(); }
    note();
  };
  for (let i = 0; i < k; i++) { holds.push(i); if (mode === "union") evalFrame(i).forEach(x => U.add(x)); else R.set(i, evalFrame(i)), rebuildId(); note(); }
  for (let n = 0; n < ticks; n++) { C.t++; wake("t"); }
  const seq = [...Array(k).keys()]; if (order === "rev") seq.reverse();
  for (const i of seq) {
    ans.add("m" + i); wake("m" + i);
    for (let again = true; again; ) {
      again = false;
      for (const h of holds) if (!bits.get(h)) {
        holds = holds.filter(x => x !== h); bits.delete(h); C["x" + h] = 1;
        if (mode === "union") unionAll(); // leaving: no private sets, so rebuild by evaluating every remaining frame
        else { R.delete(h); rebuildId(); }
        wake("x" + h); again = true; break;
      }
    }
  }
  if (holds.length) throw new Error("not all landed");
  return { evals, peak };
}
console.log("k  ticks | fwd: union  identity | rev: union  identity | peak records union / identity");
for (const k of [1, 2, 4, 8, 16, 32]) for (const ticks of [0, 100]) {
  const r = (m, o) => sim(k, ticks, m, o);
  const uf = r("union", "fwd"), df = r("id", "fwd"), ur = r("union", "rev"), dr = r("id", "rev");
  console.log(`${String(k).padStart(2)} ${String(ticks).padStart(5)} | ${String(uf.evals).padStart(10)} ${String(df.evals).padStart(9)} | ${String(ur.evals).padStart(10)} ${String(dr.evals).padStart(9)} | ${uf.peak} / ${df.peak}`);
}
