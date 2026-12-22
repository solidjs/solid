// A's request is out and slow. Its execution reads only its own flag. The memo
// on screen reads x, which commits n times meanwhile.
import { Graph, text } from "./graph.mjs";
for (const kind of ["string", "object"]) for (const prev of ["oracle", "always"]) { const out = [];
  for (const n of [1, 10, 100]) { const G = new Graph({ prev }), fa = G.source(true), x = G.source(0);
    const m = G.memo(get => { const t = get(fa) ? "saving " + get(x) : "done"; return kind === "string" ? t : { t }; });
    G.roots.push(G.memo(get => text(get(m)))); G.hold([[x, 1]], [], "boot"); G.settle();
    G.hold([[fa, false]], [G.memo(get => "T:" + text(get(m)), { async: true })], "A"); G.settle();
    G.stat.asks = G.stat.runs = 0; for (let i = 0; i < n; i++) { G.hold([[x, i + 2]], [], "x"); G.settle(); }
    out.push(`${n} commits: ${G.stat.asks} more requests, all for the same question`); }
  console.log(`${kind.padEnd(7)} prev=${prev.padEnd(7)} ${out.join(" | ")}`); }
