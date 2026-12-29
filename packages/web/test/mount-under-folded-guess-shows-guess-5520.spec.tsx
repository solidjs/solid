/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  Errored,
  For,
  Show,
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

test("a list mounted under a folded guess shows the guess, as the screen does (#5520)", async () => {
  const srv: Record<string, Card[]> = {
    todo: [
      { id: 1, title: "Write spec" },
      { id: 2, title: "Fix login" }
    ],
    doing: [
      { id: 3, title: "Review PR" },
      { id: 4, title: "Deploy" }
    ],
    done: [{ id: 5, title: "Kickoff" }]
  };
  const waits = new Map<string, ((v: any) => void)[]>();
  const ask = (key: string) =>
    new Promise<any>(res => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push(res);
    });
  const answer = (key: string): any => {
    const [n, rest] = key.split(":");
    const a = rest.split(",");
    if (n === "cards") return srv[a[0]];
    if (n === "move") {
      const id = Number(a[0]);
      const from = Object.keys(srv).find(k => srv[k].some(c => c.id === id))!;
      const c = srv[from].find(x => x.id === id)!;
      srv[from] = srv[from].filter(x => x.id !== id);
      srv[a[1]].splice(Number(a[2]), 0, c);
      return {};
    }
  };
  const land = async (key: string) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key + " in " + [...waits.keys()]);
    waits.delete(key);
    const v = answer(key);
    for (const r of rs) r(structuredClone(v));
    await tick();
  };
  let api: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const col = (name: string) => {
      const [ans] = createSignal<Card[] | null>(() => ask("cards:" + name), {
        loadingValue: null
      } as any);
      const [rows, setRows] = createOptimisticStore(
        () => ans() ?? [],
        [] as Card[],
        { key: "id" } as any
      );
      return { ans, rows, setRows };
    };
    const todo = col("todo"),
      doing = col("doing");
    const [sel, setSel] = createSignal<number | null>(null);
    const move = action(function* (c: Card, i: number, to: string, j: number) {
      try {
        if (to === "doing")
          doing.setRows((rs: Card[]) => rs.map((x, k) => (k === i ? rs[j] : k === j ? rs[i] : x)));
        else {
          doing.setRows((rs: Card[]) => rs.filter(x => x.id !== c.id));
          todo.setRows((rs: Card[]) => [...rs.slice(0, j), c, ...rs.slice(j)]);
        }
        yield ask(`move:${c.id},${to},${j}`);
      } catch {}
      refresh(todo.ans);
      refresh(doing.ans);
    });
    const idx = (id: number) => doing.rows.findIndex(x => x.id === id);
    api = {
      down: (id: number) => {
        const c = doing.rows[idx(id)];
        move({ ...c }, idx(id), "doing", idx(id) + 1);
      },
      left: (id: number) => {
        const c = doing.rows[idx(id)];
        move({ ...c }, idx(id), "todo", todo.rows.length);
      },
      setSel
    };
    return (
      <>
        <div id="doing">
          <Errored fallback={<p>error</p>}>
            <Show when={doing.ans() != null}>
              <For each={doing.rows}>
                {c => (
                  <p>
                    <span>#{c.id} </span>
                  </p>
                )}
              </For>
            </Show>
          </Errored>
        </div>
        <section id="detail">
          <Show when={sel() != null} fallback={<p>select</p>}>
            <Errored fallback={<p>can't show</p>}>
              <For each={todo.rows}>
                {c => (
                  <Show when={c.id === sel()}>
                    <h3>
                      #{c.id} {c.title}
                    </h3>
                    <p>in To do</p>
                  </Show>
                )}
              </For>
              <For each={doing.rows}>
                {c => (
                  <Show when={c.id === sel()}>
                    <h3>
                      #{c.id} {c.title}
                    </h3>
                    <p>in Doing</p>
                  </Show>
                )}
              </For>
            </Errored>
          </Show>
        </section>
      </>
    );
  }, el);
  const shot = () =>
    ["doing", "detail"].map(id => el.querySelector("#" + id)!.textContent).join(" | ");
  const log: string[] = [];
  await tick();
  await land("cards:doing");
  await land("cards:todo");
  log.push("loaded | " + shot());
  api.down(3);
  await tick();
  log.push("down #3 | " + shot());
  await land("move:3,doing,1");
  log.push("land move3 | " + shot());
  api.left(4);
  await tick();
  log.push("left #4 | " + shot());
  await land("cards:doing");
  log.push("land doing | " + shot());
  api.setSel(4);
  await tick();
  log.push("select #4 | " + shot());
  // #4 has been guessed out of Doing into To do; the Doing column itself shows only #3
  expect(el.querySelector("#doing")!.textContent).toBe("#3 ");
  // the detail should find #4 in To do only; it also shows an empty row from Doing
  expect(el.querySelector("#detail")!.textContent).toBe("#4 Deployin To do");
});
