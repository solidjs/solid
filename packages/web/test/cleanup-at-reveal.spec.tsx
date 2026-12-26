/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// What a guess on screen replaces is cleaned up in the frame that shows it, and
// made again if the guess is taken back. A held removal, and content a boundary's
// fallback hides, clean up nothing.
import { expect, test } from "vitest";
import {
  For,
  Loading,
  Show,
  action,
  createMemo,
  createOptimistic,
  createSignal,
  flush,
  onCleanup
} from "solid-js";
import { render } from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
function setup(view: (Item: (p: { n: string }) => any) => any) {
  const c = document.body.appendChild(document.createElement("div"));
  const log: string[] = [];
  let made = 0;
  const Item = (p: { n: string }) => {
    const id = p.n + ++made;
    onCleanup(() => log.push("-" + id));
    return <i>{id}</i>;
  };
  const dispose = render(() => view(Item), c);
  flush();
  return {
    c,
    text: () => c.textContent,
    cleaned: () => log.splice(0).join(" "),
    stop: () => (dispose(), c.remove())
  };
}
function act(before: () => void, after?: () => void) {
  let end!: () => void;
  action(function* () {
    before();
    yield new Promise<void>(r => (end = r));
    after?.();
  })();
  flush();
  return async () => (end(), await tick());
}

const views: [string, (on: () => boolean, Item: any) => any][] = [
  ["Show", (on, Item) => <Show when={on()}>{<Item n="b" />}</Show>],
  ["For", (on, Item) => <For each={on() ? ["b"] : []}>{n => <Item n={n} />}</For>],
  ["a ternary", (on, Item) => <>{on() ? <Item n="b" /> : null}</>]
];
for (const [name, view] of views) {
  const app = () => {
    let set!: (v: boolean) => void, guess!: (v: boolean) => void;
    const x = setup(Item => {
      const [on, s] = createSignal(true);
      const [g, sg] = createOptimistic(on);
      set = s;
      guess = sg;
      return view(g, Item);
    });
    return { ...x, set: (v: boolean) => set(v), guess: (v: boolean) => guess(v) };
  };
  test(`${name}: a guess that hides it cleans it up; taken back, it is new`, async () => {
    const x = app();
    const old = x.c.querySelector("i");
    const end = act(() => x.guess(false));
    expect([x.text(), x.cleaned()]).toEqual(["", "-b1"]);
    await end();
    expect([x.text(), x.cleaned()]).toEqual(["b2", ""]);
    expect(x.c.querySelector("i")).not.toBe(old);
    x.stop();
    expect(x.cleaned()).toBe("-b2");
  });
  test(`${name}: a held removal cleans up as it lands, and nothing taken back`, async () => {
    const x = app();
    const old = x.c.querySelector("i");
    const back = act(
      () => x.set(false),
      () => x.set(true)
    );
    expect([x.text(), x.cleaned()]).toEqual(["b1", ""]);
    await back();
    expect(x.text()).toMatch(/^b\d$/);
    if (name === "For") expect(x.c.querySelector("i")).toBe(old);
    x.cleaned();
    const end = act(() => x.set(false));
    expect(x.cleaned()).toBe("");
    await end();
    expect([x.text(), x.cleaned()]).toEqual(["", expect.stringMatching(/^-b\d$/)]);
    x.stop();
    expect(x.cleaned()).toBe("");
  });
}

test("Loading: content its fallback hides is kept, and is the same after", async () => {
  const asks: Record<string, () => void> = {};
  let set!: (v: number) => void;
  const x = setup(Item => {
    const [q, s] = createSignal(0);
    createOptimistic(0);
    set = s;
    const data = createMemo(() => {
      const k = "r" + q();
      return new Promise<string>(r => (asks[k] = () => r(k)));
    });
    return (
      <Loading on={q()} fallback={<u>wait</u>}>
        <Item n="b" />
        {data()}
      </Loading>
    );
  });
  asks.r0();
  await tick();
  const id = x.c.querySelector("i")!.textContent,
    old = x.c.querySelector("i");
  x.cleaned();
  set(1);
  flush();
  expect([x.text(), x.cleaned()]).toEqual(["wait", ""]);
  asks.r1();
  await tick();
  expect([x.text(), x.cleaned()]).toEqual([id + "r1", ""]);
  expect(x.c.querySelector("i")).toBe(old);
  x.stop();
});
