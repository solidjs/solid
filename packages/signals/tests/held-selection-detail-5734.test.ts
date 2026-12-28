// #5734: content a held selection opens does not reveal ahead of the selection
// when an unrelated optimistic update is out (F-1, F-7, D-3, D-34).
import { expect, test } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

type Row = { id: number; n: number };

function setup(opts: { guessTodo?: boolean; keyed?: boolean; withRows?: boolean } = {}) {
  const waits: Record<string, ((v?: any) => void)[]> = {};
  const ask = (k: string) =>
    new Promise<any>(r => {
      (waits[k] ??= []).push(r);
    });
  const land = async (k: string, v?: any) => {
    for (const r of (waits[k] ?? []).splice(0)) r(v);
    await tick();
  };
  let select!: (id: number) => void, reload!: () => void, bump!: () => void;
  const seen: any = {};
  const dispose = createRoot(dispose => {
    const storeOpts = opts.keyed ? { key: "id" as const } : undefined;
    const [todo, setTodo] = createOptimisticStore<Row[]>(() => ask("todo"), [], storeOpts);
    const [done, setDone] = createOptimisticStore<Row[]>(() => ask("done"), [], storeOpts);
    const [selected, setSelected] = createSignal(0);
    select = setSelected;
    const items = createMemo<string>(() => (selected() ? ask("items") : "none"));
    reload = () => {
      refresh(todo);
      refresh(done);
    };
    bump = action(function* () {
      if (opts.guessTodo) {
        setTodo(l => [...l, { id: 9, n: 1 }]);
      } else {
        setDone(l => l.map(r => (r.id === 3 ? { ...r, n: 1 } : r)));
      }
      yield ask("bump");
    });
    const detail = createMemo(() => {
      if (!selected()) return () => "closed";
      const body = createMemo(() => {
        if (!done.some(r => r.id === selected())) return () => "none";
        const list = createLoadingBoundary(
          () => items(),
          () => "loading"
        );
        return () => selected() + ": " + list();
      });
      return () => body()();
    });
    createRenderEffect(
      () => selected(),
      v => {
        seen.id = v;
      }
    );
    createRenderEffect(
      () => [...todo, ...done].find(r => r.id === selected())?.n,
      () => {}
    );
    createRenderEffect(
      () => detail()(),
      v => {
        seen.detail = v;
      }
    );
    if (opts.withRows !== false) {
      createRenderEffect(
        () => [...todo, ...done].map(r => r.id + "/" + r.n).join(),
        v => {
          seen.rows = v;
        }
      );
    }
    return dispose;
  });
  return { land, select, reload, bump, seen, dispose };
}

const rows: Row[] = [
  { id: 3, n: 0 },
  { id: 5, n: 0 }
];

test("a detail does not open before the selection that opens it (todo settles before bump)", async () => {
  const { land, select, reload, bump, seen, dispose } = setup();
  try {
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows); // todo is still out
    select(5);
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/0,5/0" }); // held
    bump();
    await tick(); // a guess on card 3
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    await land("items", "items of 5");
    expect({ id: seen.id, detail: seen.detail }).toEqual({ id: 0, detail: "closed" });
    expect(seen.rows).toBe("3/1,5/0");
    // todo lands while bump is still out: selection and detail reveal together, guess stays
    await land("todo", [{ id: 1, n: 0 }]);
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "1/0,3/1,5/0" });
    // bump settles: guess reverts to truth
    await land("bump");
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "1/0,3/0,5/0" });
  } finally {
    dispose();
  }
});

test("bump settling before todo reverts the guess while keeping selection and detail held together", async () => {
  const { land, select, reload, bump, seen, dispose } = setup();
  try {
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows);
    select(5);
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/0,5/0" });
    bump();
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    await land("items", "items of 5");
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    // bump settles first: guess reverts, selection and detail stay held
    await land("bump");
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/0,5/0" });
    // todo settles: selection and detail reveal together
    await land("todo", []);
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "3/0,5/0" });
  } finally {
    dispose();
  }
});

test("todo settling before items reveals selection with loading fallback, then items", async () => {
  const { land, select, reload, bump, seen, dispose } = setup();
  try {
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows);
    select(5);
    await tick();
    bump();
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    await land("todo", []);
    expect(seen).toEqual({ id: 5, detail: "5: loading", rows: "3/1,5/0" });
    await land("items", "items of 5");
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "3/1,5/0" });
    await land("bump");
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "3/0,5/0" });
  } finally {
    dispose();
  }
});

test("selection and detail stay held without a separate rows reader", async () => {
  const { land, select, reload, bump, seen, dispose } = setup({ withRows: false });
  try {
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows);
    select(5);
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed" });
    bump();
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed" });
    await land("items", "items of 5");
    expect(seen).toEqual({ id: 0, detail: "closed" });
    await land("todo", []);
    expect(seen).toEqual({ id: 5, detail: "5: items of 5" });
    await land("bump");
    expect(seen).toEqual({ id: 5, detail: "5: items of 5" });
  } finally {
    dispose();
  }
});

test("keyed stores keep selection and detail held together beside an optimistic update", async () => {
  const { land, select, reload, bump, seen, dispose } = setup({ keyed: true });
  try {
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows);
    select(5);
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/0,5/0" });
    bump();
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    await land("items", "items of 5");
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    await land("todo", []);
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "3/1,5/0" });
    await land("bump");
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "3/0,5/0" });
  } finally {
    dispose();
  }
});

test("optimistic update on the pending list keeps selection and detail held together", async () => {
  const { land, select, reload, bump, seen, dispose } = setup({ guessTodo: true });
  try {
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows);
    select(5);
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/0,5/0" });
    bump();
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "9/1,3/0,5/0" });
    await land("items", "items of 5");
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "9/1,3/0,5/0" });
    // todo refresh and bump's guess share todo (D-33): entangled until bump settles
    await land("todo", []);
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "9/1,3/0,5/0" });
    await land("bump");
    expect(seen).toEqual({ id: 5, detail: "5: items of 5", rows: "3/0,5/0" });
  } finally {
    dispose();
  }
});
