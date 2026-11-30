/**
 * @vitest-environment jsdom
 */
import { test } from "vitest";
import fc from "fast-check";
import { appendFileSync, writeFileSync } from "node:fs";
import { runScenario } from "./run.js";
import { describeScenario, scenarioArb as plainArb } from "./scenario.js";
import { optScenarioArb } from "./scenario-opt.js";
// ARB=opt: optimistic scenarios; ARB=allplain: the plain scenarios with every latest()/isPending() read made a plain read.
const scenarioArb = () =>
  process.env.ARB === "opt"
    ? optScenarioArb()
    : process.env.ARB === "allplain"
      ? plainArb().map(sc =>
          JSON.parse(JSON.stringify(sc).replace(/"how":"(latest|pending)"/g, '"how":"plain"'))
        )
      : plainArb();
void appendFileSync;
void writeFileSync;
void describeScenario;
void runScenario;
// Resumable recorder: one JSON line per case, appended. SEED, OUT, [FROM=0], [N=50000], [ARB=opt].
// OUT.prog holds the case being run ("done" at the end), for an outside watchdog.
test.skipIf(!process.env.OUT)("record", { timeout: 0 }, async () => {
  const n = Number(process.env.N ?? 50000),
    out = process.env.OUT!;
  writeFileSync(out + ".prog", "start");
  const cases = fc.sample(scenarioArb(), { seed: Number(process.env.SEED), numRuns: n });
  let buf = "";
  const only = process.env.ONLY ? new Set(process.env.ONLY.split(",").map(Number)) : null;
  for (let i = Number(process.env.FROM ?? 0); i < n; i++) {
    if (only && !only.has(i)) continue;
    writeFileSync(out + ".prog", String(i));
    const r = await runScenario(cases[i]);
    // S-56: a guess before the first answer is refused in dev — not a break; the case is marked.
    const refused = r.findings.some((f: any) =>
      JSON.stringify(f).includes("OPTIMISTIC_WRITE_BEFORE_LOAD")
    );
    const kept = r.findings.filter(
      (f: any) => !JSON.stringify(f).includes("OPTIMISTIC_WRITE_BEFORE_LOAD")
    );
    buf +=
      JSON.stringify({
        i,
        screens: r.screens,
        final: r.final,
        laws: [...new Set(kept.map((f: any) => `${f.oracle}/${f.law}`))].sort(),
        ...(refused ? { refused: 1 } : {})
      }) + "\n";
    if (i % 50 === 49) {
      appendFileSync(out, buf);
      buf = "";
    }
  }
  appendFileSync(out, buf);
  writeFileSync(out + ".prog", "done");
});
