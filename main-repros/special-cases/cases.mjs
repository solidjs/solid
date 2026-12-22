import { build, drive } from "./scale.mjs";
import { Graph, text } from "./graph.mjs";
const RULES = [["never join", { join: false }], ["any committed execution (before)", { join: "broad" }], ["both waiting, ask at once", { join: "attempting" }], ["both waiting, ask last", { join: "attempting", ask: "lazy" }], ["both waiting, ask last if contended", { join: "attempting", ask: "contended" }]];
const P = 38;
console.log("#### 1. K ready holds, each lands through the branches landed before it: requests / round trips / joins / peak live");
for (const [n, r] of RULES) console.log(n.padEnd(P), [2, 4, 8, 16].map(K => { const G = build({ K, ...r }), d = drive(G); return `K=${K} ${G.stat.asks}/${d.rounds}/${G.stat.joins}/${G.stat.peakExec}${d.left.length ? " LEFT" : ""}`.padEnd(20); }).join(""));
console.log("\n#### 2. K=4, some request never answers");
const N = [["0's branch never answers", () => f => f.n.consumer === 0], ["0's branch answers once, then never", () => f => f.n.consumer === 0 && f.n.screen !== null], ["1's branch never answers", () => f => f.n.consumer === 1]];
for (const [c, mk] of N) for (const [n, r] of RULES) { const G = build({ K: 4, ...r }), d = drive(G, mk()); console.log(c.padEnd(37), n.padEnd(P), "landed", JSON.stringify(G.stat.lands).padEnd(18), "waiting", JSON.stringify(d.left)); }

// b and c are read by one async memo, `status`. `label` puts it on screen.
function pair({ onscreen, rule, cBranch = true, bBranch = true, only = false }) {
  const G = new Graph(rule), b = G.source(1), c = G.source(1), show = G.source(true);
  const sync = G.memo(get => get(b) + "," + get(c)), status = G.memo(get => "status " + text(get(sync)), { async: true });
  G.roots.push(G.memo(get => (get(show) ? text(get(status)) : "off")));
  const quiet = () => { for (let i = 0; i < 9; i++) { G.settle(); G.out().forEach(f => G.answer(f)); } G.settle(); };
  G.hold([], [], "boot"); quiet();
  if (!onscreen) { G.hold([[show, false]], [], "hide"); quiet(); }
  Object.assign(G.stat, { asks: 0, lands: [], joins: 0 });
  const own = t => G.memo(() => "own " + t, { async: true, own: t }), via = t => G.memo(get => t + " " + text(get(status)));
  G.hold([[b, 2]], onscreen ? (bBranch ? [own("B")] : []) : [via("B")], "B");
  if (!only) G.hold([[c, 2]], onscreen ? (cBranch ? [own("C")] : []) : [via("C"), own("C")], "C");
  G.settle(); return G;
}
const steps = (G, never) => { const log = []; let r = 0; for (; r < 20; r++) { const o = G.out().filter(f => !never(f)); if (!o.length) break; o.forEach(f => G.answer(f)); const b = G.stat.lands.length; G.settle(); log.push(...G.stat.lands.slice(b).map(l => l + "@" + (r + 1))); } return `${log.join(" ") || "nothing"}`.padEnd(16) + `requests ${G.stat.asks}` + (G.holds.length ? `  still waiting ${G.holds.map(h => h.name)}` : ""); };
const S = [
  ["3. both change only the displayed async memo", { onscreen: true, cBranch: false, bBranch: false }, () => false],
  ["4. as 3, C also has a request of its own that never answers", { onscreen: true, bBranch: false }, f => f.n.own === "C"],
  ["5. as 4, C's own request answers", { onscreen: true, bBranch: false }, () => false],
  ["6. memo has a committed answer but nothing on screen reads it; C's own request never answers", { onscreen: false }, f => f.n.own === "C"],
];
for (const [t, o, never] of S) { console.log("\n#### " + t + "  (landing@round trip)"); for (const [n, r] of RULES) console.log(n.padEnd(P), steps(pair({ ...o, rule: r }), never)); }
console.log("\n#### 7. one hold alone: displayed async memo plus a request of its own (is anything asked in series?)");
for (const [n, r] of RULES) { const G = pair({ onscreen: true, cBranch: true, bBranch: true, only: true, rule: r }); console.log(n.padEnd(P), steps(G, () => false)); }
