/**
 * #5281: in production every mount of one server component under one owner
 * got the same `data-fid`. `documentSiteId` reused a site per owner, and the
 * production `createComponent` makes no owner, so sibling mounts and `<For>`
 * rows all hit the first mount's site. A site is now keyed by the hydration
 * position it is minted at (owner, scope slot, child count), so a retry at
 * the same position still reuses its site.
 *
 * Runs the built production artifacts in a child process (the rest of this
 * suite aliases solid-js to source), so it needs a prior `pnpm build`.
 */
import { expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const webDir = resolve(import.meta.dirname, "../..");

test("production: sibling mounts, <For> rows and scoped holes get distinct sites; a retry keeps its site", () => {
  const script = `
    const web = await import(${JSON.stringify(webDir + "/dist/server.js")});
    const frames = await import(${JSON.stringify(webDir + "/frames/dist/server.js")});
    const { createMemo } = await import(${JSON.stringify(webDir + "/../solid/dist/server.js")});
    const { renderToStream, createComponent, ssr, escape, For, Loading, scope } = web;
    const Inline = frames.frameTransformDirectResult(p => ssr(["<p>", "</p>"], escape(p.n)), { id: "sc-fn", args: [] });
    const run = App => new Promise(r => { const out = []; renderToStream(() => createComponent(App, {}), { plugins: [frames.ServerComponentPlugin], onError() {} }).pipe({ write: c => out.push(c), end: () => r(out.join("")) }); });
    const fids = html => [...html.matchAll(/data-fid="([^"]+)"/g)].map(m => m[1]);
    const siblings = fids(await run(() => ssr(["<div>", "", "</div>"], escape(createComponent(Inline, { n: 1 })), escape(createComponent(Inline, { n: 2 })))));
    const rows = fids(await run(() => ssr(["<ul>", "</ul>"], escape(createComponent(For, { each: [1, 2, 3], children: n => createComponent(Inline, { n }) })))));
    const scoped = fids(await run(() => ssr(["<div>", "", "</div>"], scope(() => createComponent(Inline, { n: 1 })), scope(() => createComponent(Inline, { n: 2 })))));
    const retry = fids(await run(() => createComponent(Loading, { fallback: "...", get children() {
      const m = createMemo(async () => { await new Promise(r => setTimeout(r, 5)); return "x"; });
      return ssr(["<div>", "", "", "</div>"], scope(() => createComponent(Inline, { n: 1 })), scope(() => [createComponent(Inline, { n: 2 }), escape(m())]));
    } })));
    process.stdout.write(JSON.stringify({ siblings, rows, scoped, retry }));
  `;
  const out = JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: webDir,
      encoding: "utf8"
    })
  );
  expect(out).toEqual({
    siblings: ["sc-fn", "sc-fn~2"],
    rows: ["sc-fn", "sc-fn~2", "sc-fn~3"],
    scoped: ["sc-fn", "sc-fn~2"],
    retry: ["sc-fn", "sc-fn~2"]
  });
});
