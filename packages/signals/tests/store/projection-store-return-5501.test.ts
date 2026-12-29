import { describe, expect, test } from "vitest";
import {
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush
} from "../../src/index.js";

describe("#5501 derived store returns a store again after a plain object", () => {
  test("projection follows the store for a key whose value was equal at the switch", () => {
    const [user, setUser] = createStore({ name: "Ann" });
    const [live, setLive] = createSignal(true);
    const seen: string[] = [];
    createRoot(() => {
      const view = createProjection(() => (live() ? user : { name: "Ann" }), {});
      createRenderEffect(
        () => view.name,
        name => {
          seen.push(name);
        }
      );
    });
    flush();
    setLive(false);
    flush();
    setLive(true);
    flush();
    setUser(u => {
      u.name = "Bob";
    });
    flush();
    expect(seen.at(-1)).toBe("Bob");
  });

  test("projection still follows when the value differed at the switch", () => {
    const [user, setUser] = createStore({ name: "Ann" });
    const [live, setLive] = createSignal(true);
    const seen: string[] = [];
    createRoot(() => {
      const view = createProjection(() => (live() ? user : { name: "Zed" }), {});
      createRenderEffect(
        () => view.name,
        name => {
          seen.push(name);
        }
      );
    });
    flush();
    setLive(false);
    flush();
    setLive(true);
    flush();
    setUser(u => {
      u.name = "Bob";
    });
    flush();
    expect(seen.at(-1)).toBe("Bob");
  });

  test("derived store follows the store it returns again", () => {
    const [user, setUser] = createStore({ name: "Ann" });
    const [live, setLive] = createSignal(true);
    const seen: string[] = [];
    createRoot(() => {
      const [view] = createStore(() => (live() ? user : { name: "Ann" }), {});
      createRenderEffect(
        () => view.name,
        name => {
          seen.push(name);
        }
      );
    });
    flush();
    setLive(false);
    flush();
    setLive(true);
    flush();
    setUser(u => {
      u.name = "Bob";
    });
    flush();
    expect(seen.at(-1)).toBe("Bob");
  });

  test("optimistic derived store follows the store it returns again", () => {
    const [user, setUser] = createStore({ name: "Ann" });
    const [live, setLive] = createSignal(true);
    const seen: string[] = [];
    createRoot(() => {
      const [view] = createOptimisticStore(() => (live() ? user : { name: "Ann" }), {});
      createRenderEffect(
        () => view.name,
        name => {
          seen.push(name);
        }
      );
    });
    flush();
    setLive(false);
    flush();
    setLive(true);
    flush();
    setUser(u => {
      u.name = "Bob";
    });
    flush();
    expect(seen.at(-1)).toBe("Bob");
  });
});
