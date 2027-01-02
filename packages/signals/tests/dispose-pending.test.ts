import { onTestFinished } from "vitest";
import {
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  isPending,
  latest,
  refresh
} from "../src/index.js";

function mount<T>(build: (dispose: () => void) => T) {
  return createRoot(dispose => {
    onTestFinished(() => {
      dispose();
      flush();
    });
    return build(dispose);
  });
}

function record<T>(read: () => T): T[] {
  const values: T[] = [];
  createRenderEffect(read, value => void values.push(value));
  return values;
}

it("releases a held write and its verdict when the pending source is disposed (D-9, D-23)", async () => {
  const [load, setLoad] = createSignal(false);
  const [tag, setTag] = createSignal("a");
  const request = Promise.withResolvers<string>();
  const { data, stop } = mount(stop => ({
    data: createMemo(() => (load() ? request.promise : "old")),
    stop
  }));
  const { shown, pending } = mount(() => ({
    shown: record(() => tag() + ":" + data()),
    pending: record(() => isPending(data))
  }));
  flush();
  setLoad(true);
  setTag("b");
  flush();
  expect(shown).toEqual(["a:old"]);
  expect(pending).toEqual([false, true]);

  stop();
  flush();
  expect(shown).toEqual(["a:old", "b:old"]);
  expect(pending).toEqual([false, true, false]);

  request.resolve("late");
  await Promise.resolve();
  flush();
  expect(shown).toEqual(["a:old", "b:old"]);
  expect(data()).toBe("old");
});

it.each(["promise", "iterator", "throw"])(
  "a pass that disposes itself cannot publish its %s to surviving readers (F-3, D-9)",
  async result => {
    const [id, setId] = createSignal(0);
    const request = Promise.withResolvers<string>();
    const open = vi.fn(async function* () {
      yield await request.promise;
    });
    const data = mount(stop =>
      createMemo(() => {
        if (!id()) return "old";
        stop();
        if (result === "throw") throw new Error("abandoned");
        if (result === "iterator") return { [Symbol.asyncIterator]: open };
        return request.promise;
      })
    );
    const shown = mount(() =>
      record(
        createErrorBoundary(
          () => id() + data(),
          () => "error"
        )
      )
    );
    flush();
    setId(1);
    flush();
    expect(shown).toEqual(["0old", "1old"]);
    expect(open).not.toHaveBeenCalled();
    request.resolve("late");
    await Promise.resolve();
    setId(2);
    flush();
    expect(shown).toEqual(["0old", "1old", "2old"]);
  }
);

it("a disposed first load has no answer for a live boundary (D-6, F-4)", async () => {
  const request = Promise.withResolvers<string>();
  const [show, setShow] = createSignal(true);
  const { data, stop } = mount(stop => ({ data: createMemo(() => request.promise), stop }));
  const shown = mount(() =>
    record(
      createLoadingBoundary(
        () => (show() ? data() : "other"),
        () => "waiting"
      )
    )
  );
  flush();
  stop();
  request.resolve("late");
  await Promise.resolve();
  flush();
  expect(shown).toEqual(["waiting"]);
  setShow(false);
  flush();
  expect(shown).toEqual(["waiting", "other"]);
});

it("disposal alone schedules the last verdict even with no render of the value (F-9, D-23)", async () => {
  const [load, setLoad] = createSignal(false);
  const { data, stop } = mount(stop => ({
    data: createMemo(() => (load() ? new Promise<number>(() => {}) : 1)),
    stop
  }));
  const pending = mount(() => record(() => isPending(data)));
  flush();
  setLoad(true);
  flush();
  expect(pending).toEqual([false, true]);
  stop();
  await Promise.resolve();
  expect(pending).toEqual([false, true, false]);
});

it("a second path to the same source keeps a joint update held (F-2, D-9)", async () => {
  const [id, setId] = createSignal(0);
  const flight = Promise.withResolvers<number>();
  const source = mount(() => createMemo(() => (id() ? flight.promise : 1)));
  const { left, stop } = mount(stop => ({ left: createMemo(() => source() * 10), stop }));
  const shown = mount(() => {
    const right = createMemo(() => source() * 100);
    return record(() => id() + left() + right());
  });
  flush();
  setId(1);
  flush();
  stop();
  flush();
  expect(isPending(left)).toBe(false);
  expect(shown).toEqual([110]);
  flight.resolve(2);
  await Promise.resolve();
  flush();
  expect(shown).toEqual([110, 211]);
});

it.each(["during", "after"])(
  "disposal %s a flush drops an unseen answer without releasing a live sibling (F-1, F-2, D-9)",
  async when => {
    const [id, setId] = createSignal(0);
    const [show, setShow] = createSignal(false);
    const sibling = Promise.withResolvers<number>();
    const { data, stop } = mount(stop => ({
      data: createMemo(() => (id() === 2 ? new Promise<number>(() => {}) : id())),
      stop
    }));
    const { derived, shown, extra } = mount(() => {
      const gate = createMemo(() => (id() ? sibling.promise : 0));
      const derived = createMemo(() => data() * 10);
      if (when === "during")
        createMemo(() => {
          if (id() === 2) stop();
        });
      const shown = record(() => gate() + derived());
      const extra = record(() => (show() ? data() : -1));
      return { derived, shown, extra };
    });
    flush();
    setId(1);
    flush();
    expect(latest(derived)).toBe(10);
    setId(2);
    flush();
    if (when === "after") stop();
    flush();
    setShow(true);
    flush();
    expect(extra).toEqual([-1, 0]);
    expect(shown).toEqual([0]);
    expect(isPending(data)).toBe(false);
    expect(latest(derived)).toBe(0);
    sibling.resolve(2);
    await Promise.resolve();
    flush();
    expect(shown).toEqual([0, 2]);
    expect(extra).toEqual([-1, 0]);
  }
);

it.each(["direct", "upstream"])(
  "settles live readers of a disposed projection waiting on %s work (F-3, D-23)",
  async kind => {
    const [id, setId] = createSignal(0);
    const request = Promise.withResolvers<{ count: number }>();
    const read = () => (id() ? request.promise : { count: 1 });
    const input = kind === "direct" ? read : mount(() => createMemo(read));
    const { data, stop } = mount(stop => ({
      data: createProjection(() => input(), { count: 0 }),
      stop
    }));
    const { shown, pending } = mount(() => {
      const count = createMemo(() => data.count * 2);
      return {
        shown: record(() => id() + ":" + count()),
        pending: record(() => isPending(() => data.count))
      };
    });
    flush();
    setId(1);
    flush();
    expect(shown).toEqual(["0:2"]);
    expect(pending).toEqual([false, true]);
    stop();
    flush();
    expect(shown).toEqual(["0:2", "1:2"]);
    expect(pending).toEqual([false, true, false]);
    request.resolve({ count: 2 });
    await Promise.resolve();
    flush();
    expect(data.count).toBe(1);
  }
);

it.each(["first", "last"])(
  "a replaced child stops holding the new branch when its old request finishes %s (F-3, D-9)",
  async order => {
    const [step, setStep] = createSignal(0);
    const old = Promise.withResolvers<string>();
    const next = Promise.withResolvers<string>();
    let loading = false;
    const { a, b, shown } = mount(() => {
      const a = createMemo(() => (loading ? old.promise : "a"));
      const b = createMemo(() => (loading ? next.promise : "b"));
      const view = createMemo(() => {
        if (!step()) return "start";
        if (step() === 1) {
          const child = createMemo(() => a());
          return child();
        }
        return b();
      });
      return { a, b, shown: record(view) };
    });
    flush();
    loading = true;
    refresh(a);
    refresh(b);
    setStep(1);
    flush();
    setStep(2);
    flush();
    if (order === "first") {
      old.resolve("late");
      await Promise.resolve();
      flush();
    }
    expect(shown).toEqual(["start"]);
    next.resolve("b");
    await Promise.resolve();
    flush();
    expect(shown).toEqual(["start", "b"]);
    if (order === "last") {
      old.resolve("late");
      await Promise.resolve();
      flush();
    }
    expect(shown).toEqual(["start", "b"]);
  }
);

it.each(["memo", "projection", "derived store"])(
  "an unrelated write beside a refetching %s leaves its frame held (F-1, F-2, D-3)",
  async kind => {
    const [id, setId] = createSignal(0);
    const [other, setOther] = createSignal("x");
    const request = Promise.withResolvers<{ name: string }>();
    const { ids, rows } = mount(() => {
      const load = () => (id() ? request.promise : { name: "a" });
      let name: () => string;
      if (kind === "memo") {
        const row = createMemo(load);
        name = () => row().name;
      } else {
        const row =
          kind === "projection"
            ? createProjection(load, { name: "" })
            : createStore(load, { name: "" })[0];
        name = () => row.name;
      }
      return { ids: record(id), rows: record(() => other() + ":" + name()) };
    });
    flush();
    setId(1);
    flush();
    setOther("y");
    flush();
    expect(ids).toEqual([0]);
    expect(rows.at(-1)).toBe("y:a");
    request.resolve({ name: "b" });
    await Promise.resolve();
    flush();
    expect(ids).toEqual([0, 1]);
    expect(rows.at(-1)).toBe("y:b");
  }
);

it("a source a commit disposes does not tie the next write to the hold that waited on it (F-1, D-9)", async () => {
  const [id, setId] = createSignal(0);
  const [branch, setBranch] = createSignal(0);
  const [other, setOther] = createSignal(0);
  const sibling = Promise.withResolvers<number>();
  const { shown, others } = mount(() => {
    let data!: () => number;
    const view = createMemo(() => {
      if (branch()) return 1;
      data = createMemo(() => (id() ? new Promise<number>(() => {}) : 0));
      return 0;
    });
    record(view);
    const gate = createMemo(() => (id() ? sibling.promise : 0));
    // Marked by the re-ask, not re-run: it reads nothing else that changed.
    record(data);
    return { shown: record(() => id() + ":" + gate()), others: record(other) };
  });
  flush();
  setId(1);
  flush();
  setBranch(1);
  flush();
  setOther(1);
  flush();
  expect(others).toEqual([0, 1]);
  expect(shown).toEqual(["0:0"]);
  sibling.resolve(2);
  await Promise.resolve();
  flush();
  expect(shown).toEqual(["0:0", "1:2"]);
});
