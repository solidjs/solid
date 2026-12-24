// Optimistic regressions reported on main in December 2026, as signals only: the
// reports use stores and components, and `insert` below stands for the DOM. No
// fix came with them. Each was run on main before and after its fix.
import { expect, test as run } from "vitest";
import {
  action,
  createErrorBoundary,
  createLoadingBoundary,
  createEffect,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest,
  mapArray,
  onCleanup,
  refresh
} from "../src/index.js";
const same = (a: string[], b: string[]) => {
  if (a.join("|") !== b.join("|"))
    throw new Error(
      "\n" +
        a
          .map(
            (x, i) => (x === b[i] ? "    " : " != ") + x + (x === b[i] ? "" : "      WANT " + b[i])
          )
          .join("\n")
    );
};
/** Not right yet on this branch, by cause. */
const known: Record<string, string[]> = {
  // A list keeps one table of rows for all of its executions.
  "one row table": [
    "5578 a row the guess built",
    "5609 a row whose removal is undone while held stays",
    ...["one", "separate", "memo"].flatMap(b =>
      ["select first", "guess first"].map(o => `5623 list, ${b}, ${o}`)
    )
  ],
  // Through a memo, a source that is asked again counts as having no answer.
  "a memo over a quiet re-ask": [
    "5608 write beside a refresh, memo, refresh first",
    "5634 a memo made while its source is asked again, memo",
    "5634 a condition that turns to a list being re-asked",
    "5622 list",
    "5622 keyed",
    "5622 plain"
  ],
  "a taken-over execution's children are not checked": [
    "5597 memos made and read by the binding that shows them"
  ],
  "a frame waits on a row its own pass replaces": ["5623 keyed, memo, guess first"],
  "a boundary takes latest() for a plain read": [
    "5588 effect in the boundary, the hold it reads ahead of"
  ],
  "a first load joins the next action's hold (main too)": [
    "5610 a first load beside an unrelated action"
  ],
  "the landing of every hold is asked early": ["5597 a memo that asks its own question asks once"]
};
const gaps = new Set(Object.values(known).flat());
const test = (name: string, fn: () => Promise<void>) =>
  gaps.has(name) ? run.fails(name, fn) : run(name, fn);

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
const N = (name: string) => ({ name }) as any;
function app() {
  const waits: Record<string, any[]> = {},
    asked: string[] = [],
    live: any[] = [];
  let top = true;
  const inner = (fn: () => any) => {
    const was = top;
    top = false;
    try {
      return fn();
    } finally {
      top = was;
    }
  };
  const ask = (k: string) => (
    asked.push(k),
    new Promise<any>((r, j) => (waits[k] ??= []).push([r, j]))
  );
  const land = async (k: string, v?: any) => {
    const w = waits[k] ?? [];
    delete waits[k];
    for (const [r] of w) r(v);
    await tick();
  };
  const show = (k: string, fn: () => any) => {
    const cell: any = { k };
    if (top) live.push(cell);
    createRenderEffect(
      fn,
      v => {
        cell.v = v;
      },
      N("show-" + k)
    );
    return cell;
  };
  /** Puts what `fn` gives in the screen, as an insert does. */
  const insert = (fn: () => any) => {
    const cell: any = { k: "" };
    if (top) live.push(cell);
    createRenderEffect(
      () => {
        let v = fn();
        while (typeof v == "function") v = v();
        return v;
      },
      v => {
        cell.v = v;
      },
      N("ins")
    );
    return cell;
  };
  const text = (c: any): string =>
    Array.isArray(c)
      ? c.map(text).filter(Boolean).join(" ")
      : c && typeof c == "object"
        ? c.k
          ? c.k + ("v" in c ? "=" + c.v : "")
          : text(c.v)
        : "";
  const s = () => text(live);
  return { waits, ask, land, show, insert, inner, s, asked };
}
type R = { id: () => number; info: () => string; likes: () => number };
const rows: Record<string, (a: any, r: R) => any> = {
  one: (a, r) => [a.show("t", () => `${r.id()} ${r.info()} ${r.likes()}`)],
  separate: (a, r) => [a.show("t1", r.id), a.show("t2", r.info), a.show("t3", r.likes)],
  memo: (a, r) => {
    const line = createMemo(() => `${r.info()} ${r.likes()}`, N("line"));
    return [a.show("t1", r.id), a.show("t2", line)];
  }
};
const frames: Record<string, (a: any, r: R, body: () => any) => void> = {
  list: (a, r, body) =>
    a.insert(
      mapArray(
        () => [r.likes()],
        () => a.inner(body),
        N("list")
      )
    ),
  keyed: (a, r, body) => {
    const c = createMemo(() => r.likes() + 1, N("cond"));
    a.insert(createMemo(() => (c(), a.inner(body)), N("content")));
  }
};
for (const f of Object.keys(frames))
  for (const b of Object.keys(rows))
    for (const order of ["select first", "guess first"])
      test(`5623 ${f}, ${b}, ${order}`, async () => {
        const a = app();
        let select: any, like: any;
        createRoot(() => {
          const [id, setId] = createSignal(1, N("id"));
          const [likes, setLikes] = createOptimistic(0, N("likes"));
          const info = createMemo(() => a.ask("info" + id()), N("info"));
          select = setId;
          like = action(function* () {
            setLikes(n => n + 1);
            yield a.ask("like");
          });
          a.show("head", () => id() + ":" + likes());
          frames[f](a, { id, info, likes }, () => rows[b](a, { id, info, likes }));
        });
        const out: string[] = [];
        const st = () => {
          out.push(a.s());
        };
        await tick();
        await a.land("info1", "one");
        st();
        if (order[0] == "s") {
          select(2);
          await tick();
          st();
          like();
          await tick();
          st();
        } else {
          like();
          await tick();
          st();
          select(2);
          await tick();
          st();
        }
        like();
        await tick();
        st();
        await a.land("info2", "two");
        st();
        await a.land("like");
        st();
        const T = (id: number, i: string, l: number) =>
          `head=${id}:${l} ` +
          (b == "one"
            ? `t=${id} ${i} ${l}`
            : b == "memo"
              ? `t1=${id} t2=${i} ${l}`
              : `t1=${id} t2=${i} t3=${l}`);
        same(out, [
          T(1, "one", 0),
          order[0] == "s" ? T(1, "one", 0) : T(1, "one", 1),
          T(1, "one", 1),
          T(1, "one", 2),
          T(2, "two", 2),
          T(2, "two", 0)
        ]);
      });
test("5578 a row the guess built", async () => {
  const a = app();
  let select: any, like: any;
  createRoot(() => {
    const [id, setId] = createSignal(1, N("id"));
    const [count, setCount] = createOptimistic(0, N("count"));
    const info = createMemo(() => a.ask("info" + id()), N("info"));
    select = setId;
    like = action(function* () {
      setCount(n => n + 1);
      yield a.ask("like");
    });
    a.show("id", id);
    a.insert(
      mapArray(
        () => [count()],
        (n: any) => a.inner(() => [a.show("info", info), a.show("n", n)]),
        { keyed: false, name: "list" } as any
      )
    );
  });
  const out: string[] = [];
  const st = () => {
    out.push(a.s());
  };
  await tick();
  await a.land("info1", "one");
  like();
  await tick();
  st();
  select(2);
  await tick();
  st();
  await a.land("info2", "two");
  st();
  await a.land("like");
  st();
  same(out, ["id=1 info=one n=1", "id=1 info=one n=1", "id=2 info=two n=1", "id=2 info=two n=0"]);
});
for (const first of ["latest", "answer", "guess"])
  test("5588 fresh loading, " + first + " first", async () => {
    const a = app();
    let bump: any, mount: any;
    createRoot(() => {
      const [s, setS] = createSignal(0, N("s"));
      const [g, setG] = createOptimistic(0, N("g"));
      const [m, setM] = createSignal(false, N("mounted"));
      mount = () => setM(true);
      const n = createMemo(async () => {
        const v = latest(s);
        return a.ask("n" + v);
      }, N("n"));
      bump = action(function* () {
        setS(1);
        setG(1);
        yield a.ask("hold");
      });
      a.show("m", m);
      const sec = createMemo(
        () =>
          m()
            ? createLoadingBoundary(
                () =>
                  createMemo(
                    () =>
                      first == "latest"
                        ? `[${latest(s)}, ${n()}]`
                        : first == "answer"
                          ? `[${n()}, ${latest(s)}]`
                          : `[${g()}, ${n()}]`,
                    N("body")
                  ),
                () => "loading"
              )
            : "none",
        N("sec")
      );
      a.show("x", () => {
        let v: any = sec();
        while (typeof v == "function") v = v();
        return v;
      });
    });
    const out: string[] = [];
    const st = () => {
      out.push(a.s());
    };
    await tick();
    st();
    bump();
    await tick();
    st();
    mount();
    await tick();
    st();
    await a.land("n1", 1);
    st();
    await a.land("hold");
    st();
    same(out.slice(0, 4), [
      "m=false x=none",
      "m=false x=none",
      "m=true x=loading",
      "m=true x=[1, 1]"
    ]);
  });
for (const unrelated of [false, true])
  test(
    "5588 effect in the boundary, " +
      (unrelated ? "an unrelated action" : "the hold it reads ahead of"),
    async () => {
      const a = app();
      let bump: any, mount: any;
      createRoot(() => {
        const [s, setS] = createSignal(0, N("s"));
        const [m, setM] = createSignal(false, N("mounted"));
        mount = () => setM(true);
        const n = createMemo(async () => {
          const v = latest(s);
          return a.ask("n" + v);
        }, N("n"));
        bump = action(function* () {
          if (!unrelated) setS(1);
          yield a.ask("hold");
        });
        a.show("m", m);
        a.insert(
          createMemo(
            () =>
              m()
                ? createLoadingBoundary(
                    () =>
                      a.inner(() =>
                        a.show("x", () => (unrelated ? n() : `[${latest(s)}, ${n()}]`))
                      ),
                    () => a.inner(() => a.show("x", () => "loading"))
                  )
                : null,
            N("sec")
          )
        );
      });
      const out: string[] = [];
      const st = () => {
        out.push(a.s());
      };
      await tick();
      st();
      if (unrelated) {
        mount();
        await tick();
        bump();
        await tick();
      } else {
        bump();
        await tick();
        mount();
        await tick();
      }
      st();
      await a.land(unrelated ? "n0" : "n1", 1);
      st();
      await a.land("hold");
      st();
      const x = unrelated ? "x=1" : "x=[1, 1]";
      same(out, ["m=false", "m=true x=loading", "m=true " + x, "m=true " + x]);
    }
  );
test("5597 memos made and read by the binding that shows them", async () => {
  const a = app();
  let select: any, like: any;
  createRoot(() => {
    const [sel, setSel] = createSignal(1, N("sel"));
    const d = createMemo(() => a.ask("d" + sel()), N("d"));
    const [likes, setLikes] = createOptimistic(0, N("likes"));
    select = setSel;
    like = action(function* () {
      setLikes(n => n + 1);
      yield a.ask("like");
    });
    a.show("a", sel);
    a.show("b", likes);
    a.show("c", () => {
      const x = createMemo(() => d(), N("x")),
        y = createMemo(() => likes(), N("y"));
      return x() + "," + y();
    });
  });
  const out: string[] = [];
  const st = () => {
    out.push(a.s());
  };
  await tick();
  await a.land("d1", "one");
  st();
  like();
  await tick();
  st();
  select(2);
  await tick();
  st();
  await a.land("d2", "two");
  st();
  await a.land("like");
  st();
  same(out, [
    "a=1 b=0 c=one,0",
    "a=1 b=1 c=one,1",
    "a=1 b=1 c=one,1",
    "a=2 b=1 c=two,1",
    "a=2 b=0 c=two,0"
  ]);
});
// A source asked again (refresh) that still shows its answer, read through a memo or inline.
for (const memo of [true, false])
  for (const first of ["refresh first", "write first"])
    test(`5608 write beside a refresh, ${memo ? "memo" : "inline"}, ${first}`, async () => {
      const a = app();
      let set: any, again: any;
      createRoot(() => {
        const [q, setQ] = createSignal("", N("q"));
        set = setQ;
        const p = createMemo(() => a.ask("p"), N("p"));
        again = () => refresh(p);
        const f = () => p() + ":" + q();
        a.show("q", q);
        a.show("r", memo ? createMemo(f, N("f")) : f);
      });
      const out: string[] = [];
      const st = () => {
        out.push(a.s());
      };
      await tick();
      await a.land("p", "x");
      st();
      if (first[0] == "r") {
        again();
        await tick();
        set("a");
        await tick();
      } else {
        set("a");
        await tick();
        again();
        await tick();
      }
      st();
      await a.land("p", "x");
      st();
      same(out, ["q= r=x:", "q=a r=x:a", "q=a r=x:a"]);
    });
for (const how of ["memo", "inline"])
  test("5634 a memo made while its source is asked again, " + how, async () => {
    const a = app();
    let again: any, open: any;
    createRoot(() => {
      const p = createMemo(() => a.ask("p"), N("p"));
      const [o, setO] = createSignal(false, N("open"));
      open = () => setO(true);
      again = () => refresh(p);
      a.show("p", p);
      a.show("o", o);
      a.insert(
        createMemo(
          () =>
            o()
              ? a.inner(() =>
                  a.show(
                    "in",
                    how == "memo" ? createMemo(() => p() + "!", N("in")) : () => p() + "!"
                  )
                )
              : null,
          N("panel")
        )
      );
    });
    const out: string[] = [];
    const st = () => {
      out.push(a.s());
    };
    await tick();
    await a.land("p", "x");
    st();
    again();
    await tick();
    st();
    open();
    await tick();
    st();
    await a.land("p", "x");
    st();
    same(out, ["p=x o=false", "p=x o=false", "p=x o=true in=x!", "p=x o=true in=x!"]);
  });
for (const p of ["list", "keyed", "plain"])
  test("5622 " + p, async () => {
    const a = app();
    let add: any, remove: any, select: any;
    createRoot(() => {
      const [cards, setCards] = createOptimistic<number[]>(() => a.ask("cards"), N("cards"));
      const [sel, setSel] = createSignal<number | null>(null, N("sel"));
      select = setSel;
      const items = createMemo<number[]>(
        () => (sel() == null ? [] : a.ask("items" + sel())),
        N("items")
      );
      add = action(function* () {
        setCards(c => [...c, 9]);
        yield a.ask("add");
        refresh(cards);
      });
      remove = action(function* (id: number) {
        setCards(c => c.filter(x => x !== id));
        yield a.ask("remove");
      });
      a.show("head", () => `${cards().join()} | ${sel() ?? "-"}`);
      const Items = () =>
        a.inner(() => [
          a.insert(mapArray(items, (i: any) => a.inner(() => a.show("item", () => i)), N("rows")))
        ]);
      if (p == "list") {
        const m = mapArray(
          () => (sel() == null ? [] : [sel()!]),
          () => {
            const has = createMemo(() => cards().includes(sel()!), N("has"));
            const c = createMemo(() => (has() ? Items() : null), N("content"));
            return a.inner(() => a.insert(c));
          },
          N("sels")
        );
        a.insert(m);
      } else if (p == "keyed") {
        const k = createMemo(() => sel(), N("k"));
        const c = createMemo(() => {
          const id = k();
          if (id == null) return null;
          const has = createMemo(() => cards().includes(id), N("has"));
          return createMemo(() => (has() ? Items() : null), N("content"));
        }, N("outer"));
        a.insert(c);
      } else {
        const has = createMemo(() => sel() != null && cards().includes(sel()!), N("has"));
        const c = createMemo(() => (has() ? Items() : null), N("content"));
        a.insert(c);
      }
    });
    const out: string[] = [];
    const st = () => {
      out.push(a.s());
    };
    await tick();
    await a.land("cards", [1, 2, 3]);
    add();
    await tick();
    st();
    select(2);
    await tick();
    st();
    await a.land("add");
    st();
    await a.land("items2", [21]);
    st();
    select(3);
    await tick();
    st();
    remove(1);
    await tick();
    st();
    remove(9);
    await tick();
    st();
    await a.land("items3", [31]);
    st();
    same(out, [
      "head=1,2,3,9 | -",
      "head=1,2,3,9 | -",
      "head=1,2,3,9 | -",
      "head=1,2,3,9 | 2 item=21",
      "head=1,2,3,9 | 2 item=21",
      "head=2,3,9 | 2 item=21",
      "head=2,3 | 2 item=21",
      "head=2,3 | 3 item=31"
    ]);
  });
test("5634 a condition that turns to a list being re-asked", async () => {
  const a = app();
  let reload: any, remove: any, open: any;
  createRoot(() => {
    const done = createMemo<number[]>(() => a.ask("done"), N("done"));
    const [doing, setDoing] = createOptimistic<number[]>(() => a.ask("doing"), N("doing"));
    const [sh, setSh] = createSignal(false, N("shown"));
    open = () => setSh(true);
    reload = () => refresh(done);
    remove = action(function* (id: number) {
      setDoing(l => l.filter(x => x !== id));
      yield a.ask("remove");
    });
    a.show("list", () => doing().join());
    const c = createMemo(() => {
      if (!sh()) return "closed";
      const i = createMemo(() => doing().includes(4), N("inDoing")),
        d = createMemo(() => done().includes(4), N("inDone"));
      return createMemo(() => (i() || d() ? "here" : "gone"), N("cond"));
    }, N("panel"));
    a.show("panel", () => {
      let v: any = c();
      while (typeof v == "function") v = v();
      return v;
    });
  });
  const out: string[] = [];
  const st = () => {
    out.push(a.s());
  };
  await tick();
  await a.land("done", [5]);
  await a.land("doing", [3, 4]);
  reload();
  await tick();
  st();
  open();
  await tick();
  st();
  remove(4);
  await tick();
  st();
  await a.land("done", [5]);
  st();
  same(out, [
    "list=3,4 panel=closed",
    "list=3,4 panel=here",
    "list=3 panel=gone",
    "list=3 panel=gone"
  ]);
});
test("5597 a memo that asks its own question asks once", async () => {
  const a = app();
  let select: any, like: any;
  const asked: string[] = [];
  createRoot(() => {
    const [sel, setSel] = createSignal(1, N("sel"));
    const d = createMemo(() => a.ask("d" + sel()), N("d"));
    const [likes, setLikes] = createOptimistic(0, N("likes"));
    select = setSel;
    like = action(function* () {
      setLikes(n => n + 1);
      yield a.ask("like");
    });
    a.show("a", sel);
    a.show("b", likes);
    const m = createMemo(async () => {
      const q = `${d()},${likes()}`;
      asked.push(q);
      return q;
    }, N("m"));
    a.show("c", m);
  });
  const out: string[] = [];
  const st = () => {
    out.push(a.s());
  };
  await tick();
  await a.land("d1", "one");
  st();
  select(2);
  await tick();
  st();
  like();
  await tick();
  st();
  asked.length = 0;
  await a.land("d2", "two");
  st();
  same(out, ["a=1 b=0 c=one,0", "a=1 b=0 c=one,0", "a=1 b=1 c=one,1", "a=2 b=1 c=two,1"]);
  expect(asked).toEqual(["two,1"]);
});
test("5597 a function in the hole", async () => {
  const a = app();
  let select: any, like: any;
  createRoot(() => {
    const [sel, setSel] = createSignal(1, N("sel"));
    const d = createMemo(() => a.ask("d" + sel()), N("d"));
    const [likes, setLikes] = createOptimistic(0, N("likes"));
    select = setSel;
    like = action(function* () {
      setLikes(n => n + 1);
      yield a.ask("like");
    });
    a.show("a", sel);
    a.show("b", likes);
    a.insert(() => a.inner(() => [a.show("c", d), a.show("e", likes)]));
  });
  const out: string[] = [];
  const st = () => {
    out.push(a.s());
  };
  await tick();
  await a.land("d1", "one");
  st();
  like();
  await tick();
  st();
  select(2);
  await tick();
  st();
  await a.land("d2", "two");
  st();
  await a.land("like");
  st();
  same(out, [
    "a=1 b=0 c=one e=0",
    "a=1 b=1 c=one e=1",
    "a=1 b=1 c=one e=1",
    "a=2 b=1 c=two e=1",
    "a=2 b=0 c=two e=0"
  ]);
});

test("5609 a row whose removal is undone while held stays", async () => {
  const a = app();
  let set: any,
    remove: any,
    made = 0;
  const gone: number[] = [];
  createRoot(() => {
    const [ids, setIds] = createSignal([1, 2]);
    set = setIds;
    remove = action(function* () {
      setIds([1]);
      yield a.ask("remove");
    });
    a.insert(
      mapArray(ids, () =>
        a.inner(() => {
          const n = ++made;
          onCleanup(() => gone.push(n));
          return a.show("row", () => n);
        })
      )
    );
  });
  await tick();
  remove();
  await tick();
  set([1, 2]);
  await tick();
  await a.land("remove");
  expect([a.s(), gone]).toEqual(["row=1 row=2", []]);
});
test("5610 a first load beside an unrelated action", async () => {
  const a = app();
  let other: any;
  createRoot(() => {
    const data = createMemo(() => a.ask("data"));
    a.show(
      "x",
      createLoadingBoundary(
        () => {
          createRenderEffect(
            () => data(),
            () => {}
          );
          return "content";
        },
        () => "loading"
      )
    );
  });
  other = action(function* () {
    yield a.ask("other");
  });
  await tick();
  other();
  await tick();
  expect(a.s()).toBe("x=loading");
  await a.land("data", 1);
  expect(a.s()).toBe("x=content");
});
test("5639 two readers of a failed value agree under a guess", async () => {
  const a = app();
  let fail: any, guess: any, again: any, open: any;
  createRoot(() => {
    const [list, setList] = createOptimistic<number[]>(
      () =>
        new Promise<number[]>((r, j) => {
          a.waits.list = [[r, j]];
          fail = j;
        })
    );
    const [o, setO] = createSignal(false);
    open = setO;
    again = () => refresh(list);
    guess = action(function* () {
      setList(l => l.filter(x => x !== 5));
      yield a.ask("guess");
    });
    const read = () =>
      createErrorBoundary(
        () => list().join(),
        () => "failed"
      );
    a.show("one", read() as any);
    const two = createMemo(() => (o() ? read() : () => "closed"));
    a.show("two", () => (two() as any)());
  });
  await tick();
  await a.land("list", [3, 4, 5]);
  again();
  await tick();
  fail(new Error("no"));
  await tick();
  guess();
  await tick();
  open(true);
  await tick();
  // Which of the two is not settled (S-59 speaks of a store's rows); that they agree is (F-1).
  expect(["one=failed two=failed", "one=3,4 two=3,4"]).toContain(a.s());
});
test("5638 a placeholder and the server's row never show together", async () => {
  const a = app();
  let add: any, save: any;
  createRoot(() => {
    const [todo, setTodo] = createOptimistic<number[]>(() => a.ask("todo"));
    const [done] = createOptimistic<number[]>(() => a.ask("done"));
    a.show("todo", () => todo().join());
    a.show("done", () => done().join());
    add = action(function* () {
      setTodo(l => [...l, -1]);
      yield a.ask("add");
      refresh(todo);
    });
    save = action(function* () {
      yield a.ask("save");
      refresh(todo);
      refresh(done);
    });
  });
  await tick();
  await a.land("todo", [1]);
  await a.land("done", [5]);
  save();
  await tick();
  add();
  await tick();
  expect(a.s()).toBe("todo=1,-1 done=5");
  await a.land("add");
  await a.land("save");
  await a.land("todo", [1, 10]);
  expect(["todo=1,-1 done=5", "todo=1,10 done=5"]).toContain(a.s());
  await a.land("done", [5]);
  expect(a.s()).toBe("todo=1,10 done=5");
});
test("5637 an effect reads the rows the screen shows", async () => {
  const a = app();
  let edit: any;
  const seen: any = {};
  type Row = { id: number; who: string };
  const rows = (who = "-") => [1, 3, 4].map(id => ({ id, who: id === 3 ? who : "-" }));
  createRoot(() => {
    const [list, setList] = createOptimistic<Row[]>(() => a.ask("list"));
    const read = () =>
      list()
        .map(r => r.id + r.who)
        .join();
    const memo = createMemo(read);
    createEffect(read, v => {
      seen.direct = v;
    });
    createEffect(memo, v => {
      seen.memo = v;
    });
    edit = action(function* (k: string, f: (l: Row[]) => Row[]) {
      setList(f);
      yield a.ask(k);
      refresh(list);
    });
  });
  await tick();
  await a.land("list", rows());
  edit("close", (l: Row[]) => l.filter(r => r.id !== 1));
  await tick();
  edit("assign", (l: Row[]) => l.map(r => (r.id === 3 ? { ...r, who: "bob" } : r)));
  await tick();
  await a.land("assign");
  await a.land("list", rows("bob"));
  expect(seen).toEqual({ direct: "3bob,4-", memo: "3bob,4-" });
});
test("5611 linked guesses in overlapping saves end on the answers they had", async () => {
  const a = app();
  let save: any;
  createRoot(() => {
    const [x, setX] = createOptimistic<any>(() => a.ask("x"));
    const [y, setY] = createOptimistic<any>(() => a.ask("y" + x()));
    a.show("y", y);
    save = action(function* (i: number, j: number, n: number) {
      setX(i);
      setY(j);
      yield a.ask("save" + n);
    });
  });
  await tick();
  await a.land("x", 2);
  await a.land("y2", 3);
  save(510, 511, 1);
  await tick();
  await a.land("y510", 4);
  save(530, 531, 2);
  await tick();
  expect(a.s()).toBe("y=531");
  await a.land("save1");
  await a.land("y2", 3);
  await a.land("save2");
  for (const k of Object.keys(a.waits)) await a.land(k, 3);
  expect(a.s()).toBe("y=3");
});
test("5611 a write that reaches two linked guesses settles", async () => {
  const a = app();
  let set: any, save: any;
  createRoot(() => {
    const [s, setS] = createSignal(0);
    set = setS;
    const [x, setX] = createOptimistic<any>(() => a.ask("x" + s()));
    const [y, setY] = createOptimistic<any>(() => a.ask("y" + s() + x()));
    a.show("y", y);
    save = action(function* () {
      setY(520);
      setX(521);
      yield a.ask("save");
    });
  });
  await tick();
  await a.land("x0", 2);
  await a.land("y02", 1);
  save();
  await tick();
  set(1);
  await tick();
  expect(a.s()).toBe("y=520");
  for (let i = 0; i < 9; i++) for (const k of Object.keys(a.waits)) await a.land(k, k);
  expect(a.s()).toBe("y=y1x1");
});
