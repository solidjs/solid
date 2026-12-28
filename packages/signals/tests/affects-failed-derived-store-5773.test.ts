import { afterEach, expect, test } from "vitest";
import {
  action,
  affects,
  createMemo,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  flush,
  isPending,
  refresh
} from "../src/index.js";

// A derived store whose fetch failed: `affects` on it marks it pending until the
// retry answers, as `affects` on the memo under it does (D-23).

type Row = { sku: string };
let dispose = () => {};
afterEach(() => dispose());

const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

function setup(form: "projection" | "optimistic" | "own fetch") {
  const flights: { land: (v: Row[]) => void; fail: (e: unknown) => void }[] = [];
  const fetchRows = () => new Promise<Row[]>((land, fail) => flights.push({ land, fail }));
  let src!: () => Row[], rows!: Row[];
  const log: boolean[] = [];
  createRoot(d => {
    dispose = d;
    src = createMemo(fetchRows);
    rows =
      form === "own fetch"
        ? createProjection<Row[]>(fetchRows, [], { key: "sku" })
        : form === "optimistic"
          ? createOptimisticStore<Row[]>(() => src(), [], { key: "sku" })[0]
          : createProjection<Row[]>(() => src(), [], { key: "sku" });
  });
  return {
    rows,
    log,
    // `own fetch` leaves the memo's flight first in the list: settle them all.
    settle: async (ok: boolean) => {
      for (const f of flights.splice(0)) ok ? f.land([{ sku: "a" }]) : f.fail(new Error("offline"));
      await tick();
    },
    // Mounted once the store has an answer, as an error fallback is.
    watch: () => {
      const prev = dispose;
      createRoot(d => {
        dispose = () => (d(), prev());
        createRenderEffect(
          () => isPending(() => rows.length),
          v => void (v !== log.at(-1) && log.push(v))
        );
      });
      flush();
    },
    reload: () => refresh(form === "own fetch" ? (rows as any) : src)
  };
}

for (const form of ["projection", "optimistic", "own fetch"] as const) {
  for (const key of [undefined, "length"] as const)
    for (const order of ["affects first", "refresh first"])
      test(`${form}, ${key ?? "whole store"}, ${order}: pending until the retry answers`, async () => {
        const s = setup(form);
        await tick();
        await s.settle(false);
        s.watch();
        expect(s.log).toEqual([false]);
        const declare = () => (key ? affects(s.rows, key) : affects(s.rows));
        action(function* () {
          if (order === "affects first") declare();
          s.reload();
          if (order !== "affects first") declare();
        })();
        await tick();
        expect(s.log).toEqual([false, true]);
        await s.settle(true);
        expect(s.log).toEqual([false, true, false]);
        expect(s.rows.length).toBe(1);
      });

  test(`${form}: a retry that fails again ends the wait`, async () => {
    const s = setup(form);
    await tick();
    await s.settle(false);
    s.watch();
    action(function* () {
      affects(s.rows);
      s.reload();
    })();
    await tick();
    await s.settle(false);
    expect(s.log).toEqual([false, true, false]);
  });

  test(`${form}: a reload that failed after an answer`, async () => {
    const s = setup(form);
    await tick();
    await s.settle(true);
    s.reload();
    await tick();
    await s.settle(false);
    s.watch();
    action(function* () {
      affects(s.rows);
      s.reload();
    })();
    await tick();
    expect(s.log).toEqual([false, true]);
    await s.settle(true);
    expect(s.log).toEqual([false, true, false]);
  });
}

test("without a declaration the retry stays quiet", async () => {
  const s = setup("projection");
  await tick();
  await s.settle(false);
  s.watch();
  s.reload();
  await tick();
  await s.settle(true);
  expect(s.log).toEqual([false]);
});
