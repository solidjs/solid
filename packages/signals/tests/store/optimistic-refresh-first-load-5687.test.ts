import { expect, it, onTestFinished } from "vitest";
import {
  action,
  createEffect,
  createMemo,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  refresh,
  type NoFn
} from "../../src/index.js";

async function settle() {
  await new Promise(resolve => setTimeout(resolve, 0));
  flush();
}

function request<T>() {
  let resolve!: (value: T) => void;
  return {
    ask: () => new Promise<T>(r => (resolve = r)),
    answer(value: T) {
      resolve(value);
      return settle();
    }
  };
}

async function setup<T extends object>(
  seed: NoFn<T>,
  row: (list: T) => string,
  effect = createRenderEffect,
  kind: "store" | "projection" | "optimistic" = "optimistic"
) {
  const users = request<string>();
  const lists = request<T>();
  const screen: string[] = [];
  const { user, list, setList } = createRoot(dispose => {
    onTestFinished(dispose);
    const user = createMemo(users.ask);
    const [list, setList] =
      kind === "projection"
        ? [createProjection<T>(lists.ask, seed)]
        : kind === "store"
          ? createStore<T>(lists.ask, seed)
          : createOptimisticStore<T>(lists.ask, seed);
    effect(
      () => user() && row(list),
      value => void screen.push(value)
    );
    return { user, list, setList };
  });
  await users.answer("Ann");
  refresh(user);
  await settle();
  async function load(value: T, userFirst = false) {
    if (userFirst) await users.answer("Bob");
    await lists.answer(value);
    if (!userFirst) await users.answer("Bob");
  }
  async function reload(value: T) {
    refresh(list);
    await settle();
    await lists.answer(value);
  }
  return { load, reload, list, setList, screen };
}

type List = { rows: string[] };
const first = (list: List) => list.rows[0];

for (const effect of [createRenderEffect, createEffect]) {
  it.each(["list", "user"])(
    `refreshes nested rows after a refresh during first load (${effect.name}, %s answers first)`,
    async firstAnswer => {
      const { load, reload, list, screen } = await setup({ rows: [] }, first, effect);
      await load({ rows: ["one"] }, firstAnswer === "user");
      await reload({ rows: ["two"] });
      expect.soft(screen).toEqual(["one", "two"]);
      expect.soft(list.rows[0]).toBe("two");

      await reload({ rows: ["three", "x"] });
      expect([...list.rows]).toEqual(["three", "x"]);
      expect(screen).toEqual(["one", "two", "three"]);
    }
  );
}

it.each(["store", "projection"] as const)("refreshes nested rows in a derived %s", async kind => {
  const { load, reload, list, screen } = await setup({ rows: [] }, first, createRenderEffect, kind);
  await load({ rows: ["one"] });
  expect.soft([...list.rows]).toEqual(["one"]);
  await reload({ rows: ["two"] });
  expect(screen).toEqual(["one", "two"]);
  expect([...list.rows]).toEqual(["two"]);
});

it("refreshes a nested object after a refresh during first load", async () => {
  const { load, reload, list, screen } = await setup({ row: { name: "" } }, s => s.row.name);
  await load({ row: { name: "one" } });
  await reload({ row: { name: "two" } });
  expect(screen).toEqual(["one", "two"]);
  expect(list.row.name).toBe("two");
});

it("refreshes a deeply nested array after a refresh during first load", async () => {
  const { load, reload, list, screen } = await setup(
    { group: { rows: [] as string[] } },
    s => s.group.rows[0]
  );
  await load({ group: { rows: ["one"] } });
  await reload({ group: { rows: ["two"] } });
  expect(screen).toEqual(["one", "two"]);
  expect([...list.group.rows]).toEqual(["two"]);
});

it("refreshes an array nested directly inside an optimistic list", async () => {
  const { load, reload, list, screen } = await setup([[] as string[]], s => s[0][0]);
  await load([["one"]]);
  await reload([["two"]]);
  expect(screen).toEqual(["one", "two"]);
  expect([...list[0]]).toEqual(["two"]);
});

it.each(["index", "list"])("keeps an optimistic %s edit until its action ends", async slot => {
  const { load, reload, list, setList, screen } = await setup({ rows: [] }, first);
  await load({ rows: ["one"] });

  const gate = Promise.withResolvers<void>();
  const done = action(function* () {
    setList!(draft => {
      if (slot === "index") draft.rows[0] = "guess";
      else draft.rows.unshift("guess");
    });
    yield gate.promise;
  })();
  await settle();
  expect.soft(screen).toEqual(["one", "guess"]);
  await reload({ rows: ["two"] });
  expect.soft([...list.rows]).toEqual(slot === "index" ? ["guess"] : ["guess", "one"]);
  expect.soft(screen.slice(1).every(value => value === "guess")).toBe(true);
  gate.resolve();
  await done;
  await settle();
  expect([...list.rows]).toEqual(["two"]);
  expect(screen.at(-1)).toBe("two");
});

it("a first read of unchanged nested rows does not hold an independent update", async () => {
  const gate = Promise.withResolvers<void>();
  const screen: string[] = [];
  const { setServer, show } = createRoot(dispose => {
    onTestFinished(dispose);
    const [server, setServer] = createSignal({ rows: ["one"] });
    const [list] = createOptimisticStore(server, { rows: [] as string[] });
    const [visible, show] = createSignal(false);
    const row = createMemo(() => (visible() ? list.rows[0] : "hidden"));
    createRenderEffect(row, value => void screen.push(value));
    return { setServer, show };
  });
  flush();
  const done = action(function* () {
    setServer({ rows: ["one"] });
    yield gate.promise;
  })();
  flush();
  show(true);
  flush();
  expect.soft(screen).toEqual(["hidden", "one"]);
  gate.resolve();
  await done;
});

it("keeps named properties beside the first nested array's rows", async () => {
  const page = (total: number, ...rows: string[]) => ({ rows: Object.assign(rows, { total }) });
  const { load, list, screen } = await setup(page(0), s => s.rows[0] + "/" + s.rows.total);
  await load(page(7, "one"));
  expect(screen).toEqual(["one/7"]);
  expect(list.rows.total).toBe(7);
});
