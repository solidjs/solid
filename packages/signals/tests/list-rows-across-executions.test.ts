/**
 * A list has one row per key. Each execution of the list (the screen's, the
 * base graph's, a hold's landing) has its own arrangement of those rows: which
 * are in, their order, their items and indexes, or the fallback.
 *
 * Read `b#2@1` as: row b, the second row made, whose index effect last saw 1.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Signals from "../src/index.js";

// Its own copy of the library for each case: a case that fails leaves holds open.
let {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest,
  mapArray,
  onCleanup,
  repeat
} = {} as typeof Signals;
beforeEach(async () => {
  vi.resetModules();
  ({
    action,
    createMemo,
    createOptimistic,
    createRenderEffect,
    createRoot,
    createSignal,
    flush,
    latest,
    mapArray,
    onCleanup,
    repeat
  } = await import("../src/index.js"));
});

const tick = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

function kit() {
  const log: string[] = [];
  const asks: Record<string, (() => void)[]> = {};
  let made = 0,
    now: any[] | null = null,
    stop: () => void = () => {};
  const k = {
    log,
    asked: {} as Record<string, number>,
    ask(key: string): Promise<string> {
      k.asked[key] = (k.asked[key] ?? 0) + 1;
      return new Promise(r => (asks[key] ??= []).push(() => r(key)));
    },
    async answer(key: string) {
      for (const go of asks[key]?.splice(0) ?? []) go();
      await tick();
    },
    /** An object row that records its index, and what else `more` adds. */
    row(more?: (o: any, item: any) => void) {
      return (x: any, i?: any) => {
        const item = typeof x === "function" ? x() : x;
        const id = `${item}#${++made}`;
        const o: any = { id, i: undefined };
        onCleanup(() => log.push(`-${id}`));
        if (typeof i === "function") createRenderEffect(i, v => void (o.i = v));
        more?.(o, item);
        return o;
      };
    },
    show(list: () => any) {
      createRenderEffect(list, v => void (now = v));
    },
    screen: () =>
      (now ?? [])
        .map(r => (typeof r === "object" ? r.id + (r.i === undefined ? "" : `@${r.i}`) : String(r)))
        .join(" "),
    cleaned: () => log.splice(0).join(" "),
    root(fn: () => void) {
      createRoot(d => {
        stop = d;
        fn();
      });
      flush();
    },
    dispose: () => stop()
  };
  return k;
}
type Kit = ReturnType<typeof kit>;

/** A request `setQ` asks again, on screen: what is written with it is held. */
function holder(k: Kit, name = "q") {
  const [q, setQ] = createSignal(0);
  const m = createMemo(() => k.ask(name + q()));
  createRenderEffect(m, () => {});
  return setQ;
}
/** An action that writes, stays open until told to end, then may write again. */
function gate(before: () => void, after?: () => void) {
  let end!: () => void;
  const run = action(function* () {
    before();
    yield new Promise<void>(r => (end = r));
    after?.();
  });
  return {
    start() {
      run();
      flush();
    },
    async end() {
      end();
      await tick();
    }
  };
}

describe("a held removal that is undone (#5609)", () => {
  const cases: [string, any, (v: any) => any][] = [
    ["keyed by identity", undefined, v => v],
    ["keyed by function", { keyed: (x: any) => x.k }, v => ({ k: v, toString: () => v })]
  ];
  for (const [name, options, item] of cases)
    it(`keeps the row on screen, ${name}`, async () => {
      const k = kit();
      let set: any, setQ: any;
      const [a, b, c] = ["a", "b", "c"].map(item);
      k.root(() => {
        const [list, s] = createSignal<any[]>([a, b, c]);
        set = s;
        setQ = holder(k);
        k.show(mapArray(list as any, k.row(), options));
      });
      await k.answer("q0");
      expect(k.screen()).toBe("a#1@0 b#2@1 c#3@2");
      set([a, c]);
      setQ(1);
      flush();
      expect(k.screen()).toBe("a#1@0 b#2@1 c#3@2");
      set([a, b, c]);
      flush();
      expect(k.screen()).toBe("a#1@0 b#2@1 c#3@2");
      await k.answer("q1");
      expect(k.screen()).toBe("a#1@0 b#2@1 c#3@2");
      expect(k.cleaned()).toBe("");
      // It is an ordinary row again: it follows its list and is cleaned up once.
      set([b, a]);
      flush();
      expect(k.screen()).toBe("b#2@0 a#1@1");
      expect(k.cleaned()).toBe("-c#3");
    });

  it("in the action that removed it, and what the row reads still updates", async () => {
    const k = kit();
    let set: any, setText: any;
    k.root(() => {
      const [list, s] = createSignal(["a", "b"]);
      const [text, t] = createSignal("one");
      set = s;
      setText = t;
      k.show(
        mapArray(
          list,
          k.row((o, x) => x === "b" && createRenderEffect(text, v => void (o.i = v)))
        )
      );
    });
    const g = gate(() => set(["a"]));
    g.start();
    set(["a", "b"]);
    flush();
    setText("two");
    flush();
    await g.end();
    expect(k.screen()).toBe("a#1@0 b#2@two");
    setText("three");
    flush();
    expect(k.screen()).toBe("a#1@0 b#2@three");
    expect(k.cleaned()).toBe("");
  });

  it("a write while the row was out of the hold's list reaches it", async () => {
    const k = kit();
    let set: any, setText: any;
    k.root(() => {
      const [list, s] = createSignal(["a", "b"]);
      const [text, t] = createSignal("one");
      set = s;
      setText = t;
      k.show(
        mapArray(
          list,
          k.row((o, x) => x === "b" && createRenderEffect(text, v => void (o.i = v)))
        )
      );
    });
    const g = gate(() => set(["a"]));
    g.start();
    setText("two");
    flush();
    expect(k.screen()).toBe("a#1@0 b#2@two");
    set(["a", "b"]);
    flush();
    await g.end();
    expect(k.screen()).toBe("a#1@0 b#2@two");
    expect(k.cleaned()).toBe("");
  });

  it("after the whole list was removed, and the held fallback goes", async () => {
    const k = kit();
    let set: any;
    k.root(() => {
      const [list, s] = createSignal(["a", "b"]);
      set = s;
      k.show(mapArray(list, k.row(), { fallback: () => k.row()("none") }));
    });
    const g = gate(() => set([]));
    g.start();
    expect(k.screen()).toBe("a#1@0 b#2@1");
    set(["a", "b"]);
    flush();
    await g.end();
    expect(k.screen()).toBe("a#1@0 b#2@1");
    expect(k.cleaned()).toBe("-none#3");
  });

  it("of repeat", async () => {
    const k = kit();
    let set: any;
    k.root(() => {
      const [n, s] = createSignal(3);
      set = s;
      k.show(repeat(n, k.row()));
    });
    const g = gate(() => set(1));
    g.start();
    expect(k.screen()).toBe("0#1 1#2 2#3");
    set(2);
    flush();
    await g.end();
    expect(k.screen()).toBe("0#1 1#2");
    expect(k.cleaned()).toBe("-2#3");
  });

  it("keeps each copy of a repeated item", async () => {
    const k = kit();
    let set: any;
    k.root(() => {
      const [list, s] = createSignal(["a", "a", "b"]);
      set = s;
      k.show(mapArray(list, k.row()));
    });
    const g = gate(() => set(["a", "b"]));
    g.start();
    set(["a", "a", "b"]);
    flush();
    await g.end();
    expect(k.screen()).toBe("a#1@0 a#2@1 b#3@2");
    expect(k.cleaned()).toBe("");
  });
});

// Content is cleaned up by the frame that stops showing it, and is not returned to:
// a guess on screen that removes a row disposes it. A held removal, which no frame
// has shown, disposes nothing (#5609).
describe("a guessed removal", () => {
  const guess = (k: Kit, items: string[], after?: (set: any) => void, options?: any) => {
    let g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, set] = createSignal(items);
      const [out, setOut] = createOptimistic("");
      k.show(mapArray(() => list().filter(x => x !== out()), k.row(), options));
      g = gate(() => setOut("b"), after && (() => after(set)));
    });
    return g;
  };

  it("taken back: the rows that stayed keep, and the removed one is made again", async () => {
    const k = kit();
    const g = guess(k, ["a", "b", "c"]);
    g.start();
    expect(k.screen()).toBe("a#1@0 c#3@1");
    expect(k.cleaned()).toBe("-b#2");
    await g.end();
    expect(k.screen()).toBe("a#1@0 b#4@1 c#3@2");
    expect(k.cleaned()).toBe("");
  });

  it("confirmed: the row is cleaned up as it leaves the screen, once", async () => {
    const k = kit();
    const g = guess(k, ["a", "b", "c"], set => set(["a", "c"]));
    g.start();
    expect(k.cleaned()).toBe("-b#2");
    await g.end();
    expect(k.screen()).toBe("a#1@0 c#3@1");
    expect(k.cleaned()).toBe("");
  });

  it("of repeated items: each copy is made again in its place", async () => {
    const k = kit();
    const g = guess(k, ["b", "a", "b", "a"]);
    g.start();
    expect(k.screen()).toBe("a#2@0 a#4@1");
    expect(k.cleaned()).toBe("-b#1 -b#3");
    await g.end();
    expect(k.screen()).toBe("b#5@0 a#2@1 b#6@2 a#4@3");
    expect(k.cleaned()).toBe("");
  });

  it("of everything: the fallback shows, and goes when it is taken back", async () => {
    const k = kit();
    const g = guess(k, ["b"], undefined, { fallback: () => k.row()("none") });
    g.start();
    expect(k.screen()).toBe("none#2");
    expect(k.cleaned()).toBe("-b#1");
    await g.end();
    expect(k.screen()).toBe("b#3@0");
    expect(k.cleaned()).toBe("-none#2");
  });

  it("of everything, confirmed: the fallback on screen stays", async () => {
    const k = kit();
    const g = guess(k, ["b"], set => set([]), { fallback: () => k.row()("none") });
    g.start();
    expect(k.screen()).toBe("none#2");
    await g.end();
    expect(k.screen()).toBe("none#2");
    expect(k.cleaned()).toBe("-b#1");
  });

  it("the list goes away under the guess: everything is cleaned up once", async () => {
    const k = kit();
    const g = guess(k, ["a", "b", "c"]);
    g.start();
    k.dispose();
    flush();
    expect(k.cleaned().split(" ").sort()).toEqual(["-a#1", "-b#2", "-c#3"]);
    await g.end();
    expect(k.cleaned()).toBe("");
  });
});

describe("a guessed addition", () => {
  it("over a held reorder: no row is made again, and indexes follow the screen", async () => {
    const k = kit();
    let set: any, setQ: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, s] = createSignal(["a", "b", "c"]);
      set = s;
      setQ = holder(k);
      const [front, setFront] = createOptimistic<string[]>([]);
      k.show(mapArray(() => [...front(), ...list()], k.row()));
      g = gate(() => setFront(["x"]));
    });
    await k.answer("q0");
    set(["c", "a", "b"]);
    setQ(1);
    flush();
    expect(k.screen()).toBe("a#1@0 b#2@1 c#3@2");
    g.start();
    expect(k.screen()).toBe("x#4@0 a#1@1 b#2@2 c#3@3");
    await k.answer("q1");
    expect(k.screen()).toBe("x#4@0 c#3@1 a#1@2 b#2@3");
    expect(k.cleaned()).toBe("");
    await g.end();
    expect(k.screen()).toBe("c#3@0 a#1@1 b#2@2");
    expect(k.cleaned()).toBe("-x#4");
  });

  it("confirmed: the row on screen stays, and asks once", async () => {
    const k = kit();
    let g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, set] = createSignal(["a"]);
      const [more, setMore] = createOptimistic<string[]>([]);
      k.show(
        mapArray(
          () => [...list(), ...more()],
          k.row((o, x) => {
            if (x !== "x") return;
            const data = createMemo(() => k.ask("data"));
            createRenderEffect(data, v => void (o.data = v));
          })
        )
      );
      g = gate(
        () => setMore(["x"]),
        () => set(["a", "x"])
      );
    });
    g.start();
    await k.answer("data");
    expect(k.screen()).toBe("a#1@0 x#2@1");
    await g.end();
    await k.answer("data");
    expect(k.screen()).toBe("a#1@0 x#2@1");
    expect(k.cleaned()).toBe("");
    expect(k.asked.data).toBe(1);
  });

  it("of the row a hold adds: it shows at the guess and stays when the hold lands", async () => {
    const k = kit();
    let set: any, setQ: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, s] = createSignal(["a"]);
      set = s;
      setQ = holder(k);
      const [more, setMore] = createOptimistic<string[]>([]);
      k.show(mapArray(() => [...new Set([...list(), ...more()])], k.row()));
      g = gate(() => setMore(["x"]));
    });
    await k.answer("q0");
    set(["a", "x"]);
    setQ(1);
    flush();
    expect(k.screen()).toBe("a#1@0");
    g.start();
    const shown = k.screen();
    expect(shown).toMatch(/^a#1@0 x#\d@1$/);
    await k.answer("q1");
    expect(k.screen()).toBe(shown);
    await g.end();
    expect(k.screen()).toBe(shown);
    // Whatever was made beside it is gone, and it is not.
    expect(k.cleaned()).not.toContain(shown.match(/x#\d/)![0]);
  });

  it("two guesses that end apart: the added row is made once", async () => {
    const k = kit();
    const g: ReturnType<typeof gate>[] = [];
    k.root(() => {
      const [list, set] = createSignal(["a", "b", "c"]);
      const [out, setOut] = createOptimistic("");
      const [more, setMore] = createOptimistic<string[]>([]);
      k.show(mapArray(() => [...list().filter(x => x !== out()), ...more()], k.row()));
      g[0] = gate(
        () => setOut("b"),
        () => set(v => v.filter(x => x !== "b"))
      );
      g[1] = gate(
        () => setMore(["x"]),
        () => set(v => [...v, "x"])
      );
    });
    g[0].start();
    g[1].start();
    expect(k.screen()).toBe("a#1@0 c#3@1 x#4@2");
    expect(k.cleaned()).toBe("-b#2");
    await g[0].end();
    expect(k.screen()).toBe("a#1@0 c#3@1 x#4@2");
    expect(k.cleaned()).toBe("");
    await g[1].end();
    expect(k.screen()).toBe("a#1@0 c#3@1 x#4@2");
    expect(k.cleaned()).toBe("");
  });

  it("a row that is not ready leaves the list and its rows as they were", async () => {
    const k = kit();
    let set: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, s] = createSignal(["a", "b"]);
      set = s;
      const [front, setFront] = createOptimistic<string[]>([]);
      const data = createMemo(() => k.ask("late"));
      k.show(
        mapArray(
          () => [...front(), ...list()],
          (x, i) => {
            if (x === "x") data();
            return k.row()(x, i);
          }
        )
      );
      g = gate(() => setFront(["y", "x"]));
    });
    g.start();
    expect(k.screen()).toBe("a#1@0 b#2@1");
    k.cleaned();
    await k.answer("late");
    expect(k.screen()).toMatch(/^y#\d@0 x#\d@1 a#1@2 b#2@3$/);
    k.cleaned();
    await g.end();
    expect(k.screen()).toBe("a#1@0 b#2@1");
    expect(k.cleaned().split(" ").length).toBe(2);
    set(["b"]);
    flush();
    expect(k.screen()).toBe("b#2@0");
    expect(k.cleaned()).toBe("-a#1");
  });
});

describe("rows by position", () => {
  const slot = (k: Kit) => (x: any, i: number) => {
    const o: any = { id: `r${i}`, i: undefined };
    createRenderEffect(x, v => void (o.i = v));
    onCleanup(() => k.log.push(`-r${i}`));
    return o;
  };

  it("show the items of the execution they are in", async () => {
    const k = kit();
    let set: any, setQ: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, s] = createSignal(["a", "b"]);
      set = s;
      setQ = holder(k);
      const [front, setFront] = createOptimistic<string[]>([]);
      k.show(mapArray(() => [...front(), ...list()], slot(k), { keyed: false }));
      g = gate(() => setFront(["x"]));
    });
    await k.answer("q0");
    set(["b", "a"]);
    setQ(1);
    flush();
    expect(k.screen()).toBe("r0@a r1@b");
    g.start();
    expect(k.screen()).toBe("r0@x r1@a r2@b");
    await k.answer("q1");
    expect(k.screen()).toBe("r0@x r1@b r2@a");
    await g.end();
    expect(k.screen()).toBe("r0@b r1@a");
    expect(k.cleaned()).toBe("-r2");
  });

  it("keyed by function: the item is the execution's too", async () => {
    const k = kit();
    let set: any, setQ: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [list, s] = createSignal([{ k: "a", t: 1 }]);
      set = s;
      setQ = holder(k);
      const [t, setT] = createOptimistic(0);
      k.show(
        mapArray(
          () => list().map(x => (t() ? { ...x, t: t() } : x)),
          x => {
            const o: any = { id: x().k, i: undefined };
            createRenderEffect(
              () => x().t,
              v => void (o.i = v)
            );
            return o;
          },
          { keyed: x => x.k }
        )
      );
      g = gate(() => setT(9));
    });
    await k.answer("q0");
    set([{ k: "a", t: 2 }]);
    setQ(1);
    flush();
    expect(k.screen()).toBe("a@1");
    g.start();
    expect(k.screen()).toBe("a@9");
    await k.answer("q1");
    expect(k.screen()).toBe("a@9");
    await g.end();
    expect(k.screen()).toBe("a@2");
  });
});

describe("repeat", () => {
  it("a held count and a guess: each index is made once", async () => {
    const k = kit();
    let set: any, setQ: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [n, s] = createSignal(2);
      set = s;
      setQ = holder(k);
      const [more, setMore] = createOptimistic(0);
      k.show(repeat(() => n() + more(), k.row()));
      g = gate(() => setMore(1));
    });
    await k.answer("q0");
    expect(k.screen()).toBe("0#1 1#2");
    set(4);
    setQ(1);
    flush();
    expect(k.screen()).toBe("0#1 1#2");
    g.start();
    const [zero, one, two] = k.screen().split(" ");
    expect([zero, one]).toEqual(["0#1", "1#2"]);
    await k.answer("q1");
    expect(k.screen().split(" ").slice(0, 3)).toEqual([zero, one, two]);
    const five = k.screen().split(" ");
    expect(five.length).toBe(5);
    await g.end();
    expect(k.screen().split(" ")).toEqual(five.slice(0, 4));
  });

  it("a guess that shrinks it, taken back", async () => {
    const k = kit();
    let g!: ReturnType<typeof gate>;
    k.root(() => {
      const [less, setLess] = createOptimistic(0);
      k.show(repeat(() => 3 - less(), k.row(), { fallback: () => k.row()("none") }));
      g = gate(() => setLess(3));
    });
    g.start();
    expect(k.screen()).toBe("none#4");
    expect(k.cleaned()).toBe("-0#1 -1#2 -2#3");
    await g.end();
    expect(k.screen()).toBe("0#5 1#6 2#7");
    expect(k.cleaned()).toBe("-none#4");
  });
});

describe("what a row reads", () => {
  it("a row made by a guess reads a held signal as the screen has it, then as it lands", async () => {
    const k = kit();
    let setText: any, setQ: any, g!: ReturnType<typeof gate>;
    k.root(() => {
      const [text, s] = createSignal("old");
      const [list, set] = createSignal(["a"]);
      setText = s;
      setQ = holder(k);
      const [more, setMore] = createOptimistic<string[]>([]);
      k.show(
        mapArray(
          () => [...list(), ...more()],
          k.row(o => {
            const t = createMemo(() => text());
            createRenderEffect(t, v => void (o.i = v));
          })
        )
      );
      g = gate(
        () => setMore(["x"]),
        () => set(["a", "x"])
      );
    });
    await k.answer("q0");
    setText("new");
    setQ(1);
    flush();
    g.start();
    expect(k.screen()).toBe("a#1@old x#2@old");
    await g.end();
    expect(k.screen()).toBe("a#1@old x#2@old");
    await k.answer("q1");
    expect(k.screen()).toBe("a#1@new x#2@new");
    expect(k.cleaned()).toBe("");
  });

  it("latest of a held list moves indexes ahead, and the hold lands on the same rows", async () => {
    const k = kit();
    let set: any, setQ: any;
    k.root(() => {
      const [list, s] = createSignal(["a", "b"]);
      set = s;
      setQ = holder(k);
      k.show(mapArray(() => latest(list), k.row()));
    });
    await k.answer("q0");
    set(["b", "a"]);
    setQ(1);
    flush();
    expect(k.screen()).toBe("b#2@0 a#1@1");
    await k.answer("q1");
    expect(k.screen()).toBe("b#2@0 a#1@1");
    expect(k.cleaned()).toBe("");
  });

  it("a list inside a row goes and is made again with its row", async () => {
    const k = kit();
    let g!: ReturnType<typeof gate>;
    k.root(() => {
      const [out, setOut] = createOptimistic("");
      const inner = (o: any) => {
        const cells = mapArray(() => ["p", "q"], k.row());
        createRenderEffect(cells, v => void (o.i = v.map((c: any) => c.id).join("+")));
      };
      k.show(
        mapArray(
          () => ["a", "b"].filter(x => x !== out()),
          x => k.row(inner)(x)
        )
      );
      g = gate(() => setOut("a"));
    });
    const start = k.screen();
    g.start();
    expect(k.screen()).toBe(start.split(" ")[1]);
    expect(k.cleaned()).toBe("-q#3 -p#2 -a#1");
    await g.end();
    expect(k.screen()).toBe("a#7@p#8+q#9 " + start.split(" ")[1]);
    expect(k.cleaned()).toBe("");
  });
});

describe("several holds and guesses over one list", () => {
  it("a guess keeps a row two held writes let go", async () => {
    const k = kit();
    let set: any, setQ: any, add: any;
    k.root(() => {
      const [list, s] = createSignal(["a", "c", "d", "e"]);
      const [more, m] = createOptimistic<string[]>([]);
      [set, add] = [s, m];
      setQ = holder(k);
      k.show(mapArray(() => [...list(), ...more()], k.row()));
    });
    await k.answer("q0");
    for (const [i, v] of [
      ["a", "b", "e"],
      ["d", "b"]
    ].entries()) {
      set(v);
      setQ(i + 1);
      flush();
    }
    const g = gate(() => add(["x"]));
    g.start();
    expect(k.screen()).toMatch(/^a#1@0 c#2@1 d#3@2 e#4@3 x#\d+@4$/);
    expect(k.cleaned()).toBe("");
    await g.end();
    expect(k.screen()).toBe("a#1@0 c#2@1 d#3@2 e#4@3");
  });

  it("the same with repeat", async () => {
    const k = kit();
    let set: any, setQ: any, add: any;
    k.root(() => {
      const [n, s] = createSignal(2);
      const [more, m] = createOptimistic(0);
      [set, add] = [s, m];
      setQ = holder(k);
      k.show(repeat(() => n() + more(), k.row()));
    });
    await k.answer("q0");
    const g = gate(
      () => add(1),
      () => set(5)
    );
    g.start();
    await g.end();
    expect(k.cleaned()).toBe("");
    const all = k.screen();
    expect(all.split(" ").length).toBe(5);
    set(4);
    setQ(1);
    flush();
    expect(k.screen()).toBe(all);
    expect(k.cleaned()).toBe("");
  });

  it("a row let go and taken back where it was has its index", async () => {
    const k = kit();
    let set: any, setQ: any;
    k.root(() => {
      const [list, s] = createSignal(["d", "a", "b", "e"]);
      set = s;
      setQ = holder(k);
      k.show(mapArray(list, k.row()));
    });
    await k.answer("q0");
    for (const [i, v] of [
      ["e", "a"],
      ["a", "d"],
      ["b", "a", "d", "e"]
    ].entries()) {
      set(v);
      setQ(i + 1);
      flush();
    }
    expect(k.screen()).toBe("d#1@0 a#2@1 b#3@2 e#4@3");
    for (let i = 1; i < 4; i++) await k.answer("q" + i);
    expect(k.screen()).toBe("b#3@0 a#2@1 d#1@2 e#4@3");
  });

  it("a row a hold made shows its content when the guess hiding it ends", async () => {
    const k = kit();
    let texts: string[] = [];
    let set: any, setQ: any, hide: any;
    k.root(() => {
      const [list, s] = createSignal(["c", "a"]);
      const [out, o] = createOptimistic("");
      [set, hide] = [s, o];
      setQ = holder(k);
      const items = createMemo(() => latest(list).filter(v => v !== out()));
      const rows = mapArray(
        items,
        (x: any) => {
          const o = { text: "never" };
          createRenderEffect(x, (v: any) => void (o.text = v));
          return o;
        },
        { keyed: false } as any
      );
      createRenderEffect(rows as any, (v: any[]) => void (texts = v as any));
    });
    await k.answer("q0");
    const screen = () => (texts as any[]).map(o => o.text).join();
    const g = gate(() => hide("a"));
    g.start();
    set(["c", "a", "b", "d"]);
    setQ(1);
    flush();
    expect(screen()).toBe("c,b,d");
    set(["b", "e"]);
    await tick();
    set(["a", "b", "c"]);
    setQ(2);
    await tick();
    expect(screen()).toBe("b,c");
    await g.end();
    expect(screen()).toBe("a,b,c");
  });

  it("latest of a held list by position shows its items", async () => {
    const k = kit();
    const texts: string[] = [];
    let set: any, setQ: any;
    k.root(() => {
      const [list, s] = createSignal(["b", "c"]);
      set = s;
      setQ = holder(k);
      const rows = mapArray(
        () => latest(list),
        (x: any, i) => {
          createRenderEffect(x, (v: any) => void (texts[i] = v));
          return i;
        },
        { keyed: false } as any
      );
      createRenderEffect(rows, () => {});
    });
    await k.answer("q0");
    set(["x", "y"]);
    setQ(1);
    flush();
    expect(texts.join()).toBe("x,y");
  });
});

it("a guess equal to the held answer shows it each time", async () => {
  const k = kit();
  const seen: number[] = [];
  let set: any, setQ: any, guess: any;
  k.root(() => {
    const [src, s] = createSignal(1);
    const [shown, g] = createOptimistic(() => src());
    [set, guess] = [s, g];
    setQ = holder(k);
    createRenderEffect(shown, v => void seen.push(v));
  });
  await k.answer("q0");
  set(2);
  setQ(1);
  flush();
  for (const v of [3, 2, 3, 2]) {
    gate(() => guess(v)).start();
    await tick();
  }
  expect(seen).toEqual([1, 3, 2, 3, 2]);
});
