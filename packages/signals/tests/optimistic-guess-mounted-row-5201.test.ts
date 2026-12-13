// #5201: a guess stands in for its own flight (F-11, D-33). When an unrelated
// flush checks or pulls a pending guess node (`CONFIG_GUESS`) that is not
// dirty — e.g. through a shared memo whose other dependency stayed equal —
// `updateIfNecessary` must not re-run the guess's truth pass and merge its
// action's hold into the unrelated flush.
import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Card = { id: number };

test("an unrelated update does not merge into a held action through a shared memo reading a pending guess (#5201)", async () => {
  const asks: { k: string; res: (v: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const find = (k: string) =>
    asks.splice(
      asks.findIndex(a => a.k === k),
      1
    )[0];

  const [todo, setTodo] = createSignal<Card[]>([{ id: 1 }, { id: 2 }]);
  const [doingTruth] = createSignal<Card[]>(async () => await ask("doing"));
  const [doingShown, doingGuess] = createOptimistic(() => doingTruth());

  let api!: {
    full: () => boolean;
    move: (id: number) => void;
    finishAndRefreshDoing: () => void;
  };
  let renderedRows: { id: number; disabled: boolean }[] = [];
  let shownSel = "";

  const dispose = createRoot(d => {
    const full = createMemo(() => doingShown().length >= 3);
    // Shared memos reading both lists: `selCol` enters `doing`'s lane and stays
    // `"doing"` when `todo` updates, leaving `selCard` in `REACTIVE_CHECK` with
    // `doingShown` as a dep.
    const selCol = createMemo(() =>
      todo().some(x => x.id === 5) ? "todo" : doingShown().some(x => x.id === 5) ? "doing" : "none"
    );
    const selCard = createMemo(() =>
      selCol() === "none"
        ? null
        : (selCol() === "todo" ? todo() : doingShown()).find(x => x.id === 5)
    );

    const holdMove = action(function* (id: number) {
      doingGuess(rs => [...rs, { id }]);
      yield ask(`move:${id}`);
      refresh(doingTruth);
    });
    const finishAndRefreshDoing = action(function* () {
      // Keep card 5 in `doing` while trimming to 2 cards so `selCol` stays `"doing"`.
      doingGuess(rs => rs.filter(x => x.id !== 3));
      yield ask("move:finish");
      refresh(doingTruth);
    });
    api = { full, move: holdMove, finishAndRefreshDoing };

    const todoRows = mapArray(todo, (r: Card) => {
      const row = { id: r.id, disabled: false };
      createRenderEffect(
        () => full(),
        v => {
          row.disabled = v;
        }
      );
      return row;
    });
    // One render effect reading both `todoRows` and `selCard` (mirroring a
    // fragment containing `<For>` and `<Show when={selCard()}>`), so a `todo`
    // update pulls `selCard` while `selCard` is `REACTIVE_CHECK`.
    createRenderEffect(
      () => ({ rows: todoRows(), card: selCard() }),
      ({ rows, card }) => {
        renderedRows = rows;
        shownSel = card ? `#${card.id}` : "none";
      }
    );
    return d;
  });

  try {
    await tick();
    find("doing").res([{ id: 3 }, { id: 4 }]);
    await tick();
    expect(renderedRows).toEqual([
      { id: 1, disabled: false },
      { id: 2, disabled: false }
    ]);

    // Held action guesses card 5 into `doing` (its answer never comes).
    api.move(5);
    await tick();
    expect(api.full()).toBe(true);
    expect(shownSel).toBe("#5");
    expect(renderedRows.map(r => r.disabled)).toEqual([true, true]);

    // Second action trims `doing` to 2 cards and finishes, refreshing `doingTruth`.
    // `doingShown` now carries `CONFIG_GUESS` AND `STATUS_PENDING` (waiting on `doingTruth`).
    api.finishAndRefreshDoing();
    await tick();
    find("move:finish").res({});
    await tick();
    expect(api.full()).toBe(false);
    expect(renderedRows.map(r => r.disabled)).toEqual([false, false]);

    // Unrelated update on `todo` with fresh row objects while `move:5` is still held.
    setTodo([{ id: 1 }, { id: 2 }, { id: 9 }]);
    await tick();
    // `todo`'s update must commit immediately, not merge into `move:5`'s hold.
    expect(renderedRows.map(r => r.id)).toEqual([1, 2, 9]);
    expect(renderedRows.map(r => r.disabled)).toEqual([false, false, false]);

    // A later guess makes `doing` full again; every `todo` row must update.
    api.move(6);
    await tick();
    expect(api.full()).toBe(true);
    expect(renderedRows.map(r => r.disabled)).toEqual([true, true, true]);
  } finally {
    dispose();
  }
});

test("mounting a reader of a pending guess in an unrelated flush does not merge its hold (#5201)", async () => {
  const asks: { k: string; res: (v: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const find = (k: string) =>
    asks.splice(
      asks.findIndex(a => a.k === k),
      1
    )[0];

  const [truth] = createSignal<number[]>(async () => await ask("items"));
  const [shown, guess] = createOptimistic(() => truth());
  const [panelOpen, setPanelOpen] = createSignal(false);

  const hold = action(function* () {
    guess([1, 2, 3]);
    yield ask("hold");
    refresh(truth);
  });
  const triggerRefresh = action(function* () {
    guess([1, 2]);
    yield ask("trigger");
    refresh(truth);
  });

  let panelText = "closed";
  const dispose = createRoot(d => {
    createRenderEffect(
      () => (panelOpen() ? `len:${shown().length}` : "closed"),
      v => {
        panelText = v;
      }
    );
    return d;
  });

  try {
    await tick();
    find("items").res([1]);
    await tick();

    hold();
    await tick();
    triggerRefresh();
    await tick();
    find("trigger").res({});
    await tick();

    // `shown` is `CONFIG_GUESS` + `STATUS_PENDING` (waiting on `truth`'s refresh).
    // Opening the panel in an unrelated flush reads `shown()` directly and must
    // commit immediately with the guess rather than merging into `hold`.
    setPanelOpen(true);
    await tick();
    expect(panelText).toBe("len:2");

    // Once the held action settles and its refresh answers, the guess settles to the truth.
    find("items").res([1, 2, 3, 4]);
    await tick();
    find("hold").res({});
    await tick();
    find("items").res([1, 2, 3, 4]);
    await tick();
    expect(panelText).toBe("len:4");
  } finally {
    dispose();
  }
});
