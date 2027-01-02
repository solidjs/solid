import fs from "node:fs";
const G = {
 A: ["Same-tick membership: a write made before an action starts, inside a compute under a held change, or queued just before a landing belongs to that change", "missing implementation"],
 B: ["What counts as a proposal: held writes that net to, or equal, the shown value (D-8, #3494, #4485)", "missing implementation"],
 R: ["A refresh asked inside an action holds that action's writes", "missing implementation"],
 G: ["An untracked isPending or latest still subscribes its reader", "missing implementation"],
 D: ["A new reader of a node whose request is outstanding in another change shows the old value instead of waiting with it (D-9 join, born held)", "engine fault, existing mechanisms"],
 H: ["One evaluation more or fewer of a reader of isPending or latest", "engine fault, existing mechanisms"],
 C: ["isPending of a request the change itself sent reads false inside that change, so the change waits; main reads true and shows it beside the pending state", "prototype rule, needs a ruling"],
 E: ["Callbacks of render effects in content that is not on screen yet: main runs them when built, the prototype at publication (inline form: prototype runs one early)", "design difference plus one engine inconsistency"],
 F: ["Lane-model pins: when a value read ahead, or a verdict, is served inside or across open holds", "architectural difference, not resolved test by test"],
 O: ["Order of independent callbacks only", "not a failure"],
};
const rule = (f, i) => {
  if (f === "staged-signed-zero") return i === 20 || i === 21 ? "B" : "A";
  if (f === "posture-born-held-and-observation") return i === 0 ? "A" : i === 1 ? "F" : "E";
  if (f === "settle-folds-queued-writes") return i === 0 ? "A" : "O";
  if (f === "compute-write-joins-transition") return "A";
  if (f === "action-outside-write-ispending-4367" || f === "netted-verdict-reader-4485") return "B";
  if (f === "write-proposals-3494") return i === 7 ? "B" : i === 8 ? "H" : "D";
  if (f === "refresh-signal-write-5608") return "R";
  if (f === "untracked-verdict-rederive") return i === 2 ? "H" : "G";
  if (f === "display-ahead-untracked-read-4806") return "G";
  if (f === "switch-in-action-beside-pending-5796") return i % 4 === 1 ? "D" : "C";
  if (["superseded-source-blocks-3462", "reveal-carve-out", "held-conditional-memo", "held-restore"].includes(f)) return "D";
  if (f === "lane-render-effect-grouping-4284") return "H";
  if (f === "optimistic-read-lane-not-transaction-3698") return i === 4 ? "O" : "H";
  if (f === "held-frame-verdict-parity") return i < 3 ? "E" : "F";
  return "F";
};
const U = new Set(fs.readFileSync("/tmp/vt/und.txt", "utf8").split("\n").filter(l => /^\S/.test(l)).map(l => l.split(" ")[0]));
const d = JSON.parse(fs.readFileSync("all-default10.json")); const pos = {}; const rows = [], tot = {};
for (const x of d) { const i = (pos[x.f] = (pos[x.f] ?? -1) + 1); const f = x.f.replace(".test.ts", ""); if (!U.has(f) || ["pass", "unsupported", "skipped"].includes(x.k)) continue; const g = rule(f, i); tot[g] = (tot[g] || 0) + 1; rows.push([x.f, i, x.name.replace(/\t/g, " "), G[g][0], G[g][1], String(x.exp).replace(/\s+/g, " ").slice(0, 120), String(x.act).replace(/\s+/g, " ").slice(0, 120)].join("\t")); }
fs.writeFileSync("unknown-failures-round10.tsv", "file\ttest index\ttest\troot cause\tkind\texpected\tprototype\n" + rows.join("\n") + "\n");
for (const [g, n] of Object.entries(tot).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(3), G[g][1].padEnd(48), G[g][0].slice(0, 110));
console.log("total", rows.length);
