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
    ["unread sync memo of both signals", { reads: "plain" }],
    ["unread sync memo of both consumers", { reads: "consumers" }],
    ["unread sync memo of latest()", { reads: "latest" }],
    ["unread sync memo of isPending()", { reads: "isPending" }],
    ["unread async memo of both signals", { reads: "plain", async: true }],
    ["unread async memo of latest()", { reads: "latest", async: true }]
  ])("%s: the rows settle apart", async (_, c) => {
    expect(await run(c, ahead)).toEqual(apart);
  });

  // Every frame, the shared value included. Rows that read `latest()` too wait
  // for their own newer request, and what reads ahead with them waits as well.
  const pending = ["0/0 0/0 [1]", "1/1 0/0 [1]", "1/1 1/1 [0]"];
  const together = ["0/0 0/0 [0]", "1/1 1/1 [2]"];
  it.each<[string, Case, plain: string[], ahead: string[]]>([
    [
      "shown sync memo of latest(): apart",
      { reads: "latest", shown: true },
      ["0/0 0/0 [2]", "1/1 0/0 [2]", "1/1 1/1 [2]"],
      ["0/0 0/0 [0]", "1/1 0/0 [1]", "1/1 1/1 [2]"]
    ],
    [
      "shown sync memo of isPending(): apart",
      { reads: "isPending", shown: true },
      pending,
      pending
    ],
    [
      "shown sync memo of both signals: together",
      { reads: "plain", shown: true },
      together,
      together
    ],
    [
      "shown sync memo of both consumers: together",
      { reads: "consumers", shown: true },
      together,
      together
    ],
    [
      "one shown request over both: together",
      { reads: "plain", shown: true, async: true },
      together,
      together
    ],
    [
      "one shown request over latest(): together",
      { reads: "latest", shown: true, async: true },
      together,
      together
    ]
  ])("%s", async (_, c, plain, other) => {
    expect(await run(c, ahead)).toEqual(ahead ? other : plain);
  });
});
