import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  untrack
} from "../../src/index.js";

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

it.each(["assign", "filter", "splice", "parent"] as const)(
  "shows a cleared seeded async list while an action is pending (%s)",
  async mode => {
    let store!: { group: { rows: { id: number }[] } };
    let update!: (fn: (draft: typeof store) => void) => void;
    let length = -1;
    let rows = "";
    const dispose = createRoot(dispose => {
      [store, update] = createOptimisticStore(
        async () => ({ group: { rows: [{ id: 5 }] } }),
        { group: { rows: [] as { id: number }[] } },
        { key: "id", seedLoadingValue: true }
      );
      createRenderEffect(
        () => store.group.rows.length,
        value => void (length = value)
      );
      const mapped = mapArray(
        () => store.group.rows,
        row => row.id
      );
      createRenderEffect(
        () => mapped().join(","),
        value => void (rows = value)
      );
      return dispose;
    });
    try {
      await settle();
      expect([untrack(() => store.group.rows.length), length, rows]).toEqual([1, 1, "5"]);
      let finish!: () => void;
      const remove = action(function* () {
        update(draft => {
          if (mode === "assign") draft.group.rows = [];
          else if (mode === "filter")
            draft.group.rows = draft.group.rows.filter(row => row.id !== 5);
          else if (mode === "splice") draft.group.rows.splice(0, 1);
          else draft.group = { rows: [] };
        });
        yield new Promise<void>(resolve => (finish = resolve));
      });
      const pending = remove();
      try {
        await settle();
        // F-11: the optimistic slot is the displayed value while its hold is open.
        expect([untrack(() => store.group.rows.length), length, rows]).toEqual([0, 0, ""]);
      } finally {
        finish();
        await pending;
        await settle();
      }
      expect([untrack(() => store.group.rows.length), length, rows]).toEqual([1, 1, "5"]);
    } finally {
      dispose();
    }
  }
);

it("keeps the existing empty row view when a later answer has returned to the seed", async () => {
  let store!: { rows: { id: number }[] };
  let update!: (fn: (draft: typeof store) => void) => void;
  let setTruth!: (value: { id: number }[]) => void;
  const frames: (typeof store.rows)[] = [];
  const dispose = createRoot(dispose => {
    const [truth, set] = createSignal([{ id: 5 }]);
    setTruth = set;
    [store, update] = createOptimisticStore(
      async () => ({ rows: truth() }),
      { rows: [] as { id: number }[] },
      { key: "id", seedLoadingValue: true }
    );
    createRenderEffect(
      () => store.rows,
      rows => void frames.push(rows)
    );
    return dispose;
  });
  try {
    await settle();
    setTruth([]);
    await settle();
    const before = untrack(() => store.rows);
    expect(before).toHaveLength(0);
    const count = frames.length;
    let finish!: () => void;
    const actionRun = action(function* () {
      update(draft => {
        draft.rows = [];
      });
      yield new Promise<void>(resolve => (finish = resolve));
    });
    const running = actionRun();
    try {
      await settle();
      expect(untrack(() => store.rows)).toBe(before);
      expect(frames).toHaveLength(count);
    } finally {
      finish();
      await running;
      await settle();
    }
    expect(untrack(() => store.rows)).toBe(before);
    expect(frames).toHaveLength(count);
  } finally {
    dispose();
  }
});

it.each([1, 3])("clears a seeded list of length %i beside a disjoint hold", async length => {
  let store!: { rows: { id: number }[]; other: number };
  let update!: (fn: (draft: typeof store) => void) => void;
  let screen!: [number, number];
  const dispose = createRoot(dispose => {
    [store, update] = createOptimisticStore(
      async () => ({
        rows: length === 1 ? [{ id: 5 }] : new Array<{ id: number }>(length),
        other: 0
      }),
      { rows: [] as { id: number }[], other: 0 },
      { key: "id", seedLoadingValue: true }
    );
    createRenderEffect(
      () => [store.rows.length, store.other] as [number, number],
      value => void (screen = value)
    );
    return dispose;
  });
  let finishOther!: () => void;
  let finishClear!: () => void;
  const changeOther = action(function* () {
    update(draft => {
      draft.other = 9;
    });
    yield new Promise<void>(resolve => (finishOther = resolve));
  });
  const clear = action(function* () {
    update(draft => {
      draft.rows = [];
    });
    yield new Promise<void>(resolve => (finishClear = resolve));
  });
  try {
    await settle();
    expect(screen).toEqual([length, 0]);
    const other = changeOther();
    try {
      await settle();
      expect(screen).toEqual([length, 9]);
      const pending = clear();
      try {
        await settle();
        expect(screen).toEqual([0, 9]);
        expect(untrack(() => store.rows.length)).toBe(0);
      } finally {
        finishClear();
        await pending;
        await settle();
      }
      expect(screen).toEqual([length, 9]);
    } finally {
      finishOther();
      await other;
      await settle();
    }
    expect(screen).toEqual([length, 0]);
  } finally {
    dispose();
  }
});

it("uses the current row data when a replacement has the seed's length and keys", async () => {
  let store!: { rows: { id: number; label: string }[] };
  let update!: (fn: (draft: typeof store) => void) => void;
  let label = "";
  const dispose = createRoot(dispose => {
    [store, update] = createOptimisticStore(
      async () => ({ rows: [{ id: 5, label: "answer" }] }),
      { rows: [{ id: 5, label: "seed" }] },
      { key: "id", seedLoadingValue: true }
    );
    createRenderEffect(
      () => store.rows[0].label,
      value => void (label = value)
    );
    return dispose;
  });
  try {
    await settle();
    expect(label).toBe("answer");
    let finish!: () => void;
    const restore = action(function* () {
      update(draft => {
        draft.rows = [{ id: 5, label: "seed" }];
      });
      yield new Promise<void>(resolve => (finish = resolve));
    });
    const pending = restore();
    try {
      await settle();
      expect(label).toBe("seed");
    } finally {
      finish();
      await pending;
      await settle();
    }
    expect(label).toBe("answer");
  } finally {
    dispose();
  }
});

it("shows a list assigned from another list of the store the answer moved", async () => {
  type Rows = { id: number }[];
  let store!: { rows: Rows; other: Rows };
  let update!: (fn: (draft: typeof store) => void) => void;
  let rows = "";
  const dispose = createRoot(dispose => {
    [store, update] = createOptimisticStore(
      async () => ({ rows: [], other: [{ id: 7 }] }),
      { rows: [] as Rows, other: [] as Rows },
      { key: "id", seedLoadingValue: true }
    );
    createRenderEffect(
      () => [store.rows, store.other].map(list => list.map(row => row.id).join()).join("|"),
      value => void (rows = value)
    );
    return dispose;
  });
  try {
    await settle();
    expect(rows).toBe("|7");
    let finish!: () => void;
    const pending = action(function* () {
      update(draft => {
        draft.rows = draft.other;
      });
      yield new Promise<void>(resolve => (finish = resolve));
    })();
    try {
      await settle();
      expect(rows).toBe("7|7");
    } finally {
      finish();
      await pending;
      await settle();
    }
    expect(rows).toBe("|7");
  } finally {
    dispose();
  }
});
