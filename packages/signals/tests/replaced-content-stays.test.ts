/**
 * A render effect that calls `isPending` builds content, so its old content goes
 * when the run that shows the new one goes out. That run can be the hold's, or be
 * cancelled by another lane's reveal: until it runs, the old content is on screen
 * and alive (F-2). So is content a memo builds and an effect shows.
 */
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
  mapArray,
  onCleanup,
  refresh
} from "../src/index.js";

async function tick() {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
}

function setup(next: 0 | 1, memo = false) {
  const asks: (() => void)[] = [];
  let panel!: { key: number; pending: boolean; live: boolean };
  let write!: (key: number, version?: number) => void,
    guess!: (key: number, keep?: boolean) => void;
  let end!: () => void, shownKey!: number;
  const dispose = createRoot(d => {
    const [version, setVersion] = createSignal(0);
    const [real, setReal] = createSignal(1);
    const [guessed, setGuessed] = createOptimistic<number | null>(null);
    const key = () => guessed() ?? real();
    const other = createMemo(() => {
      const v = version();
      return new Promise<number>(r => asks.push(() => r(v)));
    });
    const data = [0, 1, 2].map(i =>
      createMemo(() => {
        const v = version();
        // Nothing to load for the first key.
        return i ? new Promise<string>(r => asks.push(() => r(i + "." + v))) : "none";
      })
    );
    createRenderEffect(other, () => {});
    createRenderEffect(key, k => void (shownKey = k));
    const build = () => {
      const k = key();
      const o: typeof panel = {
        key: k,
        pending: isPending(() => data[next ? (k + 1) % 3 : key()]()),
        live: true
      };
      onCleanup(() => (o.live = false));
      if (!o.pending) {
        const text = createMemo(() => {
          const inner = createMemo(() => data[key()]());
          return () => inner();
        });
        createRenderEffect(
          () => text()(),
          () => {}
        );
      }
      return o;
    };
    createRenderEffect(memo ? createMemo(build) : build, o => void (panel = o));
    write = (k, v) => {
      if (v !== undefined) setVersion(v);
      setReal(k);
      flush();
    };
    guess = action(function* (k: number, keep?: boolean) {
      setGuessed(k);
      yield new Promise<void>(r => (end = r));
      if (keep) setReal(k);
    });
    return d;
  });
  const answer = async (n?: number) => {
    do {
      for (const a of asks.splice(0, n ?? asks.length)) a();
      await tick();
    } while (n === undefined && asks.length);
  };
  flush();
  return {
    answer,
    write,
    guess: (k: number, keep?: boolean) => (guess(k, keep), flush()),
    end: () => end(),
    dispose,
    panel: () => panel,
    shownKey: () => shownKey
  };
}

it("a panel whose replacement waits with a write stays alive", async () => {
  const s = setup(0);
  await s.answer();
  s.write(1, 1);
  expect(s.panel()).toEqual({ key: 1, pending: true, live: true });
  s.write(0);
  expect(s.panel().live).toBe(true);
  s.write(0, 2);
  expect(s.panel().live).toBe(true);
  await s.answer();
  expect(s.panel()).toEqual({ key: 0, pending: false, live: true });
  s.dispose();
});

it("a panel whose replacement another guess's reveal cancels stays alive", async () => {
  const s = setup(1);
  await s.answer();
  s.write(2, 1);
  expect(s.panel().live).toBe(true);
  s.guess(2);
  expect(s.panel().live).toBe(true);
  s.write(1);
  expect(s.panel().live).toBe(true);
  s.end();
  await s.answer();
  expect(s.panel()).toEqual({ key: 1, pending: false, live: true });
  s.dispose();
});

it("a panel a memo builds stays alive while its replacement waits for a request", async () => {
  let asks: (() => void)[] = [];
  const answer = async (n: number) => {
    for (const a of asks.splice(0, n)) a();
    await tick();
  };
  let panel!: { key: number; pending: boolean; live: boolean };
  let setVersion!: (v: number) => void, setKey!: (k: number) => void;
  const dispose = createRoot(d => {
    const [version, _setVersion] = createSignal(0);
    const [key, _setKey] = createSignal(0);
    setVersion = _setVersion;
    setKey = _setKey;
    const ask = () => {
      const v = version();
      return new Promise<number>(r => asks.push(() => r(v)));
    };
    const other = createMemo(ask);
    const first = createMemo(ask);
    const second = createMemo(ask);
    createRenderEffect(other, () => {});
    const built = createMemo(() => {
      const o = { key: key(), pending: isPending(() => (key() ? 0 : first())), live: true };
      onCleanup(() => (o.live = false));
      if (!o.pending)
        createRenderEffect(
          () => (key() ? second() : 0),
          () => {}
        );
      return o;
    });
    createRenderEffect(built, o => void (panel = o));
    return d;
  });
  flush();
  while (asks.length) await answer(3);
  expect(panel).toEqual({ key: 0, pending: false, live: true });
  setVersion(1);
  setKey(1);
  flush();
  expect(panel).toEqual({ key: 0, pending: true, live: true });
  await answer(2);
  expect(panel.live).toBe(true);
  await answer(1);
  expect(panel).toEqual({ key: 1, pending: false, live: true });
  dispose();
});

it("a panel a memo builds stays alive when a guess ends and its new panel waits", async () => {
  const s = setup(1, true);
  await s.answer();
  s.write(1, 1);
  expect(s.panel()).toEqual({ key: 1, pending: true, live: true });
  s.guess(2, true);
  expect(s.panel().live).toBe(true);
  s.end();
  await tick();
  expect(s.panel()).toEqual({ key: 1, pending: true, live: true });
  await s.answer();
  expect(s.panel()).toEqual({ key: 2, pending: false, live: true });
  s.dispose();
});

it("a panel keeps the key beside it when a guess ends and the change still waits", async () => {
  const s = setup(1);
  await s.answer();
  s.write(2, 1);
  await s.answer(2);
  s.guess(2);
  s.end();
  await tick();
  expect([s.shownKey(), s.panel()]).toEqual([1, { key: 1, pending: true, live: true }]);
  await s.answer();
  expect(s.panel()).toEqual({ key: 2, pending: false, live: true });
  s.dispose();
});

it("a panel stays alive when a write replaces what a guess waits for", async () => {
  const s = setup(1);
  await s.answer();
  s.write(1, 1);
  expect(s.panel()).toEqual({ key: 1, pending: true, live: true });
  s.guess(2);
  expect(s.panel().live).toBe(true);
  s.write(0);
  expect(s.panel().live).toBe(true);
  s.end();
  await s.answer();
  expect(s.panel()).toEqual({ key: 0, pending: false, live: true });
  s.dispose();
});

it.each([
  ["", false],
  [", beside a label that checks isPending", true]
])("a row stays alive while rows beside it ask again at a landing%s", async (_, label) => {
  type Row = { id: number; text: string; live: boolean };
  let asks: (() => void)[] = [];
  const answer = async () => {
    for (const a of asks.splice(0)) a();
    await tick();
  };
  let rows: Row[] = [];
  const view = () => rows.map(r => r.id + r.text + (r.live ? "" : " dead")).join();
  let write!: () => void, guess!: (ids: number[], again?: boolean) => void;
  const ends: (() => void)[] = [];
  const dispose = createRoot(d => {
    const [tab, setTab] = createSignal("a");
    const [real] = createSignal([1, 2]);
    const [guessed, setGuessed] = createOptimistic<number[] | null>(null);
    const ids = () => guessed() ?? real();
    const [other, setOther] = createSignal(0);
    const ask = <T>(v: T) => new Promise<T>(r => asks.push(() => r(v)));
    const slow = createMemo(() => ask(other()));
    createRenderEffect(slow, () => {});
    if (label)
      createRenderEffect(
        () => tab() + isPending(slow),
        () => {}
      );
    createRenderEffect(
      mapArray(ids, id => {
        const row: Row = { id, text: "empty", live: true };
        onCleanup(() => (row.live = false));
        const data = createMemo(() => ask(tab()));
        createRenderEffect(data, v => void (row.text = v));
        return row;
      }),
      v => void (rows = v)
    );
    write = () => (setTab("b"), setOther(1));
    guess = action(function* (v: number[], again?: boolean) {
      setGuessed(v);
      yield new Promise<void>(r => ends.push(r));
      if (again) refresh(slow);
    });
    return d;
  });
  flush();
  await answer();
  expect(view()).toBe("1a,2a");
  write();
  flush();
  guess([2]);
  flush();
  expect(view()).toBe("2a");
  guess([1, 2, 3], true);
  flush();
  const seen: string[] = [];
  while (asks.length || ends.length) {
    for (const e of ends.splice(0)) e();
    for (const a of asks.splice(0)) a();
    await tick();
    seen.push(view());
  }
  expect(seen.filter(v => v.includes("dead") || v.includes("empty"))).toEqual([]);
  expect(view()).toBe("1b,2b");
  dispose();
});
