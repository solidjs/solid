import {
  clearSnapshots,
  createMemo,
  createProjection,
  createRoot,
  createSignal,
  createStore,
  flush,
  getOwner,
  markSnapshotScope,
  releaseSnapshotScope,
  runWithOwner,
  setSnapshotCapture
} from "../src/index.js";

// #5832: a derived store's slot is flagged no-snapshot, so a reader created
// late in a snapshot scope (a streamed <Loading> hydrating after its source
// changed) read the new value instead of the one the server rendered, and was
// never marked stale to replay at release.
afterEach(() => {
  clearSnapshots();
  flush();
});

const tick = () => new Promise(r => setTimeout(r, 10));

async function lateReader(
  make: (x: () => string) => [any, (store: any) => any]
): Promise<[unknown, unknown]> {
  let setX!: (v: string) => void;
  let owner!: any;
  let store: any;
  let read!: (store: any) => any;
  createRoot(() => {
    const [x, s] = createSignal("server");
    setX = s as any;
    [store, read] = make(x);
    // Something outside reads the field, as the shell does.
    createMemo(() => read(store));
  });
  flush();
  await tick();
  createRoot(() => {
    setSnapshotCapture(true);
    owner = getOwner()!;
    markSnapshotScope(owner);
  });
  setX("browser");
  flush();
  await tick();
  await tick();
  flush();
  let late: any;
  runWithOwner(owner, () => {
    late = createMemo(() => read(store));
  });
  const during = late();
  releaseSnapshotScope(owner);
  flush();
  await tick();
  return [during, late()];
}

describe("late snapshot-scope reader of a derived store field (#5832)", () => {
  it("createProjection writing the draft", async () => {
    expect(
      await lateReader(x => [
        createProjection(
          (d: any) => {
            d.name = x();
          },
          { name: "" }
        ),
        s => s.name
      ])
    ).toEqual(["server", "browser"]);
  });

  it("createProjection returning the next state", async () => {
    expect(
      await lateReader(x => [createProjection(() => ({ name: x() }), { name: "" }), s => s.name])
    ).toEqual(["server", "browser"]);
  });

  it("async createProjection", async () => {
    expect(
      await lateReader(x => [
        createProjection(
          async (d: any) => {
            const v = x();
            await Promise.resolve();
            d.name = v;
          },
          { name: "" }
        ),
        s => s.name
      ])
    ).toEqual(["server", "browser"]);
  });

  it("createStore(fn)", async () => {
    expect(
      await lateReader(x => {
        const [s] = (createStore as any)(
          (d: any) => {
            d.name = x();
          },
          { name: "" }
        );
        return [s, (s: any) => s.name];
      })
    ).toEqual(["server", "browser"]);
  });

  it("nested field of a projection", async () => {
    expect(
      await lateReader(x => [
        createProjection(() => ({ a: { name: x() } }), { a: { name: "" } }),
        s => s.a.name
      ])
    ).toEqual(["server", "browser"]);
  });

  it("field nothing read before the late reader", async () => {
    let setX!: (v: string) => void;
    let owner!: any;
    let p: any;
    createRoot(() => {
      const [x, s] = createSignal("server");
      setX = s as any;
      p = createProjection(() => ({ name: x() }), { name: "" });
      setSnapshotCapture(true);
      owner = getOwner()!;
      markSnapshotScope(owner);
    });
    flush();
    setX("browser");
    flush();
    let late: any;
    runWithOwner(owner, () => {
      late = createMemo(() => p.name);
    });
    expect(late()).toBe("server");
    releaseSnapshotScope(owner);
    flush();
    expect(late()).toBe("browser");
  });
});
