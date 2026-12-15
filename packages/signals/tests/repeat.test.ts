import {
  createEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  onCleanup,
  repeat
} from "../src/index.js";

it("should compute keyed map", () => {
  const [source, setSource] = createStore<Array<{ id: string }>>([
    { id: "a" },
    { id: "b" },
    { id: "c" }
  ]);

  const computed = vi.fn();

  const map = repeat(
    () => source.length,
    index => {
      computed();
      return {
        get id() {
          return source[index].id;
        },
        get index() {
          return index;
        }
      };
    }
  );

  const [a, b, c] = map();
  expect(a.id).toBe("a");
  expect(a.index).toBe(0);
  expect(b.id).toBe("b");
  expect(b.index).toBe(1);
  expect(c.id).toBe("c");
  expect(c.index).toBe(2);
  expect(computed).toHaveBeenCalledTimes(3);

  // Move values around
  setSource(p => {
    [p[0], p[1]] = [p[1], p[0]];
  });
  flush();

  const [a2, b2, c2] = map();
  expect(a2.id).toBe("b");
  expect(a === a2).toBeTruthy();
  expect(a2.index).toBe(0);
  expect(b2.id).toBe("a");
  expect(b2.index).toBe(1);
  expect(b === b2).toBeTruthy();
  expect(c2.id).toBe("c");
  expect(c2.index).toBe(2);
  expect(c === c2).toBeTruthy();
  expect(computed).toHaveBeenCalledTimes(3);

  // Add new value
  setSource(p => {
    p.push({ id: "d" });
  });
  flush();

  expect(map().length).toBe(4);
  expect(map()[map().length - 1].id).toBe("d");
  expect(map()[map().length - 1].index).toBe(3);
  expect(computed).toHaveBeenCalledTimes(4);

  // Remove value
  setSource(p => {
    p.pop();
  });
  flush();

  expect(map().length).toBe(3);
  expect(map()[0].id).toBe("b");
  expect(map()[0] === a2 && map()[0] === a).toBeTruthy();
  expect(computed).toHaveBeenCalledTimes(4);

  // Empty
  setSource(p => {
    p.length = 0;
  });
  flush();

  expect(map().length).toBe(0);
  expect(computed).toHaveBeenCalledTimes(4);
});

it("should notify observer", () => {
  const [source, setSource] = createStore([{ id: "a" }, { id: "b" }, { id: "c" }]);

  const map = repeat(
    () => source.length,
    index => {
      return {
        get id() {
          return source[index].id;
        }
      };
    }
  );

  const effect = vi.fn();
  createRoot(() => createEffect(map, effect));
  flush();

  setSource(prev => {
    prev.pop();
  });
  flush();
  expect(effect).toHaveBeenCalledTimes(2);
});

it("should compute map when key by index", () => {
  const [source, setSource] = createSignal([1, 2, 3]);

  const computed = vi.fn();
  const map = repeat(
    () => source().length,
    index => {
      computed();
      return {
        get id() {
          return source()[index] * 2;
        },
        get index() {
          return index;
        }
      };
    }
  );

  const [a, b, c] = map();
  expect(a.index).toBe(0);
  expect(a.id).toBe(2);
  expect(b.index).toBe(1);
  expect(b.id).toBe(4);
  expect(c.index).toBe(2);
  expect(c.id).toBe(6);
  expect(computed).toHaveBeenCalledTimes(3);

  // Move values around
  setSource([3, 2, 1]);
  flush();

  const [a2, b2, c2] = map();
  expect(a2.index).toBe(0);
  expect(a2.id).toBe(6);
  expect(a === a2).toBeTruthy();
  expect(b2.index).toBe(1);
  expect(b2.id).toBe(4);
  expect(b === b2).toBeTruthy();
  expect(c2.index).toBe(2);
  expect(c2.id).toBe(2);
  expect(c === c2).toBeTruthy();
  expect(computed).toHaveBeenCalledTimes(3);

  // Add new value
  setSource([3, 2, 1, 4]);
  flush();

  expect(map().length).toBe(4);
  expect(map()[map().length - 1].index).toBe(3);
  expect(map()[map().length - 1].id).toBe(8);
  expect(computed).toHaveBeenCalledTimes(4);

  // Remove value
  setSource([2, 1, 4]);
  flush();

  expect(map().length).toBe(3);
  expect(map()[0].id).toBe(4);

  // Empty
  setSource([]);
  flush();

  expect(map().length).toBe(0);
  expect(computed).toHaveBeenCalledTimes(4);
});

it("disposes the rows that leave the window when `from` advances from a non-zero offset", () => {
  const cleanups: number[] = [];
  const [from, setFrom] = createSignal(1);

  const map = createRoot(() =>
    repeat(
      () => 3,
      index => {
        onCleanup(() => cleanups.push(index));
        return index;
      },
      { from }
    )
  );

  expect(map()).toEqual([1, 2, 3]);

  // slide window 1-3 -> 3-5: rows 1 and 2 leave, row 3 stays
  setFrom(3);
  flush();

  expect(map()).toEqual([3, 4, 5]);
  expect(cleanups.sort((a, b) => a - b)).toEqual([1, 2]);
});

it("should retain instances when only `offset` changes", () => {
  const [source] = createStore<Array<{ id: string }>>([
    { id: "a" },
    { id: "b" },
    { id: "c" },
    { id: "d" },
    { id: "e" }
  ]);
  const [count, setCount] = createSignal(3);
  const [from, setFrom] = createSignal(0);

  const computed = vi.fn();

  const map = repeat(
    count,
    index => {
      computed();
      return {
        get id() {
          return source[index].id;
        },
        get index() {
          return index;
        }
      };
    },
    { from }
  );

  const [a, b, c, d] = map();
  expect(a.id).toBe("a");
  expect(a.index).toBe(0);
  expect(b.id).toBe("b");
  expect(b.index).toBe(1);
  expect(c.id).toBe("c");
  expect(c.index).toBe(2);
  expect(d).toBeUndefined();
  expect(computed).toHaveBeenCalledTimes(3);

  setFrom(2);
  flush();
  const [c2, d2, e2] = map();
  expect(c2.id).toBe("c");
  expect(c2.index).toBe(2);
  expect(d2.id).toBe("d");
  expect(d2.index).toBe(3);
  expect(e2.id).toBe("e");
  expect(e2.index).toBe(4);
  expect(computed).toHaveBeenCalledTimes(5);

  setFrom(1);
  flush();
  const [b3, c3, d3, e3] = map();
  expect(b3.id).toBe("b");
  expect(b3.index).toBe(1);
  expect(c3.id).toBe("c");
  expect(c3.index).toBe(2);
  expect(d3.id).toBe("d");
  expect(d3.index).toBe(3);
  expect(e3).toBeUndefined();
  expect(computed).toHaveBeenCalledTimes(6);

  setCount(4);
  flush();
  const [b4, c4, d4, e4] = map();
  expect(b4.id).toBe("b");
  expect(b4.index).toBe(1);
  expect(c4.id).toBe("c");
  expect(c4.index).toBe(2);
  expect(d4.id).toBe("d");
  expect(d4.index).toBe(3);
  expect(e4.id).toBe("e");
  expect(e4.index).toBe(4);
  expect(computed).toHaveBeenCalledTimes(7);
});

it("recovers when count goes to 0, from changes, and count comes back nonzero (#2767)", () => {
  const [count, setCount] = createSignal(2);
  const [from, setFrom] = createSignal(2);

  const map = repeat(count, index => ({ index }), { from });

  let snapshot: any[] = [];
  createRoot(() => {
    createEffect(map, rows => {
      snapshot = rows;
    });
  });
  flush();
  expect(snapshot.map(r => r.index)).toEqual([2, 3]);

  // 1. clear rows
  setCount(0);
  flush();
  expect(snapshot.map((r: any) => r.index)).toEqual([]);

  // 2. show row 0 — simultaneously moves `from` to 0 and `count` to 1.
  // Without the `_offset` reset this throws "Cannot read properties of
  // undefined (reading 'dispose')" inside updateRepeat.
  setFrom(0);
  setCount(1);
  flush();
  expect(snapshot.map((r: any) => r.index)).toEqual([0]);
});

it("slides the window backwards: disposes departing rows and retains the overlap (#2767)", () => {
  const [from, setFrom] = createSignal(3);
  const disposed: number[] = [];

  const map = repeat(
    () => 3,
    index => {
      onCleanup(() => disposed.push(index));
      return { index };
    },
    { from }
  );

  let snapshot: any[] = [];
  createRoot(() => {
    createEffect(map, rows => {
      snapshot = rows.slice();
    });
  });
  flush();
  expect(snapshot.map(r => r.index)).toEqual([3, 4, 5]);
  const retained = snapshot[0]; // row at global index 3

  // window 3-5 -> 1-3: rows 4 and 5 leave, rows 1 and 2 enter, row 3 stays
  setFrom(1);
  flush();
  expect(snapshot.map(r => r.index)).toEqual([1, 2, 3]);
  // overlap row is the same instance, now at the tail
  expect(snapshot[2]).toBe(retained);
  // only the departing rows were disposed
  expect(disposed.sort()).toEqual([4, 5]);
});

describe("disjoint window jumps", () => {
  function windowed() {
    const [from, setFrom] = createSignal(0);
    let created = 0;
    let cleaned = 0;
    let view!: () => number[];
    createRoot(() => {
      view = repeat(
        () => 3,
        i => {
          created++;
          onCleanup(() => cleaned++);
          return i;
        },
        { from }
      );
    });
    flush();
    return {
      view,
      jump: (n: number) => {
        setFrom(n);
        flush();
      },
      live: () => created - cleaned
    };
  }

  it("a forward jump larger than the window creates only the window's rows", () => {
    const w = windowed();
    expect(w.view()).toEqual([0, 1, 2]);
    expect(w.live()).toBe(3);
    w.jump(10);
    expect(w.view()).toEqual([10, 11, 12]);
    expect(w.live()).toBe(3);
  });

  it("repeated disjoint jumps do not accumulate live scopes", () => {
    const w = windowed();
    w.jump(10);
    w.jump(20);
    expect(w.view()).toEqual([20, 21, 22]);
    expect(w.live()).toBe(3);
  });

  it("a backward disjoint jump maps the new window without crashing", () => {
    const w = windowed();
    w.jump(20);
    expect(() => w.jump(0)).not.toThrow();
    expect(w.view()).toEqual([0, 1, 2]);
    expect(w.live()).toBe(3);
  });

  it("initial render with a nonzero `from` maps only the window", () => {
    const [from] = createSignal(10);
    let created = 0;
    let view!: () => number[];
    createRoot(() => {
      view = repeat(
        () => 3,
        i => {
          created++;
          return i;
        },
        { from }
      );
    });
    flush();
    expect(view()).toEqual([10, 11, 12]);
    expect(created).toBe(3);
  });
});

it("disposes rows and shows the fallback when count becomes undefined", () => {
  const [count, setCount] = createSignal<number | undefined>(2);
  const disposed: number[] = [];

  const { view, dispose } = createRoot(dispose => ({
    dispose,
    view: repeat(
      () => count()!,
      index => {
        onCleanup(() => disposed.push(index));
        return index;
      },
      { fallback: () => "empty" }
    )
  }));

  try {
    expect(view()).toEqual([0, 1]);

    setCount(undefined);
    flush();

    const rows = view();
    expect(disposed.sort((a, b) => a - b)).toEqual([0, 1]);
    expect(rows).toEqual(["empty"]);
  } finally {
    dispose();
  }
});

it("shows the fallback when count is NaN", () => {
  createRoot(dispose => {
    try {
      const view = repeat(
        () => NaN,
        index => index,
        { fallback: () => "empty" }
      );

      expect(view()).toEqual(["empty"]);
    } finally {
      dispose();
    }
  });
});

it("shows the fallback when count is negative", () => {
  createRoot(dispose => {
    try {
      const view = repeat(
        () => -1,
        index => index,
        { fallback: () => "empty" }
      );

      expect(view()).toEqual(["empty"]);
    } finally {
      dispose();
    }
  });
});
