/** @jsxImportSource @solidjs/web */
import { expect, test } from "vitest";
import { Loading, renderToStream } from "@solidjs/web";
import { createMemo, from } from "solid-js";

test("a retried component still receives the first value of its original subscription", async () => {
  const log: string[] = [];
  const ready = Promise.withResolvers<void>();
  let emit: ((value: string) => void) | undefined;
  function Page() {
    const user = createMemo(() =>
      from<string>(next => {
        log.push("open");
        emit = next;
        return () => {
          log.push("close");
          emit = undefined;
        };
      })
    );
    const page = createMemo(() => ready.promise);
    page();
    queueMicrotask(() => emit?.("Ada"));
    return <b>{user()}</b>;
  }
  const stream = renderToStream(() => (
    <Loading fallback="wait">
      <Page />
    </Loading>
  ));
  ready.resolve();
  expect(await stream).toMatch(/<b[^>]*>Ada<\/b>/);
  expect(log).toEqual(["open", "close"]);
});

test("a retried component still receives the first yield of a stream wrapped in from", async () => {
  const first = Promise.withResolvers<string>();
  async function* users() {
    yield await first.promise;
  }
  function Page() {
    const user = createMemo(() => from(users()));
    const page = createMemo(() => Promise.resolve("page"));
    page();
    first.resolve("Ada");
    return <b>{user()}</b>;
  }
  const html = await renderToStream(() => (
    <Loading fallback="wait">
      <Page />
    </Loading>
  ));
  expect(html).toMatch(/<b[^>]*>Ada<\/b>/);
});

test("aborting after a retry releases a subscription that never emits", async () => {
  const log: string[] = [];
  const controller = new AbortController();
  const retried = Promise.withResolvers<void>();
  function Page() {
    const user = createMemo(() =>
      from<string>(() => {
        log.push("open");
        return () => {
          log.push("close");
        };
      })
    );
    const page = createMemo(() => Promise.resolve("page"));
    page();
    retried.resolve();
    return <b>{user()}</b>;
  }
  const stream = renderToStream(
    () => (
      <Loading fallback="wait">
        <Page />
      </Loading>
    ),
    { signal: controller.signal }
  );
  const result = Promise.resolve(stream);
  await retried.promise;
  expect(log).toEqual(["open"]);
  controller.abort(new Error("disconnected"));
  await expect(result).rejects.toBe(controller.signal.reason);
  expect(log).toEqual(["open", "close"]);
});
