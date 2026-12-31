/** @jsxImportSource @solidjs/web */
import { describe, expect, test, vi } from "vitest";
import { OBSERVE, createMemo, onCleanup } from "solid-js";
import { sharedConfig } from "solid-js/internal";
import {
  Loading,
  getHydrationWriter,
  getTraceContext,
  renderToStream,
  type HydrationWriter,
  type RenderEvent
} from "@solidjs/web";
import { watchEscapes } from "./stream-settle-harness.js";

describe("renderToStream throws on the first pass (#5713)", () => {
  const error = new Error("first pass");
  function Boom(): never {
    throw error;
  }

  test.each(["resolve", "reject", "nested"])(
    "a waiting <Loading> settles later (%s)",
    async mode => {
      const outer = Promise.withResolvers<string>();
      const inner = Promise.withResolvers<string>();
      const fallback = vi.fn(() => "waiting");
      const onError = vi.fn();
      const onCompleteShell = vi.fn();
      const onCompleteAll = vi.fn();
      function Page() {
        const data = createMemo(() => outer.promise);
        const child = mode === "nested" && createMemo(() => inner.promise);
        return (
          <main>
            <Loading fallback={fallback()}>
              {child && (
                <Loading fallback={fallback()}>
                  <i>{child()}</i>
                </Loading>
              )}
              <p>{data()}</p>
            </Loading>
            <Boom />
          </main>
        );
      }

      const escaped = await watchEscapes(async () => {
        expect(() => renderToStream(Page, { onError, onCompleteShell, onCompleteAll })).toThrow(
          error
        );
        expect(fallback).toHaveBeenCalledTimes(mode === "nested" ? 2 : 1);
        if (mode === "nested") {
          inner.resolve("child");
          await new Promise<void>(resolve => setImmediate(resolve));
        }
        if (mode === "reject") outer.reject(new Error("late rejection"));
        else outer.resolve("done");
      });
      expect(escaped).toEqual([]);
      expect(onError).toHaveBeenCalledExactlyOnceWith(
        error,
        expect.objectContaining({ kind: "render", handling: "failed" })
      );
      expect(onCompleteShell).not.toHaveBeenCalled();
      expect(onCompleteAll).not.toHaveBeenCalled();
    }
  );

  test("a fragment already queued to inline never edits the missing shell", async () => {
    const escaped = await watchEscapes(async () => {
      expect(() =>
        renderToStream(() => {
          sharedConfig.context!.registerFragment("0")("ready");
          throw error;
        })
      ).toThrow(error);
    });
    expect(escaped).toEqual([]);
  });

  test("owns late rejections from a memo, hydration writes and a shell blocker", async () => {
    const memo = Promise.withResolvers<string>();
    const value = Promise.withResolvers<string>();
    const deferred = Promise.withResolvers<string>();
    const blocker = Promise.withResolvers<void>();
    const onError = vi.fn();
    const escaped = await watchEscapes(async () => {
      expect(() =>
        renderToStream(
          () => {
            createMemo(() => memo.promise);
            const writer = getHydrationWriter()!;
            writer.write("lib:value", value.promise);
            writer.write("lib:deferred", deferred.promise, { deferStream: true });
            sharedConfig.context!.block(blocker.promise);
            throw error;
          },
          { onError }
        )
      ).toThrow(error);
      memo.reject(new Error("memo"));
      value.reject(new Error("value"));
      deferred.reject(new Error("deferred"));
      blocker.reject(new Error("blocker"));
    });
    expect(escaped).toEqual([]);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("closes the writer and returns an iterator with a pending pull", async () => {
    const next = vi.fn(() => new Promise<never>(() => {}));
    const close = vi.fn(async () => ({ done: true }));
    let writer!: HydrationWriter;
    const escaped = await watchEscapes(async () => {
      expect(() =>
        renderToStream(() => {
          writer = getHydrationWriter()!;
          writer.write("lib:items", { [Symbol.asyncIterator]: () => ({ next, return: close }) });
          throw error;
        })
      ).toThrow(error);
    });
    expect(escaped).toEqual([]);
    expect(next).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(writer.write("lib:late", 1)).toBe(false);
  });

  test("runs all cleanups synchronously and preserves the original throw", () => {
    const cleanup = vi.fn();
    const cleanupError = new Error("cleanup");
    const onError = vi.fn();
    let thrown: unknown;
    try {
      renderToStream(
        () => {
          onCleanup(cleanup);
          onCleanup(() => {
            throw cleanupError;
          });
          throw error;
        },
        { onError }
      );
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBe(error);
    expect(cleanup).toHaveBeenCalledTimes(1);
    const failed = expect.objectContaining({ kind: "render", handling: "failed" });
    expect(onError.mock.calls).toEqual([
      [error, failed],
      [cleanupError, failed]
    ]);
  });

  test("leaves the synchronous failure to the frame caller and closes its serializer", () => {
    const failed = vi.fn();
    const close = vi.fn();
    const options = {
      sink: { failed },
      serializer: () => ({ write() {}, flush() {}, close }),
      onError: vi.fn()
    };
    expect(() => renderToStream(Boom, options)).toThrow(error);
    expect(close).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
    expect(options.onError).toHaveBeenCalledTimes(1);
  });

  test("settles the render as an error under its trace without reporting a disconnect", () => {
    const capture = OBSERVE!.diagnostics.capture();
    const records: RenderEvent[] = [];
    let trace, atSettle;
    const off = OBSERVE!.records.subscribe("render", event => {
      records.push(event);
      atSettle = getTraceContext();
    });
    try {
      expect(() =>
        renderToStream(() => {
          trace = getTraceContext();
          throw error;
        })
      ).toThrow(error);
      expect(records).toMatchObject([{ mode: "stream", outcome: "error" }]);
      expect(records[0].shellMs).toBeUndefined();
      expect(trace).toBeDefined();
      expect(atSettle).toBe(trace);
      expect(sharedConfig.context).toHaveProperty("trace", undefined);
      expect(capture.events.map(e => e.code)).not.toContain("SSR_STREAM_ABANDONED");
    } finally {
      off();
      capture.stop();
    }
  });
});

test("an awaited stream owns parked writes and new blockers when torn down before flush", async () => {
  const controller = new AbortController();
  const late = Promise.withResolvers<void>();
  const escaped = await watchEscapes(async () => {
    const stream = renderToStream(
      () => {
        sharedConfig.context!.block(new Promise(() => {}));
        getHydrationWriter()!.write("lib:deferred", Promise.reject(new Error("parked")), {
          deferStream: true
        });
        return "page";
      },
      { signal: controller.signal }
    );
    const rejected = vi.fn();
    stream.then(undefined, rejected);
    sharedConfig.context!.block(late.promise);
    await new Promise<void>(resolve => setImmediate(resolve));
    controller.abort();
    late.reject(new Error("late blocker"));
    await Promise.resolve();
    expect(rejected).toHaveBeenCalledExactlyOnceWith(controller.signal.reason);
  });
  expect(escaped).toEqual([]);
});
