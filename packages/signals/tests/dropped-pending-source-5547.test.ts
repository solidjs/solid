import { afterEach, expect, it } from "vitest";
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

// #5547: a memo that stops reading a refetching projection leaves its readers
// waiting on it. The projection's own landing walks its readers, and the memo is
// no longer one, so an effect also parked on a second read of the answer kept the
// projection as a source for good and the action's write never showed (F-2).
type Answer = { rows: { id: number }[]; total: number };
const answer = (total = 9): Answer => ({ rows: [{ id: 1 }, { id: 2 }], total });
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

let dispose = () => {};
afterEach(() => dispose());

function mount(through: "effect" | "memo") {
  const asks: { res: (a: Answer) => void; rej: (e: Error) => void }[] = [];
  const shown: string[] = [];
  const [picked, setPicked] = createSignal([1]);
  let source!: () => Answer;
  createRoot(d => {
    dispose = d;
    source = createMemo(() => new Promise<Answer>((res, rej) => asks.push({ res, rej })));
    const rows = createProjection(() => source().rows, [], { key: "id" });
    const total = createMemo(() => source().total);
    const kept = createMemo(() => picked().filter(id => rows.some(r => r.id === id)));
    const text = () => `picked=${kept().length} total=${total()}`;
    createRenderEffect(through === "memo" ? createMemo(text) : text, v => {
      shown.push(v);
    });
  });
  return { asks, shown, source, setPicked };
}

for (const through of ["effect", "memo"] as const)
  for (const total of [9, 10])
    for (const order of ["write first", "refresh first"])
      it(`an action's write lands with the refresh: read through ${through === "memo" ? "a memo" : "the effect"}, total ${total}, ${order} (F-1, F-2)`, async () => {
        const { asks, shown, source, setPicked } = mount(through);
        flush();
        asks.shift()!.res(answer());
        await tick();
        expect(shown).toEqual(["picked=1 total=9"]);

        const done = action(function* () {
          if (order === "refresh first") refresh(source);
          setPicked([]);
          if (order === "write first") refresh(source);
        })();
        await tick();
        await done;
        expect(shown).toEqual(["picked=1 total=9"]);

        asks.shift()!.res(answer(total));
        await tick();
        expect(shown).toEqual(["picked=1 total=9", `picked=0 total=${total}`]);
        expect(asks).toHaveLength(0);
      });
