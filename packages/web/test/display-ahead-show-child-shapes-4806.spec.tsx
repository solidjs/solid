/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #4806: S-46 case 1 / S-58 case 1: the branch a display-ahead gate opens
// shows with the gate and reads the screen, whatever its child's shape
// (re-ruled 2026-11-26: no difference between `latest` and a guess).
// `latest(id) > 0` opens the Show ahead while `setId(1)` is held on
// `detail(1)`; the content shows the screen's `id` (0) until the landing.
import { test, expect } from "vitest";
import { Show, createMemo, createSignal, latest, flush } from "solid-js";
import { render } from "../src/index.js";
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
const shapes: Record<string, (id: () => number) => any> = {
  element: id => (
    <Show when={latest(id) > 0} fallback="[none]">
      <span>{id()}</span>
    </Show>
  ),
  text: id => (
    <Show when={latest(id) > 0} fallback="[none]">
      {id()}
    </Show>
  ),
  "text beside a hole": id => (
    <Show when={latest(id) > 0} fallback="[none]">
      id {id()}
    </Show>
  ),
  fragment: id => (
    <Show when={latest(id) > 0} fallback="[none]">
      <>{id()}</>
    </Show>
  ),
  "ternary text": id => <>{latest(id) > 0 ? id() : "[none]"}</>,
  "ternary element": id => <>{latest(id) > 0 ? <span>{id()}</span> : "[none]"}</>,
  "function child": id => (
    <Show when={latest(id) > 0} fallback="[none]">
      {_on => <span>{id()}</span>}
    </Show>
  )
};
// Text content is the same read (ruled 2026-11-12): every shape shows alike.
for (const [name, shape] of Object.entries(shapes))
  test(`#4806 a display-ahead Show's content reads the screen: ${name}`, async () => {
    const asks = new Map<string, (v: any) => void>();
    const ask = (key: string) => new Promise<any>(res => asks.set(key, res));
    const c = document.body.appendChild(document.createElement("div"));
    let setId!: (v: number) => void;
    const dispose = render(() => {
      const [id, set] = createSignal(0);
      setId = set;
      const detail = createMemo(() => ask("d:" + id()));
      return (
        <>
          {id()} {detail()} {shape(id)}
        </>
      );
    }, c);
    await tick();
    asks.get("d:0")!("d0");
    await tick();
    const loaded = c.textContent;
    setId(1);
    await tick();
    const held = c.textContent;
    asks.get("d:1")!("d1");
    await tick();
    const landed = c.textContent;
    dispose();
    c.remove();
    expect(landed!.startsWith("1 d1 ")).toBe(true);
    // The held frame is the landed one with the screen's values: never `id` 1 beside `d0`.
    expect([loaded, held]).toEqual(["0 d0 [none]", landed!.replace(/1/g, "0")]);
  });
