import {
  createErrorBoundary,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../../src/index.js";

it("a reader whose first read of a derived store throws hears of the store's recovery (D-41)", () => {
  const [id, setId] = createSignal(1);
  const [open, setOpen] = createSignal(false);
  let shown: any;
  let reset!: () => void;

  createRoot(() => {
    const current = createMemo(() => id());
    const item = createProjection<{ name: string }>(() => {
      if (current() === 0) throw new Error("broken");
      return { name: `item ${current()}` };
    }, {} as any);
    const view = createErrorBoundary(
      () => (open() ? item.name : "closed"),
      (error, retry) => {
        reset = retry;
        return `failed: ${(error as () => Error)().message}`;
      }
    );
    createRenderEffect(view, (v: any) => {
      shown = v;
    });
  });
  flush();
  expect(shown).toBe("closed");

  setId(0);
  setOpen(true);
  flush();
  expect(shown).toBe("failed: broken");

  setId(2);
  flush();
  expect(shown).toBe("item 2");

  reset();
  flush();
  expect(shown).toBe("item 2");
});
