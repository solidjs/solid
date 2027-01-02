import {
  action,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  refresh
} from "../src/index.js";
import { expect, it } from "vitest";

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  flush();
};

for (const order of ["refresh then write", "write then refresh"])
  for (const inAction of [false, true])
    for (const derived of [false, true])
      it(`a new query is pending beside a refresh in its tick: ${order}${inAction ? " in an action" : ""}${derived ? ", read through a memo" : ""}`, async () => {
        const asks: ((v: string) => void)[] = [];
        let searching: unknown, answer!: () => string, setQuery!: (q: string) => void;
        createRoot(() => {
          const [query, set] = createSignal("a");
          setQuery = set;
          answer = createMemo(() => {
            query();
            return new Promise<string>(ok => asks.push(ok));
          });
          const rows = derived ? createMemo(() => answer()) : answer;
          createRenderEffect(
            () => isPending(rows),
            v => {
              searching = v;
            }
          );
          createRenderEffect(rows, () => {});
        });
        flush();
        asks[0]("ann");
        await settle();
        const change = () => {
          if (order === "refresh then write") refresh(answer);
          setQuery("b");
          if (order !== "refresh then write") refresh(answer);
        };
        if (inAction)
          action(function* () {
            change();
          })();
        else change();
        await settle();
        expect(asks.length).toBe(2);
        expect(searching).toBe(true);
        asks[1]("bob");
        await settle();
        expect(searching).toBe(false);
      });

for (const write of [false, true])
  it(`a memo over a refreshed answer ${write ? "is pending while it holds a write" : "stays quiet"}`, async () => {
    const asks: ((v: string) => void)[] = [],
      shown: string[] = [];
    let pending: unknown, answer!: () => string, setSort!: (s: string) => void;
    createRoot(() => {
      const [sort, set] = createSignal("date");
      setSort = set;
      answer = createMemo(() => new Promise<string>(ok => asks.push(ok)));
      const rows = createMemo(() => `${answer()} by ${sort()}`);
      createRenderEffect(
        () => isPending(rows),
        v => {
          pending = v;
        }
      );
      createRenderEffect(rows, v => {
        shown.push(v);
      });
    });
    flush();
    asks[0]("one");
    await settle();
    refresh(answer);
    if (write) setSort("name");
    await settle();
    expect(pending).toBe(write);
    expect(shown).toEqual(["one by date"]);
    asks[1]("two");
    await settle();
    expect(pending).toBe(false);
    expect(shown.at(-1)).toBe(write ? "two by name" : "two by date");
  });
