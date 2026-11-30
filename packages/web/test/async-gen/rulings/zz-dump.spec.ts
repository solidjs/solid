/**
 * @vitest-environment jsdom
 */
import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { runScenario } from "../run.js";
import { RULINGS } from "./index.js";

it("dump", async () => {
  const out: string[] = [];
  const only = (process.env.ONLY || "").split(",").filter(Boolean);
  for (const r of RULINGS) {
    if (only.length && !only.includes(r.id)) continue;
    for (let k = 0; k < r.cases.length; k++) {
      const c = r.cases[k];
      const res = await runScenario(c.scenario);
      let prev = "",
        bad = 0;
      const rows: string[] = [];
      for (const f of c.frames) {
        const i = f.after === "render" ? 0 : (f.after as number) + 1;
        const want = f.screen === "—" ? prev : f.screen;
        prev = want;
        const got = res.screens[i];
        if (got !== want) bad++;
        rows.push(
          `    after ${String(f.after).padEnd(6)} ${got === want ? "ok  " : "DIFF"} want ${want}${got === want ? "" : `\n                      got  ${got}`}${f.note ? `\n                      note ${f.note}` : ""}`
        );
      }
      for (const x of c.forbid ?? [])
        if (res.screens[x.after + 1] === x.screen) {
          bad++;
          rows.push(`    FORBIDDEN after ${x.after}: ${x.screen} (${x.why})`);
        }
      out.push(
        `${r.id} case ${c.label || k + 1} [${c.status ?? r.status}] ${bad ? "FAILS" : "passes"} findings=${JSON.stringify(res.findings.map(f => f.law))}\n  ${r.title}\n  steps: ${JSON.stringify(c.scenario.steps)}\n  all screens: ${res.screens.map((x, i) => `[${i - 1}] ${x}`).join("  ")}\n${rows.join("\n")}`
      );
    }
  }
  writeFileSync("/tmp/rulings-dump7.txt", out.join("\n\n") + "\n");
});
