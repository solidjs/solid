/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5327: the production compile lowers `<Show>` to a branch memo that makes
 * its condition memo inside itself on every pass. With the condition reading
 * `isPending()` (a verdict reader) while a refetch holds, each branch pass
 * left its previous condition memo a zombie; the settle seam re-ran that
 * zombie as verdict work, and its change woke the branch memo, which made
 * another one, without end. A zombie only its own owner reads is not on
 * screen: it is not re-run. The issue's repro, with a smaller query cache.
 */
import { expect, test } from "vitest";
import {
  createContext,
  createMemo,
  createProjection,
  createSignal,
  flush,
  isPending,
  Loading,
  Show
} from "solid-js";
import { memo, render } from "../src/index.js";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function createQuery<T>(key: () => string | null, fetcher: (key: string) => Promise<T>) {
  const entries = new Map<string, { fetching: boolean; data?: T; promise?: Promise<T> }>();
  const [version, setVersion] = createSignal(0, { ownedWrite: true });
  const entryFor = (k: string) => {
    if (!entries.has(k)) entries.set(k, { fetching: false });
    return entries.get(k)!;
  };
  const fetch = (k: string) => {
    const entry = entryFor(k);
    if (entry.fetching) return entry.promise!;
    entry.fetching = true;
    entry.promise = fetcher(k).then(data => {
      entry.data = data;
      entry.fetching = false;
      setVersion(v => v + 1);
      return data;
    });
    setVersion(v => v + 1);
    return entry.promise;
  };
  const current = () => {
    version();
    const k = key();
    return k === null ? null : entryFor(k);
  };
  const wrapped = new WeakMap<Promise<T>, Promise<{ value: T }>>();
  const wrap = (promise: Promise<T>) => {
    if (!wrapped.has(promise))
      wrapped.set(
        promise,
        promise.then(value => ({ value }))
      );
    return wrapped.get(promise)!;
  };
  const store = createProjection<{ value: T }>(
    (draft: any): any => {
      const entry = current();
      if (entry === null) return new Promise(() => {});
      if (entry.fetching && (entry.data === undefined || draft.value !== undefined))
        return wrap(entry.promise!);
      if (entry.data !== undefined) return { value: entry.data };
      return wrap(fetch(key()!));
    },
    {} as { value: T }
  );
  const data = () => store.value;
  const fetching = createMemo(() => current()?.fetching ?? false);
  return {
    data,
    isFetching: () => fetching() || isPending(() => data()),
    refetch: () => {
      const k = key();
      if (k === null) return;
      entryFor(k).fetching = false;
      fetch(k);
    }
  };
}

test("#5327: a lowered Show over isPending settles when a sibling projection changes key mid-refetch", async () => {
  let conditionRuns = 0;
  const [selected, setSelected] = createSignal<string | null>(null);
  let refetch!: () => void;
  function Footer(props: { isFetching: () => boolean }) {
    return memo((): any =>
      memo(() => !!(++conditionRuns < 5000 && !props.isFetching()))() ? (
        <p>Not fetching</p>
      ) : undefined
    ) as any;
  }
  function Detail() {
    const detail = createQuery(selected, async id => {
      await sleep(30);
      return `Detail ${id}`;
    });
    return (
      <Show when={selected()}>
        <p>{detail.data()}</p>
      </Show>
    );
  }
  function App() {
    const rows = createQuery(
      () => "rows",
      async () => {
        await sleep(20);
        return ["row"];
      }
    );
    refetch = rows.refetch;
    return (
      <Loading fallback={<p>Loading</p>}>
        <p>{rows.data().length} rows</p>
        <Footer isFetching={rows.isFetching} />
        <Detail />
      </Loading>
    );
  }
  const Context = createContext(0);
  const c = document.createElement("div");
  const errors: unknown[] = [];
  const dispose = render(
    () => (
      <Context value={1}>
        <App />
      </Context>
    ),
    c
  );
  await sleep(40);
  flush();
  expect(c.textContent).toContain("1 rows");
  const before = conditionRuns;
  refetch();
  flush();
  await sleep(5);
  try {
    setSelected("1");
    flush();
  } catch (e) {
    errors.push(e);
  }
  for (let i = 0; i < 10; i++) {
    await sleep(10);
    try {
      flush();
    } catch (e) {
      errors.push(e);
    }
  }
  const runs = conditionRuns - before;
  const text = c.textContent;
  dispose();
  expect(errors).toEqual([]);
  expect(runs).toBeLessThan(20);
  expect(text).toContain("Detail 1");
});
