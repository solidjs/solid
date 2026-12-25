import {
  clearSnapshots,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  getOwner,
  markSnapshotScope,
  releaseSnapshotScope,
  setSnapshotCapture
} from "../src/index.js";

// #5614: a late hydration claim (a snapshot scope) builds <Show>'s memos while
// a client write is held by a pending async request. The claim is served the
// server's frame (F-1): the held write must not be joined, or the condition
// memo is born held with no snapshot and the fallback claims the page.
afterEach(() => {
  clearSnapshots();
  setSnapshotCapture(false);
  flush();
});

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    flush();
    await Promise.resolve();
  }
};

describe("#5614: a held write read in a snapshot scope", () => {
  it("a claim's Show keeps the server's page until the held write lands", async () => {
    let setPlace!: (v: string) => void;
    let place!: () => string;
    let resolveTitle!: (v: string) => void;
    let title!: () => string;
    let titleScreen = "";

    createRoot(() => {
      setSnapshotCapture(true);
      [place, setPlace] = createSignal("first");
      title = createMemo(() => {
        if (place() === "first") return "First title";
        return new Promise<string>(r => (resolveTitle = r));
      });
      createRenderEffect(
        () => title(),
        v => {
          titleScreen = v as string;
        }
      );
    });
    flush();
    expect(titleScreen).toBe("First title");

    // Click Next: the title asks, and the write to place is held with it.
    setPlace("second");
    flush();
    expect(titleScreen).toBe("First title");

    // The lazy page's chunk arrives; the boundary resumes in a snapshot scope
    // and builds <Show>'s condition memos and its rendered content there.
    let scope!: any;
    let conditionValue!: () => boolean;
    let condition!: () => boolean;
    let pageScreen = "";
    createRoot(() => {
      scope = getOwner()!;
      markSnapshotScope(scope);
      conditionValue = createMemo(() => place() === "first");
      condition = createMemo(conditionValue, { equals: (a, b) => !a === !b, sync: true });
      createRenderEffect(
        () => (condition() ? "page" : "fallback"),
        v => {
          pageScreen = v;
        }
      );
    });
    flush();
    expect(pageScreen).toBe("page");
    expect(conditionValue()).toBe(true);
    expect(condition()).toBe(true);

    // The claim's snapshot scope releases while the writer's request is out:
    // the screen keeps what the server rendered (F-1).
    releaseSnapshotScope(scope);
    flush();
    expect(pageScreen).toBe("page");

    // The title arrives; the held write lands and the page swaps once.
    resolveTitle("Second title");
    await settle();
    expect(pageScreen).toBe("fallback");
  });
});
