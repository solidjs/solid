import {
  action,
  createEffect,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  mapArray,
  untrack
} from "../src/index.js";

let out: (() => void)[] = [];
const ask = (v: string) => new Promise<string>(r => out.push(() => r(v)));
const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};
const answer = async () => {
  for (const go of out.splice(0)) go();
  await settle();
};
const guess = (write: () => void) => {
  let end!: () => void;
  action(function* () {
    write();
    yield new Promise<void>(r => (end = r));
  })();
  flush();
  return () => end();
};
/** A component around content: one more memo between it and what built it. */
const wrapped = (body: () => void) => {
  const memo = createMemo(() => untrack(() => (body(), {})));
  createRenderEffect(memo, () => {});
};

afterEach(() => {
  out = [];
  flush();
});

it("an item written inside a guessed page keeps its own detail", async () => {
  const [page, setPage] = createOptimistic(1);
  const [item, setItem] = createSignal("a");
  const asked: string[] = [];
  let shown: any;
  const dispose = createRoot(dispose => {
    const pages = createMemo(() => {
      const view: any = { page: page() };
      const items = createMemo(() => {
        const row: any = { item: item() };
        wrapped(() => {
          const detail = createMemo(() => (asked.push(item()), ask("detail " + item())));
          createRenderEffect(detail, v => void (row.detail = v));
        });
        return row;
      });
      createRenderEffect(items, v => void (view.row = v));
      return view;
    });
    createRenderEffect(pages, v => void (shown = v));
    return dispose;
  });
  const screen = () => `${shown.page} ${shown.row.item} ${shown.row.detail}`;
  flush();
  await answer();
  expect(screen()).toBe("1 a detail a");

  const end = guess(() => setPage(2));
  await settle();
  asked.length = 0;
  setItem("b");
  flush();
  await settle();
  expect(screen()).toBe("1 a detail a");
  // F-9: the old item is not asked for again.
  expect(asked).not.toContain("a");

  await answer();
  // F-1: never the new item beside the old item's detail.
  expect(screen()).toBe("2 b detail b");

  end();
  await settle();
  await answer();
  expect(screen()).toBe("1 b detail b");
  dispose();
});

it("a panel rebuilt for its pending label reads the key on screen", async () => {
  const [key, setKey] = createSignal(1);
  const [text, setText] = createOptimistic("old");
  const screen: any = {};
  const dispose = createRoot(dispose => {
    const answers = [0, 1].map(i => createMemo(() => (i ? ask("answer " + i) : "answer " + i)));
    createRenderEffect(key, v => void (screen.key = v));
    const rows = createMemo(
      mapArray(
        () => [1],
        () => {
          wrapped(() => {
            const row = createMemo(() => ask("row " + key()));
            createRenderEffect(row, v => void (screen.row = v));
          });
          return {};
        }
      )
    );
    createRenderEffect(
      () => rows().slice(),
      () => {}
    );
    createRenderEffect(
      () => {
        const k = key();
        const panel: any = { key: k };
        if (isPending(answers[k])) return panel;
        wrapped(() => {
          const view = createMemo(() => answers[key()]() + " " + text());
          createRenderEffect(view, v => void (panel.view = v));
        });
        return panel;
      },
      v => void (screen.panel = v)
    );
    return dispose;
  });
  const shown = () => `${screen.key} ${screen.row} | ${screen.panel.key} ${screen.panel.view}`;
  flush();
  await answer();
  await answer();
  expect(shown()).toBe("1 row 1 | 1 answer 1 old");

  const end = guess(() => setText("new"));
  expect(shown()).toBe("1 row 1 | 1 answer 1 new");
  setKey(0);
  flush();
  expect(shown()).toBe("1 row 1 | 1 answer 1 new");
  await settle();
  expect(shown()).toBe("1 row 1 | 1 answer 1 new");

  await answer();
  expect(shown()).toBe("0 row 0 | 0 answer 0 new");
  end();
  await settle();
  expect(shown()).toBe("0 row 0 | 0 answer 0 old");
  dispose();
});

describe("an item written inside a guessed page that reads it directly", () => {
  /** `show` renders the detail's request; `o` is what the page shows of the item. */
  const mount = (show: (detail: () => string, o: any) => void) => {
    const [page, setPage] = createOptimistic(1);
    const [item, setItem] = createSignal("a");
    let shown: any;
    const dispose = createRoot(dispose => {
      const pages = createMemo(() => {
        const view: any = { page: page() };
        createRenderEffect(
          () => {
            const row: any = { item: item() };
            show(
              createMemo(() => ask("detail " + item())),
              row
            );
            return row;
          },
          v => void (view.row = v)
        );
        return view;
      });
      createRenderEffect(pages, v => void (shown = v));
      return dispose;
    });
    flush();
    return {
      setPage,
      setItem,
      dispose,
      screen: () => `${shown.page} ${shown.row.item} ${shown.row.detail}`
    };
  };

  it("waits for that item's detail", async () => {
    const { setPage, setItem, screen, dispose } = mount((detail, o) =>
      createRenderEffect(detail, v => void (o.detail = v))
    );
    await answer();
    expect(screen()).toBe("1 a detail a");

    const end = guess(() => setPage(2));
    await settle();
    setItem("b");
    flush();
    await settle();
    // F-2, F-7: not "2 b undefined".
    expect(screen()).toBe("1 a detail a");

    await answer();
    expect(screen()).toBe("2 b detail b");
    end();
    await settle();
    await answer();
    expect(screen()).toBe("1 b detail b");
    dispose();
  });

  it("shows at once when the detail has a fallback", async () => {
    const { setPage, setItem, screen, dispose } = mount((detail, o) =>
      createRenderEffect(
        createLoadingBoundary(detail, () => "loading"),
        v => void (o.detail = v)
      )
    );
    await answer();
    expect(screen()).toBe("1 a detail a");

    const end = guess(() => setPage(2));
    await settle();
    expect(screen()).toBe("2 a loading");
    setItem("b");
    flush();
    await settle();
    expect(screen()).toBe("2 b loading");
    await answer();
    expect(screen()).toBe("2 b detail b");
    end();
    await settle();
    await answer();
    dispose();
  });

  it("does not wait for a request only a user effect reads", async () => {
    const { setPage, setItem, screen, dispose } = mount((detail, o) =>
      createEffect(detail, v => void (o.detail = v))
    );
    await answer();
    const end = guess(() => setPage(2));
    await settle();
    setItem("b");
    flush();
    await settle();
    expect(screen()).toBe("2 b undefined");
    await answer();
    end();
    await settle();
    await answer();
    dispose();
  });
});
