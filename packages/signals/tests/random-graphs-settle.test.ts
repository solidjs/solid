import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

// Random graphs of signals, guesses, memos and requests, read plainly, through
// `latest` and through `isPending`. Once every request is answered and every
// action is over, each effect shows what its inputs give.

type Read = [node: number, how: "plain" | "latest" | "pending"];
type Memo = { asks: boolean; reads: Read[]; gate: boolean };

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

async function settled(seed: number) {
  const r = random(seed);
  const int = (n: number) => (r() * n) | 0;
  const signals = 1 + int(3),
    guesses = 1 + int(2),
    memos = 3 + int(6),
    inputs = signals + guesses,
    all = inputs + memos;
  // `plain` of them plain, then one `latest` and one `isPending`.
  const how = (plain: number): Read[1] => {
    const i = int(plain + 2);
    return i < plain ? "plain" : i === plain ? "latest" : "pending";
  };
  const plan: Memo[] = [];
  for (let i = inputs; i < all; i++) {
    const count = 1 + int(2);
    plan[i] = {
      asks: r() < 0.25,
      reads: Array.from({ length: count }, (): Read => [int(i), how(4)]),
      gate: r() < 0.2
    };
  }
  const effects = Array.from({ length: 2 + int(4) }, () =>
    Array.from({ length: 1 + int(2) }, (): Read => [int(all), how(3)])
  );

  const get: (() => unknown)[] = [],
    set: ((v: number) => void)[] = [],
    value: number[] = Array(inputs).fill(0),
    shown: string[] = [];
  let requests: (() => void)[] = [],
    actions: (() => void)[] = [];
  const read = ([n, how]: Read): unknown =>
    how === "plain" ? get[n]() : how === "latest" ? latest(get[n]) : isPending(get[n]) ? "~" : ".";
  const text = (m: Memo, read: (r: Read) => unknown) =>
    m.reads
      .map((x, j) => (j && m.gate && +String(read(m.reads[0])).length % 2 ? 0 : read(x)))
      .join("");

  const dispose = createRoot(d => {
    for (let i = 0; i < inputs; i++) {
      const [g, s] = i < signals ? createSignal(0) : createOptimistic(0);
      get.push(g);
      set.push(v => {
        if (i < signals) value[i] = v;
        s(v);
      });
    }
    for (let i = inputs; i < all; i++) {
      const m = plan[i];
      get.push(
        createMemo(() => {
          const v = text(m, read);
          return m.asks
            ? (new Promise(done => requests.push(() => done(`[${v}]`))) as any)
            : `(${v})`;
        })
      );
    }
    effects.forEach((e, i) =>
      createRenderEffect(
        () => e.map(read).join("|"),
        v => void (shown[i] = v)
      )
    );
    return d;
  });
  flush();
  const tick = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise(done => setTimeout(done));
      flush();
    }
  };

  let k = 0;
  const next = () => ++k % 7;
  for (let steps = 6 + int(9); steps > 0; steps--) {
    const o = r();
    if (o < 0.3) {
      for (let j = 0; j < 1 + int(2); j++) set[int(signals)](next());
      flush();
    } else if (o < 0.6) {
      const guess = signals + int(guesses),
        v = next(),
        also = r() < 0.4,
        other = int(signals);
      let end!: () => void;
      action(function* () {
        set[guess](v);
        if (also) set[other](next());
        yield new Promise<void>(done => (end = done));
        if (also) set[other](next());
      })();
      actions.push(() => end());
      flush();
    } else {
      const list = o < 0.85 ? requests : actions;
      if (list.length) list.splice(int(list.length), 1)[0]();
      await tick();
    }
  }
  for (let i = 0; i < 30 && requests.length + actions.length; i++) {
    const now = [...requests, ...actions];
    requests = [];
    actions = [];
    for (const f of now) f();
    await tick();
  }
  const truth = ([n, how]: Read): unknown =>
    how === "pending"
      ? "."
      : n < inputs
        ? String(value[n])
        : plan[n].asks
          ? `[${text(plan[n], truth)}]`
          : `(${text(plan[n], truth)})`;
  dispose();
  flush();
  return { shown, truth: effects.map(e => e.map(truth).join("|")) };
}

it.each([
  // An answer the guess's execution had is taken over with the reads it made.
  2185,
  // A verdict first asked while the screen catches up is asked again.
  3271,
  // Two holds end together under a guess.
  20277,
  ...Array.from({ length: 60 }, (_, i) => 1000 + i)
])("graph %i shows what its inputs give once everything is answered", async seed => {
  const { shown, truth } = await settled(seed);
  expect(shown).toEqual(truth);
});
