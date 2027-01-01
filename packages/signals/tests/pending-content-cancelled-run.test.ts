// Content gated on `isPending`, no guess: when its request answers first, the screen's
// content is replaced by content that shows, not cleaned up and left there (F-2).
import { afterEach, expect, test } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  onCleanup,
  resetErrorHalt
} from "../src/index.js";

let stop: () => void = () => {};
afterEach(() => {
  stop();
  flush();
  resetErrorHalt();
});

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

test.each(["BAC", "BCA", "ABC", "ACB", "CAB", "CBA"])(
  "answers in order %s never clean up what is on screen",
  async order => {
    const out = new Map<string, () => void>();
    const ask = (name: string, v: number) =>
      new Promise<string>(r => out.set(name, () => r(name + v)));
    const answer = async (name: string) => {
      out.get(name)!();
      await settle();
    };
    const live = new Set<object>();
    let screen: { at: string } | undefined;
    const [page, setPage] = createSignal(1);
    const [version, setVersion] = createSignal(0);
    createRoot(d => {
      stop = d;
      const a = createMemo(() => ask("A", version()));
      const b = createMemo(() => ask("B", version()));
      const c = createMemo(() => ask("C", version()));
      createRenderEffect(a, () => {});
      createRenderEffect(
        () => {
          const waiting = page() === 1 && isPending(b);
          const content = { at: page() + (waiting ? " waiting" : " ready") };
          live.add(content);
          onCleanup(() => void live.delete(content));
          if (!waiting) createRenderEffect(c, () => {});
          return content;
        },
        v => void (screen = v)
      );
    });
    flush();
    for (const name of "ABC") await answer(name);
    expect(screen!.at).toBe("1 ready");

    setVersion(1);
    setPage(2);
    flush();
    for (const name of order) {
      expect(screen!.at).toBe("1 waiting");
      expect(live.has(screen!)).toBe(true);
      await answer(name);
    }
    expect(screen!.at).toBe("2 ready");
    expect([...live]).toEqual([screen]);
  }
);
