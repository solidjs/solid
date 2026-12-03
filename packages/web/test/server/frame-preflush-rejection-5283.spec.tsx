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
 */
import { expect, it } from "vitest";
import { createMemo } from "solid-js";
import { renderServerComponent } from "../../frames/src/frame-sink.js";
import { record } from "./wire.js";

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
