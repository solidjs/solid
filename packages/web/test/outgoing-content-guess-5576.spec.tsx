/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5576: a keyed region is switching and its old content is still the screen's
 * while the new one loads (F-7). A guess made then shows there as it does in the
 * heading (F-1, F-6), whatever kind of reader takes it.
 */
import { afterEach, describe, expect, test } from "vitest";
import { action, createMemo, createOptimistic, createSignal, flush, For, Show } from "solid-js";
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

type Ask = (k: string) => Promise<string>;

function mount(body: (n: () => number, ask: Ask) => JSX.Element) {
  const waits: Record<string, (() => void)[]> = {};
  const ask: Ask = k => new Promise(r => (waits[k] ??= []).push(() => r(k.toUpperCase())));
  const land = async (k: string) => {
    for (const f of (waits[k] ?? []).splice(0)) f();
    await tick();
  };
  let bump!: () => unknown;
  let setPage!: (id: string) => unknown;
  const el = document.body.appendChild(document.createElement("div"));
  dispose = render(() => {
    const [n, setN] = createOptimistic(0);
    const [page, set] = createSignal("a");
    setPage = set;
    const info = createMemo(() => ask(page()));
    bump = action(function* () {
      setN(1);
      yield ask("save");
    });
    return (
      <>
        <h1>{n()}</h1>
        <h2>{info()}</h2>
        <Show keyed when={page()}>
          {id => (
            <section>
              {id}:{body(n, ask)}
            </section>
          )}
        </Show>
      </>
    );
  }, el);
  return {
    land,
    bump: () => bump(),
    setPage: (id: string) => setPage(id),
    shown: () => [...el.children].map(c => c.textContent)
  };
}

const bodies: Record<string, [(n: () => number) => JSX.Element, string, string]> = {
  "a fragment": [n => <>{n()}!</>, "0!", "1!"],
  "a nested <Show>": [
    n => (
      <Show when={n() > 0} fallback="none">
        some
      </Show>
    ),
    "none",
    "some"
  ],
  "a memo of a memo": [
    n => {
      const tens = createMemo(() => n() * 10);
      const text = createMemo(() => `${tens()}+`);
      return <p>{text()}</p>;
    },
    "0+",
    "10+"
  ],
  "a list": [
    n => <For each={Array.from({ length: n() + 1 }, (_, i) => i)}>{i => <b>{i}</b>}</For>,
    "0",
    "01"
  ]
};

describe("#5576: a guess reaches content still on screen while its replacement loads", () => {
  for (const name of Object.keys(bodies))
    test(name, async () => {
      const [body, before, after] = bodies[name];
      const s = mount(body);
      await tick();
      await s.land("a");
      s.setPage("b");
      await tick();
      expect(s.shown()).toEqual(["0", "A", `a:${before}`]);
      s.bump();
      await tick();
      expect(s.shown()).toEqual(["1", "A", `a:${after}`]);
      await s.land("b");
      expect(s.shown()).toEqual(["1", "B", `b:${after}`]);
      await s.land("save");
      expect(s.shown()).toEqual(["0", "B", `b:${before}`]);
    });

  test("a memo that fetches from the guess shows with it, as it does with no switch", async () => {
    const s = mount((n, ask) => {
      const detail = createMemo(() => ask(`f${n()}`));
      return <p>{detail()}</p>;
    });
    await tick();
    await s.land("a");
    await s.land("f0");
    s.setPage("b");
    await tick();
    s.bump();
    await tick();
    expect(s.shown()).toEqual(["0", "A", "a:F0"]);
    await s.land("f1");
    expect(s.shown()).toEqual(["1", "A", "a:F1"]);
  });
});
