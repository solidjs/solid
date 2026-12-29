// A memo that asks in the hold's pass and shows a placeholder in the display's
// (`busy() ? "…" : fetch(id(), extra())`): what the request read stays
// subscribed while the request is out. D-25: a write that supersedes the
// hold's question asks the new one at once; F-2: the hold lands on its answer.
import { describe, expect, it } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

type Inputs = {
  id: () => number;
  extra: () => string;
  note: () => string;
  ask: (key: string) => Promise<string>;
};
const shapes: Record<string, (s: Inputs) => () => string> = {
  "the verdict in a memo": s => {
    const busy = createMemo(() => isPending(s.id));
    return createMemo(() => (busy() ? "…" + s.note() : s.ask(s.id() + s.extra())));
  },
  "the verdict inline": s =>
    createMemo(() => (isPending(s.id) ? "…" + s.note() : s.ask(s.id() + s.extra()))),
  "the input through a memo": s => {
    const busy = createMemo(() => isPending(s.id));
    const extra = createMemo(() => s.extra());
    return createMemo(() => (busy() ? "…" + s.note() : s.ask(s.id() + extra())));
  },
  "the question in a memo": s => {
    const key = createMemo(() => (isPending(s.id) ? "…" + s.note() : s.id() + s.extra()));
    return createMemo(() => (key()[0] === "…" ? key() : s.ask(key())));
  }
};

async function harness(shape: (s: Inputs) => () => string, other = false) {
  const waiting = new Map<string, (v: string) => void>();
  let asked: string[] = [];
  let screen = "";
  const ask = (key: string) => {
    asked.push(key);
    return new Promise<string>(r => waiting.set(key, r));
  };
  const [id, setId] = createSignal(1);
  const [extra, setExtra] = createSignal("a");
  const [note, setNote] = createSignal("");
  const dispose = createRoot(dispose => {
    const detail = shape({ id, extra, note, ask });
    const sibling = other
      ? createMemo(() => {
          const key = "o" + id();
          return new Promise<string>(r => waiting.set(key, r));
        })
      : () => "";
    createRenderEffect(
      () => `${id()}${extra()} ${detail()} ${sibling()}`.trim(),
      v => {
        screen = v;
      }
    );
    return dispose;
  });
  /** The screen and the requests after a step. */
  const step = async (f?: () => void) => {
    f?.();
    for (let i = 0; i < 4; i++) {
      flush();
      await new Promise(r => setTimeout(r, 0));
    }
    return [screen, ...asked.splice(0)];
  };
  const answer = (key: string) => step(() => waiting.get(key)!("[" + key + "]"));
  await step();
  if (other) await answer("o1");
  expect(await answer("1a")).toEqual([other ? "1a [1a] [o1]" : "1a [1a]"]);
  return { step, answer, setId, setExtra, setNote, dispose };
}

for (const [name, shape] of Object.entries(shapes))
  describe(`inputs of a held request: ${name}`, () => {
    it("a change asks again, and the hold lands on that answer", async () => {
      const h = await harness(shape);
      expect(await h.step(() => h.setId(2))).toEqual(["1a …", "2a"]);
      expect(await h.step(() => h.setExtra("b"))).toEqual(["1a …", "2b"]);
      // The superseded answer never shows beside the new input (F-1).
      expect(await h.answer("2a")).toEqual(["1a …"]);
      expect(await h.answer("2b")).toEqual(["2b [2b]"]);
      expect(await h.step(() => h.setExtra("c"))).toEqual(["2b [2b]", "2c"]);
      expect(await h.answer("2c")).toEqual(["2c [2c]"]);
      h.dispose();
    });

    it("every further change asks again", async () => {
      const h = await harness(shape);
      expect(await h.step(() => h.setId(2))).toEqual(["1a …", "2a"]);
      expect(await h.step(() => h.setExtra("b"))).toEqual(["1a …", "2b"]);
      expect(await h.step(() => h.setId(3))).toEqual(["1a …", "3b"]);
      expect(await h.step(() => h.setId(4))).toEqual(["1a …", "4b"]);
      expect(await h.step(() => h.setExtra("c"))).toEqual(["1a …", "4c"]);
      expect(await h.answer("4b")).toEqual(["1a …"]);
      expect(await h.answer("4c")).toEqual(["4c [4c]"]);
      h.dispose();
    });

    it("the display's own inputs are not the landed answer's (F-9)", async () => {
      const h = await harness(shape);
      await h.step(() => h.setId(2));
      expect(await h.answer("2a")).toEqual(["2a [2a]"]);
      expect(await h.step(() => h.setNote("!"))).toEqual(["2a [2a]"]);
      expect(await h.step(() => h.setExtra("b"))).toEqual(["2a [2a]", "2b"]);
      expect(await h.answer("2b")).toEqual(["2b [2b]"]);
      h.dispose();
    });
  });

for (const name of ["the verdict inline", "the question in a memo"])
  it(`a change after the request answered, the hold still open, is asked at the landing: ${name}`, async () => {
    const h = await harness(shapes[name], true);
    expect(await h.step(() => h.setId(2))).toEqual(["1a … [o1]", "2a"]);
    expect(await h.answer("2a")).toEqual(["1a … [o1]"]);
    await h.step(() => h.setExtra("b"));
    expect((await h.answer("o2")).slice(1)).toEqual(["2b"]);
    expect(await h.answer("2b")).toEqual(["2b [2b] [o2]"]);
    h.dispose();
  });
