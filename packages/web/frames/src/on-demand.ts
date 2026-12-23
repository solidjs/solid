import { createMemo, getOwner, onCleanup, runWithOwner } from "solid-js";
import { configureServerFunctionsClient } from "@solidjs/web/server-functions/client";
import type { InstallOptions } from "./client.js";

type FramesClient = {
  installServerComponents(host?: any, options?: InstallOptions): { handle: Function };
};

/**
 * Installs the server-component client only when the page needs it, so a
 * page that never shows a server component does not download the frames
 * client. Call it in the client entry in place of `installServerComponents`,
 * before `hydrate()`.
 *
 * - When the document already renders a server component, the frames client
 *   is imported and installed now, and the returned promise settles once it
 *   is: `await` it before `hydrate()`, which must find the client in place.
 *   Pair it with a `modulepreload` of the frames client chunk on those
 *   documents (`frameTransformDirectResult`'s `tierUrls.client`).
 * - Otherwise it returns `undefined`, and the import starts at the first of:
 *   a server component reference in a data script that streams in later
 *   (its mount waits for the client, as a boundary still in flight does),
 *   or a server function response that carries a frame stream (the response
 *   is handed to the installed client).
 *
 * `load` imports the frames client; the default is
 * `import("@solidjs/web/frames/client")`. A failed import rejects the
 * returned promise or the call whose response needed it, and the next need
 * imports again.
 * @experimental
 */
export function installServerComponentsOnDemand(
  load: () => Promise<FramesClient> = () => import("@solidjs/web/frames/client") as any
): Promise<void> | undefined {
  const g = globalThis as any;
  let handler: { handle: Function } | undefined;
  let loading: Promise<void> | undefined;
  const ensure = () =>
    loading ||
    (loading = load().then(
      m => {
        handler = m.installServerComponents();
      },
      e => {
        loading = undefined;
        throw e;
      }
    ));
  let sc = g._$SC;
  if (sc && Object.keys(sc.c).length) return ensure();
  // The document bootstrap's registry (frame-sink's
  // SERVER_COMPONENT_BOOTSTRAP_EXPR), so a reference streamed in later lands
  // here and starts the import.
  if (!sc)
    sc = g._$SC = {
      c: {},
      a: {},
      b: {},
      r(i: string, a?: string) {
        const c = this.c[i] || (this.c[i] = (p: any, b?: () => string) => sc.impl(i, p, b));
        if (!a) return c;
        this.a[a] = i;
        this.reg && this.reg(a, i);
        return (
          this.b[a] ||
          (this.b[a] = Object.assign((p: any) => c(p, () => a), {
            [Symbol.for("solid.component-binding")]: { component: c, address: a }
          }))
        );
      }
    };
  const r = sc.r;
  sc.r = function (i: string, a?: string) {
    ensure();
    return r.call(this, i, a);
  };
  // A mount before the client is in: wait for it, then mount through it (the
  // shape of the client's own wait for a boundary still streaming in).
  sc.impl = (i: string, p: any, b?: () => string) => {
    const owner = getOwner();
    let live = true;
    onCleanup(() => (live = false));
    return createMemo(() =>
      ensure().then(() => live && runWithOwner(owner, () => sc.impl(i, p, b)))
    );
  };
  configureServerFunctionsClient({
    responseHandler: {
      handle(response: Response, ctx: any) {
        if (response.headers.has("X-Frame-Stream"))
          return ensure().then(() => handler!.handle(response, ctx));
      }
    }
  });
}
