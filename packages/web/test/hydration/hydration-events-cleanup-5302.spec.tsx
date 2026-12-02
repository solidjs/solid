/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5302: when a hydrated tree has no delegated events, runHydrationEvents()
 * never runs to clear sharedConfig.events / _$HY.events, leaving a subsequent
 * client render or runHydrationEvents() call to crash if globalThis._$HY was
 * removed.
 */
import { afterEach, describe, expect, test } from "vitest";
import { enableHydration, flush } from "solid-js";
import { sharedConfig } from "solid-js/internal";
import { hydrate, render, runHydrationEvents } from "@solidjs/web";

enableHydration();

const macrotask = () => new Promise<void>(r => setTimeout(r, 10));
const microtask = () => Promise.resolve();

describe("#5302: hydration clears event queue even with no delegated events", () => {
  const roots: HTMLElement[] = [];
  const disposers: (() => void)[] = [];

  afterEach(async () => {
    for (const d of disposers.splice(0)) d();
    for (const r of roots.splice(0)) r.remove();
    await macrotask();
    delete (globalThis as any)._$HY;
  });

  test("clears sharedConfig and _$HY event state after hydration with no delegated events", async () => {
    const hy: any = { events: [], completed: new WeakSet(), r: {} };
    (globalThis as any)._$HY = hy;
    const hyRoot = document.createElement("div");
    const clientRoot = document.createElement("div");
    document.body.append(hyRoot, clientRoot);
    roots.push(hyRoot, clientRoot);

    disposers.push(hydrate(() => null, hyRoot));
    flush();
    await macrotask();

    expect(sharedConfig.done).toBe(true);
    expect(sharedConfig.events).toBeNull();
    expect(sharedConfig.completed).toBeNull();
    expect(hy.events).toBeNull();
    expect(hy.completed).toBeNull();

    disposers[0]();
    delete (globalThis as any)._$HY;

    let clicked = 0;
    disposers.push(render(() => <button onClick={() => clicked++}>click</button>, clientRoot));
    await macrotask();

    clientRoot.querySelector("button")!.click();
    expect(clicked).toBe(1);
  });

  test("runHydrationEvents does not throw when globalThis._$HY is removed before trailing cleanup", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {} };
    const hyRoot = document.createElement("div");
    const clientRoot = document.createElement("div");
    document.body.append(hyRoot, clientRoot);
    roots.push(hyRoot, clientRoot);

    const dispose = hydrate(() => null, hyRoot);
    flush();
    dispose();
    delete (globalThis as any)._$HY;

    let clicked = 0;
    disposers.push(render(() => <button onClick={() => clicked++}>click</button>, clientRoot));
    runHydrationEvents();
    await microtask();

    expect(sharedConfig.events).toBeNull();
    expect(sharedConfig.completed).toBeNull();
    clientRoot.querySelector("button")!.click();
    expect(clicked).toBe(1);
  });

  test("synchronous multi-root hydration still replays events queued for a later root", async () => {
    const hy: any = { events: [], completed: new WeakSet(), r: {} };
    (globalThis as any)._$HY = hy;
    const rootA = document.createElement("div");
    const rootB = document.createElement("div");
    rootB.innerHTML = "<button _hk=0>+</button>";
    document.body.append(rootA, rootB);
    roots.push(rootA, rootB);

    const button = rootB.querySelector("button")!;
    const record = (event: Event) => hy.events.push([button, event]);
    button.addEventListener("click", record, true);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    button.removeEventListener("click", record, true);

    let clicks = 0;
    disposers.push(hydrate(() => null, rootA));
    disposers.push(hydrate(() => <button onClick={() => clicks++}>+</button>, rootB));
    flush();
    await macrotask();

    expect(clicks).toBe(1);
    expect(sharedConfig.events).toBeNull();
    expect(hy.events).toBeNull();
  });
});
