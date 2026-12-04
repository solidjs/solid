/**
 * @jsxImportSource @solidjs/web
 *
 * #5283: a server component whose async read rejects before the first flush,
 * with no server `<Errored>` around it, answered `:complete` with no `:error`
 * record. The render's wind-down ends the stream's writable the same way on
 * success and failure, so the failure never reached the wire: the client's
 * `<Errored>` was never told and the response was cacheable. A failure that
 * escapes a server component is the frame's `:error` (frames-rulings 3.3),
 * the same record a synchronous throw answers.
 *
 * The response head leaves at the shell, as a document's does
 * (`createSSRResponse`), so such a failure also declares the response
 * uncacheable. A component that wraps its async in `<Loading>` still gets
 * its head right after the sync pass: streaming is unchanged.
 */
import { expect, it } from "vitest";
import { createMemo } from "solid-js";
import { Loading } from "@solidjs/web";
import { renderServerComponent, serverComponentResponse } from "../../frames/src/frame-sink.js";
import { ChunkReader } from "../../server-functions/src/shared.js";
import { record } from "./wire.js";

async function readBody(response: Response) {
  const reader = new ChunkReader(response.body!);
  const chunks: any[] = [];
  for (let r = await reader.next(); !r.done; r = await reader.next()) {
    chunks.push(JSON.parse(r.value as string));
  }
  return chunks;
}

const cacheable = {
  headers: { "cache-control": "public, max-age=60", "cdn-cache-control": "max-age=600" }
};
const later = <T,>(ms: number, fn: () => T) =>
  new Promise<T>((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (err) {
        reject(err);
      }
    }, ms)
  );

const collect = (stream: any) =>
  new Promise<any[]>(resolve => {
    const chunks: any[] = [];
    stream.pipe({ write: (c: any) => chunks.push(c), end: () => resolve(chunks) });
  });

it("control: a synchronous throw is the frame's :error", async () => {
  const chunks = await collect(
    renderServerComponent(
      () => {
        throw new Error("db down");
      },
      { frame: { id: "pre" }, onError() {} }
    )
  );
  expect(record(chunks, ":error")).toBe("db down");
});

it("an async rejection with no server boundary is the frame's :error", async () => {
  const Comp = () => {
    const rows = createMemo(async () => {
      await new Promise(r => setTimeout(r, 5));
      throw new Error("db down");
    });
    return <ul>{rows() as any}</ul>;
  };
  const chunks = await collect(renderServerComponent(Comp, { frame: { id: "pre" }, onError() {} }));
  expect(record(chunks, ":error")).toBe("db down");
});

it("the head waits for the shell: a rejection before it answers no-store", async () => {
  const Comp = () => {
    const rows = createMemo(() =>
      later(5, () => {
        throw new Error("db down");
      })
    );
    return <ul>{rows() as any}</ul>;
  };
  const response = await serverComponentResponse(
    Comp,
    { frame: { id: "pre" }, onError() {} },
    cacheable
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("cdn-cache-control")).toBeNull();
  expect(record(await readBody(response), ":error")).toBe("db down");
});

it("root async that resolves keeps the author's cache headers", async () => {
  const Comp = () => {
    const rows = createMemo(() => later(5, () => "ok"));
    return <ul>{rows()}</ul>;
  };
  const response = await serverComponentResponse(Comp, { frame: { id: "ok" } }, cacheable);
  expect(response.headers.get("cache-control")).toBe("public, max-age=60");
  expect(record(await readBody(response), ":error")).toBeUndefined();
});

it("async under <Loading> does not hold the head: it leaves after the sync pass", async () => {
  let release!: (v: string) => void;
  const data = new Promise<string>(r => (release = r));
  const Comp = () => {
    const rows = createMemo(() => data);
    return (
      <Loading fallback={<p>loading</p>}>
        <ul>{rows()}</ul>
      </Loading>
    );
  };
  const response = await serverComponentResponse(Comp, { frame: { id: "ld" } }, cacheable);
  // The data is still pending: the head did not wait for it.
  expect(response.headers.get("cache-control")).toBe("public, max-age=60");
  release("ok");
  expect(record(await readBody(response), ":error")).toBeUndefined();
});
