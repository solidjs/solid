/**
 * Two rows, `a` with its own request A and `b` with its own request B, both
 * written, plus one memo over both. A answers first. The rows settle apart
 * unless something the screen shows derives from both holds (D-1, S-2) or is
 * itself one pending request for both (D-9).
 */
import { describe, expect, it } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

type Reads = "plain" | "consumers" | "latest" | "isPending";
interface Case {
  reads?: Reads;
  shown?: boolean;
  async?: boolean;
}

async function run(c: Case, ahead: boolean) {
  const screen: Record<string, any> = {};
  const asked: [string, () => void][] = [];
  const set: Record<string, (v: number) => void> = {};
  const tick = async () => {
    for (let i = 0; i < 8; i++) (await null, flush());
  };
  const answer = async (p: string) => {
    for (const q of asked.splice(0)) q[0] === p ? q[1]() : asked.push(q);
    await tick();
  };
  const ask = <T>(p: string, v: T) => new Promise<T>(r => asked.push([p, () => r(v)]));
  createRoot(() => {
    const s: any = {},
      R: any = {};
    for (const n of ["a", "b"]) {
      const [get, put] = createSignal(0);
      s[n] = get;
      set[n] = put as any;
      R[n] = createMemo(() => {
        const v = get(),
          w = ahead ? latest(get) : v;
        return v || w ? ask(n.toUpperCase(), v) : 0;
      });
      createRenderEffect(
        () => `${get()}/${R[n]()}`,
        v => void (screen[n] = v)
      );
    }
    if (!c.reads) return;
    const over = {
      plain: () => s.a() + s.b(),
      consumers: () => R.a() + R.b(),
      latest: () => latest(s.a as () => number) + latest(s.b as () => number),
      isPending: () => +(isPending(s.a) || isPending(s.b))
    }[c.reads];
    const shared = createMemo(
      c.async
        ? () => {
            const v = over();
            return v ? ask("S", v) : 0;
          }
        : over
    );
    if (c.shown) createRenderEffect(shared, v => void (screen.shared = ` [${v}]`));
  });
  flush();
  for (const n of ["a", "b"]) {
    set[n](1);
    flush();
    await tick();
  }
  const show = () => `${screen.a} ${screen.b}${screen.shared ?? ""}`;
  const seen = [show()];
  for (const p of ["A", "A", "B", "B", "S", "S"]) {
    await answer(p);
    const now = show();
    if (seen.at(-1) !== now) seen.push(now);
  }
  return seen;
}

const apart = ["0/0 0/0", "1/1 0/0", "1/1 1/1"];

describe.each([
  ["rows read plainly", false],
  ["rows also read latest()", true]
])("%s", (_, ahead) => {
  it.each<[string, Case]>([
    ["two distinct async consumers, nothing shared", {}],
    ["unread sync memo of latest()", { reads: "latest" }],
    ["unread sync memo of isPending()", { reads: "isPending" }],
    ["unread async memo of latest()", { reads: "latest", async: true }]
  ])("%s: the rows settle apart", async (_, c) => {
    expect(await run(c, ahead)).toEqual(apart);
  });

  // Ordinary membership: a derivation of both holds joins them (D-1), read or not.
  it.each<[string, Case]>([
    ["unread sync memo of both signals", { reads: "plain" }],
    ["unread sync memo of both consumers", { reads: "consumers" }],
    ["unread async memo of both signals", { reads: "plain", async: true }]
  ])("%s: the rows land together", async (_, c) => {
    expect(await run(c, ahead)).toEqual(["0/0 0/0", "1/1 1/1"]);
  });

  // Every frame, the shared value included.
  const pending = ["0/0 0/0 [1]", "1/1 0/0 [1]", "1/1 1/1 [0]"];
  const together = ["0/0 0/0 [0]", "1/1 1/1 [2]"];
  it.each<[string, Case, string[]]>([
    ["shown sync memo of isPending(): apart", { reads: "isPending", shown: true }, pending],
    ["shown sync memo of both signals: together", { reads: "plain", shown: true }, together],
    ["shown sync memo of both consumers: together", { reads: "consumers", shown: true }, together],
    [
      "one shown request over both: together",
      { reads: "plain", shown: true, async: true },
      together
    ],
    [
      "one shown request over latest(): together",
      { reads: "latest", shown: true, async: true },
      together
    ]
  ])("%s", async (_, c, frames) => {
    expect(await run(c, ahead)).toEqual(frames);
  });
});

it("shown sync memo of latest(), rows read plainly: apart", async () => {
  expect(await run({ reads: "latest", shown: true }, false)).toEqual([
    "0/0 0/0 [2]",
    "1/1 0/0 [2]",
    "1/1 1/1 [2]"
  ]);
});
// Known gap: the shown memo ties the rows' waiting frames together.
it.fails(
  "shown sync memo of latest(), rows also read latest(): the rows settle apart",
  async () => {
    const seen = await run({ reads: "latest", shown: true }, true);
    expect(seen.some(f => f.startsWith("1/1 0/0"))).toBe(true);
  }
);

// Whether something shows a memo may decide what waits together, never what it computes.
describe("what a shared memo answers does not depend on being shown", () => {
  const script = async (form: string, shown: boolean, rowsAhead: boolean) => {
    const asked: [string, () => void][] = [];
    const set: any = {};
    let sum!: () => number;
    const log: string[] = [];
    const step = async (f: () => void) => {
      f();
      flush();
      for (let i = 0; i < 8; i++) (await null, flush());
      log.push(`latest ${latest(sum)} pending ${isPending(sum)}`);
    };
    const answer = (p: string) => () => {
      for (const q of asked.splice(0)) q[0] === p ? q[1]() : asked.push(q);
    };
    createRoot(() => {
      const s: any = {};
      for (const n of ["a", "b"]) {
        const [get, put] = createSignal(0);
        s[n] = get;
        set[n] = put;
        const request = createMemo(() => {
          const v = get(),
            w = rowsAhead ? latest(get) : v;
          return v || w ? new Promise<number>(r => asked.push([n, () => r(v)])) : 0;
        });
        createRenderEffect(
          () => `${get()}/${request()}`,
          () => {}
        );
      }
      sum = createMemo(
        form === "latest" ? () => latest<number>(s.a) + latest<number>(s.b) : () => s.a() + s.b()
      );
      if (shown) createRenderEffect(sum, () => {});
    });
    flush();
    await step(() => {});
    await step(() => set.a(1));
    await step(() => set.b(1));
    for (const p of ["a", "a", "b", "b"]) await step(answer(p));
    return log;
  };
  const newest = ["0", "1", "2", "2", "2", "2", "2"];
  const values = (log: string[]) => log.map(l => l.split(" ")[1]);
  it.each([
    ["plain", false],
    ["plain", true],
    ["latest", false]
  ])("sum of %s reads, rows read latest(): %s", async (form, rowsAhead) => {
    const unread = await script(form, false, rowsAhead);
    expect(values(unread)).toEqual(newest);
    expect(await script(form, true, rowsAhead)).toEqual(unread);
  });
  // Known gaps in this one form, where main gives `newest` both ways.
  it.fails("sum of latest reads, rows read latest(): the same shown or not", async () => {
    expect(await script("latest", true, true)).toEqual(await script("latest", false, true));
  });
  it.fails("sum of latest reads, rows read latest(): the newest at once", async () => {
    expect(values(await script("latest", false, true))).toEqual(newest);
  });
});
