/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5284: the client keys a server component call's content, binding and
 * version by its frame address (`id` + a digest of the arguments). The
 * digest's text was ambiguous (`1` and `"1"`, `["a,b"]` and `["a","b"]`,
 * every `URL` / `URLSearchParams` as `{}`) and folded to 32 bits, so two
 * calls with different arguments could share an address and one mount
 * showed the other's markup.
 */
import { afterEach, expect, test, vi } from "vitest";
import { createRoot, Loading } from "solid-js";
import { dynamic } from "../src/index.js";
import { installServerComponents } from "../frames/src/client.js";
import { createServerReference } from "../server-functions/src/client.js";
import { enableRichArguments } from "../server-functions/src/rich-args.js";
import { frameAddress } from "../server-functions/src/shared.js";
import { frameResponse, makeHost, pump } from "./lifecycle-matrix/harness.js";

const ID = "panel";

function mount(Comp: any) {
  let div!: HTMLDivElement;
  createRoot(() => {
    <div ref={div}>
      <Loading fallback={<span>fallback</span>}>
        <Comp />
      </Loading>
    </div>;
    document.body.appendChild(div);
  });
  return () => div.querySelector(".panel")?.textContent;
}

afterEach(() => vi.unstubAllGlobals());

test("different arguments get different addresses", () => {
  const pairs: [unknown[], unknown[]][] = [
    [["Aa"], ["BB"]],
    [[1], ["1"]],
    [[true], ["true"]],
    [[null], ["null"]],
    [["a,b"], ["a", "b"]],
    [[{ "a:b": 1 }], [{ a: "b:1" }]],
    [[new URLSearchParams("q=a")], [new URLSearchParams("q=b")]],
    [[new URL("https://x.test/a")], [new URL("https://x.test/b")]],
    [[new Uint8Array([1, 2])], [[1, 2]]]
  ];
  for (const [a, b] of pairs) expect(frameAddress(ID, a)).not.toBe(frameAddress(ID, b));
});

test("equal arguments still agree, whatever the key order", () => {
  expect(frameAddress(ID, [{ a: 1, b: [2, "x"] }])).toBe(frameAddress(ID, [{ b: [2, "x"], a: 1 }]));
  expect(frameAddress(ID, [new URLSearchParams("q=a")])).toBe(
    frameAddress(ID, [new URLSearchParams("q=a")])
  );
  expect(frameAddress(ID, [])).toBe(ID);
});

test("two mounts with different URLSearchParams each show their own content", async () => {
  enableRichArguments();
  installServerComponents(makeHost().host);
  let n = 0;
  vi.stubGlobal("fetch", async () => {
    const text = `call ${++n}`;
    return frameResponse(ID, [
      { type: "start", id: ID, version: 1 },
      { type: "html", id: ID, version: 1, html: `<p class="panel">${text}</p>` },
      { type: "complete", id: ID, version: 1 }
    ]);
  });
  const search = createServerReference(ID);
  const a = mount(dynamic(() => search(new URLSearchParams("q=apples")) as any));
  await pump(4);
  const b = mount(dynamic(() => search(new URLSearchParams("q=pears")) as any));
  await pump(4);
  expect(b()).toBe("call 2");
  expect(a()).toBe("call 1");
});
