import fs from "node:fs";
const A1 = "Not in the prototype: lazy memos, pull on an unowned read, release of unobserved memos, unobserved callbacks";
const A2 = "Not in the prototype: a separate user-effect phase, effect error arms, errors thrown from actions and cleanups";
const A3 = "Adapter gap: NotReadyError class, dev diagnostics, snapshots of internals";
const B = "S-51: requests of a pass that asks and reads ahead (count, order, or a question of no world), and frames that follow from them";
const C = "Engine: two independent changes that meet at one render effect are merged; main keeps them parallel";
const T = "Engine: a verdict-only reader is not part of the observed change's frame (fixed by the observer-turn switch)";
const D = "Held-frame and verdict pins: cause not determined (engine fault or design difference)";
const map = [
 [/^(graph|propagation-isolation|recompute-missed-wake|untrack|autodispose-contract|autodispose-pending-release|lazy-memo-rebuilt-reader-4142|latest-unobserved-memo|released-memo-retry-runs-4474|deferred-release-cleanup-throw|createSignal|heap-mark-incremental|transition-orphan-recompute)\./, A1],
 [/^(effect-equal-compute-4184|lane-mount-effects-4557|held-effect-restage-run-3802|action-thenable-assimilation|flush-in-action|cleanup-action-landing-5233|for-row-cleanup-action|hold-recovers-landing-reruns-4469|zombie-closing-lane-dirty-5160|action-completion-race)\./, A2],
 [/^(onCleanup|strict-read-unowned-settled-5307|owner-height-4848|probe-pulled-pass-4429|two-sources-answered-reasked-4495)\./, A3],
 [/^(async-reads-ahead-matrix|async-reads-ahead-second-write|held-request-inputs|latest-between-plain-reads-4777|latest-memo-pending-freeze)\./, B],
 [/^(overlapping-flights|contested-effect|shared-effect-no-entangle|transitionMerge|tick-scoped-pass-transaction|lane-link-merge-one-reveal-unit)\./, C],
];
const verified = new Set(["async-reads-ahead-matrix.test.ts", "overlapping-flights.test.ts", "onCleanup.test.ts", "graph.test.ts", "probe-pulled-pass-4429.test.ts", "two-sources-answered-reasked-4495.test.ts", "strict-read-unowned-settled-5307.test.ts", "owner-height-4848.test.ts"]);
const d = JSON.parse(fs.readFileSync("all-default.json")), t = JSON.parse(fs.readFileSync("all-turn.json"));
const tByF = {}; for (const x of t) (tByF[x.f] ||= []).push(x); const pos = {}; // results with the switch, matched by position in the file (test names repeat)
const real = x => ["assertion", "error", "timeout"].includes(x.k) || (x.k === "order only" && !/ahead-second|optimistic-read-lane|settle-folds/.test(x.f));
const rows = [], tot = {}, files = {};
for (const x of d) { const i = (pos[x.f] = (pos[x.f] ?? -1) + 1); const y = (tByF[x.f] || [])[i]; const withTurn = y && y.name === x.name ? y.k : undefined; if (!real(x)) continue;  let c = (map.find(m => m[0].test(x.f)) || [0, D])[1]; if (withTurn === "pass") c = T;
  tot[c] = (tot[c] || 0) + 1; (files[c] ||= new Set()).add(x.f); rows.push([x.f, x.name.replace(/\t/g, " "), c, verified.has(x.f) || c === T ? "experiment" : "reading one failure per file"].join("\t")); }
fs.writeFileSync("failure-causes-round9.tsv", "file\ttest\tcause\tevidence\n" + rows.join("\n") + "\n");
let n = 0; for (const [c, v] of Object.entries(tot).sort((a, b) => b[1] - a[1])) { n += v; console.log(String(v).padStart(4), String(files[c].size).padStart(3) + " files", c); }
console.log("total", n, "| order only (independent callbacks):", d.filter(x => x.k === "order only" && /ahead-second|optimistic-read-lane|settle-folds/.test(x.f)).length, "| pass", d.filter(x => x.k === "pass").length, "| unsupported", d.filter(x => x.k === "unsupported").length);
console.log("undetermined files:", [...files[D]].map(f => f.replace(".test.ts", "")).join(", "));
