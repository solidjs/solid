/**
 * A server component's root-level stylesheet reaches the head on a client
 * mount, and the root waits for it (#5282).
 *
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { createRoot, flush, Loading } from "solid-js";
import { dynamic } from "../src/index.js";
import { installServerComponents, createFrameHost } from "../frames/src/client.js";
import { prepareTier, tierLoaders } from "../frames/src/frame-client.js";
import { createJSONDataTable } from "../serialization/src/serializer.js";
import { createServerReference } from "../server-functions/src/client.js";
import { createChunk } from "../server-functions/src/shared.js";

beforeAll(async () => {
  tierLoaders.assets ??= () => import("../frames/src/assets-tier.js");
  await prepareTier("assets");
});
afterEach(() => vi.unstubAllGlobals());

const FID = "root-css";
const BODY = [
  { type: "start", id: FID, version: 1 },
  {
    id: FID,
    version: 1,
    r: {
      "seg::assets": { styles: ["/root.css"] },
      "": {
        kind: "html",
        value: '<section class="styled">root</section>',
        digest: "3439112c951d099e"
      }
    },
    tiers: ["assets"]
  },
  { id: FID, version: 1, r: { ":complete": true } }
];

test("a root-level stylesheet reaches the head and gates the root's reveal", async () => {
  vi.stubGlobal("fetch", async () => {
    const body = new ReadableStream({
      start(c) {
        for (const chunk of BODY) c.enqueue(createChunk(JSON.stringify(chunk)));
        c.close();
      }
    });
    return new Response(body, {
      headers: { "Content-Type": "application/x-frame-stream", "X-Frame-Stream": FID }
    });
  });
  const table = createJSONDataTable();
  installServerComponents(
    createFrameHost({
      applyData: (c: any) => table.apply(c),
      resolve: (r: any) => table.resolve(r)
    })
  );
  const getStyled = createServerReference(FID);
  const Styled = dynamic(() => getStyled() as any);
  let div!: HTMLDivElement;
  createRoot(() => {
    <div ref={div}>
      <Loading fallback={<span>loading</span>}>
        <Styled />
      </Loading>
    </div>;
    document.body.appendChild(div);
  });
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise(r => setTimeout(r));
      flush();
    }
  };
  await settle();
  const link = document.head.querySelector('link[rel="stylesheet"][href="/root.css"]');
  expect(link).not.toBeNull();
  expect(div.querySelector(".styled")).toBeNull();
  link!.dispatchEvent(new Event("load"));
  await settle();
  expect(div.querySelector(".styled")?.textContent).toBe("root");
  link!.remove();
});
