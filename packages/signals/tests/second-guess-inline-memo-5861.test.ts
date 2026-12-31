// A render effect already on screen whose run waits in a guess's hold still
// enters that guess's lane when it reads a newly created inline memo (e.g. the
// memo compiled for `full() && cond`) on a second guess (F-1, #5861).
import { afterEach, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh,
  resetErrorHalt
} from "../src/index.js";

let stop: () => void = () => {};
afterEach(() => {
  stop();
  flush();
  resetErrorHalt();
});

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

for (const inline of [true, false])
  test(`second guess updates a render effect reading a ${inline ? "inline" : "hoisted"} memo after the refresh lands`, async () => {
    let land!: (v: number[]) => void;
    let refreshDoing!: () => void;
    const ends: (() => void)[] = [];
    let guess!: (change: (l: number[]) => number[]) => Promise<void>;
    let text = "";
    let blocked = false;

    createRoot(d => {
      stop = d;
      const [answer] = createSignal<number[]>(() => new Promise<number[]>(r => (land = r)), {
        loadingValue: []
      });
      const [doing, setDoing] = createOptimistic<number[]>(() => answer());
      const full = createMemo(() => doing().length >= 3);
      const column = "todo";

      refreshDoing = () => void refresh(answer);
      guess = action(function* (change: (l: number[]) => number[]) {
        setDoing(change);
        yield new Promise<void>(r => ends.push(r));
      });

      const hoisted = inline ? null : createMemo(() => Boolean(full()));
      createRenderEffect(
        () => {
          // Mirrors the compiled JSX memo for `full() && column === "todo"`.
          const cond = inline ? createMemo(() => Boolean(full())) : hoisted!;
          return cond() && column === "todo";
        },
        v => {
          blocked = v;
        }
      );
      createRenderEffect(
        () => doing().join(),
        v => {
          text = v;
        }
      );
    });

    const shown = () => [text, blocked];
    flush();
    await tick();
    land([3, 4, 2]);
    await tick();
    expect(shown()).toEqual(["3,4,2", true]);

    refreshDoing();
    await tick();
    guess(l => l.filter(id => id !== 3));
    await tick();
    expect(shown()).toEqual(["4,2", false]);

    land([3, 4, 2]);
    await tick();
    expect(shown()).toEqual(["4,2", false]);

    guess(l => [...l, 8]);
    await tick();
    expect(shown()).toEqual(["4,2,8", true]);

    // Ending both actions reverts cleanly to the committed answer.
    for (const end of ends.splice(0)) end();
    await tick();
    expect(shown()).toEqual(["3,4,2", true]);
  });

test("a held second guess keeps the inline-memo effect aligned with the lane until its async lands", async () => {
  let landAnswer!: (v: number[]) => void;
  let landDetail!: (v: string) => void;
  let refreshDoing!: () => void;
  let guess!: (change: (l: number[]) => number[]) => Promise<void>;
  let text = "";
  let blocked = false;
  let detailText = "";

  createRoot(d => {
    stop = d;
    const [answer] = createSignal<number[]>(() => new Promise<number[]>(r => (landAnswer = r)), {
      loadingValue: []
    });
    const [doing, setDoing] = createOptimistic<number[]>(() => answer());
    const full = createMemo(() => doing().length >= 3);
    const detail = createMemo(() => {
      const label = doing().join("-");
      return new Promise<string>(r => (landDetail = () => r(label)));
    });

    refreshDoing = () => void refresh(answer);
    guess = action(function* (change: (l: number[]) => number[]) {
      setDoing(change);
      yield new Promise(() => {});
    });

    createRenderEffect(
      () => {
        const cond = createMemo(() => Boolean(full()));
        return cond();
      },
      v => {
        blocked = v;
      }
    );
    createRenderEffect(
      () => doing().join(),
      v => {
        text = v;
      }
    );
    createRenderEffect(detail, v => {
      detailText = v;
    });
  });

  flush();
  await tick();
  landAnswer([3, 4, 2]);
  await tick();
  landDetail("3-4-2");
  await tick();
  expect([text, blocked, detailText]).toEqual(["3,4,2", true, "3-4-2"]);

  refreshDoing();
  await tick();
  guess(l => l.filter(id => id !== 3));
  await tick();
  landDetail("4-2");
  await tick();
  expect([text, blocked, detailText]).toEqual(["4,2", false, "4-2"]);

  landAnswer([3, 4, 2]);
  await tick();

  guess(l => [...l, 8]);
  await tick();
  // While the lane's own async detail is in flight, the screen stays whole.
  expect([text, blocked, detailText]).toEqual(["4,2", false, "4-2"]);

  landDetail("4-2-8");
  await tick();
  expect([text, blocked, detailText]).toEqual(["4,2,8", true, "4-2-8"]);
});

test("second optimistic store guess updates a render effect reading an inline memo", async () => {
  type Card = { id: number };
  let land!: (v: Card[]) => void;
  let refreshDoing!: () => void;
  let guess!: (change: (l: Card[]) => void) => Promise<void>;
  let text = "";
  let blocked = false;

  createRoot(d => {
    stop = d;
    const [answer] = createSignal<Card[]>(() => new Promise<Card[]>(r => (land = r)), {
      loadingValue: []
    });
    const [doing, setDoing] = createOptimisticStore<Card[]>(() => answer(), [], { key: "id" });
    const full = createMemo(() => doing.length >= 3);

    refreshDoing = () => void refresh(answer);
    guess = action(function* (change: (l: Card[]) => void) {
      setDoing(change);
      yield new Promise(() => {});
    });

    createRenderEffect(
      () => {
        const cond = createMemo(() => Boolean(full()));
        return cond();
      },
      v => {
        blocked = v;
      }
    );
    createRenderEffect(
      () => doing.map(c => c.id).join(),
      v => {
        text = v;
      }
    );
  });

  flush();
  await tick();
  land([{ id: 3 }, { id: 4 }, { id: 2 }]);
  await tick();
  expect([text, blocked]).toEqual(["3,4,2", true]);

  refreshDoing();
  await tick();
  guess(l => {
    const idx = l.findIndex(c => c.id === 3);
    if (idx >= 0) l.splice(idx, 1);
  });
  await tick();
  expect([text, blocked]).toEqual(["4,2", false]);

  land([{ id: 3 }, { id: 4 }, { id: 2 }]);
  await tick();
  guess(l => {
    l.push({ id: 8 });
  });
  await tick();
  expect([text, blocked]).toEqual(["4,2,8", true]);
});
