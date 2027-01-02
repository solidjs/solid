import {
  action,
  affects,
  createEffect,
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  flush,
  isPending,
  refresh
} from "../src/index.js";
import { expect, it } from "vitest";

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  flush();
};

it("a retry after two failures doesn't run a user effect with undefined", async () => {
  const listAsks: { no(e: Error): void }[] = [],
    countAsks: { ok(v: number): void }[] = [],
    seen: unknown[] = [];
  let list!: () => string, count!: () => number;
  createRoot(() => {
    list = createMemo(() => new Promise<string>((_, no) => listAsks.push({ no })));
    count = createMemo(() => new Promise<number>(ok => countAsks.push({ ok })));
    createEffect(list, {
      effect: v => {
        seen.push(v);
      },
      error: () => {
        seen.push("error");
      }
    });
    createRenderEffect(
      createErrorBoundary(list, () => (isPending(list) ? "asking" : "failed")),
      () => {}
    );
    createRenderEffect(count, () => {});
  });
  const update = action(function* () {
    refresh(list);
    refresh(count);
  });
  const retry = action(function* () {
    affects(list);
    refresh(list);
  });

  flush();
  countAsks[0].ok(1);
  await settle();
  listAsks[0].no(new Error("offline"));
  await settle();
  update();
  await settle();
  listAsks[1].no(new Error("offline"));
  await settle();
  retry();
  await settle();
  countAsks[1].ok(2);
  await settle();

  // no answer has ever come
  expect(seen).not.toContain(undefined);
});

// The same page, every outcome and landing order: an error the retry took back
// never runs the effect, with an old value or none.
for (const first of ["ok", "no"])
  for (const second of ["ok", "no"])
    for (const third of ["ok", "no"])
      for (const countFirst of [true, false])
        for (const memo of [true, false])
          it(`runs only for the answers shown: ${first}, ${second}, ${third}, ${countFirst ? "count" : "list"} lands first${memo ? ", through a memo" : ""}`, async () => {
            const listAsks: { ok(v: string): void; no(e: Error): void }[] = [],
              countAsks: ((v: number) => void)[] = [],
              seen: unknown[] = [];
            let list!: () => string, count!: () => number;
            const answer = (i: number, how: string) =>
              how === "ok" ? listAsks[i].ok(`v${i}`) : listAsks[i].no(new Error(`e${i}`));
            createRoot(() => {
              list = createMemo(() => new Promise<string>((ok, no) => listAsks.push({ ok, no })));
              count = createMemo(() => new Promise<number>(ok => countAsks.push(ok)));
              const shown = memo ? createMemo(() => list()) : list;
              createEffect(shown, {
                effect: v => {
                  seen.push(v);
                },
                error: e => {
                  seen.push((e as Error).message);
                }
              });
              createRenderEffect(
                createErrorBoundary(shown, () => (isPending(shown) ? "asking" : "failed")),
                () => {}
              );
              createRenderEffect(count, () => {});
            });
            const update = action(function* () {
              refresh(list);
              refresh(count);
            });
            const retry = action(function* () {
              affects(list);
              refresh(list);
            });
            flush();
            countAsks[0](1);
            await settle();
            answer(0, first);
            await settle();
            update();
            await settle();
            answer(1, second);
            await settle();
            retry();
            await settle();
            if (countFirst) countAsks[1](2);
            else answer(2, third);
            await settle();
            if (countFirst) answer(2, third);
            else countAsks[1](2);
            await settle();
            await settle();
            expect(seen).toEqual([first === "ok" ? "v0" : "e0", third === "ok" ? "v2" : "e2"]);
          });
