/**
 * Content whose removal waits in a hold is still on screen, so a later change
 * that reaches it waits for its answer like any other (F-1, F-2):
 *
 *   <h1>Item {id()}</h1>
 *   <Show when={open()} fallback={<Summary/>}><Detail id={id()}/></Show>
 */
import { afterEach, expect, it } from "vitest";
import {
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  flush();
});

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  flush();
};

function page(nested: boolean) {
  const asked: { what: string; answer: () => void }[] = [];
  const ask = (what: string) =>
    new Promise<string>(r => asked.push({ what, answer: () => r(what) }));
  const answer = async (what: string) => {
    for (const a of asked) if (a.what === what) a.answer();
    await settle();
  };
  const [id, setId] = createSignal(1);
  const [open, setOpen] = createSignal(true);
  const screen = { title: "", body: "" };
  createRoot(d => {
    dispose = d;
    createRenderEffect(id, v => void (screen.title = `Item ${v}`));
    const load = (name: () => string) => {
      const data = createMemo(() => ask(name()));
      return createMemo(() => data());
    };
    const body = createMemo(() => {
      if (!open()) return load(() => "summary");
      if (!nested) return load(() => `detail ${id()}`);
      return createMemo(() => {
        const key = id();
        return load(() => `detail ${key}`);
      });
    });
    const text = (v: unknown): unknown => (typeof v === "function" ? text(v()) : v);
    createRenderEffect(
      () => text(body),
      v => void (screen.body = v as string)
    );
  });
  flush();
  return { screen, answer, setId, setOpen };
}

for (const nested of [false, true]) {
  const kind = nested ? "content rebuilt by the change" : "a request in the content";
  it(`a change reaches a panel that waits to close: ${kind}`, async () => {
    const { screen, answer, setId, setOpen } = page(nested);
    await answer("detail 1");
    expect(screen).toEqual({ title: "Item 1", body: "detail 1" });

    setOpen(false);
    await settle();
    setId(2);
    await settle();
    expect(screen).toEqual({ title: "Item 1", body: "detail 1" });

    await answer("detail 2");
    expect(screen).toEqual({ title: "Item 2", body: "detail 2" });

    await answer("summary");
    expect(screen).toEqual({ title: "Item 2", body: "summary" });
  });
}

it("the panel closes first: the change lands with it", async () => {
  const { screen, answer, setId, setOpen } = page(false);
  await answer("detail 1");
  setOpen(false);
  await settle();
  setId(2);
  await settle();
  await answer("summary");
  expect(screen).toEqual({ title: "Item 2", body: "summary" });
});

it("the same with guesses in the page", async () => {
  createRoot(d => {
    createOptimistic(0);
    d();
  });
  const { screen, answer, setId, setOpen } = page(false);
  await answer("detail 1");
  setOpen(false);
  await settle();
  setId(2);
  await settle();
  expect(screen).toEqual({ title: "Item 1", body: "detail 1" });
  await answer("detail 2");
  expect(screen).toEqual({ title: "Item 2", body: "detail 2" });
});
