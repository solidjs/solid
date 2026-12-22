// Every hold is ready but for its requests. Each hold's landing reverts its own
// flag and mounts branch consumers that ask with the end of a memo chain.
import { Graph, text } from "./graph.mjs";
export function build({ K = 3, depth = 1, consumers = 1, kind = "object", cutoff = -1, asyncAt = -1, onscreen = false, join = false, ask = "eager", prev = "always", width = 0, kids = 1 }) {
  const G = new Graph({ join, prev, ask }), flags = Array.from({ length: K }, (_, i) => G.source(false));
  const extra = Array.from({ length: width }, () => G.source(1));
  let d = null; const chain = [];
  for (let i = 0; i < depth; i++) {
    const p = d, wrap = (t, own) => (kind === "string" ? t : kind === "owner" ? own(t) : { t });
    d = G.memo((get, pv, own) => {
      const t = p ? text(get(p)) : flags.map((f, j) => (get(f) ? j : "")).join("");
      for (const x of extra) get(x); // stable inputs, to count links apart from nodes
      if (i === asyncAt) return "s:" + t; // the question of a shared async memo
      return i === cutoff ? String(t !== "") : wrap(t, own);
    }, { async: i === asyncAt, kids }); chain.push(d);
  }
  const mk = (i, c) => G.memo(get => `T${i}.${c}:` + text(get(d)), { async: true, consumer: i });
  G.roots.push(G.memo(get => text(get(d)))); if (onscreen) G.roots.push(mk("S", 0));
  G.hold(flags.map(f => [f, true]), [], "guesses"); for (let i = 0; i < 9 && G.holds.length; i++) { G.settle(); G.out().forEach(f => G.answer(f)); } G.settle();
  if (G.holds.length) throw Error("no start");
  Object.assign(G.stat, { runs: 0, asks: 0, repeats: 0, prevOnly: 0, peakExec: 0, peakLinks: 0, peakKids: 0, lands: [], joins: 0 });
  flags.forEach((f, i) => G.hold([[f, false]], Array.from({ length: consumers }, (_, c) => mk(i, c)), String(i)));
  G.settle(); return G;
}
// rounds: everything outstanding answers together. never(f): a request that never answers.
export function drive(G, never = () => false) {
  let rounds = 0; const at = {};
  for (; rounds < 200; ) { const o = G.out().filter(f => !never(f)); if (!o.length) break; rounds++;
    o.forEach(f => G.answer(f)); const b = G.stat.lands.length; G.settle(); G.stat.lands.slice(b).forEach(l => (at[l] = rounds)); }
  return { rounds, at, left: G.holds.map(h => h.name) };
}
