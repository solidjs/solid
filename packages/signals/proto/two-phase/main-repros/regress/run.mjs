// Single-hold render-effect regressions, independent of the implementation.
// Each case is a main-API script (createSignal/createMemo/createRenderEffect/
// action/flush) printing its screens; golden/ holds the expected output,
// verified against D-3, S-4, F-1, D-9 (frozen 2026-12-19 from stage d7910587;
// main 80303fe5 fails 11 of 22).
//   node regress/run.mjs <engine.js> [--update]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), root = dirname(here);
const engine = resolve(process.argv[2]), update = process.argv.includes("--update");
mkdirSync(join(here, "golden"), { recursive: true });
let fail = 0;
for (const line of readFileSync(join(here, "cases.txt"), "utf8").trim().split("\n")) {
  const [script, ...args] = line.split(" ");
  const name = line.replace(/\.mjs/, "").replace(/ /g, "-") + ".txt";
  let out;
  try { out = execFileSync(process.execPath, [join(root, script), engine, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30000 }); }
  catch (e) { out = "CRASH " + (e.stderr || e.message).split("\n").find(l => /Error/.test(l)); }
  out = normalize(out);
  const g = join(here, "golden", name);
  if (update) { writeFileSync(g, out); continue; }
  const ok = out === readFileSync(g, "utf8");
  if (!ok) fail++;
  console.log((ok ? "ok   " : "FAIL ") + line);
}
// Asserted: screens, asks, run histories, final cleanups, bounded links.
// Not asserted (implementation detail, not re-pinned): when a cleanup runs
// mid-sequence, exact link and compute counts.
function normalize(out) {
  const lines = out.trimEnd().split("\n");
  return lines
    .map((l, i) =>
      (i < lines.length - 1 ? l.replace(/ gone \S+/, "") : l)
        .replace(/links (\d+)/, (_, n) => (+n <= 4 ? "links bounded" : "links " + n))
        .replace(/ runs \d+$/, "")
    )
    .join("\n") + "\n";
}
if (!update) console.log(fail ? `${fail} failed` : "all passed"), process.exit(fail ? 1 : 0);
