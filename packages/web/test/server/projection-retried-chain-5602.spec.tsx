/**
 * @jsxImportSource @solidjs/web
 */
// #5602: a component that creates two or more chained async projections and
// then reads a pending store in its body suspends and is re-created under
// <Loading>. The retried pass joins each projection's pending proxy by slot,
// but the discarded first pass's cleanup already marked the shared instance
// disposed, so `settleServerAsync` skips the chained projection's NotReady
// retry and `renderToStream` never ends. One projection and no retry settle.
import { describe, expect, test } from "vitest";
import { renderToStream, Loading } from "@solidjs/web";
import { createMemo, createProjection, createStore } from "solid-js";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const HANG = Symbol("hang");

function renderComplete(code: () => any, ms = 1000): Promise<string | typeof HANG> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(HANG), ms);
    renderToStream(code).then(
      html => {
        clearTimeout(timer);
        resolve(html);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function makeApp(chain: number, retry: boolean) {
  return () => {
    const [list] = createStore(
      async () => {
        await sleep(10);
        return [{ id: "q" }];
      },
      [] as { id: string }[]
    );
    const Child = () => {
      let last = createProjection(() => ({ id: list[0].id }), { id: "" });
      for (let i = 1; i < chain; i++) {
        const prev = last;
        last = createProjection(() => ({ id: prev.id }), { id: "" });
      }
      if (retry) void list.length;
      return <b>{last.id}</b>;
    };
    return (
      <Loading fallback="wait">
        <Child />
      </Loading>
    );
  };
}

describe("#5602: retried component joins chained server projections", () => {
  test("two chained projections with a retried body read converge", async () => {
    const html = await renderComplete(makeApp(2, true));
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);

  test("three chained projections with a retried body read converge", async () => {
    const html = await renderComplete(makeApp(3, true));
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);

  test("one projection with a retried body read is the control", async () => {
    const html = await renderComplete(makeApp(1, true));
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);

  test("two chained projections without the body read is the no-retry control", async () => {
    const html = await renderComplete(makeApp(2, false));
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);

  test("two chained promise-form projections with a retried body read converge", async () => {
    const App = () => {
      const [list] = createStore(
        async () => {
          await sleep(10);
          return [{ id: "q" }];
        },
        [] as { id: string }[]
      );
      const first = createProjection(async () => ({ id: list[0].id }), { id: "" });
      const last = createProjection(async () => ({ id: first.id }), { id: "" });
      void list.length;
      return <b>{last.id}</b>;
    };
    const html = await renderComplete(() => (
      <Loading fallback="wait">
        <App />
      </Loading>
    ));
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);

  test("two chained generator projections with a retried body read converge", async () => {
    const App = () => {
      const [list] = createStore(
        async () => {
          await sleep(10);
          return [{ id: "q" }];
        },
        [] as { id: string }[]
      );
      const first = createProjection(
        async function* (draft: { id: string }) {
          draft.id = list[0].id;
          yield;
        },
        { id: "" }
      );
      const last = createProjection(
        async function* (draft: { id: string }) {
          draft.id = first.id;
          yield;
        },
        { id: "" }
      );
      void list.length;
      return <b>{last.id}</b>;
    };
    const html = await renderComplete(() => (
      <Loading fallback="wait">
        <App />
      </Loading>
    ));
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);

  // A first pass's memo dies with it, so the shared projection must re-run
  // through the joining pass's derive. Reading the dead one never settles, and
  // spun the event loop once the projection was no longer marked disposed.
  test("a memo between two projections converges", async () => {
    const App = () => {
      const [list] = createStore(
        async () => {
          await sleep(10);
          return [{ id: "q" }];
        },
        [] as { id: string }[]
      );
      const Child = () => {
        const first = createProjection(() => ({ id: list[0].id }), { id: "" });
        const between = createMemo(() => first.id);
        const last = createProjection(() => ({ id: between() }), { id: "" });
        void list.length;
        return <b>{last.id}</b>;
      };
      return (
        <Loading fallback="wait">
          <Child />
        </Loading>
      );
    };
    const html = await renderComplete(() => <App />);
    expect(html).not.toBe(HANG);
    expect(html).toMatch(/<b[^>]*>q<\/b>/);
  }, 5_000);
});
