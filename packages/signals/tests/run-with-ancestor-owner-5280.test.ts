/**
 * #5280: a running computation may not create nodes on its own ancestors.
 * `runWithOwner(ancestor, () => createMemo(...))` from inside a descendant's
 * run attaches the memo to the ancestor, so it outlives the code that made
 * it and takes the ancestor's next child slot at whatever moment the read
 * happened (the hydration id shift in #5280). Dev reports it once per call
 * (`RUN_WITH_ANCESTOR_OWNER`). A scope made up front (the user-space
 * mapArray shape), a re-entry from outside any run (handlers, timers), a
 * re-entry that creates nothing, and a node its creator places (an `id`
 * option, `transparent`: the runtime's own re-entries) stay quiet.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createContext,
  createMemo,
  createOwner,
  createRoot,
  createSignal,
  flush,
  getContext,
  getOwner,
  runWithOwner,
  setContext,
  OBSERVE
} from "../src/index.js";

afterEach(() => vi.restoreAllMocks());

function codes(run: () => void) {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const capture = OBSERVE!.diagnostics.capture();
  run();
  return capture
    .stop()
    .map(e => e.code)
    .filter(c => c === "RUN_WITH_ANCESTOR_OWNER");
}

describe("RUN_WITH_ANCESTOR_OWNER (#5280)", () => {
  it("reports a memo created lazily on the owner of the running computation's ancestor", () => {
    const found = codes(() => {
      createRoot(() => {
        const owner = getOwner();
        let lazy: (() => string) | undefined;
        const css = () => (lazy ??= runWithOwner(owner, () => createMemo(() => "active")))();
        const branch = createMemo(() => css());
        branch();
      });
      flush();
    });
    expect(found).toEqual(["RUN_WITH_ANCESTOR_OWNER"]);
  });

  it("reports once per call, not per node created", () => {
    const found = codes(() => {
      createRoot(() => {
        const owner = getOwner();
        const branch = createMemo(() =>
          runWithOwner(owner, () => {
            createMemo(() => 1);
            createMemo(() => 2);
            return 0;
          })
        );
        branch();
      });
      flush();
    });
    expect(found).toEqual(["RUN_WITH_ANCESTOR_OWNER"]);
  });

  it("stays quiet for a scope made up front (user-space mapArray)", () => {
    const found = codes(() => {
      createRoot(() => {
        const scope = createRoot(() => getOwner());
        const [items] = createSignal([1, 2, 3]);
        const rows = createMemo(() =>
          items().map(i => runWithOwner(scope, () => createRoot(() => createMemo(() => i * 2))))
        );
        rows();
      });
      flush();
    });
    expect(found).toEqual([]);
  });

  it("stays quiet for a re-entry from outside any run (handler, timer)", () => {
    const found = codes(() => {
      let owner!: ReturnType<typeof getOwner>;
      createRoot(() => {
        owner = getOwner();
      });
      runWithOwner(owner, () => createMemo(() => 1)());
      flush();
    });
    expect(found).toEqual([]);
  });

  it("stays quiet for a re-entry that only reads context", () => {
    const Ctx = createContext("none");
    const found = codes(() => {
      createRoot(() => {
        setContext(Ctx, "outer");
        const owner = getOwner();
        const branch = createMemo(() => runWithOwner(owner, () => getContext(Ctx)));
        expect(branch()).toBe("outer");
      });
      flush();
    });
    expect(found).toEqual([]);
  });

  it("stays quiet when creating under the running owner itself", () => {
    const found = codes(() => {
      createRoot(() => {
        const branch = createMemo(() => {
          const self = getOwner();
          return runWithOwner(self, () => createMemo(() => 1))();
        });
        branch();
      });
      flush();
    });
    expect(found).toEqual([]);
  });

  it("stays quiet for nodes their creator places (an id option, transparent)", () => {
    const found = codes(() => {
      createRoot(() => {
        const owner = getOwner();
        const branch = createMemo(() => {
          runWithOwner(owner, () => createOwner({ id: undefined }));
          return runWithOwner(owner, () => createMemo(() => 1, { transparent: true } as any))();
        });
        branch();
      });
      flush();
    });
    expect(found).toEqual([]);
  });
});
