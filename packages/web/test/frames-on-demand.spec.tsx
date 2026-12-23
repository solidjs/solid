/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// `installServerComponentsOnDemand` (#5528): the frames client loads only
// when the page needs it.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createRoot, enableHydration, flush, Loading } from "solid-js";
import { dynamic } from "../src/index.js";
import { installServerComponentsOnDemand } from "../frames/src/on-demand.js";
import { createServerReference } from "../server-functions/src/client.js";
import { BODY_FORMAT_HEADER, BodyFormat, createChunk } from "../server-functions/src/shared.js";
import { encodeFrameChunk } from "./wire-fixture.js";

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

/** A gated import of the frames client: `open()` lets it resolve. */
function gatedLoad() {
  let open!: () => void;
  const gate = new Promise<void>(r => (open = r));
  const load = vi.fn(() => gate.then(() => import("../frames/src/client.js")));
  return { load, open };
}

function frameResponse(id: string, html: string) {
  const chunks = [
    { type: "start", id, version: 1 },
    { type: "html", id, version: 1, html },
    { type: "complete", id, version: 1 }
  ];
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(createChunk(JSON.stringify(encodeFrameChunk(c))));
      controller.close();
    }
  });
  return new Response(body, { headers: { "X-Frame-Stream": id } });
}

function dataResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    headers: { [BODY_FORMAT_HEADER]: BodyFormat.Json }
  });
}

/** The document's `$df` swap of a fragment (see frames-late-boundary-client). */
function swapIn(parent: HTMLElement, html: string) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  parent.appendChild(tpl.content);
  const hy = (window as any)._$HY;
  (hy.v = hy.v || {})["1902"] = 1;
  hy.fe && hy.fe("1902", parent);
  if (hy.r["1902_fr"]) hy.r["1902_fr"].s = 1;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as any)._$HY;
  delete (window as any)._$SC;
  document.body.innerHTML = "";
});

describe("installServerComponentsOnDemand", () => {
  test("a page without server components never loads the frames client", async () => {
    const { load } = gatedLoad();
    expect(installServerComponentsOnDemand(load)).toBeUndefined();
    vi.stubGlobal("fetch", async () => dataResponse({ n: 1 }));
    const getData = createServerReference("od/data");
    expect(await getData()).toEqual({ n: 1 });
    expect(load).not.toHaveBeenCalled();
  });

  test("a frame-stream response loads the client and mounts through it", async () => {
    const { load, open } = gatedLoad();
    installServerComponentsOnDemand(load);
    const fetchSpy = vi.fn(async () => frameResponse("od/panel", "<p>from the server</p>"));
    vi.stubGlobal("fetch", fetchSpy);
    const getPanel = createServerReference("od/panel");
    let div!: HTMLDivElement;
    const dispose = createRoot(d => {
      const Panel = dynamic(() => getPanel() as any);
      <div ref={div}>
        <Loading fallback={<i>loading</i>}>
          <Panel />
        </Loading>
      </div>;
      document.body.appendChild(div);
      return d;
    });
    flush();
    await settle();
    // The request went out at the call; only the response waits on the import.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(div.textContent).toBe("loading");
    open();
    await settle();
    expect(div.textContent).toBe("from the server");
    dispose();
  });

  test("a document that renders a server component installs the client before hydration", async () => {
    const { load, open } = gatedLoad();
    // What the document's data scripts left: the bootstrap registry with a reference.
    (window as any)._$SC = { c: { "od/doc": () => null }, a: {}, b: {}, r() {} };
    const ready = installServerComponentsOnDemand(load);
    expect(ready).toBeInstanceOf(Promise);
    expect(load).toHaveBeenCalledTimes(1);
    open();
    await ready;
    expect(typeof (window as any)._$SC.impl).toBe("function");
  });

  test("a reference streamed in after the entry ran loads the client and adopts its boundary", async () => {
    const { load, open } = gatedLoad();
    document.body.innerHTML = '<div id="app"></div>';
    (window as any)._$HY = { r: {}, fe() {} };
    enableHydration();
    (window as any)._$HY.r["1902_fr"] = { then() {} };
    vi.stubGlobal("fetch", () => {
      throw new Error("fetch must not be called while awaiting the swap");
    });
    installServerComponentsOnDemand(load);
    expect(load).not.toHaveBeenCalled();

    // The late data script's resolver: `self._$SC.r(id)`.
    const Feed = (window as any)._$SC.r("od/late");
    expect(load).toHaveBeenCalledTimes(1);
    const app = document.getElementById("app")!;
    let mount!: HTMLDivElement;
    const dispose = createRoot(d => {
      <div ref={mount}>
        <Loading fallback={<span>fallback</span>}>
          <Feed />
        </Loading>
      </div>;
      app.appendChild(mount);
      return d;
    });
    flush();
    await settle();
    open();
    await settle();
    expect(mount.querySelectorAll('solid-frame[data-fid="od/late"]').length).toBe(0);
    swapIn(
      mount,
      '<solid-frame data-fid="od/late" style="display:contents"><p>server markup</p></solid-frame>'
    );
    await settle();
    const frames = mount.querySelectorAll('solid-frame[data-fid="od/late"]');
    expect(frames.length).toBe(1);
    expect(frames[0].textContent).toBe("server markup");
    dispose();
  });

  test("a boundary swapped in while the import is still in flight is adopted once it lands", async () => {
    const { load, open } = gatedLoad();
    document.body.innerHTML = '<div id="app"></div>';
    (window as any)._$HY = { r: {}, fe() {} };
    enableHydration();
    (window as any)._$HY.r["1902_fr"] = { then() {} };
    vi.stubGlobal("fetch", () => {
      throw new Error("fetch must not be called while awaiting the swap");
    });
    installServerComponentsOnDemand(load);
    expect(load).not.toHaveBeenCalled();

    // The late data script's resolver: `self._$SC.r(id)`.
    const Feed = (window as any)._$SC.r("od/late2");
    expect(load).toHaveBeenCalledTimes(1);
    const app = document.getElementById("app")!;
    let mount!: HTMLDivElement;
    const dispose = createRoot(d => {
      <div ref={mount}>
        <Loading fallback={<span>fallback</span>}>
          <Feed />
        </Loading>
      </div>;
      app.appendChild(mount);
      return d;
    });
    flush();
    await settle();
    swapIn(
      mount,
      '<solid-frame data-fid="od/late2" style="display:contents"><p>server markup</p></solid-frame>'
    );
    await settle();
    open();
    await settle();
    const frames = mount.querySelectorAll('solid-frame[data-fid="od/late2"]');
    expect(frames.length).toBe(1);
    expect(frames[0].textContent).toBe("server markup");
    dispose();
  });

  test("a failed import rejects the call, and the next need imports again", async () => {
    let fail = true;
    const load = vi.fn(() =>
      fail ? Promise.reject(new Error("offline")) : import("../frames/src/client.js")
    );
    installServerComponentsOnDemand(load as any);
    vi.stubGlobal("fetch", async () => frameResponse("od/retry", "<p>ok</p>"));
    const getPanel = createServerReference("od/retry");
    await expect(getPanel()).rejects.toThrow("offline");
    fail = false;
    await expect(getPanel()).resolves.toBeTypeOf("function");
    expect(load).toHaveBeenCalledTimes(2);
  });
});
