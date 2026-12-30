import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  flush,
  refresh
} from "../src/index.js";

type Row = { id: number; name: string };
const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};
const saving = () => new Promise<void>(() => {});

// A `refresh()` asks no new question, so every guess made meanwhile shows at once
// (D-34, F-6). The first one took the reader out of the refresh's hold, and that
// hold landed before its answer.
for (const kind of ["memo", "projection"])
  test(`two guesses during a refresh both show beside a ${kind} of it`, async () => {
    const waits: (() => void)[] = [];
    let shown = "";
    let answers = 0;
    const { data, first, second } = createRoot(() => {
      const data = createMemo(
        () => new Promise<string>(r => waits.push(() => r("answer" + ++answers)))
      );
      const [a, setA] = createOptimistic("a");
      const [b, setB] = createOptimistic("b");
      const view = createProjection<{ value?: string }>(draft => {
        draft.value = data();
      }, {});
      createRenderEffect(
        () => [kind === "memo" ? data() : view.value, a(), b()].join(),
        v => void (shown = v)
      );
      return {
        data,
        first: action(function* () {
          setA("A");
          yield saving();
        }),
        second: action(function* () {
          setB("B");
          yield saving();
        })
      };
    });
    await settle();
    waits.shift()!();
    await settle();
    expect(shown).toBe("answer1,a,b");
    refresh(data);
    await settle();
    first();
    await settle();
    expect(shown).toBe("answer1,A,b");
    second();
    await settle();
    expect(shown).toBe("answer1,A,B");
    waits.shift()!();
    await settle();
    expect(shown).toBe("answer2,A,B");
  });

test("a second rename during a refresh shows in a keyed projection", async () => {
  const seen = { direct: "", projected: "" };
  const waits: (() => void)[] = [];
  const { list, rename } = createRoot(() => {
    const [list, setList] = createOptimisticStore<Row[]>(
      () =>
        new Promise<Row[]>(r =>
          waits.push(() =>
            r([
              { id: 1, name: "a" },
              { id: 2, name: "b" }
            ])
          )
        ),
      [],
      { key: "id" }
    );
    const projected = createProjection<Row[]>(() => list.filter(() => true), [], { key: "id" });
    createRenderEffect(
      () => list.map(row => row.name).join(),
      v => void (seen.direct = v)
    );
    createRenderEffect(
      () => projected.map(row => row.name).join(),
      v => void (seen.projected = v)
    );
    return {
      list,
      rename: action(function* (id: number, name: string) {
        setList(draft => {
          draft.find(row => row.id === id)!.name = name;
        });
        yield saving();
      })
    };
  });
  await settle();
  waits.shift()!();
  await settle();
  refresh(list);
  await settle();
  rename(1, "A");
  await settle();
  expect(seen).toEqual({ direct: "A,b", projected: "A,b" });
  rename(2, "B");
  await settle();
  expect(seen).toEqual({ direct: "A,B", projected: "A,B" });
});
