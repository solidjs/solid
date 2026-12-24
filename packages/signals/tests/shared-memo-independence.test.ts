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
    if (c.shown) createRenderEffect(shared, () => {});
  });
  flush();
  for (const n of ["a", "b"]) {
    set[n](1);
    flush();
    await tick();
  }
  const seen = [`${screen.a} ${screen.b}`];
  for (const p of ["A", "A", "B", "B", "S", "S"]) {
    await answer(p);
    const now = `${screen.a} ${screen.b}`;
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
    ["unread async memo of latest()", { reads: "latest", async: true }],
    ["shown sync memo of latest()", { reads: "latest", shown: true }],
    ["shown sync memo of isPending()", { reads: "isPending", shown: true }]
  ])("%s: the rows settle apart", async (_, c) => {
    expect(await run(c, ahead)).toEqual(apart);
  });

  it.each<[string, Case]>([
    ["shown sync memo of both signals (D-1, S-2)", { reads: "plain", shown: true }],
    ["shown sync memo of both consumers", { reads: "consumers", shown: true }],
    ["one shown pending request over both (D-9)", { reads: "plain", shown: true, async: true }],
    ["one shown pending request over latest()", { reads: "latest", shown: true, async: true }]
  ])("%s: the rows land together", async (_, c) => {
    const seen = await run(c, ahead);
    // `latest(a)` may put a newer request on screen; the plain value never moves alone.
    expect(seen.filter(f => /^1.* 0/.test(f) || /^0.* 1\//.test(f))).toEqual([]);
    expect(seen.at(-1)).toBe("1/1 1/1");
  });
});
