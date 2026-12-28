// #5723: a reader waiting only on a `refresh()` follows a guess it sees through
// a projection as it does one through a memo, whatever it reads first (D-34 ¶3,
// F-1, F-6).
import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createProjection,
  createRenderEffect,
  createRoot,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Row = { id: number };
const shapes: Record<string, (answer: () => number[], rows: Row[]) => string> = {
  "the answer first": (answer, rows) => (answer(), rows.map(r => r.id).join()),
  "the rows first": (answer, rows) => {
    const ids = rows.map(r => r.id).join();
    answer();
    return ids;
  },
  "the answer first, then the length and one row": (answer, rows) => (
    answer(),
    rows.length === 1 ? String(rows[0].id) : rows.map(r => r.id).join()
  )
};

for (const name in shapes)
  test(`rows read beside an answer asked again show the guess: ${name}`, async () => {
    let settle!: (v: number[]) => void, again!: () => void, remove!: () => void, end!: () => void;
    const seen: { list?: string; rows?: string } = {};
    createRoot(() => {
      const answer = createMemo<number[]>(
        () => new Promise<number[]>(resolve => void (settle = resolve))
      );
      const [list, setList] = createOptimistic<number[]>(() => answer());
      const rows = createProjection(() => list().map(id => ({ id })), [] as Row[], { key: "id" });
      again = () => void refresh(answer);
      remove = action(function* () {
        setList(l => l.filter(id => id !== 4));
        yield new Promise<void>(r => (end = r));
      });
      createRenderEffect(
        createErrorBoundary(
          () => list().join(),
          () => "failed"
        ) as any,
        (v: any) => {
          seen.list = v;
        }
      );
      createRenderEffect(
        createErrorBoundary(
          () => shapes[name](answer, rows),
          () => "failed"
        ) as any,
        (v: any) => {
          seen.rows = v;
        }
      );
    });
    await tick();
    settle([3, 4]);
    await tick();
    again();
    await tick();
    expect(seen).toEqual({ list: "3,4", rows: "3,4" });

    remove();
    await tick();
    expect(seen).toEqual({ list: "3", rows: "3" });

    end();
    settle([3, 5]);
    await tick();
    expect(seen).toEqual({ list: "3,5", rows: "3,5" });
  });
