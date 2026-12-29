/** @jsxImportSource @solidjs/web */
import { createContext, runInContext } from "node:vm";
import { expect, test } from "vitest";
import { createMemo, Errored, NoHydration } from "solid-js";
import { renderToStream } from "@solidjs/web";

async function render(shared: Promise<string>, hydrate = true) {
  function Page() {
    const copy = createMemo(() => shared);
    return <Errored fallback={() => "failed"}>{copy()}</Errored>;
  }

  const html = await renderToStream(
    () =>
      hydrate ? (
        <Page />
      ) : (
        <NoHydration>
          <Page />
        </NoHydration>
      ),
    { onError: () => {} }
  );
  const client: any = createContext({ _$HY: { r: {} } });
  client.self = client;
  for (const [, script] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))
    runInContext(script, client);
  return { markup: html.replace(/<script[\s\S]*?<\/script>/g, ""), data: client._$HY.r };
}

test("each render hydrates a memo backed by the same cached promise", async () => {
  const shared = Promise.resolve("cached-copy");
  for (let i = 0; i < 2; i++) {
    const { markup, data } = await render(shared);
    expect(markup).toContain("cached-copy");
    await expect(data["0"]).resolves.toBe("cached-copy");
  }

  const { markup, data } = await render(shared, false);
  expect(markup).toContain("cached-copy");
  expect(data).toEqual({});
});

test("each render hydrates a cached rejection", async () => {
  const shared = Promise.reject(new Error("cache miss"));
  for (let i = 0; i < 2; i++) {
    const { markup, data } = await render(shared);
    expect(markup).toContain("failed");
    await expect(data["0"]).rejects.toThrow("cache miss");
  }
});
