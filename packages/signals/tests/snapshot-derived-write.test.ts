import {
  clearSnapshots,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  getOwner,
  markSnapshotScope,
  releaseSnapshotScope,
  setSnapshotCapture,
  NotReadyError
} from "../src/index.js";

// #3504: a source written during hydration keeps the value the server rendered
// with for later claims. A memo derived from it before capture keeps its own.
afterEach(() => {
  clearSnapshots();
  for (const d of dispose.splice(0)) d();
  flush();
});

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    flush();
    await Promise.resolve();
  }
};

const dispose: (() => void)[] = [];

/** What a claim created now reads, and what it reads once released. */
function claim<T>(read: () => T) {
  let scope: any, seen: T | undefined;
  createRoot(d => {
    dispose.push(d);
    scope = getOwner();
    markSnapshotScope(scope);
    createRenderEffect(read, v => void (seen = v));
  });
  flush();
  return {
    seen: () => seen,
    release() {
      releaseSnapshotScope(scope);
      flush();
      return seen;
    }
  };
}

function root<T>(fn: () => T): T {
  return createRoot(d => (dispose.push(d), fn()));
}

describe("a memo created before capture, reached by a write during capture", () => {
  it("serves a later claim its value from before the write, then replays", () => {
    const [path, setPath] = createSignal("/a");
    const label = root(() => createMemo(() => "label:" + path()));
    setSnapshotCapture(true);
    setPath("/b");
    flush();
    setPath("/c");
    flush();

    expect(label()).toBe("label:/c");
    const c = claim(label);
    expect(c.seen()).toBe("label:/a");
    expect(c.release()).toBe("label:/c");
  });

  it("covers chains and diamonds of memos, also before the flush", () => {
    const [n, setN] = createSignal(1);
    const total = root(() => {
      const a = createMemo(() => n() + 1);
      const b = createMemo(() => n() * 10);
      return createMemo(() => a() + b());
    });
    setSnapshotCapture(true);
    setN(2);

    const c = claim(total);
    expect(c.seen()).toBe(12);
    expect(total()).toBe(23);
    expect(c.release()).toBe(23);
  });

  it("keeps an undefined value and a claim that read the memo before the write", () => {
    const [n, setN] = createSignal<number | undefined>(undefined);
    const memo = root(() => createMemo(() => (n() === undefined ? undefined : n()! * 2)));
    setSnapshotCapture(true);
    const early = claim(() => String(memo()));
    setN(3);
    flush();

    expect(early.seen()).toBe("undefined");
    const late = claim(() => String(memo()));
    expect(late.seen()).toBe("undefined");
    expect(early.release()).toBe("6");
    expect(late.release()).toBe("6");
  });

  it("covers a memo over a store property", () => {
    const [store, setStore] = createStore({ name: "a" });
    const upper = root(() => createMemo(() => store.name.toUpperCase()));
    setSnapshotCapture(true);
    setStore(s => {
      s.name = "b";
    });
    flush();

    const c = claim(upper);
    expect(c.seen()).toBe("A");
    expect(c.release()).toBe("B");
  });

  it("serves the settled answer of an async memo the write asks again", async () => {
    const answers: ((v: string) => void)[] = [];
    const [id, setId] = createSignal(1);
    const user = root(() => createMemo(() => (id(), new Promise<string>(r => answers.push(r)))));
    answers[0]("one");
    await tick();
    setSnapshotCapture(true);
    setId(2);
    await tick();

    const c = claim(user);
    expect(c.seen()).toBe("one");
    answers[1]("two");
    await tick();
    expect(c.seen()).toBe("one");
    expect(c.release()).toBe("two");
  });

  it("does not keep the missing answer of a memo that never settled", async () => {
    const answers: ((v: string) => void)[] = [];
    const [id, setId] = createSignal(1);
    const user = root(() => createMemo(() => (id(), new Promise<string>(r => answers.push(r)))));
    setSnapshotCapture(true);
    setId(2);
    await tick();
    answers[answers.length - 1]("two");
    await tick();

    const c = claim(user);
    expect(c.seen()).toBe("two");
    expect(c.release()).toBe("two");
  });

  it("leaves a projection's derive out: its pending still reaches the claim", async () => {
    const answers: ((v: { v: number }) => void)[] = [];
    const [id, setId] = createSignal(1);
    const store = root(() =>
      createProjection(() => (id(), new Promise<{ v: number }>(r => answers.push(r))), { v: 0 })
    );
    answers[0]({ v: 1 });
    await tick();
    setSnapshotCapture(true);
    setId(2);
    await tick();

    let thrown: unknown;
    const c = claim(() => {
      try {
        return store.v;
      } catch (e) {
        thrown = e;
        throw e;
      }
    });
    expect(thrown).toBeInstanceOf(NotReadyError);
    expect(c.seen()).toBeUndefined();
    answers[1]({ v: 2 });
    await tick();
    expect(c.release()).toBe(2);
  });
});
