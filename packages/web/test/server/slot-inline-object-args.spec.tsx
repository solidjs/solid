/**
 * @jsxImportSource @solidjs/web
 */
import { describe, expect, it } from "vitest";
import { createMemo, createProjection } from "solid-js";
import { Loading } from "@solidjs/web";
import { renderServerComponent } from "../../frames/src/frame-sink.js";
import { createJSONDataTable } from "../../serialization/src/serializer.js";
import { records } from "./wire.js";

const after = <T,>(value: T, ms: number): Promise<T> =>
  new Promise(r => setTimeout(() => r(value), ms));

/** Every value the client reads for `row#0`'s `row`, in wire order. */
async function rows(Comp: (props: any) => any) {
  const chunks: any[] = await (renderServerComponent(Comp, { frame: { id: "f" } }) as any);
  const table = createJSONDataTable();
  for (const c of chunks) if (c.type === "data") table.apply(c);
  const read = records(chunks, "slot:").map(([, r]) =>
    r.args.row && r.args.row.$ref ? table.resolve(r.args.row) : r.args.row
  );
  table.close();
  return Promise.all(read);
}

describe("slot args that build a new object per read", () => {
  it("sends an unchanged object once, however many commits the response has", async () => {
    const r = { id: 1 };
    const Later = (p: { ms: number }) => {
      const v = createMemo(async () => after("v" + p.ms, p.ms));
      return <b>{v()}</b>;
    };
    const plain = await rows(props => (
      <div>
        <props.row row={{ id: r.id }} />
      </div>
    ));
    expect(plain).toEqual([{ id: 1 }]);
    const streamed = await rows(props => (
      <div>
        <props.row row={[r].map(x => ({ ...x }))} />
        <Loading fallback="…">
          <Later ms={2} />
        </Loading>
        <Loading fallback="…">
          <Later ms={8} />
        </Loading>
      </div>
    ));
    expect(streamed).toEqual([[{ id: 1 }]]);
  });

  it("delivers an object that changed in the last flush", async () => {
    const seen = await rows(props => {
      const state = { stage: "first" };
      const done = createMemo(async () => {
        await after(null, 5);
        state.stage = "second";
        return "ok";
      });
      return (
        <div>
          <props.row row={{ stage: state.stage }} />
          <Loading fallback="…">
            <p>{done()}</p>
          </Loading>
        </div>
      );
    });
    expect(seen).toEqual([{ stage: "first" }, { stage: "second" }]);
  });

  it("delivers a change that lands while another arg is still pending", async () => {
    const seen = await rows(props => {
      const state = { stage: "first" };
      const slow = createMemo(async () => {
        await after(null, 10);
        state.stage = "second";
        return "ok";
      });
      return (
        <div>
          <props.row row={{ stage: state.stage }} />
          <props.other slow={slow()} />
        </div>
      );
    });
    const stages = seen.filter(v => v !== undefined);
    expect(stages[0]).toEqual({ stage: "first" });
    expect(stages[stages.length - 1]).toEqual({ stage: "second" });
  });

  it("delivers a value only references can compare", async () => {
    const seen = await rows(props => (
      <div>
        <props.row row={new Map([["id", 1]])} />
      </div>
    ));
    for (const v of seen) expect(v).toEqual(new Map([["id", 1]]));
  });

  it("sends an unchanged cycle once", async () => {
    const seen = await rows(props => {
      const read = () => {
        const node: any = { id: 1 };
        node.self = node;
        return node;
      };
      return (
        <div>
          <props.row row={read()} />
        </div>
      );
    });
    expect(seen.length).toBe(1);
    expect(seen[0].self).toBe(seen[0]);
  });

  it("sends a nested projection swapped for an equal one", async () => {
    const seen = await rows(props => {
      const make = () => createProjection(async () => after({ n: 1 }, 1), { n: 1 });
      const first = make();
      const second = make();
      let list = first;
      const read = () => list;
      const done = createMemo(async () => {
        await after(null, 20);
        list = second;
        return "ok";
      });
      return (
        <div>
          <props.row row={{ list: read() }} />
          <Loading fallback="…">
            <p>{done()}</p>
          </Loading>
        </div>
      );
    });
    expect(seen[seen.length - 1].list).not.toBe(seen[0].list);
  });

  it("reads an arg that starts a request once per send", async () => {
    let requests = 0;
    const load = () => Promise.resolve(++requests);
    const seen = await rows(props => {
      const done = createMemo(async () => after("ok", 5));
      return (
        <div>
          <props.row row={{ data: load() }} />
          <Loading fallback="…">
            <p>{done()}</p>
          </Loading>
        </div>
      );
    });
    expect(requests).toBe(seen.length);
  });

  it("compares dates by their time", async () => {
    const seen = await rows(props => (
      <div>
        <props.row row={{ at: new Date(5) }} />
      </div>
    ));
    expect(seen).toEqual([{ at: new Date(5) }]);
  });

  it("sees a change of key order", async () => {
    const seen = await rows(props => {
      let order = ["a", "b"];
      const done = createMemo(async () => {
        await after(null, 5);
        order = ["b", "a"];
        return "ok";
      });
      return (
        <div>
          <props.row row={Object.fromEntries(order.map(k => [k, 1]))} />
          <Loading fallback="…">
            <p>{done()}</p>
          </Loading>
        </div>
      );
    });
    expect(seen.map(v => Object.keys(v))).toEqual([
      ["a", "b"],
      ["b", "a"]
    ]);
  });

  it.each<[string, () => { read: () => any; change: () => void }, any]>([
    [
      "an edited object replaced by its copy",
      () => {
        const state = { row: { n: 1 } };
        return {
          read: () => state.row,
          change: () => ((state.row.n = 2), (state.row = { ...state.row }))
        };
      },
      { n: 2 }
    ],
    [
      "an edited list replaced by its copy, in an object built per read",
      () => {
        const state = { list: [1] };
        return {
          read: () => ({ list: state.list }),
          change: () => (state.list.push(2), (state.list = [...state.list]))
        };
      },
      { list: [1, 2] }
    ],
    [
      "a string that spells an object's digest",
      () => {
        let row: any = "[{k2:idn1;}]";
        return { read: () => row, change: () => (row = { id: 1 }) };
      },
      { id: 1 }
    ],
    [
      "negative zero",
      () => {
        let n = 0;
        return { read: () => ({ n }), change: () => (n = -0) };
      },
      { n: -0 }
    ],
    [
      "a hole that was undefined",
      () => {
        let list: any[] = [undefined];
        return { read: () => list, change: () => (list = new Array(1)) };
      },
      new Array(1)
    ],
    [
      "shared references that were separate",
      () => {
        const x = { v: 1 };
        let shared = false;
        return {
          read: () => (shared ? { a: x, b: x } : { a: { v: 1 }, b: { v: 1 } }),
          change: () => (shared = true)
        };
      },
      { a: { v: 1 }, b: { v: 1 } }
    ],
    [
      "an object that became frozen",
      () => {
        let row = { n: 1 };
        return { read: () => row, change: () => (row = Object.freeze({ n: 1 })) };
      },
      { n: 1 }
    ],
    [
      "a replaced async-iterable array",
      () => {
        const source = () =>
          Object.assign([], {
            async *[Symbol.asyncIterator]() {
              yield 1;
            }
          });
        let live = source();
        return { read: () => live, change: () => (live = source()) };
      },
      expect.anything()
    ],
    [
      "a replaced plain-object async iterable",
      () => {
        const source = () => ({
          async *[Symbol.asyncIterator]() {
            yield 1;
          }
        });
        let live = source();
        return { read: () => live, change: () => (live = source()) };
      },
      expect.anything()
    ]
  ])("sends %s", async (_, make, last) => {
    const { read, change } = make();
    const seen = await rows(props => {
      const done = createMemo(async () => {
        await after(null, 5);
        change();
        return "ok";
      });
      return (
        <div>
          <props.row row={read()} />
          <Loading fallback="…">
            <p>{done()}</p>
          </Loading>
        </div>
      );
    });
    expect(seen.length).toBe(2);
    expect(seen[1]).toEqual(last);
  });
});
