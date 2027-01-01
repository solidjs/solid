import { expect, test } from "vitest";
import { createMemo, createRenderEffect, createRoot, createSignal, flush } from "../src/index.js";

test.each([false, true])(
  "#5869: the condition closes before the binding runs (nested = %s)",
  nested => {
    const [user, setUser] = createSignal<string | null>("Ada");
    const reads: (string | null)[] = [];
    const dispose = createRoot(d => {
      const status = createMemo(() => !!user());
      const current = createMemo(nested ? createMemo(user) : user);
      const branch = createMemo(() => {
        const open = createMemo(() => !!current());
        if (!open()) return false;
        const bind = () => {
          createRenderEffect(
            () => {
              reads.push(current());
              return status();
            },
            () => {}
          );
        };
        if (nested) createMemo(bind);
        else bind();
        return true;
      });
      createRenderEffect(branch, () => {});
      return d;
    });
    try {
      flush();
      setUser("Grace");
      flush();
      setUser(null);
      flush();
      setUser("Ada");
      flush();
      expect(reads).toEqual(["Ada", "Grace", "Ada"]);
    } finally {
      dispose();
    }
  }
);

test.each([false, true])(
  "#5869: an outer condition closes before a second condition (nested = %s)",
  nested => {
    const [user, setUser] = createSignal<string | null>("Ada");
    const reads: (string | null)[] = [];
    const dispose = createRoot(d => {
      const current = createMemo(createMemo(user));
      const branch = createMemo(() => {
        if (!createMemo(() => !!current())()) return false;
        const second = () =>
          createMemo(() => {
            reads.push(current());
            return current() === "Ada";
          })();
        if (!nested) return second();
        createRenderEffect(createMemo(second), () => {});
        return true;
      });
      createRenderEffect(branch, () => {});
      return d;
    });
    try {
      flush();
      setUser(null);
      flush();
      expect(reads).toEqual(["Ada"]);
    } finally {
      dispose();
    }
  }
);

test("#5869: a flush inside the owner can update its condition without re-entering the owner", () => {
  const [count, setCount] = createSignal(0, { ownedWrite: true });
  const reads: number[] = [];
  const dispose = createRoot(d => {
    createMemo(createMemo(count));
    setCount(1);
    flush();
    createMemo(() => {
      const open = createMemo(() => {
        reads.push(count());
        return count() > 0;
      });
      open();
      setCount(2);
      flush();
    });
    return d;
  });
  dispose();
  expect(reads).toEqual([1, 2]);
});
