/** @vitest-environment node */
import { describe, expect, test } from "vitest";
import { createProjection, createRoot } from "../../src/server/index.js";
import { getProjectionTrace } from "../../src/server/signals.js";

const richValues = () => ({
  at: new Date(0),
  big: 5n,
  max: Infinity,
  labels: new Map([["k", 1]]),
  tags: new Set(["a"]),
  missing: undefined
});

const settle = () => new Promise(resolve => setTimeout(resolve));

const openTrace = (view: object) => getProjectionTrace(view)!.subscribe()[Symbol.asyncIterator]();

describe("server projection state copies", () => {
  test("an async generator's first value keeps values JSON cannot carry", async () => {
    await createRoot(async dispose => {
      const view = createProjection(async function* () {
        yield { row: richValues() };
      });
      await settle();
      expect(view.row).toStrictEqual(richValues());
      const trace = openTrace(view);
      expect((await trace.next()).value).toStrictEqual({ row: richValues() });
      await trace.return?.();
      dispose();
    });
  });

  test("a seedLoadingValue seed keeps values JSON cannot carry", async () => {
    await createRoot(async dispose => {
      const view = createProjection(
        async () => ({ row: richValues() }),
        { row: richValues() },
        { seedLoadingValue: true }
      );
      expect(view.row).toStrictEqual(richValues());
      await settle();
      dispose();
    });
  });

  test("a cyclic first value stays detached from later draft writes", async () => {
    type Item = { n: number; self?: Item };
    await createRoot(async dispose => {
      const item: Item = { n: 1 };
      item.self = item;
      const view = createProjection(
        async function* (draft: { items: Item[] }) {
          draft.items.push(item);
          yield;
          draft.items[0].n = 2;
          draft.items.push({ n: 3 });
          yield;
        },
        { items: [] }
      );
      await settle();
      const trace = openTrace(view);
      const snapshot = (await trace.next()).value as { items: Item[] };
      await trace.next();
      for (const { items } of [view, snapshot]) {
        expect(items).toHaveLength(1);
        expect(items[0].n).toBe(1);
        expect(items[0].self).toBe(items[0]);
      }
      await trace.return?.();
      dispose();
    });
  });

  test("dates, urls, maps and sets in the first value stay detached from later draft writes", async () => {
    const first = () => {
      const row = { status: "draft" };
      return {
        at: new Date(0),
        link: new URL("https://example.com/v1"),
        rows: [row],
        byId: new Map([["1", row]]),
        tags: new Set(["v1"])
      };
    };
    await createRoot(async dispose => {
      const view = createProjection(async function* (draft: ReturnType<typeof first>) {
        yield;
        draft.at.setUTCFullYear(2030);
        draft.link.pathname = "/v2";
        draft.rows[0].status = "published";
        draft.tags.add("v2");
        yield;
      }, first());
      await settle();
      const trace = openTrace(view);
      const snapshot = (await trace.next()).value as ReturnType<typeof first>;
      await trace.next();
      for (const state of [view, snapshot]) {
        expect(state.at).toEqual(new Date(0));
        expect(state.link.pathname).toBe("/v1");
        expect(state.byId.get("1")).toEqual({ status: "draft" });
        expect([...state.tags]).toEqual(["v1"]);
      }
      expect(snapshot.byId.get("1")).toBe(snapshot.rows[0]);
      await trace.return?.();
      dispose();
    });
  });

  test("the hydration snapshot flattens classes to data the codec carries", async () => {
    class Order {
      at = new Date(0);
      cancel = () => {};
      get year() {
        return this.at.getUTCFullYear();
      }
    }
    class Price {
      constructor(private cents: number) {}
      get [Symbol.toStringTag]() {
        return "Price";
      }
      toJSON() {
        return `$${this.cents / 100}`;
      }
    }
    await createRoot(async dispose => {
      const view = createProjection(async function* () {
        yield {
          order: new Order(),
          price: new Price(250),
          byId: new Map([["1", new Order()]]),
          list: ["a", () => {}, "b"],
          parsed: JSON.parse('{"__proto__":1}')
        };
      });
      await settle();
      const trace = openTrace(view);
      expect((await trace.next()).value).toStrictEqual({
        order: { at: new Date(0) },
        price: "$2.5",
        byId: new Map([["1", { at: new Date(0) }]]),
        list: ["a", null, "b"],
        parsed: JSON.parse('{"__proto__":1}')
      });
      await trace.return?.();
      dispose();
    });
  });
});
