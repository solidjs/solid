/**
 * What an execution read, and which rows a list let go, are on record. These are cases where
 * the check that used the record went by something else.
 */
import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  onCleanup,
  refresh
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
/** Requests in the order they were made. */
function server() {
  const asks: (() => void)[] = [];
  return {
    ask: <T>(value: T) => new Promise<T>(r => asks.push(() => r(value))),
    answer: async (count = asks.length) => {
      for (const go of asks.splice(0, count)) go();
      await settle();
    },
    answerAll: async () => {
      for (let i = 0; asks.length; i++) {
        // A landing that asks again each time it is looked at never ends.
        if (i > 20) throw new Error("requests do not end");
        for (const go of asks.splice(0)) go();
        await settle();
      }
    }
  };
}
/** An action that guesses, then writes `after` once it is ended. */
function guess(write: () => void, after?: () => void): () => Promise<void> {
  let end!: () => void;
  action(function* () {
    write();
    yield new Promise<void>(r => (end = r));
    after?.();
  })();
  flush();
  return () => (end(), settle());
}

// The content around a list is parked with every row in it. A row the list still had was
// linked to it a second time when the list's own pass committed, and cleanup never ended.
for (const guessed of [[1, 3], [3, 1, 2], [1]])
  for (const around of ["memo", "mapArray"])
    for (const ends of ["before the answers", "after them"])
      it(`a guessed list (${guessed}) in replaced content (${around}), the guess ends ${ends}`, async () => {
        const { ask, answerAll } = server();
        let shown = "";
        const live: string[] = [];
        const [list, setList] = createSignal([1, 2, 3]);
        const [ahead, setAhead] = createOptimistic<number[] | null>(null);
        const [key, setAround] = createSignal("a");
        const [input, setInput] = createSignal(0);
        const dispose = createRoot(d => {
          const slow = createMemo(() => ask(input()));
          createRenderEffect(slow, () => {});
          const content = (k: string) => {
            const rows = mapArray(
              () => ahead() ?? list(),
              x => {
                const row = k + x;
                live.push(row);
                onCleanup(() => void live.splice(live.indexOf(row), 1));
                return row;
              }
            );
            return () => rows().join();
          };
          const outer = around === "memo" ? createMemo(() => content(key())) : null;
          const mapped = outer ? null : mapArray(() => [key()], content);
          createRenderEffect(
            () => (outer ? outer() : mapped!()[0])(),
            v => void (shown = v)
          );
          return d;
        });
        flush();
        await answerAll();
        const end = guess(() => setAhead(guessed));
        await settle();
        expect(shown).toBe(guessed.map(x => "a" + x).join());

        setInput(1);
        setList([1, 3]);
        flush();
        await settle();
        setInput(2);
        setAround("b");
        flush();
        await settle();
        expect(shown).toBe(guessed.map(x => "a" + x).join());
        expect(live).toEqual(expect.arrayContaining(shown.split(",")));

        if (ends === "before the answers") await end();
        await answerAll();
        if (ends === "after them") await end();
        expect(shown).toBe("b1,b3");
        expect([...live].sort()).toEqual(["b1", "b3"]);
        dispose();
        expect(live).toEqual([]);
      });

// What a landing read was compared by which execution it was, not by its value, so content
// with a request in it was made again at every look.
it("a landing over content that asks is made once", async () => {
  const { ask, answer, answerAll } = server();
  const made: string[] = [];
  let live = 0,
    screen: any;
  const [k, setK] = createSignal(1);
  const [j, setJ] = createSignal(0);
  const [t, setT] = createSignal(0);
  const [k_, guessK] = createOptimistic<number | null>(null);
  const [j_, guessJ] = createOptimistic<number | null>(null);
  const [t_, guessT] = createOptimistic<number | null>(null);
  const [input, setInput] = createSignal(0);
  const outerKey = () => k_() ?? k(),
    innerKey = () => j_() ?? j(),
    text = () => t_() ?? t();
  const dispose = createRoot(d => {
    createRenderEffect(
      createMemo(() => ask(input())),
      () => {}
    );
    const piece = (name: string) => {
      const o: any = { name };
      made.push(name);
      if (made.length > 50) throw new Error("made again at every look");
      live++;
      onCleanup(() => live--);
      createRenderEffect(text, v => void (o.text = v));
      return o;
    };
    const inner = () => {
      const o = piece("inner");
      createRenderEffect(
        createMemo(() => ask(innerKey())),
        v => void (o.answer = v)
      );
      return o;
    };
    const outer = (key: number) => {
      const o = piece("outer " + key);
      const on = createMemo(() => innerKey() > 0);
      createRenderEffect(
        createMemo(() => (on() ? inner() : null)),
        v => void (o.inner = v)
      );
      return o;
    };
    createRenderEffect(
      () => outer(outerKey()),
      v => void (screen = v)
    );
    createRenderEffect(
      () => [outerKey(), innerKey(), text()],
      () => {}
    );
    return d;
  });
  flush();
  await answerAll();

  setT(2);
  setInput(1);
  flush();
  await answer(1);
  const ends = [
    guess(
      () => guessJ(1),
      () => setJ(1)
    )
  ];
  await settle();
  ends.push(
    guess(
      () => guessK(0),
      () => setK(0)
    )
  );
  await settle();
  ends.push(
    guess(
      () => guessT(1),
      () => setT(1)
    )
  );
  await answer(1);
  // The first and the last guess end while the one between them stands.
  const [endJ, endK, endT] = ends;
  await endJ();
  await endT();
  await endK();
  await answerAll();
  expect(screen).toEqual({
    name: "outer 0",
    text: 1,
    inner: { name: "inner", text: 1, answer: 1 }
  });
  expect(live).toBe(2);
  dispose();
  expect(live).toBe(0);
});

// The held pass reads something else. The screen has the pass that read the guessed value.
for (const how of ["memo", "effect"])
  it(`a guess on what only the screen's pass read shows (${how})`, async () => {
    const { ask, answerAll } = server();
    let shown = "";
    const [on, setOn] = createSignal(false);
    const [value, setValue] = createOptimistic("t");
    const dispose = createRoot(d => {
      createRenderEffect(
        createMemo(() => ask(on())),
        () => {}
      );
      const body = () => (on() ? "b" : value());
      createRenderEffect(how === "memo" ? createMemo(body) : body, v => void (shown = v));
      return d;
    });
    flush();
    await answerAll();
    setOn(true);
    flush();
    await settle();
    expect(shown).toBe("t");
    const end = guess(() => setValue("g"));
    await settle();
    expect(shown).toBe("g");
    await answerAll();
    expect(shown).toBe("b");
    await end();
    expect(shown).toBe("b");
    dispose();
  });

type Row = { id: number; text: string };
const rowsFor = (only2: boolean): Row[] =>
  [1, 2].filter(id => !only2 || id === 2).map(id => ({ id, text: "t" + id }));

for (const over of ["store", "signal"])
  for (const out of ["projection", "memo"]) {
    const setup = async () => {
      const { ask, answer, answerAll } = server();
      const screen = { filter: false, rows: "", selected: "" };
      const [filter, setFilter] = createSignal(false);
      let list!: () => Row[], source: any, edit!: (fn: (rows: Row[]) => void) => void;
      const dispose = createRoot(d => {
        createRenderEffect(filter, v => void (screen.filter = v));
        const load = () => ask(rowsFor(filter()));
        if (over === "store") {
          const [s, set] = createOptimisticStore<Row[]>(load as any, [], { key: "id" });
          source = s;
          list = () => s;
          edit = fn => set(fn as any);
        } else {
          const [s, set] = createOptimistic<Row[]>(load as any);
          source = list = s;
          edit = fn =>
            set(rows => {
              const next = rows.map(r => ({ ...r }));
              fn(next);
              return next;
            });
        }
        const body = () => Object.fromEntries(list().map(r => [r.id, r.text]));
        const projected = out === "projection" ? createProjection<any>(body, {}) : null;
        const text = projected ? () => projected : createMemo(body);
        createRenderEffect(
          () =>
            list()
              .map(r => r.id + r.text)
              .join(),
          v => void (screen.rows = v)
        );
        createRenderEffect(
          () =>
            list()
              .map(r => (text() as any)[r.id])
              .join(),
          v => void (screen.selected = v)
        );
        return d;
      });
      flush();
      await settle();
      await answerAll();
      return { answer, answerAll, screen, setFilter, edit, dispose, again: () => refresh(source) };
    };

    // The new question's answer is held, so the refresh asks it again and the guess is still
    // over the old one (D-34).
    it(`a refresh over a held new question keeps the frame whole (${over}, ${out})`, async () => {
      const { answer, screen, setFilter, edit, dispose, again } = await setup();
      const end = guess(() => edit(rows => void rows.push({ id: 11, text: "new" })));
      await settle();
      const guessed = { filter: false, rows: "1t1,2t2,11new", selected: "t1,t2,new" };
      expect(screen).toEqual(guessed);
      setFilter(true);
      flush();
      await settle();
      again();
      flush();
      await settle();
      expect(screen).toEqual(guessed);
      await answer(1);
      expect(screen).toEqual(guessed);
      await answer();
      expect(screen).toEqual(guessed);
      await end();
      expect(screen).toEqual({ filter: true, rows: "2t2", selected: "t2" });
      dispose();
    });
  }
