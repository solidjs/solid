import {
  action,
  createDeferred,
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  refresh,
  until
} from "../src/index.js";
import { expect, it } from "vitest";

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  flush();
};

for (const newMemo of [false, true])
  it(`a page that reads a deferred value opens while an action waits for the refetch (${newMemo ? "through a new memo" : "directly"})`, async () => {
    const asks: ((v: string) => void)[] = [];
    let shown = "",
      rows!: () => string,
      setPage!: (p: string) => void;
    createRoot(() => {
      rows = createMemo(() => new Promise<string>(ok => asks.push(ok)));
      const list = createDeferred(() => rows());
      const [page, set] = createSignal("home");
      setPage = set;
      const view = createMemo(() =>
        page() === "home" ? () => "home" : newMemo ? createMemo(() => list()) : list
      );
      createRenderEffect(
        () => view()(),
        v => {
          shown = v;
        }
      );
    });
    flush();
    asks[0]("old rows");
    await settle();

    action(function* () {
      refresh(rows);
      yield until(() => rows() === "new rows");
    })();
    await settle();
    setPage("list");
    await settle();
    expect(shown).toBe("old rows");
    asks[1]("new rows");
    await settle();
    expect(shown).toBe("new rows");
  });

const pages: Record<string, (list: () => string) => () => unknown> = {
  "a memo over a memo": list => {
    const a = createMemo(() => list());
    return createMemo(() => a());
  },
  "a boundary": list =>
    createLoadingBoundary(
      () => createMemo(() => list())(),
      () => "loading"
    )
};
for (const how of ["until", "refresh", "write"])
  for (const own of [true, false])
    for (const page in pages)
      it(`new content opens on the old rows through ${page} while an action ${how === "write" ? "holds the changed query" : `waits on ${how}`}${own ? " (the deferred fetches)" : ""}`, async () => {
        const asks: ((v: string) => void)[] = [],
          log: unknown[] = [];
        let rows!: () => string,
          setPage!: (p: string) => void,
          setQuery!: (q: number) => void,
          done!: () => void,
          pending: unknown;
        createRoot(() => {
          const [query, setQ] = createSignal(0);
          setQuery = setQ;
          const ask = () => {
            query();
            return new Promise<string>(ok => asks.push(ok));
          };
          rows = own ? createDeferred(ask) : createMemo(ask);
          const list = own ? rows : createDeferred(() => rows());
          const [at, set] = createSignal("home");
          setPage = set;
          const view = createMemo(() => (at() === "home" ? () => "home" : pages[page](list)));
          createRenderEffect(
            () => view()(),
            v => {
              log.push(v);
            }
          );
          createRenderEffect(
            () => isPending(list),
            v => {
              pending = v;
            }
          );
        });
        flush();
        asks[0]("old rows");
        await settle();
        await settle();
        const held = new Promise<void>(ok => (done = ok));
        action(function* () {
          if (how === "write") {
            setQuery(1);
            yield held;
          } else if (how === "refresh") yield refresh(rows);
          else {
            refresh(rows);
            yield until(() => rows() === "new rows");
          }
        })();
        await settle();
        setPage("list");
        await settle();
        expect(log).toEqual(["home", "old rows"]);
        asks[1]("new rows");
        await settle();
        await settle();
        // a landing over a held query shows with that hold (D-40, never leads)
        if (how === "write") expect(log).toEqual(["home", "old rows"]);
        done();
        await settle();
        await settle();
        expect(log).toEqual(["home", "old rows", "new rows"]);
        expect(pending).toBe(false);
      });
