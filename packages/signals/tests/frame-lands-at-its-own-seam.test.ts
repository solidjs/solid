// A frame can land at the seam that would park it. What read its staged values
// then read the screen: nothing re-derives, and nothing that was woken is dropped
// (F-1). And content a waiting write replaced is the write's to remove, not the
// guess's that built it.
import { afterEach, describe, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  onCleanup,
  resetErrorHalt
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

let stop: () => void = () => {};
afterEach(() => {
  try {
    stop();
    flush();
  } catch {}
  resetErrorHalt();
});

let asks: { key: string; go: () => void }[] = [];
const ask = <T>(key: string, value: T) =>
  new Promise<T>(r => asks.push({ key, go: () => r(value) }));
const answer = async (key = "") => {
  const now = asks.filter(a => a.key.startsWith(key));
  asks = asks.filter(a => !now.includes(a));
  now.forEach(a => a.go());
  await settle();
};
function guess(write: () => void) {
  let end!: () => void;
  action(function* () {
    write();
    yield new Promise<void>(r => (end = r));
  })();
  flush();
  return end;
}

describe("isPending, a guess and latest in one reader", () => {
  for (const memo of [false, true])
    test(`the flush ends and the guess stays on screen (${memo ? "memo" : "effect"})`, async () => {
      asks = [];
      let setId!: (v: number) => void,
        setGuess!: (v: number) => void,
        shown = "";
      createRoot(d => {
        stop = d;
        const [id, s] = createSignal(1);
        const [guessed, g] = createOptimistic(0);
        setId = s;
        setGuess = g;
        const data = createMemo(() => ask("data", "data" + id()));
        const read = () => [isPending(data), guessed(), latest(data)].join();
        createRenderEffect(memo ? createMemo(read) : read, v => void (shown = v));
      });
      flush();
      await answer();
      expect(shown).toBe("false,0,data1");
      const end = guess(() => setGuess(5));
      await settle();
      expect(shown).toBe("false,5,data1");
      setId(2);
      flush();
      expect(shown).toBe("true,5,data1");
      end();
      await settle();
      expect(shown).toBe("true,0,data1");
      await answer();
      expect(shown).toBe("false,0,data2");
    });
});

/** A page keyed on `page` holds an item keyed on `item`. */
function nested(opts: { page: number; item: number; request: boolean; effect: boolean }) {
  asks = [];
  type Piece = { key: number; live: boolean; answer?: number; item?: Piece };
  let shown!: Piece;
  const api = {} as {
    setItem: (v: number) => void;
    guessItem: (v: number | null) => void;
    guessPage: (v: number | null) => void;
    guessNote: (v: number | null) => void;
    hold: () => void;
  };
  createRoot(d => {
    stop = d;
    const [realItem, setItem] = createSignal(opts.item);
    const [guessedItem, guessItem] = createOptimistic<number | null>(null);
    const [guessedPage, guessPage] = createOptimistic<number | null>(null);
    const [note, guessNote] = createOptimistic<number | null>(null);
    const [other, setOther] = createSignal(0);
    const waits = createMemo(() => ask("other", other()));
    createRenderEffect(waits, () => {});
    Object.assign(api, {
      setItem,
      guessItem,
      guessPage,
      guessNote,
      hold: () => setOther(n => n + 1)
    });
    const page = () => guessedPage() ?? opts.page;
    const item = () => guessedItem() ?? realItem();
    const piece = (key: number): Piece => {
      const p: Piece = { key, live: true };
      onCleanup(() => (p.live = false));
      return p;
    };
    const makeItem = () => {
      const p = piece(item());
      if (opts.request)
        createRenderEffect(
          createMemo(() => ask("item" + item(), item())),
          v => void (p.answer = v)
        );
      return p;
    };
    const makePage = () => {
      const p = piece(page());
      createRenderEffect(opts.effect ? makeItem : createMemo(makeItem), v => void (p.item = v));
      return p;
    };
    createRenderEffect(opts.request && opts.effect ? makePage : createMemo(makePage), v => void (shown = v));
    createRenderEffect(
      () => [page(), item(), note()],
      () => {}
    );
  });
  flush();
  const one = (p: Piece) => p.key + (p.live ? "" : " cleaned up");
  return {
    ...api,
    screen: () =>
      `page ${one(shown)}, item ${one(shown.item!)}` +
      (opts.request ? `, answer ${shown.item!.answer ?? "missing"}` : "")
  };
}

describe("an answer for content on screen that a guess is replacing", () => {
  test("a write inside, then a guess around it: the item shows with its answer", async () => {
    const t = nested({ page: 1, item: 2, request: true, effect: false });
    await answer();
    expect(t.screen()).toBe("page 1, item 2, answer 2");
    t.setItem(1);
    await settle();
    const end = guess(() => t.guessPage(2));
    await settle();
    expect(t.screen()).toBe("page 1, item 2, answer 2");
    await answer("item1");
    expect(t.screen()).toBe("page 1, item 1, answer 1");
    end();
    await settle();
    expect(t.screen()).toBe("page 1, item 1, answer 1");
    for (let i = 0; i < 3; i++) {
      await answer();
      expect(t.screen()).toBe("page 1, item 1, answer 1");
    }
  });

  test("a guess inside that ended, then a guess around it", async () => {
    const t = nested({ page: 1, item: 2, request: true, effect: false });
    await answer();
    guess(() => t.guessItem(1))();
    await settle();
    const end = guess(() => t.guessPage(2));
    await settle();
    const landed = answer();
    end();
    await landed;
    expect(t.screen()).toBe("page 1, item 2, answer 2");
    for (let i = 0; i < 4; i++) {
      await answer();
      expect(t.screen()).toBe("page 1, item 2, answer 2");
    }
  });
});

test("a held write inside a guess's content keeps the content on screen until it lands", async () => {
  const t = nested({ page: 2, item: 1, request: false, effect: true });
  await answer();
  const end = guess(() => t.guessPage(1));
  await settle();
  expect(t.screen()).toBe("page 1, item 1");
  t.setItem(2);
  t.hold();
  flush();
  expect(t.screen()).toBe("page 1, item 1");
  await settle();
  expect(t.screen()).toBe("page 1, item 1");
  await answer();
  expect(t.screen()).toBe("page 1, item 2");
  end();
  await settle();
  expect(t.screen()).toBe("page 2, item 2");
});

test("an answer for an item a guess is replacing shows when the write lands", async () => {
  const t = nested({ page: 1, item: 1, request: true, effect: true });
  await answer();
  const endNote = guess(() => t.guessNote(0));
  t.setItem(2);
  flush();
  endNote();
  const end = guess(() => t.guessPage(1));
  expect(t.screen()).toBe("page 1, item 1, answer 1");
  const seen: string[] = [];
  const now = asks.splice(0);
  now.forEach(a => a.go());
  end();
  await settle();
  seen.push(t.screen());
  for (let i = 0; i < 3; i++) {
    await answer();
    seen.push(t.screen());
  }
  expect(seen).toEqual([]);
});
