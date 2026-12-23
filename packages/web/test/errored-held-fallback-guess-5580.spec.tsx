/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5580: an error a hold stages switches `<Errored>` to its fallback inside that
 * hold only (D-41). The content is still the screen's, so a guess in it shows
 * at once (F-6), and the error does not show before the hold lands.
 */
import { afterEach, describe, expect, test } from "vitest";
import {
  action,
  createOptimistic,
  createSignal,
  Errored,
  flush,
  For,
  refresh,
  Show
} from "solid-js";
import { render, type JSX } from "@solidjs/web";

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.textContent = "";
});

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Row = { id: number };
type Col = { answer: Row[] | null; rows: Row[] };

const bodies: Record<string, (p: Col) => JSX.Element> = {
  "<For> in <Show>": p => (
    <Show when={p.answer !== null} fallback="loading">
      <For each={p.rows}>{r => <i>#{r.id}</i>}</For>
    </Show>
  ),
  "text in <Show>": p => (
    <Show when={p.answer !== null} fallback="loading">
      {p.rows.map(r => `#${r.id}`).join("")}
    </Show>
  )
};

/** "doing" shows row 4; its re-ask has failed, held by "done"'s still in flight. */
async function heldFailure(body: (p: Col) => JSX.Element) {
  const waits: Record<string, [(v: any) => void, (e: any) => void][]> = {};
  const ask = (k: string) =>
    new Promise<any>((yes, no) => {
      (waits[k] ??= []).push([yes, no]);
    });
  const land = async (k: string, v?: unknown) => {
    for (const [yes] of waits[k].splice(0)) yes(v);
    await tick();
  };
  const fail = async (k: string) => {
    for (const [, no] of waits[k].splice(0)) no(new Error("declined"));
    await tick();
  };
  let move!: (id: number, to: string) => unknown;
  let add!: (id: number) => unknown;
  const el = document.body.appendChild(document.createElement("div"));
  dispose = render(() => {
    const col = (k: string) => {
      const [answer] = createSignal<Row[] | null>(() => ask(k), { loadingValue: null } as any);
      const [rows, setRows] = createOptimistic<Row[]>(() => answer() ?? []);
      return { answer, rows, setRows };
    };
    const cols: Record<string, ReturnType<typeof col>> = {
      todo: col("todo"),
      doing: col("doing"),
      done: col("done")
    };
    move = action(function* (id: number, to: string) {
      cols.doing.setRows(d => d.filter(x => x.id !== id));
      cols[to].setRows(d => [...d, { id }]);
      try {
        yield ask("save");
      } catch {}
      for (const k in cols) refresh(cols[k].answer);
    });
    add = action(function* (id: number) {
      cols.doing.setRows(d => [...d, { id }]);
      yield ask("save");
    });
    const Section = (p: Col) => (
      <section>
        <Errored fallback="error">
          <h2>{p.rows.length}</h2>
          {body(p)}
        </Errored>
      </section>
    );
    return (
      <>
        <Section answer={cols.todo.answer()} rows={cols.todo.rows()} />
        <Section answer={cols.doing.answer()} rows={cols.doing.rows()} />
        <Section answer={cols.done.answer()} rows={cols.done.rows()} />
      </>
    );
  }, el);
  const doing = () => el.querySelectorAll("section")[1].textContent;
  await tick();
  await land("doing", [{ id: 3 }, { id: 4 }]);
  move(3, "todo");
  await tick();
  await land("done", [{ id: 5 }]);
  await fail("save");
  await land("todo", [{ id: 1 }]);
  await fail("doing");
  expect(doing()).toBe("1#4");
  return {
    land,
    fail,
    doing,
    move: (id: number, to: string) => move(id, to),
    add: (id: number) => add(id)
  };
}

for (const name of Object.keys(bodies))
  describe(`#5580: a guess over a held failure, ${name}`, () => {
    test("a removed row goes at once, and the error does not show while a retry is out", async () => {
      const s = await heldFailure(bodies[name]);
      s.move(4, "done");
      await tick();
      expect(s.doing()).toBe("0");
      await s.land("save");
      expect(s.doing()).toBe("0");
      await s.land("todo", []);
      await s.land("done", []);
      await s.land("doing", [{ id: 7 }]);
      expect(s.doing()).toBe("1#7");
    });

    test("an added row shows at once, and the error shows when the hold lands", async () => {
      const s = await heldFailure(bodies[name]);
      s.add(9);
      await tick();
      expect(s.doing()).toBe("2#4#9");
      await s.land("save");
      expect(s.doing()).toBe("2#4#9");
      await s.land("done", []);
      expect(s.doing()).toBe("error");
    });
  });
