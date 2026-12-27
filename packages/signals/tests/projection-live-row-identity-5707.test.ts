import { describe, expect, it } from "vitest";
import {
  action,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  mapArray,
  onCleanup,
  untrack
} from "../src/index.js";

// #5707: a derive that returns rows of another store keeps each row's proxy by
// key when the source replaces the record, as it does for copied rows.
// (docs/rules-mining/projections.md, R6)

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
const doc = (id: number, value: number, note = value) => ({
  id,
  value,
  meta: { note },
  tags: [
    { id: 1, n: value },
    { id: 2, n: value }
  ]
});

const makers: [string, (fn: () => any) => any][] = [
  ["createProjection", fn => createProjection(fn, [] as any, { key: "id" })],
  ["createStore", fn => createStore(fn as any, [] as any, { key: "id" } as any)[0]],
  ["createOptimisticStore", fn => createOptimisticStore(fn as any, [] as any)[0]]
];

describe.each(makers)("%s over live rows (#5707)", (_, make) => {
  it("keeps a row, and what is below it, when its record is replaced", () => {
    createRoot(() => {
      const [state, setState] = createStore({ docs: [doc(1, 0), doc(2, 0)] });
      const list = make(() => state.docs.filter(d => d.value >= 0));
      const log: string[] = [];
      const rows = mapArray(
        () => list,
        (d: any) => {
          const id = untrack(() => d.id);
          log.push("mount " + id);
          onCleanup(() => log.push("dispose " + id));
          return d;
        }
      );
      createRenderEffect(
        () =>
          rows()
            .map((d: any) => `${d.value}/${d.meta.note}/${d.tags.map((t: any) => t.n)}`)
            .join(" "),
        v => {
          log.push(v);
        }
      );
      return () => {
        flush();
        expect(log.splice(0)).toEqual(["mount 1", "mount 2", "0/0/0,0 0/0/0,0"]);
        const row = list[0];
        const meta = row.meta;
        const tag = row.tags[1];

        setState(s => {
          s.docs = [doc(1, 1), doc(2, 2)];
        });
        flush();
        expect(log.splice(0)).toEqual(["1/1/1,1 2/2/2,2"]);

        setState(s => {
          s.docs = [doc(2, 3), { ...doc(1, 4), tags: [{ id: 2, n: 5 }] }];
        });
        flush();
        expect(log.splice(0)).toEqual(["3/3/3,3 4/4/5"]);
        expect(list[1]).toBe(row);
        expect(row.meta).toBe(meta);
        expect(row.tags[0]).toBe(tag);

        // The row follows its new record.
        setState(s => {
          s.docs[1].value = 6;
        });
        flush();
        expect(log.splice(0)).toEqual(["3/3/3,3 6/4/5"]);
      };
    })();
  });

  it("follows another source row of the same key, and leaves a new key alone", () => {
    createRoot(() => {
      const [a] = createStore({ docs: [{ id: 1, from: "a" }] });
      const [b] = createStore({
        docs: [
          { id: 2, from: "b" },
          { id: 1, from: "b" }
        ]
      });
      const [pick, setPick] = createSignal(false);
      const list = make(() => (pick() ? b : a).docs.filter(() => true));
      createRenderEffect(
        () => list.map((d: any) => d.from),
        () => {}
      );
      return () => {
        flush();
        const row = list[0];
        setPick(true);
        flush();
        expect(list[1]).toBe(row);
        expect(list[0]).not.toBe(row);
        expect(list.map((d: any) => d.from)).toEqual(["b", "b"]);
        setPick(false);
        flush();
        expect(list[0]).toBe(row);
        expect(row.from).toBe("a");
      };
    })();
  });
});

describe("a held switch of record (#5707)", () => {
  it("shows with its hold, in untracked reads too (F-1)", async () => {
    const waits: Record<number, () => void> = {};
    const shown: string[] = [];
    let go!: () => Promise<void>;
    createRoot(() => {
      const [state, setState] = createStore({ docs: [doc(1, 0)], one: { v: "a" } });
      const [q, setQ] = createSignal(0);
      const [data] = createSignal(() => {
        const k = q();
        return new Promise<number>(r => (waits[k] = () => r(k)));
      });
      const list: any = createProjection(() => state.docs.filter(() => true), [] as any);
      const one: any = createProjection(() => state.one as any, {} as any);
      const read = () => `${list[0].value}${list[0].meta.note}${list[0].tags[0].n}${one.v}`;
      createRenderEffect(read, v => {
        shown.push(v);
      });
      createRenderEffect(data, v => {
        shown.push("data " + v);
      });
      go = async () => {
        await settle();
        waits[0]();
        await settle();
        const row = list[0];
        shown.length = 0;
        setQ(1);
        setState(s => {
          s.docs = [doc(1, 1)];
          s.one = { v: "b" };
        });
        await settle();
        expect(shown).toEqual([]);
        expect(untrack(read)).toBe("000a");
        waits[1]();
        await settle();
        expect(shown.sort()).toEqual(["111b", "data 1"]);
        expect(untrack(read)).toBe("111b");
        expect(list[0]).toBe(row);
      };
    });
    await go();
  });

  it("shows no held value beside a guess (F-1)", async () => {
    const shown: string[] = [];
    let land!: () => void;
    let go!: () => Promise<void>;
    createRoot(() => {
      const [state, setState] = createStore({ docs: [doc(1, 0), doc(2, 0)] });
      const [q, setQ] = createSignal(0);
      const [data] = createSignal(() => (q(), new Promise<void>(r => (land = r))));
      const [list, setList] = createOptimisticStore(
        () => state.docs.filter(() => true),
        [] as any[]
      );
      createRenderEffect(
        () => list.map((d: any) => `${d.value}/${d.meta.note}`).join(),
        v => {
          shown.push(v);
        }
      );
      createRenderEffect(data, () => {});
      go = async () => {
        await settle();
        land();
        await settle();
        action(function* () {
          setList(l => {
            l[0].value = "guess";
          });
          yield new Promise(() => {});
        })();
        await settle();
        shown.length = 0;
        setQ(1);
        setState(s => {
          s.docs = [doc(1, 0, 7), doc(2, 0, 7)];
        });
        await settle();
        for (const v of shown) expect(v).toBe("guess/0,0/0");
        expect(untrack(() => list[0].meta.note)).toBe(0);
      };
    });
    await go();
  });

  it("keeps a guess below the row, and its reader running", async () => {
    const shown: string[] = [];
    let go!: () => Promise<void>;
    createRoot(() => {
      const [state, setState] = createStore({ docs: [doc(1, 0), doc(2, 0)] });
      const [list, setList] = createOptimisticStore(
        () => state.docs.filter(() => true),
        [] as any[]
      );
      const rows = mapArray(
        () => list,
        (d: any) => d
      );
      createRenderEffect(
        () =>
          rows()
            .map((d: any) => d.id + "=" + d.meta.note)
            .join(),
        v => {
          shown.push(v);
        }
      );
      go = async () => {
        await settle();
        let end!: () => void;
        const wait = new Promise<void>(r => (end = r));
        action(function* () {
          setList(l => {
            l[0].meta.note = "guess";
          });
          yield wait;
        })();
        await settle();
        setState(s => {
          s.docs = [s.docs[0], doc(2, 3)];
        });
        await settle();
        setState(s => {
          s.docs = [...s.docs].reverse();
        });
        await settle();
        expect(shown.at(-1)).toBe("2=3,1=guess");
        setState(s => {
          s.docs = [doc(2, 5), doc(1, 5)];
        });
        await settle();
        expect(shown.at(-1)).toMatch(/1=guess$/);
        expect(untrack(() => list[1].meta.note)).toBe("guess");
        end();
        await settle();
        expect(shown.at(-1)).toBe("2=5,1=5");
        setState(s => {
          s.docs[1].meta.note = 7;
        });
        await settle();
        expect(shown.at(-1)).toBe("2=5,1=7");
      };
    });
    await go();
  });
});
