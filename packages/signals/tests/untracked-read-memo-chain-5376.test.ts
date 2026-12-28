// A computation that tracks `src` and reads a memo chain over `src` through
// `untrack` saw the chain's pre-flush value: the chain is ordered after the
// reader only through tracked links, so the untracked read found the chain's
// end not yet recomputed. An untracked read inside a flush sees the flush's
// writes (F-10); it pulls the memo up to date as a tracked read would.

import { describe, expect, it } from "vitest";
import { createMemo, createRoot, createSignal, flush, untrack } from "../src/index.js";

function chainWithUntrackedReader(hops: number) {
  let setSrc!: (v: string) => void;
  let reader!: () => string;
  let end!: () => string;
  createRoot(() => {
    const [src, set] = createSignal("init");
    setSrc = set as unknown as (v: string) => void;
    let last: () => string = src;
    for (let i = 0; i < hops; i++) {
      const prev = last;
      last = createMemo(() => prev());
    }
    end = last;
    reader = createMemo(() => {
      src();
      return untrack(last);
    });
    reader();
  });
  return { setSrc, reader, end };
}

describe("an untracked read of a memo chain inside a flush", () => {
  it("sees the value the flush gives the chain, for any number of hops", () => {
    for (const hops of [1, 2, 3, 4]) {
      const { setSrc, reader, end } = chainWithUntrackedReader(hops);
      setSrc("next");
      flush();
      expect(untrack(reader)).toBe("next");
      expect(untrack(end)).toBe("next");
    }
  });

  it("keeps working across flushes", () => {
    const { setSrc, reader } = chainWithUntrackedReader(3);
    for (const value of ["a", "b", "c"]) {
      setSrc(value);
      flush();
      expect(untrack(reader)).toBe(value);
    }
  });

  it("does not change what a tracked read sees", () => {
    let setSrc!: (v: string) => void;
    let tracked!: () => string;
    createRoot(() => {
      const [src, set] = createSignal("init");
      setSrc = set as unknown as (v: string) => void;
      const a = createMemo(() => src() + "!");
      const b = createMemo(() => a() + "?");
      tracked = createMemo(() => `${src()} ${b()}`);
      tracked();
    });
    setSrc("next");
    flush();
    expect(untrack(tracked)).toBe("next next!?");
  });
});
