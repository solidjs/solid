/**
 * A keyed optimistic list on the execution engine: independent guesses, overlapping ones,
 * a reorder beside a refresh, confirmation, correction and rollback with row identity and
 * cleanup, and projections that read the list.
 */
import { expect, test } from "vitest";
import {
  action,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  resetErrorHalt,
  isPending,
  latest,
  mapArray,
  onCleanup,
  refresh,
  createMemo
} from "../../src/index.js";

type Row = { id: string; title: string; done?: boolean };
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
const defer = <T = void>() => {
  let ok!: (v: T) => void, no!: (e: any) => void;
  const p = new Promise<T>((a, b) => ((ok = a), (no = b)));
  p.catch(() => {});
  return { p, ok, no };
};

/** A keyed list over a server, with everything the screen shows logged once per change. */
function app(
  ids = "abc",
  more?: (todos: Row[], show: (name: string, fn: () => any) => void) => void
) {
  let db: Row[] = [...ids].map(id => ({ id, title: id }));
  const log: string[] = [];
  let n = 0;
  const asks: { ok: () => void; no: (e: any) => void }[] = [];
  let hold = false;
  let todos!: Row[],
    set!: (fn: (d: Row[]) => Row[] | void) => void,
    sync!: () => void,
    dispose!: () => void;
  const parts: Record<string, string> = {};
  let last = "";
  const frame = () => {
    const s = Object.values(parts).join(" | ");
    if (s !== last) log.push((last = s));
  };
  createRoot(d => {
    dispose = d;
    apps.push(d);
    [todos, set] = createOptimisticStore<Row[]>(
      () => {
        const f = defer<Row[]>();
        // The answer is what the server has when it answers.
        const ok = () => f.ok(db.map(r => ({ ...r })));
        if (hold) asks.push({ ok, no: f.no });
        else ok();
        return f.p;
      },
      [] as Row[],
      { key: "id" }
    ) as any;
    const cells = new Map<any, string>();
    const list = mapArray(
      () => todos,
      (r: Row) => {
        const me = { id: r.id, n: ++n };
        log.push(`+${me.id}${me.n}`);
        onCleanup(() => log.push(`-${me.id}${me.n}`));
        createRenderEffect(
          () => r.title + (r.done ? "*" : ""),
          v => void cells.set(me, v)
        );
        return me;
      }
    );
    createRenderEffect(
      () => list().slice(),
      v => void (rows = v)
    );
    let rows: any[] = [];
    Object.defineProperty(parts, "list", {
      enumerable: true,
      get: () => rows.map(m => cells.get(m)).join(",")
    });
    more?.(todos, (name, fn) => createRenderEffect(fn, v => void (parts[name] = `${name}:${v}`)));
  });
  const go = () => {
    flush();
    frame();
  };
  /** An action: guesses, waits for its server call, then asks again. */
  const act = (guess: () => void, server?: (db: Row[]) => Row[] | void) => {
    const call = defer();
    const done = action(function* () {
      guess();
      yield call.p;
      if (server) db = server(db) || db;
      refresh(todos as any);
    })();
    done.catch(() => log.push("!"));
    go();
    return {
      ok: async () => {
        call.ok();
        await settle();
        frame();
      },
      fail: async () => {
        call.no(new Error("no"));
        await settle();
        frame();
      }
    };
  };
  return {
    log,
    act,
    go,
    set: (fn: any) => set(fn),
    get todos() {
      return todos;
    },
    dispose,
    db: (fn: (db: Row[]) => Row[] | void) => {
      db = fn(db) || db;
    },
    refresh() {
      refresh(todos as any);
      go();
    },
    hold(v: boolean) {
      hold = v;
    },
    async answer(i = 0) {
      asks.splice(i, 1)[0].ok();
      await settle();
      frame();
    },
    async start() {
      flush();
      await settle();
      frame();
      log.push("--");
    },
    asks,
    out: () => log.slice(log.indexOf("--") + 1).join(" ")
  };
}
const at = (d: Row[], id: string) => d.find(r => r.id === id)!;
const edit = (id: string, f: Partial<Row>) => (db: Row[]) =>
  db.map(r => (r.id === id ? { ...r, ...f } : r));
/** What the screen shows, in order: rows, mounts (+), cleanups (-) and rejections (!).
 * The same as with the lane engine but for 3b and 3c, where a field the guess did not
 * touch shows with the refresh that brought it (#5234). */
const SHOWS: Record<string, string> = {
  "1 two rows, two holds, in order": "A,b,c A,B,c |p| -c3 -b2 -a1",
  "1b two rows, first fails": "A,b,c A,B,c ! a,B,c |p|",
  "2 same slot, two holds": "A1,b,c A2,b,c |p|",
  "2b same slot, second ends first and fails": "A1,b,c A2,b,c ! |q| A1,b,c",
  "3 reorder beside a held refresh, old order answers": "c,b,a |refresh|",
  "3b reorder beside a held refresh with a new row and an edit":
    "c,b,a +d4 c,B!,a |refresh| d,c,B!,a",
  "3c reorder guessed first, then a refresh is asked and answers":
    "c,b,a +d4 c,B!,a |refresh| d,c,B!,a",
  "4 add confirmed under its own key": "+d4 a,b,c,d",
  "4b add corrected": "+d4 a,b,c,d a,b,c,D (server)",
  "4c add fails": "+d4 a,b,c,d -d4 ! a,b,c",
  "4d add under a temporary id": "+t4 a,b,c,d +d5 -t4",
  "4e remove confirmed": "-b2 a,c",
  "4f remove fails": "-b2 a,c +b4 ! a,b,c",
  "4g reorder fails": "c,b,a ! a,b,c",
  "4h edit corrected": "A,b,c A (server),b,c",
  "5 two adds, two holds": "+x2 a,x +y3 a,x,y |p|",
  "5b edit one row while another hold reorders": "c,b,a c,b,a* |q|",
  "6 projection (count): edit confirmed": "a*,b,c | done:1 | total:3",
  "6b projection (count): edit fails": "a*,b,c | done:1 | total:3 ! a,b,c | done:0 | total:3",
  "6c projection (count): two holds": "a*,b,c | done:1 | total:3 -b2 a*,c | done:1 | total:2 |p|",
  "6 projection (list): edit confirmed": "a*,b,c | open:B,C",
  "6b projection (list): edit fails": "a*,b,c | open:B,C ! a,b,c | open:A,B,C",
  "6c projection (list): two holds": "a*,b,c | open:B,C -b2 a*,c | open:C |p|",
  "7 signal and store guessed together": "a,B,c | sel:B a,B,c | sel:a",
  "8 a refresh answers with the added row corrected, before the add ends":
    "+d4 a,b,c,d |refresh| a,b,c,D (server)",
  "8b a refresh answers, then the add fails and the server has no row":
    "+d4 a,b,c,d |refresh| -d4 ! a,b,c",
  "9 edit an added row under a second hold, first ends first": "+d2 a,d a,D |p|",
  "9b remove a row another hold edits": "a,B,c -b2 a,c |p| +b4 ! a,B,c",
  "9c two holds remove the same row, first ends without it": "-b2 a,c |p|"
};
const show = (name: string, s: string) => expect(s).toBe(SHOWS[name]);
const T = (name: string, fn: () => Promise<string>) =>
  test(name, async () => {
    resetErrorHalt();
    try {
      show(name, await fn());
    } finally {
      apps.splice(0).forEach(d => d());
    }
  });
const apps: (() => void)[] = [];

T("1 two rows, two holds, in order", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void (at(d, "a").title = "A")),
    edit("a", { title: "A" })
  );
  const q = a.act(
    () => a.set((d: Row[]) => void (at(d, "b").title = "B")),
    edit("b", { title: "B" })
  );
  await p.ok();
  a.log.push("|p|");
  await q.ok();
  a.dispose();
  return a.out();
});
T("1b two rows, first fails", async () => {
  const a = app();
  await a.start();
  const p = a.act(() => a.set((d: Row[]) => void (at(d, "a").title = "A")));
  const q = a.act(
    () => a.set((d: Row[]) => void (at(d, "b").title = "B")),
    edit("b", { title: "B" })
  );
  await p.fail();
  a.log.push("|p|");
  await q.ok();
  return a.out();
});
T("2 same slot, two holds", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void (at(d, "a").title = "A1")),
    edit("a", { title: "A1" })
  );
  const q = a.act(
    () => a.set((d: Row[]) => void (at(d, "a").title = "A2")),
    edit("a", { title: "A2" })
  );
  await p.ok();
  a.log.push("|p|");
  await q.ok();
  return a.out();
});
T("2b same slot, second ends first and fails", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void (at(d, "a").title = "A1")),
    edit("a", { title: "A1" })
  );
  const q = a.act(() => a.set((d: Row[]) => void (at(d, "a").title = "A2")));
  await q.fail();
  a.log.push("|q|");
  await p.ok();
  return a.out();
});
T("3 reorder beside a held refresh, old order answers", async () => {
  const a = app();
  await a.start();
  a.hold(true);
  a.refresh();
  const p = a.act(
    () => a.set((d: Row[]) => [d[2], d[1], d[0]]),
    db => [...db].reverse()
  );
  await a.answer();
  a.log.push("|refresh|");
  a.hold(false);
  await p.ok();
  return a.out();
});
T("3b reorder beside a held refresh with a new row and an edit", async () => {
  const a = app();
  await a.start();
  a.hold(true);
  a.db(db => [...(edit("b", { title: "B!" })(db) as Row[]), { id: "d", title: "d" }]);
  a.refresh();
  const p = a.act(
    () => a.set((d: Row[]) => [d[2], d[1], d[0]]),
    db => [...db].reverse()
  );
  await a.answer();
  a.log.push("|refresh|");
  a.hold(false);
  await p.ok();
  return a.out();
});
T("3c reorder guessed first, then a refresh is asked and answers", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => [d[2], d[1], d[0]]),
    db => [...db].reverse()
  );
  a.db(db => [...(edit("b", { title: "B!" })(db) as Row[]), { id: "d", title: "d" }]);
  a.refresh();
  await settle();
  a.go();
  a.log.push("|refresh|");
  await p.ok();
  return a.out();
});
T("4 add confirmed under its own key", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void d.push({ id: "d", title: "d" })),
    db => [...db, { id: "d", title: "d" }]
  );
  await p.ok();
  return a.out();
});
T("4b add corrected", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void d.push({ id: "d", title: "d" })),
    db => [...db, { id: "d", title: "D (server)" }]
  );
  await p.ok();
  return a.out();
});
T("4c add fails", async () => {
  const a = app();
  await a.start();
  const p = a.act(() => a.set((d: Row[]) => void d.push({ id: "d", title: "d" })));
  await p.fail();
  return a.out();
});
T("4d add under a temporary id", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void d.push({ id: "t", title: "d" })),
    db => [...db, { id: "d", title: "d" }]
  );
  await p.ok();
  return a.out();
});
T("4e remove confirmed", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void d.splice(1, 1)),
    db => db.filter(r => r.id !== "b")
  );
  await p.ok();
  return a.out();
});
T("4f remove fails", async () => {
  const a = app();
  await a.start();
  const p = a.act(() => a.set((d: Row[]) => void d.splice(1, 1)));
  await p.fail();
  return a.out();
});
T("4g reorder fails", async () => {
  const a = app();
  await a.start();
  const p = a.act(() => a.set((d: Row[]) => [d[2], d[1], d[0]]));
  await p.fail();
  return a.out();
});
T("4h edit corrected", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void (at(d, "a").title = "A")),
    edit("a", { title: "A (server)" })
  );
  await p.ok();
  return a.out();
});
T("5 two adds, two holds", async () => {
  const a = app("a");
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void d.push({ id: "x", title: "x" })),
    db => [...db, { id: "x", title: "x" }]
  );
  const q = a.act(
    () => a.set((d: Row[]) => void d.push({ id: "y", title: "y" })),
    db => [...db, { id: "y", title: "y" }]
  );
  await p.ok();
  a.log.push("|p|");
  await q.ok();
  return a.out();
});
T("5b edit one row while another hold reorders", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => [d[2], d[1], d[0]]),
    db => [...db].reverse()
  );
  const q = a.act(
    () => a.set((d: Row[]) => void (at(d, "a").done = true)),
    edit("a", { done: true })
  );
  await q.ok();
  a.log.push("|q|");
  await p.ok();
  return a.out();
});
const proj =
  (kind: "count" | "list") => (todos: Row[], show: (n: string, fn: () => any) => void) => {
    if (kind === "count") {
      const s = createProjection(
        (d: any) => {
          d.done = todos.filter(t => t.done).length;
          d.total = todos.length;
        },
        { done: 0, total: 0 }
      );
      show("done", () => s.done);
      show("total", () => s.total);
    } else {
      const s = createProjection(
        () => todos.filter(t => !t.done).map(t => ({ id: t.id, title: t.title.toUpperCase() })),
        [] as Row[]
      );
      show("open", () => s.map(r => r.title).join(","));
    }
  };
for (const kind of ["count", "list"] as const) {
  T(`6 projection (${kind}): edit confirmed`, async () => {
    const a = app("abc", proj(kind));
    await a.start();
    const p = a.act(
      () => a.set((d: Row[]) => void (at(d, "a").done = true)),
      edit("a", { done: true })
    );
    await p.ok();
    return a.out();
  });
  T(`6b projection (${kind}): edit fails`, async () => {
    const a = app("abc", proj(kind));
    await a.start();
    const p = a.act(() => a.set((d: Row[]) => void (at(d, "a").done = true)));
    await p.fail();
    return a.out();
  });
  T(`6c projection (${kind}): two holds`, async () => {
    const a = app("abc", proj(kind));
    await a.start();
    const p = a.act(
      () => a.set((d: Row[]) => void (at(d, "a").done = true)),
      edit("a", { done: true })
    );
    const q = a.act(
      () => a.set((d: Row[]) => void d.splice(1, 1)),
      db => db.filter(r => r.id !== "b")
    );
    await p.ok();
    a.log.push("|p|");
    await q.ok();
    return a.out();
  });
}
T("7 signal and store guessed together", async () => {
  let setSel!: any;
  const a = app("abc", (todos, show) => {
    const [sel, s] = createOptimistic("a");
    setSel = s;
    show("sel", () => {
      const r = todos.find(t => t.id === sel());
      return r && r.title;
    });
  });
  await a.start();
  const p = a.act(
    () => {
      setSel("b");
      a.set((d: Row[]) => void (at(d, "b").title = "B"));
    },
    edit("b", { title: "B" })
  );
  await p.ok();
  return a.out();
});
T("8 a refresh answers with the added row corrected, before the add ends", async () => {
  const a = app();
  await a.start();
  const p = a.act(() => a.set((d: Row[]) => void d.push({ id: "d", title: "d" })));
  a.db(db => [...db, { id: "d", title: "D (server)" }]);
  a.refresh();
  await settle();
  a.go();
  a.log.push("|refresh|");
  await p.ok();
  return a.out();
});
T("8b a refresh answers, then the add fails and the server has no row", async () => {
  const a = app();
  await a.start();
  const p = a.act(() => a.set((d: Row[]) => void d.push({ id: "d", title: "d" })));
  a.refresh();
  await settle();
  a.go();
  a.log.push("|refresh|");
  await p.fail();
  return a.out();
});
T("9 edit an added row under a second hold, first ends first", async () => {
  const a = app("a");
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void d.push({ id: "d", title: "d" })),
    db => [...db, { id: "d", title: "d" }]
  );
  const q = a.act(
    () => a.set((d: Row[]) => void (at(d, "d").title = "D")),
    edit("d", { title: "D" })
  );
  await p.ok();
  a.log.push("|p|");
  await q.ok();
  return a.out();
});
T("9b remove a row another hold edits", async () => {
  const a = app();
  await a.start();
  const p = a.act(
    () => a.set((d: Row[]) => void (at(d, "b").title = "B")),
    edit("b", { title: "B" })
  );
  const q = a.act(() => a.set((d: Row[]) => void d.splice(1, 1)));
  await p.ok();
  a.log.push("|p|");
  await q.fail();
  return a.out();
});
T("9c two holds remove the same row, first ends without it", async () => {
  const a = app();
  await a.start();
  const rm = (d: Row[]) => d.filter(r => r.id !== "b");
  const p = a.act(() => a.set(rm), rm);
  const q = a.act(() => a.set(rm), rm);
  await p.ok();
  a.log.push("|p|");
  await q.ok();
  return a.out();
});
