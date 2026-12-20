/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5493: a field guess on a keyed optimistic store row stays visible when a
// later list guess moves that row back to its truth index (D-33, D-34).
import { test, expect } from "vitest";
import { For, action, createOptimisticStore, createSignal, flush } from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("a field guess on a row stays visible when a later list guess moves that row", async () => {
  const waits: Record<string, ((v: any) => void)[]> = {};
  const ask = (key: string) => new Promise<any>(res => (waits[key] ??= []).push(res));
  const answer = async (key: string, v: any) => {
    const rs = waits[key] ?? [];
    if (!rs.length) throw new Error("not asked: " + key);
    waits[key] = [];
    for (const r of rs) r(structuredClone(v));
    await tick();
  };
  let api: any;
  const el = document.body.appendChild(document.createElement("div"));
  const dispose = render(() => {
    const [ans] = createSignal<Card[] | null>(() => ask("cards"), {
      loadingValue: null
    } as any);
    const [rows, setRows] = createOptimisticStore(
      () => ans() ?? [],
      [] as Card[],
      {
        key: "id"
      } as any
    );
    const write = action(function* (key: string, guess: () => void) {
      guess();
      yield ask(key);
    });
    api = { setRows, write };
    return (
      <ul>
        <For each={rows}>
          {r => (
            <li>
              {r.id} {r.title}
            </li>
          )}
        </For>
      </ul>
    );
  }, el);
  const shown = () => [...el.querySelectorAll("li")].map(x => x.textContent).join(" | ");
  const moved = (rs: Card[], id: number, index: number, row: Card) => {
    const rest = rs.filter(x => x.id !== id);
    return [...rest.slice(0, index), row, ...rest.slice(index)];
  };

  try {
    await tick();
    await answer("cards", [
      { id: 2, title: "Fix" },
      { id: 10, title: "Bravo" }
    ]);
    api.write("move 10 up", () =>
      api.setRows((rs: Card[]) => moved(rs, 10, 0, { id: 10, title: "Bravo" }))
    );
    await tick();
    api.write("rename 10", () =>
      api.setRows((s: Card[]) => {
        s[0].title = "Alpha";
      })
    );
    await tick();
    expect(shown()).toBe("10 Alpha | 2 Fix");
    const row10El = el.querySelectorAll("li")[0];
    api.write("move 2 up", () =>
      api.setRows((rs: Card[]) => moved(rs, 2, 0, { id: 2, title: "Fix" }))
    );
    await tick();
    expect(shown()).toBe("2 Fix | 10 Alpha");
    expect(el.querySelectorAll("li")[1]).toBe(row10El);
  } finally {
    dispose();
    el.remove();
  }
});
