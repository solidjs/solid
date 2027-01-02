// #5842: store proxy targets attach their internal Target graph back-reference
// via a non-enumerable, configurable Symbol so Node's util.inspect() and
// node:assert/strict do not bypass ownKeys and exponentially walk rt/u/n/p.
// `configurable: true` is required because BASE.ownKeys intentionally omits
// the internal symbol (Proxy [[OwnPropertyKeys]] invariant).
import assert from "node:assert/strict";
import util from "node:util";
import { describe, expect, test } from "vitest";
import { createMemo, createRoot, createStore } from "../../src/index.js";

function createNestedTrackedStore() {
  const [state] = createStore({
    cards: [
      { id: "a", fsrs: { reps: 0, state: 0 }, meta: { role: "v" } },
      { id: "b", fsrs: { reps: 0, state: 0 }, meta: { role: "n" } }
    ],
    events: []
  });
  const ids = createMemo(() => state.cards.map(c => c.id));
  const pending = createMemo(() => state.cards.filter(c => c.fsrs.reps === 0));
  ids();
  pending();
  void state.cards[0].fsrs.reps;
  void state.cards[1].fsrs.reps;
  return state;
}

describe("#5842 store proxy shell symbol is non-enumerable", () => {
  test("util.inspect with depth: Infinity does not expose the internal Target graph", () => {
    createRoot(() => {
      const state = createNestedTrackedStore();

      const nestedInspected = util.inspect(state.cards[0].fsrs, { depth: Infinity });
      const arrayInspected = util.inspect(state.cards, { depth: Infinity });

      expect(nestedInspected).not.toContain("Symbol(");
      expect(nestedInspected.length).toBeLessThan(256);
      expect(arrayInspected).not.toContain("Symbol(");
      expect(arrayInspected.length).toBeLessThan(256);
    });
  });

  test("failed node:assert/strict assert.equal on two store proxies terminates cleanly", () => {
    createRoot(() => {
      const state = createNestedTrackedStore();

      let caught: unknown;
      try {
        assert.equal(state.cards[0].fsrs, state.cards[1].fsrs);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(assert.AssertionError);
      const message = (caught as Error).message;
      expect(message).not.toContain("Symbol(");
      expect(message.length).toBeLessThan(1000);
    });
  });

  test("preserves Proxy ownKeys invariants and reads on object and array proxies", () => {
    createRoot(() => {
      const state = createNestedTrackedStore();

      expect(Array.isArray(state.cards)).toBe(true);
      expect(Reflect.ownKeys(state.cards)).toEqual(["0", "1", "length"]);
      expect(Object.keys(state.cards)).toEqual(["0", "1"]);
      expect(Reflect.ownKeys(state.cards[0].fsrs)).toEqual(["reps", "state"]);
      expect(Object.keys(state.cards[0].fsrs)).toEqual(["reps", "state"]);
      expect(state.cards[0].fsrs.reps).toBe(0);
      expect(state.cards[1].id).toBe("b");
    });
  });
});
