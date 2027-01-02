import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  mapArray,
  onCleanup,
  untrack
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

let requests: (() => void)[] = [];
beforeEach(() => void (requests = []));
const ask = (v: string) => new Promise<string>(r => requests.push(() => r(v)));
const answer = async (n = requests.length) => {
  for (const r of requests.splice(0, n)) r();
  await settle();
};

type Content = { k: number; kind?: string; data?: string; gone?: boolean };
const content = (k: number, kind?: string) => {
  const o: Content = { k, kind };
  onCleanup(() => (o.gone = true));
  return o;
};

// The write waits for the guess's request, then is taken back and lands at once. The
// effect it re-ran belongs to the waiting guess: shown, its new content was never
// made the screen's, and the next pass cleaned that up instead (F-1, F-7).
test("a write taken back under a waiting guess leaves the content on screen alive", async () => {
  let setSaved!: (k: number) => void;
  let guess!: (k: number) => void;
  let end!: () => void;
  let shown!: Content;
  const dispose = createRoot(dispose => {
    const [saved, set] = createSignal(1);
    const [guessed, setGuessed] = createOptimistic<number | null>(null);
    setSaved = set;
    guess = action(function* (k: number) {
      setGuessed(k);
      yield new Promise<void>(r => (end = r));
    });
    const key = () => guessed() ?? saved();
    const data = createMemo(() => ask("data" + key()));
    createRenderEffect(data, () => {});
    createRenderEffect(
      () => content(key()),
      o => void (shown = o)
    );
    return dispose;
  });
  flush();
  await answer();
  guess(0);
  await settle();
  for (const k of [2, 1]) {
    setSaved(k);
    await settle();
    expect(shown).toMatchObject({ k: 1 });
    expect(shown.gone).toBeUndefined();
  }
  end();
  await settle();
  expect(shown).toMatchObject({ k: 1 });
  expect(shown.gone).toBeUndefined();
  await answer();
  expect(shown.gone).toBeUndefined();
  dispose();
});

// A panel over `isPending` re-ran for the write the guess's request holds, and its
// old content was cleaned up while it stayed on screen.
test("a write under a waiting guess keeps the content of an isPending panel alive", async () => {
  let setSaved!: (k: number) => void;
  let guess!: (k: number) => void;
  let end!: () => void;
  let shown!: Content;
  const dispose = createRoot(dispose => {
    const [saved, set] = createSignal(1);
    const [guessed, setGuessed] = createOptimistic<number | null>(null);
    setSaved = set;
    guess = action(function* (k: number) {
      setGuessed(k);
      yield new Promise<void>(r => (end = r));
    });
    const key = () => guessed() ?? saved();
    const rows = createMemo(
      mapArray(
        () => ["a", "b"],
        row => {
          const cell = createMemo(() =>
            untrack(() => {
              const data = createMemo(() => ask(row + key()));
              createRenderEffect(data, () => {});
              return {};
            })
          );
          createRenderEffect(cell, () => {});
          return {};
        }
      )
    );
    createRenderEffect(
      () => rows().slice(),
      () => {}
    );
    const answers = [0, 1, 2].map(i => createMemo(() => (i ? ask("data" + i) : "data0")));
    createRenderEffect(
      () => {
        const k = key();
        if (isPending(() => answers[key()]())) return content(k, "waiting");
        const o = content(k, "shown");
        createRenderEffect(
          () => answers[k](),
          v => void (o.data = v)
        );
        return o;
      },
      o => void (shown = o)
    );
    return dispose;
  });
  flush();
  await answer();
  await answer();
  expect(shown).toMatchObject({ k: 1, kind: "shown", data: "data1" });
  guess(0);
  flush();
  expect(shown.gone).toBeUndefined();
  setSaved(2);
  flush();
  expect(shown.gone).toBeUndefined();
  await settle();
  expect(shown.gone).toBeUndefined();
  end();
  await settle();
  await answer();
  expect(shown).toMatchObject({ k: 2, kind: "shown", data: "data2" });
  expect(shown.gone).toBeUndefined();
  dispose();
});

// The panel's request is one no hold owns: only `isPending` reads it. Asked again by
// the panel's re-run, its verdict was left to the seam again, every round (F-6).
test("a panel over the isPending of a request only it reads does not loop", async () => {
  let setId!: (k: number) => void;
  let refetch!: () => void;
  let guess!: () => void;
  let runs = 0;
  let shown!: Content;
  const dispose = createRoot(dispose => {
    const [id, set] = createSignal(1);
    const [version, setVersion] = createSignal(0);
    const [draft, setDraft] = createOptimistic<string | null>(null);
    const text = () => draft() ?? "text";
    setId = set;
    refetch = () => void setVersion(v => v + 1);
    guess = action(function* () {
      setDraft("text");
      yield new Promise<void>(() => {});
    });
    createRenderEffect(id, () => {});
    const total = createMemo(() => ask("total" + version()));
    createRenderEffect(total, () => {});
    const rows = createMemo(
      mapArray(
        () => ["a", "b"],
        row => {
          const cell = createMemo(() =>
            untrack(() => {
              const data = createMemo(() => ask(row() + id()));
              createRenderEffect(data, () => {});
              return {};
            })
          );
          createRenderEffect(cell, () => {});
          return {};
        },
        { keyed: false }
      )
    );
    createRenderEffect(
      () => rows().slice(),
      () => {}
    );
    const answers = [0, 1, 2].map(i => createMemo(() => ask("data" + i + ":" + version())));
    createRenderEffect(
      () => {
        if (++runs > 100) throw new Error("the panel loops");
        const k = id();
        if (isPending(() => answers[id()]())) {
          const inner = createMemo(() =>
            untrack(() => {
              createRenderEffect(text, () => {});
              createRenderEffect(
                createMemo(() => ({ key: id() + text() })),
                () => {}
              );
              return {};
            })
          );
          createRenderEffect(inner, () => {});
          return content(k, "waiting");
        }
        const o = content(k, "shown");
        createRenderEffect(
          () => answers[k](),
          v => void (o.data = v)
        );
        return o;
      },
      o => void (shown = o)
    );
    return dispose;
  });
  flush();
  for (let i = 0; i < 3; i++) await answer();
  expect(shown).toMatchObject({ k: 1, kind: "shown", data: "data1:0" });
  guess();
  flush();
  refetch();
  flush();
  expect(shown.kind).toBe("waiting");
  await answer(2);
  setId(2);
  flush();
  expect(runs).toBeLessThan(20);
  for (let i = 0; i < 3; i++) await answer();
  expect(shown).toMatchObject({ k: 2, kind: "shown", data: "data2:1" });
  dispose();
});
