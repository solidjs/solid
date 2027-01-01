// node run.mjs <main bundle dir or index.js> [rounds=5] [filter]     needs ESBUILD=<esbuild binary>; Chromium through Playwright
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path"; import os from "node:os"; import fs from "node:fs";
const here = path.dirname(new URL(import.meta.url).pathname), out = fs.mkdtempSync(path.join(os.tmpdir(), "turns-bench-"));
const engines = { prototype: path.join(here, "../adapter/index.js"), main: path.resolve(process.argv[2]) };
for (const [k, p] of Object.entries(engines)) execFileSync(process.env.ESBUILD || "esbuild", [path.join(here, "entry.mjs"), "--bundle", "--format=iife", "--minify", "--alias:ENGINE=" + p, "--define:process.env.NODE_ENV=\"production\"", "--outfile=" + path.join(out, k + ".js"), "--log-level=error"]);
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const rounds = +(process.argv[3] || 5), filter = process.argv[4];
const res = {};
const page = async k => { const pg = await browser.newPage(); await pg.setContent("<!doctype html><title>bench</title>"); await pg.addScriptTag({ path: path.join(out, k + ".js") }); return pg; };
const names = (await (await page("main")).evaluate(() => BENCH.names)).filter(n => !filter || n.includes(filter));
for (const name of names) {
  res[name] = { prototype: [], main: [] };
  for (let r = 0; r < rounds; r++) for (const k of r % 2 ? ["main", "prototype"] : ["prototype", "main"]) {
    const pg = await page(k); // a fresh page for every measurement: no shared JIT or heap state
    res[name][k].push(await pg.evaluate(n => BENCH.run(n), name));
    if (k === "prototype" && r === 0 && name.includes("guess")) res[name].turns = await pg.evaluate(() => BENCH.owed());
    await pg.close();
  }
}
await browser.close();
const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
console.log("microseconds per update, median of " + rounds + " fresh pages, Chromium " + browser.version());
for (const [name, r] of Object.entries(res)) { const p = med(r.prototype), m = med(r.main); console.log(name.padEnd(62), "prototype", p.toFixed(2).padStart(9), " main", m.toFixed(2).padStart(9), " ratio", (p / m).toFixed(2), r.turns != null ? " (turns outstanding in the prototype: " + r.turns + ")" : ""); }
