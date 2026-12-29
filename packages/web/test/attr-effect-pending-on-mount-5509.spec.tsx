/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import { For, Show, action, createOptimisticStore, createSignal, flush, refresh } from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("an element mounted while a prop's ternary condition is re-asked gets no attributes", async () => {
  // fake server: every ask waits until the test answers it by key
  const waits = new Map<string, ((v: any) => void)[]>();
  const ask = (key: string) =>
    new Promise<any>(res => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push(res);
    });
  const answer = async (key: string, v: any) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key);
    waits.delete(key);
    for (const r of rs) r(structuredClone(v));
    await tick();
  };
  let api: any;

  const Btn = (props: { n: number }) => (
    <button class="b" disabled={props.n >= 3}>
      right
    </button>
  );
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const [listAns] = createSignal<Card[] | null>(() => ask("list"), { loadingValue: null } as any);
    const [countAns] = createSignal<Card[] | null>(() => ask("count"), {
      loadingValue: null
    } as any);
    const [list, setList] = createOptimisticStore(
      () => listAns() ?? [],
      [] as Card[],
      { key: "id" } as any
    );

    // re-asks `countAns` once its write lands
    const bump = action(function* () {
      yield ask("bump");
      refresh(countAns);
    });
    // adds a row as a placeholder, then gives it the server's id
    const add = action(function* (title: string) {
      setList((rs: Card[]) => [...rs, { id: -1, title }]);
      const r = yield ask("add");
      setList((rs: Card[]) => rs.map(x => (x.id === -1 ? r : x)));
      refresh(listAns);
    });
    api = { bump, add };

    return (
      <ul>
        <For each={list}>
          {c => (
            <li>
              {c.title}
              <Show when={c.id > 0}>
                <Btn n={countAns() == null ? -1 : countAns()!.length} />
              </Show>
            </li>
          )}
        </For>
      </ul>
    );
  }, el);
  const buttons = () =>
    [...el.querySelectorAll("li")].map(li => {
      const b = li.querySelector("button");
      return (
        li.firstChild!.textContent +
        ":" +
        (b ? `${b.className || "(no class)"} ${b.disabled ? "disabled" : "enabled"}` : "-")
      );
    });

  await tick();
  await answer("list", [{ id: 1, title: "spec" }]);
  await answer("count", [{ id: 3 }, { id: 4 }, { id: 5 }]);
  expect(buttons()).toEqual(["spec:b disabled"]);
  api.bump();
  api.add("alpha");
  await tick();
  await answer("bump", {}); // re-asks count
  await answer("add", { id: 10, title: "alpha" }); // the row gets its id, so its button mounts
  // the new row's button should match its sibling (held or not, it reads the same count) ...
  expect(buttons()).toEqual(["spec:b disabled", "alpha:b disabled"]); // fails: "alpha:(no class) enabled"
});
