// Every hold is ready but for its requests. Each hold's landing reverts its own
// flag and mounts branch consumers that ask with the end of a memo chain.
import { Graph, text } from "./graph.mjs";
export function build({ K = 3, depth = 1, consumers = 1, kind = "object", cutoff = -1, asyncAt = -1, onscreen = false, join = false, prev = "always", width = 0, kids = 1 }) {
  const G = new Graph({ join, prev }), flags = Array.from({ length: K }, (_, i) => G.source(false));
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
if (process.argv[1].endsWith("scale.mjs")) {
  const row = (name, o) => { const G = build(o), r = drive(G), s = G.stat; console.log(`${name.padEnd(34)} live ${String(s.peakExec).padStart(5)}  links ${String(s.peakLinks).padStart(6)}  children ${String(s.peakKids).padStart(4)}  requests ${String(s.asks).padStart(5)}  runs ${String(s.runs).padStart(6)}  round trips ${String(r.rounds).padStart(3)}  frames ${s.lands.length}  joins ${s.joins}${r.left.length ? "  LEFT " + r.left : ""}`); };
  for (const join of [false, true]) { console.log(join ? "\n#### holds join once both need an answer from one async node on screen (D-9)" : "#### holds never join");
    const o = x => ({ join, ...x });
    console.log("-- holds (depth 1, 1 consumer)"); for (const K of [1, 2, 3, 4, 8, 16]) row(`K=${K}`, o({ K }));
    console.log("-- depth (K=4)"); for (const depth of [1, 2, 4, 8, 16]) row(`depth=${depth}`, o({ K: 4, depth }));
    console.log("-- consumers per branch (K=4, depth 4)"); for (const consumers of [1, 2, 4, 8]) row(`consumers=${consumers}`, o({ K: 4, depth: 4, consumers }));
    console.log("-- extra stable inputs per memo (K=4, depth 4)"); for (const width of [0, 4, 16]) row(`inputs=+${width}`, o({ K: 4, depth: 4, width }));
    console.log("-- what the chain returns (K=4, depth 8)"); for (const kind of ["string", "object", "owner"]) row(kind, o({ K: 4, depth: 8, kind }));
    row("owner, 10 children each", o({ K: 4, depth: 8, kind: "owner", kids: 10 }));
    for (const cutoff of [0, 3]) row(`boolean at level ${cutoff + 1} of 8`, o({ K: 4, depth: 8, cutoff }));
    console.log("-- shared async (K=4, depth 4)"); row("async memo at level 2, on screen", o({ K: 4, depth: 4, asyncAt: 1 })); row("async consumer already on screen", o({ K: 4, depth: 4, onscreen: true }));
  }
  console.log("\n#### progress: one hold's requests answer except as noted (K=4, depth 1). Which holds land?");
  const C = [["everything answers", () => false], ["0's branch never answers", f => f.n.consumer === 0], ["0's branch answers once, then never", (() => { const seen = new Set(); return f => f.n.consumer === 0 && f.n.screen !== null; })()], ["1's branch never answers", f => f.n.consumer === 1]];
  for (const join of [false, true]) for (const [n, f] of C) { const G = build({ K: 4, join }); const r = drive(G, f); console.log(`${(join ? "join  " : "apart ") + n}`.padEnd(46), "landed", JSON.stringify(G.stat.lands), "waiting", JSON.stringify(r.left)); }
}
