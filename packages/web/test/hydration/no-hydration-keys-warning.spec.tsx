/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * A server build compiled without hydratable output (the Vite plugin without
 * `ssr: true`) ships markup with no `_hk` keys, and the client walk never asks
 * for one. hydrate() claims nothing and the page silently never hydrates; dev
 * warns at hydration end instead.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { hydrate } from "@solidjs/web";

const settle = () => new Promise(r => setTimeout(r, 20));

const NO_KEYS = "no hydration keys";

function noKeyWarns(warn: { mock: { calls: unknown[][] } }) {
  return warn.mock.calls.filter(c => typeof c[0] === "string" && c[0].includes(NO_KEYS));
}

describe("hydrate() with no hydration keys", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let dispose: (() => void) | undefined;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    warn.mockRestore();
    container.innerHTML = "";
  });

  test("warns at hydration end when the container holds server elements without keys", async () => {
    container.innerHTML = "<main><p>server</p></main>";
    // Stands in for non-hydratable client output: fresh DOM, no key walk.
    dispose = hydrate(() => document.createElement("main"), container);
    await settle();
    expect(noKeyWarns(warn)).toHaveLength(1);
    expect(String(noKeyWarns(warn)[0][0])).toContain("ssr: true");
  });

  test("does not warn when the server markup carries keys", async () => {
    container.innerHTML = '<span _hk="0">server</span>';
    dispose = hydrate(() => <span>server</span>, container);
    await settle();
    expect(noKeyWarns(warn)).toHaveLength(0);
  });

  test("does not warn for a container with no elements", async () => {
    dispose = hydrate(() => "client", container);
    await settle();
    expect(noKeyWarns(warn)).toHaveLength(0);
  });
});
