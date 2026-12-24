/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { afterEach, expect, test } from "vitest";
import {
  For,
  Loading,
  Show,
  action,
  createComponent,
  createMemo,
  createOptimistic,
  createSignal,
  flush,
  latest
} from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

let dispose: (() => void) | undefined;
afterEach(() => (dispose?.(), (dispose = undefined)));

type Read = { s: () => number; g: () => number; n: () => number };

function setup(
  body: (r: Read) => any,
  asks: (r: Omit<Read, "n">) => number,
  gate: (when: () => boolean, content: () => any) => any = (when, content) => (
    <Show when={when()}>{content()}</Show>
  )
) {
  const waits: Record<string, () => void> = {};
  const ask = (key: string, v?: number) =>
    new Promise<any>(r => (waits[key] = () => (delete waits[key], r(v))));
  const el = document.createElement("div");
  let bump!: () => void, mount!: () => void;
  dispose = render(() => {
    const [s, setS] = createSignal(0);
    const [g, setG] = createOptimistic(0);
    const [mounted, setMounted] = createSignal(false);
    const n = createMemo(async () => {
      const v = asks({ s, g });
      return ask("n:" + v, v);
    });
    bump = action(function* () {
      setS(1);
      setG(1);
      yield ask("hold");
    });
    mount = () => setMounted(true);
    return (
      <>
        {mounted() ? "on" : "off"}{" "}
        {gate(mounted, () => (
          <Loading fallback="loading">{body({ s, g, n })}</Loading>
        ))}
      </>
    );
  }, el);
  return { el, bump: () => bump(), mount: () => mount(), land: (k: string) => waits[k]() };
}

const bodies: [string, (r: Read) => any, string][] = [
  ["latest first", r => <p>{`[${latest(r.s)}, ${r.n()}]`}</p>, "[1, 1]"],
  ["the answer first", r => <p>{`[${r.n()}, ${latest(r.s)}]`}</p>, "[1, 1]"],
  ["a guess first", r => <p>{`[${r.g()}, ${r.n()}]`}</p>, "[1, 1]"],
  [
    "rows",
    r => <For each={[1, 2]}>{i => <i>{`${i}:${latest(r.s)}${r.n()} `}</i>}</For>,
    "1:11 2:11 "
  ]
];

test.each(bodies)(
  "a fresh Loading shows its content at the answer while an action is out: %s (#5588)",
  async (_, body, shown) => {
    const t = setup(body, r => latest(r.s));
    await tick();
    t.bump();
    await tick();
    expect(t.el.textContent).toBe("off ");
    t.mount();
    await tick();
    expect(t.el.textContent).toBe("on loading");
    t.land("n:1");
    await tick();
    expect(t.el.textContent).toBe("on " + shown);
    t.land("hold");
    await tick();
    if (_ !== "a guess first") expect(t.el.textContent).toBe("on " + shown);
  }
);

test("a Loading mounted with the action's own writes still shows its fallback when they land (#5588)", async () => {
  const t = setup(
    r => <p>{`${r.g()}${latest(r.s)}${r.n()}`}</p>,
    r => r.g(),
    // not lowered to a ternary by `LOWER_SHOW=1`, which opens at the last answer
    (when, content) =>
      createComponent(Show, {
        get when() {
          return when();
        },
        get children() {
          return content();
        }
      })
  );
  await tick();
  t.mount();
  t.bump();
  await tick();
  expect(t.el.textContent).toBe("off ");
  t.land("n:1");
  await tick();
  expect(t.el.textContent).toBe("off ");
  t.land("hold");
  await tick();
  expect(t.el.textContent).toBe("on loading");
  t.land("n:0");
  await tick();
  expect(t.el.textContent).toBe("on 010");
});
