/**
 * @jsxImportSource @solidjs/web
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  renderToStream,
  renderToString,
  createRequestEvent,
  createSSRResponse
} from "@solidjs/web";
import type { RequestEvent, ResponseStub } from "@solidjs/web";

type HttpEvent = RequestEvent & { response: ResponseStub };

const RequestContext = Symbol.for("solid.RequestContext");
let storage: AsyncLocalStorage<HttpEvent>;

beforeAll(() => {
  storage = new AsyncLocalStorage();
  (globalThis as any)[RequestContext] = storage;
});

afterAll(() => {
  delete (globalThis as any)[RequestContext];
});

const manifest = {
  _base: "/",
  "src/entry-client.tsx": {
    file: "assets/entry-client.js",
    isEntry: true,
    imports: ["src/shared.tsx"],
    css: ["assets/entry.css"]
  },
  "src/shared.tsx": { file: "assets/shared.js", css: ["assets/shared.css"] },
  "src/Lazy.tsx": { file: "assets/lazy.js", isDynamicEntry: true }
};

function App() {
  return (
    <html>
      <head>
        <title>Test</title>
      </head>
      <body>
        <div>Hello</div>
      </body>
    </html>
  );
}

function makeEvent() {
  return createRequestEvent(new Request("http://localhost/")) as HttpEvent;
}

// #5417: the entry `Link: rel=preload` header (#5230) is gone. It only paid
// off where a CDN builds 103 Early Hints from response headers (Cloudflare,
// which honors only preload/preconnect), and `as=script` made Chrome compile
// the entry on the main thread on every load elsewhere. A Link value the app
// or the host sets still reaches the response.
describe("entry Link headers", () => {
  test("a string render adds no Link header", () => {
    const event = makeEvent();
    const html = storage.run(event, () => renderToString(() => <App />, { manifest }));
    expect(event.response.headers.get("link")).toBe(null);
    expect(createSSRResponse(html, event).headers.get("link")).toBe(null);
  });

  test("a streamed render adds no Link header", async () => {
    const event = makeEvent();
    const response = await storage.run(event, async () =>
      createSSRResponse(
        renderToStream(() => <App />, { manifest }),
        event
      )
    );
    expect(response.headers.get("link")).toBe(null);
    await response.text();
  });

  test("keeps the Link values the app and the host set", () => {
    const event = makeEvent();
    event.response.headers.set("link", "</assets/entry.css>; rel=preload; as=style");
    const html = storage.run(event, () => renderToString(() => <App />, { manifest }));
    const response = createSSRResponse(html, event, {
      responseInit: { headers: { Link: '</feed.xml>; rel="alternate"' } }
    });
    expect(response.headers.get("link")).toBe(
      '</feed.xml>; rel="alternate", </assets/entry.css>; rel=preload; as=style'
    );
  });

  test("still renders the entry's assets in the document", () => {
    expect(renderToString(() => <App />, { manifest })).toContain("/assets/entry.css");
  });
});
