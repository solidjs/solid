import { onTestFinished } from "vitest";
import {
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  getOwner
} from "../src/index.js";
import type { Boundary } from "../src/boundaries.js";

function loadingReaders() {
  const context = getOwner()!._context;
  for (const key of Object.getOwnPropertySymbols(context)) {
    const b = context[key] as Boundary | undefined;
    if (b?._readers) return b._readers;
  }
  throw new Error("Missing loading boundary");
}

function mount(rows: (readers: Boundary["_readers"]) => void) {
  let readers!: Boundary["_readers"];
  const frames: string[] = [];
  const dispose = createRoot(dispose => {
    const view = createLoadingBoundary(
      () => {
        readers = loadingReaders();
        rows(readers);
        return "ready";
      },
      () => "loading"
    );
    createRenderEffect(view, value => void frames.push(value));
    return dispose;
  });
  onTestFinished(() => {
    dispose();
    flush();
  });
  flush();
  expect(frames).toEqual(["loading"]);
  return { readers, frames };
}

it.each(["first", "last"])(
  "walks the readers only a few times when rows finish one by one, %s row first",
  async start => {
    const count = 64;
    const finish: (() => void)[] = [];
    let published = 0;
    const { readers, frames } = mount(() => {
      for (let i = 0; i < count; i++) {
        const row = createMemo(() => new Promise<number>(resolve => finish.push(() => resolve(i))));
        createRenderEffect(row, () => {
          published++;
        });
      }
    });
    expect(readers.size).toBe(count);
    let visits = 0;
    const entries = readers.entries.bind(readers);
    Object.defineProperty(readers, Symbol.iterator, {
      value: function* () {
        for (const entry of entries()) {
          visits++;
          yield entry;
        }
      }
    });
    if (start === "last") finish.reverse();
    for (const resolve of finish) {
      expect(frames).toEqual(["loading"]);
      resolve();
      await Promise.resolve();
      flush();
    }
    expect(frames).toEqual(["loading", "ready"]);
    expect(published).toBe(count);
    expect(readers.size).toBe(0);
    expect(visits).toBeLessThan(5 * count);
  }
);

it.each(["first", "last"])(
  "drops the %s row on disposal while its sibling stays pending (F-3, F-4)",
  async position => {
    const keep = Promise.withResolvers<number>();
    const [show, setShow] = createSignal(true);
    const { readers, frames } = mount(() => {
      const row = (answer: Promise<number>) => {
        const value = createMemo(() => answer);
        createRenderEffect(value, () => {});
      };
      if (position === "last") row(keep.promise);
      createMemo(() => {
        if (show()) row(new Promise(() => {}));
      });
      if (position === "first") row(keep.promise);
    });
    expect(readers.size).toBe(2);
    setShow(false);
    flush();
    expect(frames).toEqual(["loading"]);
    keep.resolve(1);
    await Promise.resolve();
    flush();
    expect(frames).toEqual(["loading", "ready"]);
  }
);
