import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

test.each([9, 10])(
  "an action's write lands with its refreshed projection and memo (F-1, F-2, #5547, total: %s)",
  async totalAfterRefresh => {
    type Answer = { rows: { id: number }[]; total: number };
    const answers: ((answer: Answer) => void)[] = [];
    const snapshots: string[] = [];
    let close!: () => Promise<void>;
    let finishAction!: () => void;
    const tick = async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve();
      flush();
    };
    const dispose = createRoot(dispose => {
      const answer = createMemo(() => new Promise<Answer>(resolve => answers.push(resolve)));
      const rows = createProjection(() => answer().rows, [], { key: "id" });
      const total = createMemo(() => answer().total);
      const [picked, setPicked] = createSignal([1]);
      const shown = createMemo(() => picked().filter(id => rows.some(row => row.id === id)));
      createRenderEffect(
        () => `picked=${shown().length} total=${total()}`,
        value => {
          snapshots.push(value);
        }
      );
      close = action(function* () {
        yield new Promise<void>(resolve => {
          finishAction = resolve;
        });
        setPicked([]);
        refresh(answer);
      });
      return dispose;
    });
    const result = { rows: [{ id: 1 }, { id: 2 }], total: 9 };
    try {
      flush();
      expect(answers).toHaveLength(1);
      answers.shift()!(result);
      await tick();
      expect(snapshots).toEqual(["picked=1 total=9"]);

      const done = close();
      finishAction();
      await done;
      await tick();
      expect(answers).toHaveLength(1);
      expect(snapshots).toEqual(["picked=1 total=9"]);
      answers.shift()!({ rows: [{ id: 1 }, { id: 2 }], total: totalAfterRefresh });
      await tick();
      expect(snapshots).toEqual(["picked=1 total=9", `picked=0 total=${totalAfterRefresh}`]);
    } finally {
      while (answers.length) answers.shift()!(result);
      await tick();
      dispose();
    }
  }
);
