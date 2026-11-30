/**
 * @vitest-environment jsdom
 */
import { it } from "vitest";
import { runScenario } from "../run.js";
import { RULINGS } from "./index.js";
it("desc", async () => {
  const only = (process.env.ONLY || "").split(",").filter(Boolean);
  for (const r of RULINGS) {
    if (only.length && !only.includes(r.id)) continue;
    for (let k = 0; k < r.cases.length; k++) {
      const res: any = await runScenario(r.cases[k].scenario as any);
      process.stderr.write(
        `DESC ${r.id} case ${(r.cases[k] as any).label || k + 1}: ${res.description}\n   settles ${JSON.stringify(res.settles)}\n`
      );
    }
  }
});
