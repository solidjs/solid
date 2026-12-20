import { createRequire } from "module"; const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "fs";
const N = +(process.env.N||1000), REPS = +(process.env.REPS || 15);
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
const rows = [];
for (const pattern of (process.env.PATS||"distinct,shared").split(",")) for (const K of (process.env.KS||"1,2,4,8,16").split(",").map(Number)) for (const mode of ["g", "u"]) {
  const r = { pattern, K, mode };
  // counts (dev build, unmangled)
  {
    const page = await browser.newPage();
    await page.setContent(`<div id=app></div>`);
    await page.addScriptTag({ content: readFileSync(`out/dev-${mode}-${pattern}-${K}.js`, "utf8") });
    await page.evaluate(n => bench.mount(n), N);
    Object.assign(r, await page.evaluate(() => bench.links()));
    r.html = await page.evaluate(() => bench.check());
    await page.close();
  }
  const page = await browser.newPage();
  await page.setContent(`<div id=app></div>`);
  await page.addScriptTag({ content: readFileSync(`out/prod-${mode}-${pattern}-${K}.js`, "utf8") });
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => { await page.evaluate(() => { gc(); gc(); }); return (await cdp.send("Runtime.getHeapUsage")).usedSize; };
  const t = async f => page.evaluate(f);
  const mount = [], one = [], all = [], sel = [];
  for (let i = 0; i < REPS + 3; i++) {
    const h0 = await heap();
    const m = await page.evaluate(n => { const t0 = performance.now(); bench.mount(n); return performance.now() - t0; }, N);
    const h1 = await heap();
    if (i >= 3) { mount.push(m); r.heap = (r.heap ?? []); r.heap.push(h1 - h0); }
    const o = await t(() => { let s = 0; for (let k = 1; k <= 5; k++) { const t0 = performance.now(); bench.one(k); s += performance.now() - t0; } return s / 5; });
    const a = await t(() => { let s = 0; for (let k = 1; k <= 5; k++) { const t0 = performance.now(); bench.all(k + 10); s += performance.now() - t0; } return s / 5; });
    const se = await t(() => { let s = 0; for (let k = 0; k < 10; k++) { const t0 = performance.now(); bench.select(k * 37); s += performance.now() - t0; } return s / 10; });
    if (i >= 3) { one.push(o); all.push(a); sel.push(se); }
    await page.evaluate(() => bench.unmount());
  }
  r.mount = med(mount); r.one = med(one); r.all = med(all); r.sel = med(sel); r.heapPerRow = med(r.heap) / N; delete r.heap;
  await page.close();
  rows.push(r);
  console.log(JSON.stringify(r));
}
await browser.close();
