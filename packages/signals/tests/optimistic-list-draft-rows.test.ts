import { afterEach, describe, expect, it } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  refresh
} from "../src/index.js";

type Row = { id: number; n: number };
const row = (id: number, n = 0): Row => ({ id, n });
const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

let dispose: (() => void) | undefined;
afterEach(() => (dispose?.(), (dispose = undefined), flush()));

/** The rows a mapped list shows. */
function screen(list: () => readonly Row[], show: (row: Row) => unknown): { value: string } {
  const out = { value: "" };
  const rows = mapArray(list, r => () => show(r));
  createRenderEffect(
    () =>
      rows()
        .map(f => f())
        .join(),
    v => void (out.value = v)
  );
  return out;
}

describe("a derive moving its draft's rows after an await", () => {
  const cases: [string, (d: Row[]) => void, string][] = [
    ["reverse", d => void d.reverse(), "3,2,1"],
    ["unshift", d => void d.unshift(row(9)), "9,1,2,3"],
    ["swap", d => void ([d[0], d[1]] = [d[1], d[0]]), "2,1,3"],
    ["splice", d => void d.splice(2, 0, ...d.splice(0, 1)), "2,3,1"],
    ["sort", d => void d.sort((a, b) => b.id - a.id), "3,2,1"]
  ];
  it.each(cases)("%s keeps every row", async (_, move, expected) => {
    let list!: Row[];
    let shown!: { value: string };
    let asked = 0;
    createRoot(d => {
      dispose = d;
      [list] = createOptimisticStore<Row[]>(async draft => {
        const first = asked++ === 0;
        await 0;
        if (first) draft.push(row(1), row(2), row(3));
        else move(draft);
      }, []);
      shown = screen(
        () => list,
        r => r.id
      );
    });
    flush();
    await settle();
    expect(shown.value).toBe("1,2,3");
    refresh(list as any);
    await settle();
    expect(shown.value).toBe(expected);
    expect(list.map(r => r.id).join()).toBe(expected);
  });
});

it("a row the derive puts back in its slot keeps the field it landed", async () => {
  let list!: Row[];
  let setList!: (fn: (d: Row[]) => void) => void;
  let shown!: { value: string };
  let server = 1;
  createRoot(d => {
    dispose = d;
    [list, setList] = createOptimisticStore<Row[]>(async draft => {
      await 0;
      if (!draft.length) return void draft.push(row(1, server));
      const r = draft[0];
      r.n = server;
      draft[0] = r;
    }, []);
    shown = screen(
      () => list,
      r => r.n
    );
  });
  flush();
  await settle();
  let save!: () => void;
  action(function* () {
    setList(d => void (d[0].n = 2));
    yield new Promise<void>(r => (save = r));
    server = 2;
    refresh(list as any);
  })();
  await settle();
  expect(shown.value).toBe("2");
  save();
  await settle();
  expect(shown.value).toBe("2");
});

it("a row moved in from another optimistic store shows once as older actions land", async () => {
  let a!: Row[], b!: Row[];
  let setA!: (fn: (d: Row[]) => Row[]) => void, setB!: typeof setA;
  let answerA!: (rows: Row[]) => unknown, answerB!: typeof answerA;
  let shown!: { value: string };
  createRoot(d => {
    dispose = d;
    const [sa, setSa] = createSignal([row(3)]);
    const [sb, setSb] = createSignal([row(5, 1)]);
    answerA = setSa;
    answerB = setSb;
    [a, setA] = createOptimisticStore<Row[]>(() => sa(), []);
    [b, setB] = createOptimisticStore<Row[]>(() => sb(), []);
    shown = screen(
      () => a,
      r => r.id
    );
    screen(
      () => b,
      r => r.id
    );
  });
  flush();
  const saves: (() => void)[] = [];
  const act = async (guess: () => void, answer: () => void) => {
    action(function* () {
      guess();
      yield new Promise<void>(r => saves.push(r));
      answer();
    })();
    await settle();
  };
  await act(
    () => {
      const moved = b[0];
      setB(l => l.filter(r => r.id !== 5));
      setA(l => [...l, moved]);
    },
    () => (answerA([row(3), row(5, 1)]), answerB([]))
  );
  await act(
    () => setA(l => l.map(r => (r.id === 5 ? { ...r, n: 2 } : r))),
    () => answerA([row(3), row(5, 2)])
  );
  await act(
    () => setA(l => l.filter(r => r.id !== 3)),
    () => answerA([row(5, 2)])
  );
  const seen = [shown.value];
  for (const save of saves) {
    save();
    await settle();
    seen.push(shown.value);
  }
  expect(seen).toEqual(["5", "5", "5", "5"]);
});
