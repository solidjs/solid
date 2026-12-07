/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * Generic hydration pins — the root module preload as a HOLD
 * (`documentation/server-components/frames-consistency-contract.md`
 * §"Generic hydration", GH5 / GH6). `hydrate()` with a root module map
 * (`<renderId>_assets`) defers its render behind `loadModuleAssets`
 * (web/src/client.ts `hydrate`, the `rootMapping` branch). That wait is a
 * hold on the page's hydration — the root has claimed nothing yet — so
 * `hydrate()` takes `sharedConfig.holdHydration()` for it, one pending
 * registration `checkHydrationComplete` counts until the deferred render
 * (or the preload failure) releases it (GH5). GH6 is still open.
 * Plain Solid 2, hand-built `_$HY` fixtures
 * (as hydration/loading-lazy-resume-3749.spec.tsx builds its preload).
 */
import { afterEach, describe, expect, test } from "vitest";
import { createSignal, flush } from "solid-js";
import { hydrate } from "@solidjs/web";
import {
  bootHy,
  hydrationInProgress,
  installBootstrapCapture,
  macrotask,
  onHydrationEnd,
  spyConsole
} from "./support.js";

function pendingPreload(hy: any, key: string) {
  let land!: () => void;
  hy.loading[key] = new Promise<void>(r => (land = r)).then(() => {
    hy.modules[key] = {};
  });
  return land;
}

const disposers: (() => void)[] = [];
afterEach(async () => {
  for (const d of disposers.splice(0)) d();
  await macrotask();
  await macrotask();
  delete (globalThis as any)._$HY;
  document.body.innerHTML = "";
});

describe("GH5 — hydration-done counts a root's module preload (C3)", () => {
  function twoRoots() {
    const hy = bootHy({ r: { a_assets: { a0: "/assets/A.js" } }, modules: {}, loading: {} });
    const land = pendingPreload(hy, "a0");
    const A = document.createElement("div");
    const B = document.createElement("div");
    document.body.append(A, B);
    A.innerHTML = `<div _hk=a0><button>a</button></div>`;
    B.innerHTML = `<div _hk=b0><button>b</button></div>`;
    const serverA = A.firstElementChild!;
    let aClicks = 0;
    let bClicks = 0;
    const startA = () =>
      disposers.push(
        hydrate(
          () => (
            <div>
              <button onClick={() => aClicks++}>a</button>
            </div>
          ),
          A,
          { renderId: "a" }
        )
      );
    const startB = () =>
      disposers.push(
        hydrate(
          () => (
            <div>
              <button onClick={() => bClicks++}>b</button>
            </div>
          ),
          B,
          { renderId: "b" }
        )
      );
    return { hy, land, A, B, serverA, startA, startB, clicks: () => ({ a: aClicks, b: bClicks }) };
  }

  // B finishes before A starts, in the same tick: B's drain has queued its
  // cleanup (mark done, clear the registry). A's start reopens the phase and
  // must cancel that cleanup, or it clears A's registry and A claims nothing.
  test("root B first, then A deferred in the same tick: done still waits for A", async () => {
    const t = twoRoots();
    const spies = spyConsole();
    const ends: string[] = [];
    t.startB();
    t.startA();
    onHydrationEnd(() => ends.push("end"));
    expect(hydrationInProgress()).toBe(true);
    flush();
    await macrotask();
    try {
      // A is still waiting; its server markup is unclaimed.
      expect(t.hy.completed.has(t.serverA)).toBe(false);
      expect(hydrationInProgress()).toBe(true);
      expect(ends).toEqual([]);

      t.land();
      await macrotask();
      await macrotask();
      flush();
      // A claimed its server markup (still in place), and the click reaches its handler.
      expect(t.A.firstElementChild).toBe(t.serverA);
      t.A.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(t.clicks().a).toBe(1);
      expect(ends).toEqual(["end"]);
    } finally {
      spies.restore();
    }
  });

  // A root started from an `onHydrationEnd` callback reopens the phase while
  // the drain that ran the callback is still on the stack. That drain must
  // not queue its cleanup afterwards: it would clear the new root's registry
  // while the root waits on its module.
  test("a root started from onHydrationEnd keeps its registry while it waits", async () => {
    const hy = bootHy({
      r: { a_assets: { a0: "/assets/A.js" }, b_assets: { b0: "/assets/B.js" } },
      modules: {},
      loading: {}
    });
    const landA = pendingPreload(hy, "a0");
    const landB = pendingPreload(hy, "b0");
    const A = document.createElement("div");
    const B = document.createElement("div");
    document.body.append(A, B);
    A.innerHTML = `<div _hk=a0><button>a</button></div>`;
    B.innerHTML = `<div _hk=b0><button>b</button></div>`;
    const serverA = A.firstElementChild!;
    let aClicks = 0;
    const spies = spyConsole();
    const startA = () =>
      disposers.push(
        hydrate(
          () => (
            <div>
              <button onClick={() => aClicks++}>a</button>
            </div>
          ),
          A,
          { renderId: "a" }
        )
      );
    disposers.push(
      hydrate(
        () => (
          <div>
            <button>b</button>
          </div>
        ),
        B,
        { renderId: "b" }
      )
    );
    onHydrationEnd(startA);
    landB();
    await macrotask();
    await macrotask();
    try {
      expect(hydrationInProgress()).toBe(true);
      expect(hy.done).not.toBe(true);
      landA();
      await macrotask();
      await macrotask();
      flush();
      expect(A.firstElementChild).toBe(serverA);
      A.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(aClicks).toBe(1);
    } finally {
      spies.restore();
    }
  });

  // A synchronous root started from a callback drains again inside the
  // callback, then a deferred root starts in the same tick. Only one cleanup
  // may be pending, so the deferred root's start cancels it.
  test("a synchronous root started from onHydrationEnd leaves no stale cleanup", async () => {
    const hy = bootHy({
      r: { a_assets: { a0: "/assets/A.js" }, b_assets: { b0: "/assets/B.js" } },
      modules: {},
      loading: {}
    });
    const landA = pendingPreload(hy, "a0");
    const landB = pendingPreload(hy, "b0");
    const A = document.createElement("div");
    const B = document.createElement("div");
    const C = document.createElement("div");
    document.body.append(A, B, C);
    A.innerHTML = `<div _hk=a0><button>a</button></div>`;
    B.innerHTML = `<div _hk=b0><button>b</button></div>`;
    C.innerHTML = `<span _hk=c0>c</span>`;
    const serverA = A.firstElementChild!;
    let aClicks = 0;
    const spies = spyConsole();
    disposers.push(
      hydrate(
        () => (
          <div>
            <button>b</button>
          </div>
        ),
        B,
        { renderId: "b" }
      )
    );
    onHydrationEnd(() => disposers.push(hydrate(() => <span>c</span>, C, { renderId: "c" })));
    landB();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    disposers.push(
      hydrate(
        () => (
          <div>
            <button onClick={() => aClicks++}>a</button>
          </div>
        ),
        A,
        { renderId: "a" }
      )
    );
    await macrotask();
    try {
      expect(hy.done).not.toBe(true);
      landA();
      await macrotask();
      await macrotask();
      flush();
      expect(A.firstElementChild).toBe(serverA);
      A.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(aClicks).toBe(1);
    } finally {
      spies.restore();
    }
  });

  // A's preload wait holds hydration open (`sharedConfig.holdHydration`,
  // released after A's deferred render), so B's synchronous pass ending does
  // not drain done while A has claimed nothing.
  test("root A deferred behind its preload, root B hydrates synchronously: done waits for A", async () => {
    const t = twoRoots();
    const spies = spyConsole();
    const ends: string[] = [];
    t.startA();
    onHydrationEnd(() => ends.push("end"));
    expect(hydrationInProgress()).toBe(true);
    t.startB();
    flush();
    await macrotask();
    try {
      // A is still waiting; its server markup is unclaimed.
      expect(t.hy.completed.has(t.serverA)).toBe(false);
      expect(hydrationInProgress()).toBe(true);
      expect(ends).toEqual([]);
      expect(t.hy.done).not.toBe(true);
    } finally {
      t.land();
      await macrotask();
      await macrotask();
      spies.restore();
    }
  });

  // With done waiting for A, the bootstrap keeps capturing during A's
  // preload wait, so a click on A's server markup is queued and replayed
  // once A hydrates.
  test("a click on the deferred root during its wait is replayed once it hydrates", async () => {
    const t = twoRoots();
    const spies = spyConsole();
    const uncapture = installBootstrapCapture(document.body);
    // one pre-hydration click on B, so the replay has a queue to drain
    t.B.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    t.startA();
    t.startB();
    flush();
    await macrotask();
    // the user clicks A while A still waits on its module
    t.A.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    t.land();
    await macrotask();
    await macrotask();
    flush();
    await macrotask();
    try {
      expect(t.clicks()).toEqual({ a: 1, b: 1 });
    } finally {
      uncapture();
      spies.restore();
    }
  });

  // Two roots both wait on their module preloads. Each wait holds
  // hydration open, so the one that lands first cannot end it for the page.
  test("two deferred roots: done waits for the one still loading", async () => {
    const hy = bootHy({
      r: { a_assets: { a0: "/assets/A.js" }, b_assets: { b0: "/assets/B.js" } },
      modules: {},
      loading: {}
    });
    const landA = pendingPreload(hy, "a0");
    const landB = pendingPreload(hy, "b0");
    const A = document.createElement("div");
    const B = document.createElement("div");
    document.body.append(A, B);
    A.innerHTML = `<div _hk=a0><button>a</button></div>`;
    B.innerHTML = `<div _hk=b0><button>b</button></div>`;
    const serverA = A.firstElementChild!;
    const spies = spyConsole();
    const ends: string[] = [];
    disposers.push(
      hydrate(
        () => (
          <div>
            <button>a</button>
          </div>
        ),
        A,
        { renderId: "a" }
      )
    );
    onHydrationEnd(() => ends.push("end"));
    disposers.push(
      hydrate(
        () => (
          <div>
            <button>b</button>
          </div>
        ),
        B,
        { renderId: "b" }
      )
    );
    landB();
    await macrotask();
    await macrotask();
    flush();
    try {
      expect(hy.completed.has(serverA)).toBe(false);
      expect(hydrationInProgress()).toBe(true);
      expect(ends).toEqual([]);
      landA();
      await macrotask();
      await macrotask();
      flush();
      expect(hydrationInProgress()).toBe(false);
      expect(ends).toEqual(["end"]);
    } finally {
      spies.restore();
    }
  });

  test("control: a single deferred root — done waits for the preload, the queued click replays", async () => {
    const hy = bootHy({ r: { _assets: { "0": "/assets/A.js" } }, modules: {}, loading: {} });
    const land = pendingPreload(hy, "0");
    const A = document.createElement("div");
    document.body.append(A);
    A.innerHTML = `<div _hk=0><button>a</button></div>`;
    const uncapture = installBootstrapCapture(document.body);
    A.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    let clicks = 0;
    const ends: string[] = [];
    disposers.push(
      hydrate(
        () => (
          <div>
            <button onClick={() => clicks++}>a</button>
          </div>
        ),
        A
      )
    );
    onHydrationEnd(() => ends.push("end"));
    flush();
    await macrotask();
    expect(hydrationInProgress()).toBe(true);
    expect(ends).toEqual([]);
    land();
    await macrotask();
    await macrotask();
    flush();
    await macrotask();
    expect(ends).toEqual(["end"]);
    expect(hydrationInProgress()).toBe(false);
    expect(clicks).toBe(1);
    uncapture();
  });
});

describe("GH6 — disposing a root during its module preload does not cancel the deferred render (C14)", () => {
  // Observed: `hydrate()` returns `() => disposer && disposer()` with
  // `disposer` unset until the preload lands; a dispose before that is a
  // no-op, the render still runs when the module lands, and the root stays
  // live (reacting to writes) with no handle left to dispose it. Expected:
  // nothing renders after dispose; `hydrating` and completion settle.
  test.fails("dispose before the module lands: the root must not render afterwards", async () => {
    const hy = bootHy({ r: { _assets: { "0": "/assets/A.js" } }, modules: {}, loading: {} });
    const land = pendingPreload(hy, "0");
    const A = document.createElement("div");
    document.body.append(A);
    A.innerHTML = `<div _hk=0>x</div>`;
    const [t, setT] = createSignal("x");
    let renders = 0;
    const dispose = hydrate(() => {
      renders++;
      return <div>{t()}</div>;
    }, A);
    dispose();
    land();
    await macrotask();
    await macrotask();
    flush();
    setT("y");
    flush();
    try {
      expect(renders).toBe(0);
      expect(A.innerHTML).toBe(`<div _hk="0">x</div>`);
    } finally {
      // the leaked root: a second call reaches the late disposer
      dispose();
    }
  });

  test("control: dispose after the module landed tears the root down", async () => {
    const hy = bootHy({ r: { _assets: { "0": "/assets/A.js" } }, modules: {}, loading: {} });
    const land = pendingPreload(hy, "0");
    const A = document.createElement("div");
    document.body.append(A);
    A.innerHTML = `<div _hk=0>x</div>`;
    const [t, setT] = createSignal("x");
    const dispose = hydrate(() => <div>{t()}</div>, A);
    land();
    await macrotask();
    await macrotask();
    flush();
    expect(A.querySelector("div")!.textContent).toBe("x");
    dispose();
    // a render root's disposer clears what it rendered; a later write lands nowhere
    expect(A.querySelector("div")).toBeNull();
    setT("y");
    flush();
    expect(A.querySelector("div")).toBeNull();
  });
});
