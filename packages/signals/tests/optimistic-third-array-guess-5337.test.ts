import { describe, expect, test } from "vitest";
import { action, createOptimisticStore, createRoot, flush, untrack } from "../src/index.js";

type Row = { id: string };
type Edit = (rows: Row[]) => void;

const moveToFront =
  (id: string): Edit =>
  rows => {
    const [row] = rows.splice(
      rows.findIndex(row => row.id === id),
      1
    );
    rows.unshift(row);
  };

const append =
  (id: string): Edit =>
  rows => {
    rows.push({ id });
  };

const swapFirstTwo: Edit = rows => {
  const first = rows[0];
  rows[0] = rows[1];
  rows[1] = first;
};

const scenarios = [
  { name: "move, append, move", edits: [moveToFront("r1"), append("x"), moveToFront("r0")] },
  { name: "append, move, append", edits: [append("x"), moveToFront("r1"), append("y")] },
  { name: "swap, append, swap", edits: [swapFirstTwo, append("x"), swapFirstTwo] }
];

describe.each(["separate actions", "one action"] as const)("#5337 %s", mode => {
  test.each(scenarios)("composes $name without losing a row (F-11, D-33)", async ({ edits }) => {
    const initialRows = () => [{ id: "r0" }, { id: "r1" }];
    const model = initialRows();
    const { store, setStore, dispose } = createRoot(dispose => {
      const [store, setStore] = createOptimisticStore({ rows: initialRows() });
      return { store, setStore, dispose };
    });
    const steps = edits.map(edit => ({
      edit,
      written: Promise.withResolvers<void>(),
      reply: Promise.withResolvers<void>()
    }));
    const apply = action(function* (batch: typeof steps) {
      for (const { edit, written, reply } of batch) {
        setStore(draft => edit(draft.rows));
        written.resolve();
        yield reply.promise;
      }
    });
    const running: Promise<void>[] = [];

    try {
      flush();
      if (mode === "one action") running.push(apply(steps));
      for (const [index, step] of steps.entries()) {
        if (mode === "separate actions") running.push(apply([step]));
        await step.written.promise;
        flush();

        step.edit(model);
        const shown = untrack(() => [...store.rows].map(row => row?.id));
        expect(shown, `guess ${index + 1}`).toEqual(model.map(row => row.id));

        if (mode === "one action" && index < steps.length - 1) step.reply.resolve();
      }
    } finally {
      for (const step of steps) step.reply.resolve();
      await Promise.all(running).finally(dispose);
    }
  });
});
