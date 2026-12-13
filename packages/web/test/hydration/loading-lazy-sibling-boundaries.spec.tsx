/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * Two <Loading> boundaries in one insert, each waiting on its own lazy()
 * module. When one module lands, that boundary's resume re-runs the shared
 * insert with the other boundary still empty; the other boundary's server
 * nodes must stay in the document until its own resume claims them.
 */
import { expect, test } from "vitest";
import { flush, lazy, Loading } from "solid-js";
import { hydrate } from "@solidjs/web";
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
for (const first of ["B", "C"])
  test(`two lazy sibling boundaries, ${first} lands first`, async () => {
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = "<span _hk=0>A</span><span _hk=10000>B</span><span _hk=20000>C</span>";
    const server = [...container.childNodes];
    const land: Record<string, () => void> = {};
    const hy: any = {
      events: [],
      completed: new WeakSet(),
      r: { "1_assets": { "1000": "/assets/b.js" }, "2_assets": { "2000": "/assets/c.js" } },
      fe() {},
      modules: {},
      loading: {}
    };
    const B = () => <span>B</span>;
    const C = () => <span>C</span>;
    hy.loading["1000"] = new Promise<void>(r => (land.B = r)).then(
      () => void (hy.modules["1000"] = { default: B })
    );
    hy.loading["2000"] = new Promise<void>(r => (land.C = r)).then(
      () => void (hy.modules["2000"] = { default: C })
    );
    (globalThis as any)._$HY = hy;
    const LazyB = lazy(() => Promise.resolve({ default: B }), undefined, "src/B.tsx");
    const LazyC = lazy(() => Promise.resolve({ default: C }), undefined, "src/C.tsx");
    const removed: string[] = [];
    const observer = new MutationObserver(rs =>
      rs.forEach(r => r.removedNodes.forEach(n => removed.push(n.textContent!)))
    );
    observer.observe(container, { childList: true });
    const dispose = hydrate(
      () => (
        <>
          <span>A</span>
          <Loading fallback="b">
            <LazyB />
          </Loading>
          <Loading fallback="c">
            <LazyC />
          </Loading>
        </>
      ),
      container
    );
    flush();
    await sleep(10);
    land[first]();
    await sleep(10);
    flush();
    const mid = container.textContent;
    land[first === "B" ? "C" : "B"]();
    await sleep(10);
    flush();
    await sleep(10);
    expect(mid).toBe("ABC");
    expect(removed).toEqual([]);
    expect(container.textContent).toBe("ABC");
    expect([...container.childNodes]).toEqual(server);
    dispose();
    container.remove();
    delete (globalThis as any)._$HY;
  });

// Known gap: text-only server output has no `_hk` element in the registry,
// so a sibling's resume still removes it (B first drops the text C). C first
// keeps B's element: B is still waiting on its module.
const textOnly = (first: string) => (first === "B" ? test.fails : test);
for (const first of ["B", "C"])
  textOnly(first)(`text-only sibling boundary, ${first} lands first`, async () => {
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = "<span _hk=0>A</span><span _hk=10000>B</span>C";
    const server = [...container.childNodes];
    const land: Record<string, () => void> = {};
    const hy: any = {
      events: [],
      completed: new WeakSet(),
      r: { "1_assets": { "1000": "/assets/b.js" }, "2_assets": { "2000": "/assets/c.js" } },
      fe() {},
      modules: {},
      loading: {}
    };
    const B = () => <span>B</span>;
    const C = () => "C";
    hy.loading["1000"] = new Promise<void>(r => (land.B = r)).then(
      () => void (hy.modules["1000"] = { default: B })
    );
    hy.loading["2000"] = new Promise<void>(r => (land.C = r)).then(
      () => void (hy.modules["2000"] = { default: C })
    );
    (globalThis as any)._$HY = hy;
    const LazyB = lazy(() => Promise.resolve({ default: B }), undefined, "src/B.tsx");
    const LazyC = lazy(() => Promise.resolve({ default: C }), undefined, "src/C.tsx");
    const removed: string[] = [];
    const observer = new MutationObserver(rs =>
      rs.forEach(r => r.removedNodes.forEach(n => removed.push(n.textContent!)))
    );
    observer.observe(container, { childList: true });
    const dispose = hydrate(
      () => (
        <>
          <span>A</span>
          <Loading fallback="b">
            <LazyB />
          </Loading>
          <Loading fallback="c">
            <LazyC />
          </Loading>
        </>
      ),
      container
    );
    flush();
    await sleep(10);
    land[first]();
    await sleep(10);
    flush();
    const mid = container.textContent;
    land[first === "B" ? "C" : "B"]();
    await sleep(10);
    flush();
    await sleep(10);
    try {
      expect(mid).toBe("ABC");
      expect(removed).toEqual([]);
      expect(container.textContent).toBe("ABC");
      expect([...container.childNodes]).toEqual(server);
    } finally {
      observer.disconnect();
      dispose();
      container.remove();
      delete (globalThis as any)._$HY;
    }
  });
