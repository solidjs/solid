// Random graphs, 3 or 4 holds, plain writes as holds of their own, any answer
// order. After every landing each async node on screen is compared with a full
// recomputation of the landed frame.
import { Graph, text } from "./graph.mjs";
const N = Number(process.argv[2] ?? 3000), prevMode = process.argv[3] ?? "always", strings = process.argv[4] === "prevnodes", join = { x: false, false: false }[process.argv[5]] ?? process.argv[5] ?? false, ask = process.argv[6] ?? "eager", lanes = process.argv[7] === "lanes";
const CAP = Number(process.env.CAP ?? 80);
let r; const rnd = n => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0), Math.floor((r / 2 ** 32) * n));
let wrong = 0, stuck = 0, frames = 0, first; const T = { runs: 0, asks: 0, repeats: 0, prevOnly: 0, joins: 0, disposedInUse: 0 };
for (let g = 0; g < N; g++) {
  r = g * 7919 + 17; rnd(2);
  const G = new Graph({ prev: prevMode, join, ask }), K = 3 + rnd(2);
  const flags = Array.from({ length: K }, () => G.source(!lanes)), x = [G.source(0), G.source(0)], nodes = [...flags, ...x], memos = [];
  for (let i = 0; i < 5; i++) {
    const from = nodes.slice(), salt = rnd(97), steps = 1 + rnd(3), kind = strings ? 0 : rnd(4), usesPrev = strings && rnd(2) === 0, isAsync = rnd(5) === 0;
    const body = (get, prev, own) => { let v = salt; for (let k = 0; k < steps; k++) { const s = text(get(from[(v * 5 + k * salt) % from.length])); for (const c of s) v = (v * 31 + c.charCodeAt(0)) % 9973; }
      if (usesPrev) v = (v + String(prev ?? "z").charCodeAt(0) * 7) % 9973;
      const t = String(v % 7); return kind < 2 || isAsync ? t : kind === 2 ? { t } : own(t); };
    const m = G.memo(body, { async: isAsync, usesPrev, declaresPrev: usesPrev }); memos.push(m); nodes.push(m);
  }
  const cons = i => { const d = nodes[nodes.length - 1 - rnd(3)]; return G.memo(get => `T${i}:` + text(get(d)), { async: true }); };
  // Start on a settled screen.
  const label = G.memo(get => text(get(memos[4]))); G.roots.push(label);
  const boot = G.hold([], [], "boot"); for (let i = 0; i < 40 && G.holds.length; i++) { G.settle(); for (const f of G.out()) G.answer(f); }
  // Full recomputation, sharing nothing: text of n in the landed frame.
  let before = null;
  const pure = () => { const memo = new Map(); const val = n => { if (n.source) return G.src.get(n); if (memo.has(n)) return memo.get(n);
      const b = before.get(n); let v;
      if (b && [...b.reads].every(([d, t]) => text(val(d)) === t)) v = b.v; // unchanged inputs: an ordinary memo does not run
      else v = text(n.fn(val, b ? b.v : undefined, t => ({ t }))), n.async && (v = "<" + v + ">");
      memo.set(n, v); return v; }; return val; };
  const snap = () => { const m = new Map(), visit = n => { if (n.source || m.has(n) || !n.screen) return; m.set(n, { v: text(n.screen.v), reads: [...n.screen.reads].map(([d, v]) => [d, text(v)]) }); for (const d of n.screen.reads.keys()) visit(d); }; [...memos, ...G.roots].forEach(visit); return m; };
  before = snap();
  G.onLand = () => { frames++; const val = pure(); for (const n of G.roots) if (text(n.screen.v) !== val(n)) { wrong++; first ??= `graph ${g} node ${n.id}: ${text(n.screen.v)} should be ${val(n)}`; break; } before = snap(); };
  flags.forEach((f, i) => { const h = G.hold([[f, false], ...(lanes ? [[x[i % 2], i]] : [])], [cons(i)], "ABCD"[i]); if (lanes) G.hold([[f, true]], [], "abcd"[i], h); });
  G.settle();
  for (let s = 0; s < CAP && G.holds.length; s++) {
    if (s < 12 && rnd(4) === 0) G.hold([[x[rnd(2)], rnd(3)]], [], "x"); else { const o = G.out(); if (o.length) G.answer(o[rnd(o.length)]); }
    G.settle();
  }
  if (G.holds.length) stuck++;
  for (const k in T) T[k] += G.stat[k];
}
console.log(`prev=${prevMode} ${strings ? "strings, half use prev" : "strings, objects, owned children; none use prev"}; join ${join}, ask ${ask}${lanes ? ", each hold shows a guess ahead" : ""}: ${frames} landings, ${wrong} wrong, ${stuck} unfinished; runs ${T.runs}, requests ${T.asks}, same question again ${T.repeats}, reruns only because prev moved ${T.prevOnly}, joins ${T.joins}, disposed in use ${T.disposedInUse}`);
if (first) console.log("  " + first);
