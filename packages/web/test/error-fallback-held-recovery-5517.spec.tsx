/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  Errored,
  For,
  action,
  createOptimisticStore,
  createSignal,
  flush,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("an error fallback stays until the hold carrying its reader's recovery commits (#5517)", async () => {
  const waits = new Map<string, { res: (v: any) => void; rej: (e: any) => void }[]>();
  const ask = (key: string) =>
    new Promise<any>((res, rej) => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push({ res, rej });
    });
  const settle = async (key: string, v: any, ok = true) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key + " in " + [...waits.keys()]);
    waits.delete(key);
    for (const r of rs) ok ? r.res(structuredClone(v)) : r.rej(new Error("declined"));
    await tick();
  };
  let api: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const col = (name: string) => {
      const [ans] = createSignal<Card[] | null>(() => ask(name), { loadingValue: null } as any);
      const [rows, setRows] = createOptimisticStore(
        () => ans() ?? [],
        [] as Card[],
        { key: "id" } as any
      );
      return { name, ans, rows, setRows };
    };
    const todo = col("todo"),
      doing = col("doing");
    const without = (rs: Card[], id: number) => rs.filter(r => r.id !== id);
    const reorder = action(function* (row: Card, i: number) {
      todo.setRows((rs: Card[]) => [
        ...without(rs, row.id).slice(0, i),
        row,
        ...without(rs, row.id).slice(i)
      ]);
      try {
        yield ask("move");
      } catch {}
      refresh(todo.ans);
      refresh(doing.ans);
    });
    const retry = () => refresh(doing.ans);
    api = { reorder, retry };
    return (
      <>
        <div id="todo">
          <Errored fallback={<p>error</p>}>
            <>
              <For each={todo.rows}>
                {c => (
                  <p>
                    #{c.id}
                    <Errored fallback={<button disabled>right</button>}>
                      <button disabled={doing.ans() == null}>right</button>
                    </Errored>
                  </p>
                )}
              </For>
            </>
          </Errored>
        </div>
      </>
    );
  }, el);
  const buttons = () =>
    [...el.querySelectorAll("#todo p")].map(
      p =>
        p.textContent +
        ((p.querySelector("button") as HTMLButtonElement)?.disabled ? " off" : " ON")
    );
  await tick();
  await settle("doing", null, false); // Doing fails
  await settle("todo", [
    { id: 1, title: "a" },
    { id: 2, title: "b" }
  ]);
  expect(buttons()).toEqual(["#1right off", "#2right off"]);
  api.reorder({ id: 2, title: "b" }, 0);
  await tick(); // up #2
  await settle("move", {}); // accepted: re-asks To do and Doing
  api.retry();
  await tick(); // retry Doing (already re-asked)
  // Doing has no answer yet: every guard stays off (D-41)
  expect(buttons()).toEqual(["#2right off", "#1right off"]);
});
