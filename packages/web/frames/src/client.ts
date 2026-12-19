// @solidjs/web/frames — client half. Consume frame streams into live DOM
// boundaries (resident store, policy-A morphs, client-owned slot ranges).
//
// EXPERIMENTAL — the frames/server-components surface ships as an
// experimental preview, excluded from the 2.0 stability guarantee: API
// shapes and the wire format may change between prereleases (RFC 11).
// Every export in this entry is @experimental.
//
// There is deliberately no server-component API in this module: calling
// installServerComponents() once in the client entry installs the transport
// policy that makes `dynamic` + server functions the whole client surface.
// A server-function call whose response is a frame
// stream resolves with a stable component — the same reference for every
// refetch from the same call site — so `dynamic(() => getStory(id()))`
// never remounts; the response streams into the boundary underneath and
// server content morphs in place while client-owned slot ranges and their
// state survive (policy A).

import {
  OBSERVE,
  createMemo,
  // @ts-expect-error `createOwner` is `@internal` in solid-js's declarations (typed in
  // solid-js/internal); importing it from solid-js keeps it one binding in the bundle.
  createOwner,
  createRenderEffect,
  createSignal,
  getOwner,
  onCleanup,
  onHydrationEnd,
  runWithOwner,
  untrack
} from "solid-js";
import type { Element as SolidElement } from "solid-js";
// `insert` MUST resolve to the shared @solidjs/web instance the compiled app
// already uses — importing it from the runtime source instead bundles a second
// copy of `insert` and the reconcile/render machinery it drags in (~4kb the app
// already has). Kept external in rollup.config.js for the same reason the
// server-functions/client import below is.
// `installServerComponentHydration` is the server-component half of
// hydration — solid's hold, claim window, fragment ownership and ledger
// answer, and the DOM runtime's declared claim roots and frame exclusion of
// the root sweep — installed from here (see installRevealHook) so a page
// without server components never carries it.
import { installServerComponentHydration, insert, trustedHTML } from "@solidjs/web";
import {
  createFrame,
  createFrameElement,
  createFrameHost,
  deferredFrames,
  FRAME_ID_ATTR,
  isAsyncValue,
  liveFrameAt,
  prepareTier,
  releaseDeferHolds,
  setDeferDriver,
  setDeferMountWatch,
  setTrustedHTML,
  tierLoaders,
  tierLoads,
  type TierModule
} from "./frame-client.js";
import {
  COMPONENT_BINDING,
  callFor,
  contentAddress,
  createServerComponentHandler,
  stagedContent,
  type ServerComponentHandlerOptions
} from "./frame-transport.js";
import {
  createLoadingBoundary,
  setReadWatch,
  setSignalIdentities,
  setWriteHook,
  signalName,
  sharedConfig,
  storeName
} from "solid-js/internal";

// The container tier (DR-2 case 3): server projections cross the border as
// TRACES (snapshot + patch batches) and materialize back into live local
// projections. The materializer is solid's (it owns the patch protocol) and
// it is the store engine's one edge into a server-component page — so the
// whole client half is a TIER (frames savings pass §3 row C3), the chunk
// `@solidjs/web/frames/trace` (trace-tier.ts: solid's materializer + the
// plugin's revive walk, memo and marker test), loaded through the tier
// mechanism: the server announces `trace` where it serializes a trace, and
// a marker met in an adopt-time record's args while the tier is absent
// holds the occurrence and starts the load (frame-client.ts, `needsTrace`).
// This entry imports NOTHING of the plugin's client half; it keeps the
// loader entry and reads the container probe off the plugin's registered
// state object (the protocol endpoint every copy shares — undefined until
// some copy loaded, and no container can exist before one did). The tier's
// install wires the shared host's `revive` (getFrameHost). The seroval
// plugin itself needs no wiring — it rides the codec's default plugin set,
// in the lazy codec chunk.
// Server HTML is parsed through the app's Trusted Types policy
// (`setTrustedTypesPolicy`, `@solidjs/web`) when it set one. The frame runtime
// imports nothing of the DOM runtime, so its wrap is installed from here.
setTrustedHTML(trustedHTML);
const TRACE_STATE = Symbol.for("solid.container-trace-state");
tierLoaders.trace = () => import("@solidjs/web/frames/trace");
// The regions tier (frames savings pass §3 row C4): nested server-content
// regions — `{$frame}` slot args resolved to region elements with frames
// bound over them — as the chunk `@solidjs/web/frames/regions`
// (regions-tier.ts). The server announces `regions` where it mints one; a
// record naming a region met while the tier is absent waits for it
// (frame-client.ts, `needsRegions`). This entry keeps the document face's
// `sc:region:` drain (below): an occluded region's html lands in the
// store regardless, and the frame the tier binds on install seeds from it.
tierLoaders.regions = () => import("@solidjs/web/frames/regions");
// The assets tier (frames savings pass §3 row C5): the head mirror a
// segment's `seg:<k>:assets` record drives — the stylesheet gate, module
// and typed preloads, inline styles — as the chunk `@solidjs/web/frames/
// assets` (assets-tier.ts), loaded through the tier mechanism: the server
// announces `assets` wherever it emits an assets chunk, and a record met
// while the tier is absent starts the load from the readiness check. A
// segment with stylesheets or inline styles is NOT READY until the tier is
// resident, and one with stylesheets not until they have settled (the
// reveal-readiness term in frame-client.ts's #segmentReady): the server's
// fallback stays on screen, no segment reveals unstyled. The module's
// exports are the dispatch (`gate`, `apply`); no install.
tierLoaders.assets = () => import("@solidjs/web/frames/assets");
// The live wire tier (frames savings pass §3 row C2): what a `live()`
// loop's connection needs of the frames transport — the per-address
// connection (join / open / supersede), the SSE reader selection and the
// connection's lifetime told to the loop, the mount's have-list ledger and
// the resume request — as the chunk `@solidjs/web/frames/wire`
// (wire-tier.ts). Preload-at-call: `live()` fires the handler's `onLive`
// hook at the call, before its first fetch, and the hook is
// `prepareTier("wire")`; the handler's live arm awaits the same load before
// the body is read, so a live connection without the tier cannot happen.
// The server announces `wire` too (`X-Frame-Tiers` on a live response,
// `sc:tiers` on a document carrying a live source). The module's exports
// are the dispatch (`connect`, `cancel`, `resume`, `have`, the live
// appliers and the range morph); no install. The morph makes the tier load
// on the first refetch or navigation too: a frame starts it at the new
// version's header and its root waits for it.
tierLoaders.wire = () => import("@solidjs/web/frames/wire");

// Build-time literal (see diagnostics.ts): dev-only guidance folds out of prod.
const IS_DEV = "_SOLID_DEV_" as unknown as boolean;
const IS_OBSERVE = "_SOLID_OBSERVE_" as unknown as boolean;
// This import must resolve to the SHARED built instance, not a bundled
// copy: configuring the server-function client only counts if it's the same
// module the compiled reference proxies call through
// (`@solidjs/web/server-functions` resolves to this file in the browser).
// A private copy breaks instance identity — and, because this entry never
// calls that copy's readers, rollup would tree-shake the whole
// `configureServerFunctionsClient` call out of the dist as unobservable.
// Kept external in rollup.config.js — and the transport's own wire-layer
// imports are resolved to the same external entry there
// (externalizeSharedTransport), so the codec/flight config its defaults
// read is this instance by construction.
import { configureServerFunctionsClient } from "@solidjs/web/server-functions/client";
// The seroval codec is the frames client's heaviest dependency (~6 kB gz
// with the web plugin set) and the common frames traffic never needs it:
// HTML chunks, scalar slot args and document records (the hydration
// script's payloads are self-executing) all decode codec-free. So the
// serialization entry loads LAZILY, through the host's `prepareData` hook —
// the transport awaits the import before delivering the first `data` chunk
// of a response, and the sequential chunk loop queues every later chunk
// (the records referencing that data included) behind the load.

export {
  createFrame,
  createFrameHost,
  createFrameElement,
  FRAME_APPLIED_EVENT
} from "./frame-client.js";
// The shape a tier loader resolves (`InstallOptions.tiers`); type-only.
export type { TierModule } from "./frame-client.js";
// `FRAME_HAVE_HEADER` / `FRAME_HAVE_BUDGET` are the SERVER entry's
// (`@solidjs/web/frames/server`): the client sends the have-list itself
// (`resume`, through the handler) and no consumer of this entry reads the
// header's name — an exported constant costs a consumer that keeps the whole
// module its bytes, so the pair left this list (frames residue pass).
export {
  FRAME_STREAM_HEADER,
  applyFrameResponse,
  isFrameStreamResponse,
  createServerComponentHandler
} from "./frame-transport.js";
// `createJSONDataTable` is NOT re-exported here: its single public home is
// `@solidjs/web/serialization` (this entry consumes it internally for its
// per-response tables).
// Server components are authored in universal code, so the slot type has to
// resolve under the browser condition too. Type-only, so nothing crosses into
// the client bundle.
export type { Slot } from "./server.js";

/**
 * Client-condition twin of the server face's `asyncArg` (DR-2 value tier):
 * the identity that types an async value crossing the slot border as its
 * settled value. Server component modules are authored in universal code and
 * may resolve under the browser condition at typecheck/bundle time — the
 * call never runs here (the `"use server"` body executes server-side), but
 * the symbol must exist.
 */
export function asyncArg<T>(value: PromiseLike<T> | AsyncIterable<T>): T {
  return value as T;
}

// One host per app is the norm: one chunk router, with codec data tables
// kept PER RESPONSE — the deserializer's cross-reference space is
// stream-scoped by contract, so each stream into a boundary gets a fresh
// table. A response is one version of one root frame id (the transport
// stamps every chunk of it), so tables are keyed by the id and the
// version: a chunk or a record of a response reads and writes its own
// response's table and no other's (frames-rulings 1.2, 1.3) — the shown
// response's and a staged refetch's coexist, each its own — and a version
// the address has moved past (`current`, the host's store version) has no
// reader left, so its table is dropped at the next use. Data and slot
// chunks both carry the ROOT id (a nested region's records live on the
// root sink), so no prefix routing is needed. Apps needing isolation pass
// their own host.
//
// Tables materialize lazily, at first use once the codec module is
// resident — `prepareData` guarantees that before any chunk that reads
// data delivers (a `data` chunk; a `slot` chunk whose args carry a `$ref`).
// A `resolve` of a key the response has not delivered yet is the table's
// own pending read (the key lives there, so the wait does), settled by the
// key's `data` chunk through `apply` and rejected when the response ends
// (`closeData` → `table.close`, see `createFrameHost`); a version the
// address has moved past takes its table — and its unanswered reads — with
// it.
let sharedHost: any;
let codec: any;
let codecLoading: Promise<unknown> | undefined;
function loadCodec() {
  // The decode-only entry: the data tables never encode, and the full
  // serialization module costs the encoder too (~13 vs ~6.5 kB gz).
  return (codecLoading ??= import("@solidjs/web/serialization/decode").then(m => {
    codec = m;
  }));
}
const tables = new Map<string, Map<number, any>>();
function tableFor(id: string, version: number, current: number | undefined) {
  let byVersion = tables.get(id);
  if (!byVersion) tables.set(id, (byVersion = new Map()));
  else for (const v of byVersion.keys()) if (v < current!) byVersion.delete(v);
  let t = byVersion.get(version);
  if (!t && codec) byVersion.set(version, (t = codec.createJSONDataTable()));
  return t;
}
/**
 * The render effect that follows a mount's address accessor. `dynamic`
 * writes the accessor from the resolution that lands the call, so the
 * write is held by the transaction that read the call and both halves of
 * this effect run as its work: the compute half in the pass that sees the
 * value, the effect half at the commit, with everything else it holds.
 *
 * The compute half is plumbing: a content TOKEN (a refetch of the address
 * shown, see createServerComponentHandler) has its slot args previewed into
 * the live fills (`stagedContent.preview`) — staged with the transaction,
 * so a fill deriving optimistic intent over an arg re-derives from the new
 * arg in the pass that dissolves the intent, never from the old one a
 * flush behind it (principles §9.2.2, `frames-optimistic-hold`). This is
 * the one write the token carries that the landing node (`landing` below)
 * does not: the landing is per address and reads warm for a refetch; the
 * fills' args are the record's, and the record is the token's.
 *
 * The effect half is display. It commits the token's content
 * (`stagedContent.commit`: the markup, the store, the mounts) and re-binds
 * the frame to the address — a warm store re-materializes at once; the same
 * address under a new version is not a switch and `rebind` no-ops. Both
 * wait for the commit so the region's answer never lands beside siblings
 * the transaction still holds (`frames-morph-in-transition`, C15).
 *
 * Ruling (maintainer, 2026-10-04, #3759 on L2): the switch IS display —
 * one reveal. The rebind morphs the DOM, so it runs in the effect half at
 * the commit. What keeps the boundary pending across a switch is not this
 * effect's business: the mount reads the address as a source (`landing`
 * below), and a switch is a new question on it.
 */
function followAddress(host: any, frame: { rebind(address: string): void }, binding: () => string) {
  createRenderEffect(
    () => {
      const token = binding();
      stagedContent.preview(token);
      return token;
    },
    token => {
      stagedContent.commit(token);
      frame.rebind(contentAddress(token));
    }
  );
}

/**
 * The frame as one async value outward (A0, corollary 4): to its
 * surroundings a mount is one async source whose first landing is the
 * bound address's first flush, whose error is that value REJECTING, and
 * whose inside is the server's. The enclosing `<Loading>` pends on that
 * landing exactly as it pends on any async source's first landing
 * (`host.landing`: a promise while the response is in flight), and on
 * nothing inside the frame — a server-rendered `<Loading>` fallback in the
 * shell IS content. The enclosing `<Errored>` sees the frame's `:error`
 * exactly as it sees any `createAsync` that rejects (frames-rulings 3.3):
 * the landing promise rejects with the error record and this node throws
 * it; an error AFTER the landing — a later yield failing, a stream cut
 * off, a refetch's response erroring — is the L2 "errored flight after a
 * landing" case and errors the node the same way (what an async iterable
 * that yielded and then threw does: the shown value is not kept beside the
 * error). The error is announced to this node by the mount's frame
 * (`failed`, a tick written from its `onApply`); the node reads the record
 * off the frame bound to the address and surfaces each record once — the
 * applied state of 2.1, keyed by the response version that carried it, so
 * a re-read of an error this node already surfaced is not a re-throw but a
 * RE-ASK, and a re-asked flight's error is a new one however alike.
 *
 * `reset` re-asks: the `<Errored>`'s `reset` recomputes the node that
 * threw — this one — and an errored landing is not a landing for a fresh
 * consumer: the re-read is a promise for the NEXT flight (`host.landing`),
 * and the flight is opened here (`reask`: the call behind the address,
 * made again — `dynamic`'s factory is hoisted and never re-runs for a
 * `reset`, so the mount asks for itself). A re-ask whose call fails on the
 * wire (no response to land) rejects the node with that failure.
 *
 * Per bound address (frames-rulings 1.5, 1.6 (i)): a switch is a new
 * question on the source, read here through a FRESH node with no value, so
 * an unrevealed boundary stays on its fallback and a revealed one holds what
 * it shows until the new address lands (#2977: the binding resolves at
 * response-header time, which is not an answer); the superseded address's
 * late writes answer only their own question and release nothing — the
 * frame may still be bound there (the rebind runs at the commit the
 * boundary is holding) and may even morph them into its element; nothing
 * shows. Warm — the store shows a landing, or nothing is in flight to
 * produce one (a placeholder mount with no call out, the exhausted
 * late-boundary waiter, a client-only boot) — reads synchronously as
 * `value`: no pending beat, no fallback flicker, and a hydrating consumer
 * never sees the node go async.
 */
function landing<T>(
  host: any,
  address: string,
  value: T,
  failed: () => unknown,
  ready?: () => Promise<void> | undefined
): () => T {
  const valueWhenReady = () => {
    const wait = ready?.();
    return wait ? wait.then(() => value) : value;
  };
  // A record is its response's: the version that carried the error names
  // it, not the payload — the server's is a message string, and two flights
  // that fail alike carry equal ones. `errored` reads the address: false
  // when it holds no error, 1 for the error already surfaced, 2 for a new
  // one (now marked surfaced). What the address's store holds at creation
  // is applied: a fresh consumer of an errored address re-asks, it does not
  // re-throw.
  let frame: any, thrown: number | undefined;
  const errored = () =>
    (frame = host.get(address))?.error !== undefined &&
    (thrown === (thrown = frame.version) ? 1 : 2);
  errored();
  return createMemo(() => {
    failed();
    const state = errored();
    if ((state as number) > 1) throw frame.error;
    const wait = host.landing(address);
    if (!wait) return valueWhenReady();
    // An errored address with no flight open (a flight's `start` clears
    // the mounts' error): this read is the re-ask.
    const landed = (state ? reask(address, wait) : wait).then(valueWhenReady);
    // Observe tier: the wrapper is the flight the engine sees — it carries
    // the delivery's origin (the request's start, see `FrameHost.landing`),
    // so a consumer mounted while the response streams reads it as work
    // already in the air, not a waterfall link (#4140). A re-ask is new work.
    if (IS_OBSERVE && !state) {
      const origin = OBSERVE!.attribution.flightOrigin(wait);
      if (origin !== undefined) OBSERVE!.attribution.markFlight(landed, origin);
    }
    return landed;
  });
}

/**
 * The re-ask (see `landing`): the call behind the address, as the transport
 * recorded it (`callFor`), made again through the call's own `retry` — the
 * server-function client hands its response handler the call it dispatched
 * (or answered locally) as a thunk: the same reference, arguments, declared
 * shape and per-call options, so a `GET`-declared read stays a GET by
 * construction. Resolves to `wait` (the address's next landing) once the
 * call's response has been handled: the flight is open and lands through
 * the host. `wait` itself for an address no call is recorded for.
 */
function reask<T>(address: string, wait: Promise<T>): Promise<T> {
  const call = callFor(address);
  if (IS_DEV && !call)
    console.error(
      `Server component boundary "${address}" errored, but no call is recorded for it; ` +
        `reset() cannot re-ask the server. (The address was written by hand, not by a call.)`
    );
  wait.catch(() => {});
  return call ? call.retry().then(() => wait) : wait;
}

/**
 * A mount's error tick for `landing`: the read, and the frame `onApply`
 * that writes it once per error record the frame applies. `ownedWrite`:
 * the first apply may run inside the mount's own render (a warm store
 * seeds at registration), the rest from chunk microtasks and commits.
 */
function failing(): [() => number, (info: { reason: string }) => void] {
  const [failed, setFailed] = createSignal(0, { ownedWrite: true });
  return [failed, info => info.reason === "error" && setFailed(n => n + 1)];
}
/**
 * The app-wide shared frame host (created lazily): one chunk router with
 * per-response codec data tables.
 * @experimental
 */
export function getFrameHost() {
  if (!sharedHost) {
    sharedHost = createFrameHost({
      prepareData: loadCodec,
      applyData: (c: any, current?: number) => tableFor(c.id, c.version, current)?.apply(c),
      resolve: (ref: any, id: string, version: number, current?: number) =>
        tableFor(id, version, current)?.resolve(ref),
      // The response's table alone — never minted for a response that
      // carried no data, never a superseded version's.
      closeData: (id: string, version: number, error?: unknown) =>
        tables.get(id)?.get(version)?.close(error)
      // No `revive` here: document-face container traces ride slot records
      // as inline literals (never `{$ref}`s) and are revived into live
      // stores at arg-read by the traces tier, whose install sets this
      // host's `revive` (trace-tier.ts). Until then no record that carries
      // one mounts (the frame holds it on the tier), so nothing reads a
      // marker inert.
    });
  }
  return sharedHost;
}

/**
 * The stable component minted once per boundary. Every mount creates its own
 * frame instance under the boundary id (mounting the same server component
 * twice fans the stream out to both), props are the slot ranges — a function
 * prop answers the server's render-prop slots with its args; any other prop
 * (JSX children included) fills its direct-insert position — and each
 * instance disposes with its owning scope.
 */
/**
 * The registry/gather pair a boundary adopts under — read at adoption, so
 * its occurrences' claims (which may run long after, under the frame's hold
 * or at a fragment's reveal) gather against the root that holds the frame
 * and not whichever `hydrate()` root replaced the live pair since (#2917).
 * The gather is the boundary's own (`claimScope`): an index of the keys
 * under its element, built once, not the root's scan of the whole page.
 */
type ClaimScope = { registry?: Map<string, object>; gather?: (key: string) => void };

/**
 * The claim scope of an adopted boundary: the registry the page's root
 * gathered into, read now, and a gather over the keys under `el` served from
 * an index built ONCE here — the root's `gather` selects
 * `[_hk^="<prefix>"]` over the whole hydration root, which an adoption with
 * hundreds of occurrences (a comment thread: 652 on the HN story page) paid
 * once PER occurrence's window, more than the rest of its hydration put
 * together. One `[_hk]` pass over the element buckets every keyed node by
 * the occurrence it belongs to; a window's gather is a lookup.
 *
 * The bucket of a key is its producer prefix, `sc-<fid>-<occurrence>-`: the
 * fid and the occurrence may carry dashes, the child path after the prefix
 * never does (`formatId` spells it in `[0-9a-zA-Z]`), so it ends at the
 * key's LAST dash. A window's id names the same bucket by the same rule —
 * an occurrence's prefix is its own bucket; a streamed `<Loading>` inside a
 * fill resumes under a boundary id (the prefix plus a child path), whose
 * bucket is the occurrence's, narrowed to the keys under the id. Ids are
 * prefix-closed (a child's id extends its owner's), so `startsWith` is
 * containment, as the selector's `^=` was. A bare `_hk` (an event-slot
 * consumer's replay stamp) lands in the empty bucket no id ever names.
 *
 * `gather` hands a bucket's keys to the registry as the root's gather did:
 * each node under the id that the registry does not hold — so a key the
 * window already claimed (gone from the registry) IS put back, exactly as
 * the selector put it back; `claimRender`'s `bound` is still what keeps a
 * fill's second window from gathering — and only nodes still in the
 * document, which is what a live selector over the root saw. The last
 * matters: a `<Loading>` the server left pending inside a fill renders its
 * fallback under the SAME id as its content, so the fallback's keys and the
 * content's collide by design; the swap removes the fallback before the
 * content's claim gathers, and a removed node must not shadow the one that
 * replaced it.
 *
 * The index is a snapshot; `index(root)` extends it with what a fragment's
 * reveal landed under `root` (the parent `$dfr` announces — the adoption's
 * `fr.subscribe`, before the reveal's re-sync mounts anything). That is how
 * keyed nodes enter an adopted element after adoption: a stream's re-call
 * ships bare marker pairs (no keys; it renders fresh), an occluded region
 * materializes from data (never claimed). (A reveal group's fallback
 * materialization, `$dfl`, announces nothing; a fill's keyed fallback it
 * lands between the adoption and a held window is not indexed — the
 * content that replaces it is, at its reveal.) A reveal AFTER
 * hydration-done (a server `<Loading>`'s content under corollary 4) finds
 * the index where the registry was cleared, so the late window claims from
 * it. Nodes indexed twice (the reveal's parent re-scanned) dedupe at the
 * gather, by key.
 *
 * Without a registry (no `hydrate()` pass has run — a client render
 * adopting server markup) there is nothing to index for and nothing to
 * gather into: the index stays empty and a window gathers nothing. (A
 * window opened under such a scope has no registry to claim against either
 * way; `claimRender` renders fresh while no root has gathered.)
 */
function claimScope(el: Element): ClaimScope & { index(root: ParentNode): void } {
  const registry: Map<string, object> | undefined = sharedConfig.registry;
  const buckets = new Map<string, Element[]>();
  const bucketOf = (key: string) => key.slice(0, key.lastIndexOf("-") + 1);
  const index = (root: ParentNode) => {
    if (registry)
      for (const n of root.querySelectorAll("[_hk]")) {
        const p = bucketOf(n.getAttribute("_hk")!);
        const b = buckets.get(p);
        b ? b.push(n) : buckets.set(p, [n]);
      }
  };
  index(el);
  return {
    registry,
    gather(id) {
      for (const n of buckets.get(bucketOf(id)) || []) {
        const k = n.getAttribute("_hk")!;
        if (k.startsWith(id) && n.isConnected && !registry!.has(k)) registry!.set(k, n);
      }
    },
    index
  };
}

/**
 * Hydration re-entry for one adopted slot range: the fill renders inside a
 * claim window — `sharedConfig.hydrateWindow`, the same window a streamed
 * boundary's resume opens — under an owner whose id chain reproduces the
 * document producer's keys (`sc-<fid>-<occurrence>-`). The window gathers
 * the range's keys by that prefix — from the boundary's index of its
 * element's keys (`scope`, see `claimScope`), not a scan of the page — so
 * the fill's components take the server-rendered nodes by key; the range
 * is declared as the window's claim
 * roots because it may be DETACHED right now (an async slot fill renders
 * before its boundary re-inserts it) and the runtime's hydration guards
 * read connectivity to tell claimed SSR nodes from fresh clones. A fill
 * whose range has no keyed node claims nothing and renders as it would
 * have; a `<Loading>` fallback in it still renders under the producer's
 * chain, finds its pending `<key>_fr` registration, and resumes into the
 * swapped content instead of re-rendering over a fragment nobody owns.
 * Plain render on a page that never hydrated (CSR boot, post-load streams).
 *
 * `bound`: the second window of one fill — the `insert` of what the first
 * evaluated. It claims under the same prefix but gathers nothing: the
 * first window's gather is still in the registry, and gathering again
 * would put the keys the evaluation already claimed back as unclaimed.
 * Both windows run under the fill's ONE claim `owner` (id `prefix`): the
 * window claims that subtree only, and what the first evaluated lazily — a
 * context provider's children — creates under it when the second reads it.
 */
function claimRender(
  prefix: string,
  owner: any,
  existing: Node[],
  render: () => any,
  scope?: ClaimScope,
  bound?: boolean
) {
  const sc: any = sharedConfig;
  // No window, or no registry gathered yet (no `hydrate()` pass has run):
  // nothing to claim against — render fresh over the markup.
  if (!sc.hydrateWindow || !sc.registry) return runWithOwner(owner, render);
  const prevRoots = sc.claimRoots;
  sc.claimRoots = existing;
  try {
    return runWithOwner(owner, () => sc.hydrateWindow(bound ? undefined : prefix, render, scope));
  } finally {
    sc.claimRoots = prevRoots;
  }
}

/**
 * Live props for an invoked render prop: a signal-backed proxy the frame
 * pushes re-resolved args into when a re-sent record's args CHANGE
 * (ctx.onUpdate) — instead of re-calling the occurrence. Prop reads are
 * reactive getters over the latest record, so the component instance (and
 * its client state) survives server morphs that change its args, and
 * effects over e.g. `props.title` fire on the change — the same "new props
 * into the same instance" semantic compiled components already have.
 */
function liveSlotProps(initial: Record<string, any>, ctx: any) {
  // `ownedWrite`: the record's writes arrive from wherever the frame flushes
  // — a chunk microtask, the commit of the transaction that delivered a
  // refetch (see followAddress), the document's reveal cascade — none of
  // them a read of this occurrence's.
  const [args, setArgs] = createSignal(initial, { ownedWrite: true });
  ctx.onUpdate((next: Record<string, any>) => setArgs(() => next));
  return slotArgsProxy(args);
}

/**
 * Whether two values of one slot arg are the same value — the per-prop
 * memo's equality, and so the whole dedupe of a re-sent record (a record
 * whose refs decode to equal values churns no reader; one with a changed
 * arg moves exactly that arg's readers). Identity first; then structural
 * for the plain data the codec decodes (every prop of a record is a fresh
 * decode, so two equal records are never `===`). A live container (DR-2's
 * container tier) compares by identity ONLY — its reads carry the async
 * semantics and a pending one throws not-ready on any property probe, so
 * the container test comes before the async probe — and so does an async
 * value (two pending promises stringify alike and are different values)
 * and a DOM node (a region element; the frame caches those per arg, so an
 * unchanged one IS identical).
 */
function sameArg(a: any, b: any): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (a instanceof Boxed || b instanceof Boxed)
    return a instanceof Boxed && b instanceof Boxed && a.c === b.c;
  if (isAsyncValue(a) || isAsyncValue(b) || a instanceof Node || b instanceof Node) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * A live container as a prop memo's value. The core probes a memo's result
 * for `.then`, and a pending container's property trap answers any read
 * with not-ready — so the memo holds the container boxed (identity is its
 * equality) and the prop read unboxes it.
 */
class Boxed {
  constructor(public c: unknown) {}
}

/**
 * The props object handed to a render-prop occurrence. Every prop reads
 * through a lazily-created memo over the record's value for it, so a read
 * is reactive over `args` (a re-sent record updates the live occurrence)
 * and deduped by the memo's equality (`sameArg`: an equal value, however
 * it was decoded, moves nothing — the dedupe a frame-side compare used to
 * do, now where a memo already does it). An async value makes the memo an
 * async one, so the prop read follows the normal async read path — it
 * suspends into the reading component's nearest `Loading` (the reveal
 * seam's reconstructed boundary when the fill has none of its own) and
 * settles to the value when the server's data chunk lands. Memos are
 * created under the occurrence's owner (not the reader's), so they live as
 * long as the occurrence: a read from a later effect or event handler
 * reuses the same source.
 */
function slotArgsProxy(args: () => Record<string, any>) {
  const owner = getOwner();
  const reads = new Map<PropertyKey, () => any>();
  return new Proxy(
    {},
    {
      get: (_, key) => {
        let read = reads.get(key);
        if (!read) {
          // TRANSPARENT: an adopted fill invokes during the hydrate window
          // under the occurrence's claim owner, and a plain memo minted
          // there consumes a hydration-key child slot the document producer
          // never allocated (its twin — `ssrAsyncValue` in
          // createDocumentSlotProps — wraps args OUTSIDE the keyed zone).
          // One stray slot shifts every subsequent key in the occurrence
          // namespace: the fill's `<Loading>` ids stop matching their `_fr`
          // records, settled branches read as pending, and the registry
          // misses every claim after the read (the chat welcome/status
          // hydration miss). Transparent shares the parent id — no slot
          // consumed, no serialized-record adoption for a memo whose value
          // comes from the revived args, not the page.
          //
          // STAMP FAST-ADOPT: a record-revived promise that already settled
          // carries the hydration serializer's stamp (`s`/`v` — the same
          // marks readHydratedValue adopts). The signals core treats every
          // thenable as pending-now/ready-next-microtask, but hydration's
          // claim walk is synchronous: without the sync adopt the fill
          // renders its fallback branch over a page whose markup settled
          // before flush — branch mismatch, key misses, dead range.
          //
          // Containers first (DR-2's container tier): the store IS the live
          // value — its own reads carry the async semantics — and the
          // `.then` probe would detonate a pending one (property reads
          // throw not-ready), so it is classified before the probe and
          // held BOXED (see `Boxed`). Mirrors the server sink's
          // classification order. The probe is the plugin's WeakSet of
          // materialized values, read off its registered state (see
          // TRACE_STATE): trap-safe, and absent until a copy of the plugin
          // loaded — before which no container can exist.
          //
          // SUPERSEDES: every re-shipped record re-runs this memo while the
          // arg is still pending, abandoning the flight in the air — by
          // design, so dev marks it `_supersedes` (exempt from
          // ABANDONED_FLIGHTS). Dev only: signals' observe artifact mangles
          // `_` option names.
          const make = () =>
            createMemo(
              () => {
                const raw = (args() as any)[key];
                if ((globalThis as any)[TRACE_STATE]?.materializedValues.has(raw))
                  return new Boxed(raw);
                if (raw != null && typeof raw.then === "function") {
                  if (raw.s === 1) return raw.v;
                  if (raw.s === 2) throw raw.v;
                }
                return raw;
              },
              (IS_DEV
                ? { transparent: true, equals: sameArg, _supersedes: true }
                : { transparent: true, equals: sameArg }) as any
            );
          read = owner ? runWithOwner(owner, make)! : make();
          reads.set(key, read);
        }
        const v = read();
        // A region read is its placement (the regions tier's `place`).
        if (v instanceof Element) tierLoads.regions.r.place(v);
        return v instanceof Boxed ? v.c : v;
      },
      has: (_, key) => key in args(),
      ownKeys: () => Reflect.ownKeys(args()),
      getOwnPropertyDescriptor: (_, key) =>
        key in args() ? { enumerable: true, configurable: true } : undefined
    }
  );
}

/**
 * The slot fills of a boundary. `scope` (adopted boundaries): the
 * registry/gather pair the boundary adopted under, for its occurrences'
 * claims — see `claimRender`.
 */
function slotsFor(props: Record<string, any>, scope?: ClaimScope) {
  // Each fill invocation's reactive scope, one per occurrence. The fill
  // renders under a PER-OCCURRENCE owner (a child of the ambient scope, so
  // context flows) whose disposal rides the frame's occurrence-level
  // cleanup: a fill's `onCleanup` and effects live and die with the
  // occurrence — a later response dropping it disposes right there — not
  // with the covering boundary, which outlives every occurrence it covers.
  // The range binding (the `insert` below) is the same scope: it lives
  // under the fill's owner where there is one, under an owner of its own
  // otherwise, so one map disposes the previous invocation whole.
  const fillScopes = new Map<string, { dispose(): void }>();
  return new Proxy(
    {},
    {
      get(_, prop) {
        if (typeof prop !== "string" || !(prop in props)) return undefined;
        const mount = (slotProps: any, ctx: any) => {
          const key = ctx && ctx.key;
          // A re-call replaces the invocation wholesale (the frame only
          // runs slot cleanups at unmount, not between re-calls): the
          // outgoing fill's scope — its binding included — disposes before
          // the incoming one renders, so two bindings never fight for the
          // range.
          const prevFill = key !== undefined && fillScopes.get(key);
          if (prevFill) {
            fillScopes.delete(key);
            prevFill.dispose();
          }
          // A range occurrence without its end marker has no anchor to bind
          // before (the document is corrupted — `FRAME_MARKER_CORRUPTED`,
          // reported at discovery): the range is left as the server
          // rendered it.
          const range = ctx && ctx.range;
          if (!range) return undefined;
          // Stream-mounted fills (no ambient owner at invocation — the frame
          // called from a chunk microtask) render under a PER-OCCURRENCE
          // owner whose disposal rides the frame's occurrence-level cleanup:
          // the fill's `onCleanup` and effects die when a later response
          // drops the occurrence, not at boundary dispose (they used to
          // register on the boundary owner and leak until teardown).
          //
          // Live-render invocations (a reveal boundary's content render, the
          // t=0 adoption sync) are deliberately NOT scoped this way: the
          // ambient owner — the reconstructed segment boundary's content
          // computation — already owns the fill with the right lifetime (a
          // pending fill's nodes are legitimately detached while its
          // covering boundary shows the fallback; the boundary, not a frame
          // cleanup, decides when that render is done with). Their range
          // binding gets an owner of its own.
          //
          // The binding's owner: the fill's own (a stream-mounted fill), else
          // one minted here — TRANSPARENT, so a fill mounting inside the
          // hydrate pass consumes no id from the adopting component's counter
          // (a keyed sibling after the frame keys the same whether a fill
          // mounted at t=0 or after a hold; the claim window has its own id).
          const fillOwner = streamInvoke ? createOwner() : null;
          const owner = fillOwner || createOwner({ transparent: true });
          fillScopes.set(key, owner);
          ctx.onCleanup(() => {
            if (fillScopes.get(key) === owner) fillScopes.delete(key);
            owner.dispose();
          });
          // The prop is read INSIDE the claim scope: compiled component props
          // are getters, so JSX evaluates lazily at access — deferring the
          // access into the scoped owner is what makes plain JSX (no thunks)
          // get the producer's hydration keys. A render-prop occurrence (the
          // server placed it with args, `ctx.invoked` — the args may be
          // empty) is CALLED here, so async fills throw inside the frame's
          // fill machinery where reveal seams catch them; a direct-insert
          // value is left as-is — for a reactive value (a boundary accessor,
          // changing route children) calling it here would snapshot ONE
          // state of it.
          const evaluate = () => {
            const v = props[prop];
            if (typeof v === "function" && ctx && ctx.invoked) {
              // Render-prop calls get LIVE props (see liveSlotProps): the
              // frame updates them in place on an args change rather than
              // re-calling, so occurrence state survives entity morphs.
              // Without live updates the same async-read wrap still applies
              // over the static args (DR-2: async values suspend at the
              // consumption read on every path).
              // Called untracked, as a component body is: a top-level read
              // is a one-time read, and dev names it.
              const fillProps = ctx.onUpdate
                ? liveSlotProps(slotProps, ctx)
                : slotArgsProxy(() => slotProps);
              return untrack(
                () => v(fillProps),
                IS_DEV ? `the \`${prop}\` template-slot fill` : undefined
              );
            }
            return v;
          };
          const adopted = !!(
            ctx &&
            ctx.frame &&
            ctx.adopted &&
            ctx.existing &&
            ctx.existing.length
          );
          const prefix = ctx && ctx.frame ? `sc-${ctx.frame}-${ctx.key}-` : "";
          // The claim: evaluate this occurrence under the SAME hydration-key
          // owner scope the document producer used — solid's registry hands
          // the render its server-rendered nodes by key, so the SSR'd wrapper
          // (interior included) becomes the live component's DOM. Templates
          // never ship as data; the claim IS the transfer. Adoption mounts a
          // microtask after the hydrate window closes, so this is a scoped
          // RE-ENTRY (the late-boundary-resume pattern): a registry gathered
          // from the range, swapped in for the synchronous render.
          //
          // ONLY for ctx.adopted (the hydration-attach sync): a stream-driven
          // re-call with existing nodes must render for real — claiming would
          // no-op its inserts and silently drop whatever the re-call
          // displaced, e.g. moved-out {$frame} region ranges (#547).
          const claim = adopted && runWithOwner(owner, () => createOwner({ id: prefix }));
          const value = adopted
            ? claimRender(prefix, claim, ctx.existing, evaluate, scope)
            : fillOwner
              ? runWithOwner(fillOwner, evaluate)
              : evaluate();
          // Every fill is one `insert` before the range's end marker — the
          // primitive compiled JSX uses for `{expr}` positions — so the
          // fill's output has the core's lifecycle, not a frame-side copy of
          // it: a static value (the common case — a component root, plain
          // JSX) is placed once with no effect created; a reactive one (a
          // boundary accessor, route children) binds the range and follows
          // (a snapshot would freeze ONE state of it); an adopted fill
          // claims through `insertExpression`'s claim pass — nothing moves,
          // and a render whose nodes never entered the DOM is the core's
          // hydration mismatch (the server's nodes stay, hydration reports
          // them unclaimed; C1) — disposal is the owner's. `existing` seeds
          // insert's tracked array: output that IS the claimed nodes is a
          // zero-mutation no-op, a stream re-call reconciles its new output
          // against the previous one.
          //
          // The claim scope wraps the insert CALL, not the accessor: a
          // reactive value's first evaluation is insert's own render effect
          // computing synchronously, so it still creates under the
          // producer's hydration keys — boundary-deferred children (route
          // content behind <Loading>) create on that read — while the reads
          // it makes belong to the effect and stay tracked. Claiming inside
          // the accessor instead put that first read inside runWithOwner's
          // UNTRACKED window (it clears `tracking` along with the owner).
          // Whenever the value it returned was not itself an accessor for
          // insert to re-read — a <Loading> answering a still-pending
          // streamed fragment returns its fallback NODES — the effect ended
          // up with no dependency at all and the range went permanently
          // inert: the boundary's own resume still claimed the swapped-in
          // server markup, so the region looked right, but nothing
          // downstream (a route change out of it) ever re-rendered it again.
          const end = range.end;
          const bind = () => insert(end.parentNode as any, value, end, [...ctx.existing]);
          adopted
            ? claimRender(prefix, claim, ctx.existing, bind, scope, true)
            : runWithOwner(owner, bind);
          return undefined;
        };
        // A fill nested in a region mounts where the region is placed (the
        // regions tier's `nest`; no region exists without the tier).
        return (slotProps: any, ctx: any) => {
          const R = tierLoads.regions?.r;
          R ? R.nest(mount, slotProps, ctx) : mount(slotProps, ctx);
        };
      }
    }
  );
}

// Boundary-driven segment reveal (the per-`<Loading>` model). A streamed
// segment's placeholder is the client footprint of the server `<Loading>` that
// produced it, so we reconstruct a client `<Loading>` right there: a FRESH
// loading boundary shows the server-rendered fallback while its children — the
// segment content plus its client fills — are pending, then reveals. Because
// the fills render INSIDE this boundary, an unboundaried async fill's
// `NotReadyError` propagates up the graph to it and is covered (not orphaned on
// the frame's already-latched outer boundary); a fill with its OWN `<Loading>`
// contains itself and this one reads it as resolved. One boundary per revealed
// segment — i.e. per author-placed `<Loading>` (a single high one for most
// apps) — so this is React's granularity, not a per-chunk tax. Runs under the
// frame's owner so the boundary disposes with the frame.
function revealSeam(owner: any) {
  return (seam: { before: Node; fallback: Node[]; content: () => Node }) =>
    runWithOwner(owner, () =>
      insert(
        (seam.before as any).parentNode,
        createLoadingBoundary(
          () => seam.content(),
          () => seam.fallback
        ) as any,
        seam.before as any
      )
    );
}

// The frame invokes slots and element-claim sweeps through `ownerScope`
// two ways: from stream microtasks with no owner of their own — those get
// the boundary's owner, so consumer cleanup disposes with the boundary —
// and from inside a live render (the t=0 adoption sync, a reveal
// boundary's content render), where the ambient owner is already the
// right scope and MUST stay it: the reconstructed segment `<Loading>`
// owns its content render, and re-parenting the fill to the frame's outer
// owner would let an unboundaried async fill escape the boundary that
// exists to cover it (revealing the segment with a hole instead of
// holding the server fallback).
//
// The stream path is flagged for the fill scope in `slotsFor`: only
// stream-mounted fills get a per-occurrence owner tied to frame cleanups
// (live-render fills are already owned by their covering render).
let streamInvoke = false;
function boundaryScope(owner: any) {
  return (fn: () => any) => {
    if (getOwner()) return fn();
    streamInvoke = true;
    try {
      return runWithOwner(owner, fn);
    } finally {
      streamInvoke = false;
    }
  };
}

function boundaryComponent(host: any, fnId: string) {
  return (props: Record<string, any>, binding?: () => string) => {
    // Element-claim sweeps (router link-state contract) run under this
    // boundary's owner: consumers' per-element onCleanup disposes with the
    // boundary, and streamed chunks — applied from microtasks with no owner
    // of their own — still claim with the right lifetime.
    const owner = getOwner();
    const id = binding ? contentAddress(binding()) : fnId;
    // The frame's error, announced to the mount's content node (`landing`).
    const [failed, onApply] = failing();
    let applied = false;
    let pending: Promise<void> | undefined;
    let release: (() => void) | undefined;
    // The boundary is a DOM element (`<solid-frame>`), not a branded value:
    // `insert` places it natively in any position (array/fragment/single —
    // no #550), and the frame mounts INTO it.
    const { element, frame, dispose } = createFrameElement({
      host,
      // The mount binds the ADDRESS's store (content is keyed by call, the
      // mount by site); an unbound render (no gated reader, e.g. a direct
      // placeholder mount) binds the function id — the argless address.
      id,
      slots: slotsFor(props),
      ownerScope: boundaryScope(owner),
      reveal: revealSeam(owner),
      onApply: info => {
        applied = true;
        release?.();
        onApply(info);
      }
    });
    onCleanup(dispose);
    const ready = () => {
      const root = frame.store[""] as { kind?: string } | undefined;
      const assets = frame.store["seg::assets"] as { styles?: unknown[] } | undefined;
      // Record arrival cannot dismiss the fallback ahead of its stylesheet (F-4).
      if (applied || root?.kind !== "html" || !assets?.styles?.length) return;
      return (pending ??= new Promise<void>(resolve => (release = resolve)));
    };
    // The shell: the covering <Loading> pends on the bound address's first
    // flush (`landing`), the enclosing <Errored> catches its error. The
    // binding resolves at response-header time while content streams in
    // behind it — read ungated, the boundary would resolve over an empty
    // <solid-frame> (a flash) and have LATCHED by the time the shell's
    // fills run, orphaning any pending async slot-arg read (with no reveal
    // seam to reconstruct, the mount's own boundary is the covering one). A
    // warm direct mount has its content before we return and IS the
    // element: the node reads it synchronously, no pending beat.
    if (!binding) return landing(host, id, element, failed, ready) as unknown as SolidElement;
    // Follow the live address binding (the identity split's delivery
    // path): a `dynamic` site whose call switched arguments keeps this
    // instance and pushes the new address through the accessor — the frame
    // re-binds its pull to the new address's resident store (warm content
    // re-materializes instantly; slot occurrences whose ids persist keep
    // their client state) — and a refetch of the address shown pushes a
    // content token (the same address: not a new question, the landing
    // reads warm, and the refetch's pending is the transaction's).
    followAddress(host, frame, binding);
    return createMemo(() =>
      landing(host, contentAddress(binding()), element, failed, ready)
    ) as unknown as SolidElement;
  };
}

/**
 * The document-adoption implementation behind `self._$SC.r(id)`
 * placeholders (see SERVER_COMPONENT_BOOTSTRAP): find the SSR'd
 * `frame:<id>` comment range in the document, bind an adopting frame over
 * it (slots claim/replace within their server-rendered ranges), and hand
 * hydration back the existing nodes so nothing re-renders. Registered per
 * function id so post-load streams (remapped onto the same id) morph the
 * adopted content.
 */
// Boundary ids the page carried that a mount has already bound to. The first
// site of a function keeps that id; each later site (#3889) is `<id>~n`.
// A further mount, past the last element, goes to the network.
const claimedBoundaries = new Set<string>();

// ---- the document live-hole channel (Stage 4) --------------------------
//
// The document face ships live-hole re-emissions as ONE `sc:live` record
// whose value is a ReadableStream of record batches ({ r, fid? } — the
// stream's own batches minus addressing, frame-sink.ts). A stream has one
// reader, so the pump runs once at module level and BROADCASTS: every
// adopted boundary applies every op into its own store at its own address,
// and page geometry routes — hole ids are document-unique and each frame's
// apply searches only its own range (skipping nested bare frames), so
// exactly the owning boundary finds the target; everyone else's record
// stays pending, harmlessly. The op log replays to boundaries that adopt
// after ops arrived (the catch-up morph: a value that changed between
// shell flush and adoption lands right after the claim — never a
// hydration mismatch, hydration claimed V1 markup). Ops are last-value-
// wins per target, so the log COMPACTS on that key: a long generation
// leaves one entry per hole/attr/arg-record rather than its whole history,
// and catch-up replays the latest state instead of every stale morph.
const liveOps = new Map<string, any>();
const liveAppliers = new Set<(op: any) => void>();
let livePumped: any = null;
function pumpLiveChannel() {
  const stream = (globalThis as any)._$HY?.r?.["sc:live"];
  if (!stream || stream === livePumped || typeof stream.getReader !== "function") return;
  livePumped = stream;
  const reader = stream.getReader();
  const pump = (): Promise<void> =>
    reader.read().then((r: { done: boolean; value: any }) => {
      if (r.done) return;
      const op = r.value;
      // A sweep's batch is applied whole (one write per boundary) but
      // logged by its records: the log is last-value-wins per target, and
      // a record's target is its key, not the batch it rode in.
      for (const key in op.r)
        liveOps.set(`${op.fid || ""}:${key}`, { fid: op.fid, r: { [key]: op.r[key] } });
      for (const apply of liveAppliers) apply(op);
      return pump();
    });
  pump().catch(() => {
    /* a truncated document stream latches at the last op applied */
  });
}

// One document query indexes the SSR'd frame ELEMENTS by id; the intercept and
// adoption paths become map lookups. Boundaries are static document output
// carried as `<solid-frame data-fid>` elements — a single attribute query, no
// per-boundary TreeWalk and no comment-pair depth-matching. Entries are
// consumed once (claimedBoundaries), so entries never need invalidation.
//
// The page is NOT a single snapshot, though: a server component whose source
// settles after the shell flush has its markup streamed in afterwards and
// swapped over the `<Loading>` fallback it left behind. So the index is seeded
// from what has parsed so far and EXTENDED at every reveal, and a miss while
// the document is still streaming means "not yet", not "never".
let boundaryIndex: Map<string, Element> | null = null;
// Region ids are `fn.occurrence.key`; only function ids are ever looked up as
// boundaries, so leaving regions out keeps this at a handful of entries rather
// than one per nested region (a large comment thread carries hundreds).
const isBoundaryId = (id: string) => !id.includes(".");
function indexBoundaries(root: ParentNode) {
  root.querySelectorAll(FRAME_SELECTOR).forEach(el => {
    const key = el.getAttribute(FRAME_ID_ATTR);
    if (key && isBoundaryId(key) && !boundaryIndex!.has(key)) boundaryIndex!.set(key, el);
  });
}
function findBoundaryElement(id: string, address?: string): Element | undefined {
  if (!boundaryIndex) {
    boundaryIndex = new Map();
    if (typeof document !== "undefined" && document.body) indexBoundaries(document.body);
  }
  // Later sites of one factory (#3889) are `<id>~n`, probed in mint order.
  // Mint order is the server's, not the client's mount order: a site behind
  // async setup mints after its neighbours on the server but mounts first
  // here (#4042). So a mount that knows its call takes the unclaimed site
  // showing its arguments (`data-fa`), and the first unclaimed site when
  // none does.
  const args = address && address.slice(id.length + 1);
  let first: Element | undefined, el: Element | undefined;
  for (let n = 0; ; n++) {
    const key = n ? id + "~" + (n + 1) : id;
    if (claimedBoundaries.has(key)) continue;
    if (!(el = boundaryIndex.get(key)) || !args || (el as HTMLElement).dataset.fa == args)
      return el || first;
    first = first || el;
  }
}

// The one deferred answer for "the page may still deliver this boundary":
// a boundary not in the document yet while the document can still deliver
// it (see boundaryMayArrive) is a LOCAL answer that has not landed, not a
// miss — a fetch now would render on the wire what the document is already
// streaming, and a fresh mount now would orphan the markup when it lands.
// One promise per id, shared by every asker while it is outstanding — the
// intercept answering a call, and a placeholder mount pending on its
// element (frames A5′, G9: the two waiters this used to be asked one
// question); it settles at the reveal that carries the element (true) or
// once the page has no reveal left to deliver it (false).
const arrivals = new Map<string, { promise: Promise<boolean>; resolve: (v: boolean) => void }>();

// Frame elements — adopted boundaries and the region elements inside them —
// whose mount has been disposed (see installRevealHook's ownership
// predicate): a placeholder under one is no longer anyone's content. The
// regions are marked with their boundary so the predicate's nearest-frame
// lookup is the whole check (a placeholder in a nested region sees the
// region first). Weak — an element that leaves the document is forgotten
// with it.
const FRAME_SELECTOR = `[${FRAME_ID_ATTR}]`;
const disposedFrames = new WeakSet<Element>();
function awaitBoundary(id: string) {
  let arrival = arrivals.get(id);
  if (!arrival) {
    let resolve!: (v: boolean) => void;
    const promise = new Promise<boolean>(r => (resolve = r));
    // Under a hydration trace `Promise` is a stub that never runs its
    // executor: hand it to the trace, but never keep it, or every later ask
    // for this id waits on it forever (#4033).
    if (!resolve) return promise;
    arrivals.set(id, (arrival = { promise, resolve }));
    // Hydration ending is the other moment a waiter's answer can change
    // (see boundaryMayArrive): a call made after the page's last reveal —
    // a data function, which never has a boundary — is released there.
    onHydrationEnd(releaseArrivals);
  }
  return arrival.promise;
}

// A waiter the page can no longer answer must not wait forever: once the
// document is done and no fragment is left outstanding (truncated ones
// included), nothing else can deliver this element, so release the waiter —
// the caller mounts fresh (the client-only shape) or goes to the wire —
// instead of holding the fallback on screen. (The ledger reads the revealing
// fragment as delivered from its swap, so the LAST reveal of a page is the
// exhaustion it looks like: the `_fr` stamp the same batch executes after
// this notification is not what it waits on.)
function releaseArrivals() {
  if (!arrivals.size) return;
  const exhausted = !boundaryMayArrive();
  for (const [id, arrival] of arrivals) {
    const el = boundaryIndex && boundaryIndex.get(id);
    if (!el && !exhausted) continue;
    arrivals.delete(id);
    arrival.resolve(!!el);
  }
}

/**
 * Whether the document may still deliver boundary elements — the hydration
 * runtime's fragment ledger's answer (`_$HY.fr.pending()`: any declared
 * `_fr` fragment not yet swapped in, held, style-gated, and in-flight
 * states included).
 *
 * `_$HY.done` alone stopped being that answer with the held-swap policy
 * (#2964): a fragment that settles after global hydration completes is HELD —
 * placeholder, fallback and template all left in place — until its boundary
 * registers as the claimant, and the replay that follows is what puts this
 * element in the page. A boundary rendering in that window (a frames slot fill
 * or lazy route module running after the root pass) would read done as "the
 * page is complete", mount a fresh frame, and orphan the markup on the way:
 * the region goes inert, and because the id is never claimed, every later call
 * for this function resolves back to the document placeholder instead of
 * fetching. So an outstanding fragment keeps the answer "not yet".
 */
function boundaryMayArrive() {
  const hy = (globalThis as any)._$HY;
  if (!hy) return false;
  // `sharedConfig.done` flips when hydration ends; `_$HY.done` follows a
  // task later, and a call in that gap would wait on a reveal that never
  // comes (#4033).
  return !(hy.done || sharedConfig.done) || !!(hy.fr && hy.fr.pending());
}

/**
 * Install the frames client's two hooks on the hydration runtime's fragment
 * ledger (idempotent — `_$HY.$sc`):
 *
 * - Ownership by rendering (`_$HY.fa`, frames A5′ / rulings 3.3): a `pl-*`
 *   placeholder inside a server component's element is the component's
 *   content — the server rendered that `<Loading>` inside the component, so
 *   no client boundary will ever register as its claimant. The ledger asks
 *   this predicate before holding a post-done swap; an owned swap proceeds
 *   whether or not a client has adopted the element yet (an adoption that
 *   follows finds the settled markup in place and drains its records).
 *   Disposal is mostly geometry — a disposed boundary's element normally
 *   leaves the document, so the placeholder the ledger looks up is gone
 *   and the swap is held like any other — but an adopted element whose
 *   mount is disposed IN PLACE (the element is the component's return
 *   value; a root disposed without detaching it leaves it standing) is
 *   dead markup nobody drives, and a swap into it would be exactly the
 *   inert content #2964 holds against (contract C14: a reveal after
 *   disposal touches nothing). `disposedFrames` records those elements
 *   (the boundary and the region elements inside it, since a placeholder
 *   in a nested region sees the region's `data-fid` first); the predicate
 *   disowns a placeholder whose nearest frame element is one of them.
 *
 * - The reveal subscription, to learn when a late boundary lands. The
 *   ledger notifies on every fragment reveal — the only moment a boundary
 *   element can enter the page after the initial parse — with the revealed
 *   fragment's parent, and on truncation (no parent) so waiters the page
 *   can no longer answer re-evaluate. Scoping the rescan to the revealed
 *   fragment's parent (rather than the document) keeps this proportional
 *   to what just arrived.
 *
 * First, the server-component half of hydration itself
 * (`installServerComponentHydration`, `@solidjs/web`): the hold and the
 * claim window this client registers and claims through, the ownership term
 * the ledger asks `_$HY.fa` for, the ledger's answer — `_$HY.fr`, which the
 * hooks below subscribe to and the arrival wait reads — and the DOM
 * runtime's declared claim roots and frame exclusion of the root sweep.
 * Installed from the integration rather than `hydrate()`, so a page without
 * server components carries none of it; idempotent, and the ledger's answer
 * needs only the page's `_$HY`, which is why this re-attempts wherever it is
 * called (the entry call may precede the page's bootstrap in a test; the
 * first document boundary cannot).
 */
function installRevealHook() {
  installServerComponentHydration();
  const hy = (globalThis as any)._$HY;
  if (!hy || hy.$sc || !hy.fr) return;
  hy.$sc = true;
  hy.fa = (pl: Element) => {
    const el = pl.closest(FRAME_SELECTOR);
    return !!el && !disposedFrames.has(el);
  };
  hy.fr.subscribe((_id: string, parent?: ParentNode) => {
    // Nothing has looked a boundary up yet, so there is nothing to keep
    // current — the first lookup scans the document as it stands then.
    if (!boundaryIndex) return;
    const root = parent || (typeof document !== "undefined" ? document.body : null);
    if (root) indexBoundaries(root);
    releaseArrivals();
  });
}

function documentBoundary(
  host: any,
  id: string,
  props: Record<string, any>,
  binding?: () => string
) {
  // The ledger installs with enableHydration(), which may postdate the
  // client entry's installServerComponents() call — re-attempt here, where
  // hydration is necessarily live (idempotent via the $sc flag).
  installRevealHook();
  const address = binding && contentAddress(binding());
  const el = findBoundaryElement(id, address);
  if (el) return adoptBoundary(host, id, el, props, binding);
  // Not in the page (yet). While the page can still deliver it (the document is
  // streaming, or a deferred fragment is still holding its markup — see
  // boundaryMayArrive), this is a boundary whose content settled after the
  // shell flush: its markup is on the way and will be swapped over the
  // fallback that is on screen right now. Mounting a fresh frame here is
  // unrecoverable — the markup arrives owned by nothing (visible but inert)
  // while the stream drives an element outside the page, so the boundary never
  // updates again. Suspend instead and adopt on delivery; the enclosing
  // <Loading> goes on showing the server's fallback, which is exactly what the
  // document is displaying.
  //
  // The wait is the intercept's deferred answer (`awaitBoundary`): one
  // promise per id, settled by the reveal hook when an element lands or
  // when the page has nothing left to deliver it. Every mount asking during
  // the wait shares it; at the answer each resume takes the next unclaimed
  // site, and a resume that finds none mounts fresh (an element is adopted
  // by one frame). A function that already adopted a site does not wait —
  // a further mount is a fresh one. A mount disposed during the wait
  // resumes nothing.
  if (!claimedBoundaries.has(id) && boundaryMayArrive()) {
    const owner = getOwner();
    let live = true;
    onCleanup(() => (live = false));
    return createMemo(() =>
      awaitBoundary(id).then(
        () =>
          live &&
          runWithOwner(owner, () => {
            const node = findBoundaryElement(id, address);
            // No element after all (the page ran out of reveals, or another
            // mount took it): mount fresh, exactly as an unwaited miss would.
            return node
              ? adoptBoundary(host, id, node, props, binding)
              : boundaryComponent(host, id)(props, binding);
          })
      )
    ) as unknown as SolidElement;
  }
  // No SSR'd boundary on the page (client-only boot, or already claimed):
  // mount fresh — the pending/late stream fills it exactly like the
  // non-document path.
  return boundaryComponent(host, id)(props, binding);
}

function adoptBoundary(
  host: any,
  id: string,
  el: Element,
  props: Record<string, any>,
  binding?: () => string
) {
  // `data-fid` is the site scope: the function id on the first mount, `<id>~n` later.
  const siteId = el.getAttribute(FRAME_ID_ATTR)!;
  claimedBoundaries.add(siteId);
  edgeRoots.set(siteId, el);
  // Content is keyed by the CALL's address (the identity split): the frame
  // binds the address's resident store, while the site scope (`data-fid`) is
  // the key records and region ids on the page are written under. The address
  // comes with the binding — every reference
  // the document serializes resolves to the call's binding, and a `dynamic`
  // mount is called with the live accessor. A mount with no binding (the
  // per-function placeholder rendered directly, `_$SC.r(id)` — a page with
  // no transport) binds the function id: an argless call's address IS its
  // id, and no refetch reaches a page without a transport.
  const address = binding ? contentAddress(binding()) : id;
  // Occlusion records (case 3, document face): content a client wrapper
  // never rendered during SSR shipped ONCE as hydration data instead of
  // markup. Apply the records BEFORE binding the frame — the host buffers
  // them per id and drains at registration, so the first slot sync claims
  // WITH real args and the wrapper can render the occluded region later
  // from the frame store. Re-drainable (each key is taken once): a reveal
  // brings its occurrences' records with it (the cascade below re-drains),
  // and a record the producer DECLARED but has not settled yet is awaited
  // through its `.then` — the record is a pending value under its key at
  // the marker, settled with the args (as a fragment's `<key>_fr` is), so
  // its arrival is a write the frame sees, never a plain assignment to
  // poll for (frames A4, S-record).
  const appliedRecords = new Set<string>();
  // Deferred fragments in the adopted markup (#2978): a <Loading> that
  // suspended inside the server component during document SSR left a `pl-*`
  // placeholder here, but its producer ran on the SERVER — no client
  // boundary will ever register as the fragment's claimant. The ledger
  // settles these by OWNERSHIP BY RENDERING (`_$HY.fa`, installRevealHook):
  // a placeholder inside a `data-fid` element is the component's content,
  // so its swap proceeds post-done whether or not this adoption has
  // happened yet — nothing here to claim, nothing to release at disposal.
  //
  // What remains of the region sweep is dev-only diagnosis. A server
  // `<Loading>` inside a server component is the SERVER's boundary (A0,
  // corollary 4 — inward): its outcome arrives as markup, and the client
  // shows whatever the server rendered for it — never a client-invented
  // error state. A rejected one has no client twin to surface its `<key>_fr`
  // rejection (hydratedCreateLoadingBoundary's `s === 2` arm runs only for a
  // boundary registered against it), so dev names it here — at adopt time
  // and for content revealed into the region later (an outer fragment's
  // payload can carry a nested pending one); the server's error path writes
  // a BLANK template for it today (web/src/server.ts, the `done` closure's
  // `" "`), which is the server half's gap, not a client state to invent.
  // (Every call site is `IS_DEV &&`-guarded so the sweep is 0 bytes in prod.)
  const reportedFragments = new Set<string>();
  const reportRegionFragments = (root: ParentNode) => {
    const hy = (globalThis as any)._$HY;
    if (!hy || !hy.r) return;
    root.querySelectorAll('template[id^="pl-"]').forEach(tpl => {
      const fragId = tpl.id.slice(3);
      if (reportedFragments.has(fragId)) return;
      reportedFragments.add(fragId);
      const ref = hy.r[fragId + "_fr"];
      ref &&
        typeof ref.then === "function" &&
        ref.then(undefined, (error: unknown) =>
          console.error(
            `Server <Loading> fragment "${fragId}" inside server component "${id}" rejected on ` +
              `the server; the frame shows what the server rendered for that outcome.`,
            error
          )
        );
    });
  };
  const drainRecords = () => {
    const hy = (globalThis as any)._$HY;
    if (!hy || !hy.r) return;
    // The live channel serializes eagerly at arming, so the adopt-time
    // drain normally starts the pump; attempted on every re-drain anyway —
    // idempotent, and a defensive catch for a record that lands late.
    pumpLiveChannel();
    const slotPrefix = `sc:slot:${siteId}:`;
    for (const key of Object.keys(hy.r)) {
      if (appliedRecords.has(key)) continue;
      if (key.startsWith(slotPrefix)) {
        appliedRecords.add(key);
        // Slot records land in the ADDRESS's store (where the frame binds);
        // the wire keys them by function id, the document's producer name.
        const apply = (args: unknown) =>
          host.apply({
            id: address,
            version: 0,
            r: { [`slot:${key.slice(slotPrefix.length)}`]: { kind: "slot", args } }
          });
        const value = hy.r[key];
        // A declared record: settled reads its stamp synchronously (a
        // pending beat here would push an adopt-time claim past the
        // window — readHydratedValue's rule); pending is awaited; rejected
        // is observed (the stamp is the consumption, #2997) and nothing
        // applies — the occurrence has no args to run with.
        if (value && typeof value.then === "function") {
          if (value.s === 1) apply(value.v);
          else if (value.s === 2) value.then(undefined, () => {});
          else value.then(apply, () => {});
        } else apply(value);
      } else if (key.startsWith("sc:region:")) {
        const childId = key.slice("sc:region:".length);
        if (childId.startsWith(siteId + ".")) {
          appliedRecords.add(key);
          // Async-occluded regions arrive as promises (the producer held
          // the stream on them); regions keep their producer-relative ids
          // (the records reference them by those), and the store warms per
          // id either way, so a late apply still lands before the region
          // binds on expand.
          const val = hy.r[key];
          const apply = (html: any) =>
            host.apply({ id: childId, version: 0, r: { "": { kind: "html", value: html } } });
          val && typeof val.then === "function" ? val.then(apply) : apply(val);
        }
      }
    }
  };
  IS_DEV && reportRegionFragments(el);
  // The root this boundary adopts under (see ClaimScope / claimScope): its
  // occurrences claim against this registry however late they mount, from
  // an index of this element's keys built now — one pass, not one per
  // occurrence.
  const scope = claimScope(el);
  const fr = (globalThis as any)._$HY?.fr;
  // The adopting frame, bound below; the reveal cascade syncs it.
  let frame: ReturnType<typeof createFrame> | undefined;
  const unsubscribe = fr
    ? fr.subscribe((_fragId: string, parent?: ParentNode) => {
        // The cascade: a reveal into this region can itself carry a pl-*
        // (nested server async). Scoped to the revealed parent, so each
        // sweep is proportional to what just landed.
        const inside = !!parent && el.contains(parent as Node);
        // What the reveal landed joins the claim index first: the re-sync
        // below mounts the occurrences it carried, and their windows gather
        // from the index.
        inside && scope.index(parent!);
        IS_DEV && inside && reportRegionFragments(parent!);
        // A revealed fragment also brings its occurrences' ARGS RECORDS: a
        // slot invoked inside a server `<Loading>` ships its `sc:slot:`
        // declaration with the fragment, ~the async's own delay after this
        // boundary adopted — long after the adopt-time drain below ran.
        // Re-drainable by design (each key is taken once), so this is a
        // cheap no-op once caught up.
        drainRecords();
        // A reveal is an apply (frames-rulings 2.3): content that becomes
        // shown under a version is synced as content that arrived under it.
        // The document face's reveal engine (`$df`) knows nothing of the
        // frame, so the frame is told here — an empty write at its version
        // re-walks its content for occurrences and applies what the store
        // holds for them: a direct-insert range the fragment carried mounts
        // (C2 b), a record drained before its range was shown takes effect
        // now (C4 d), and a called occurrence whose record trails the
        // reveal waits for the declaration's settle — the drain above
        // subscribed to it, and that write re-syncs (C2 a2). "The record
        // arrived" and "the range is shown" are one event seen from two
        // sides; either one completes the pair.
        if (inside && frame) frame.apply({ version: frame.version ?? 0, r: {} });
      })
    : undefined;
  // Live-hole ops broadcast into this boundary's store at its bound
  // address (version 0, the adopted stream — a refetch's higher version
  // supersedes, so document ops go quiet the moment the boundary moves to
  // a call-driven stream). Hole and attr records route themselves by DOM
  // geometry (document-unique keys, range-scoped search), but SLOT records
  // are store-keyed — two boundaries can share an occurrence name — so
  // their batch carries the producing frame's id and only the owning
  // boundary applies it. So does the frame's own `:error` — a failure that
  // escaped the server component (the outward face; frames-rulings 3.3);
  // hole-keyed errors stay geometry-routed.
  const applyLiveOp = (op: any) => {
    if (op.fid && op.fid !== siteId) return;
    host.apply({ id: address, version: 0, r: op.r });
  };
  liveAppliers.add(applyLiveOp);
  onCleanup(() => {
    liveAppliers.delete(applyLiveOp);
    unsubscribe && unsubscribe();
  });
  drainRecords();
  // Catch-up: ops that arrived before this boundary adopted (the pump may
  // have started for an earlier boundary, or this is a re-mount over a
  // warm page). Applier registration and this replay are one synchronous
  // span — the pump's async reads can't interleave — so the log is exactly
  // the pre-adoption history, and store semantics make replay idempotent
  // (same key, last value wins).
  for (const op of liveOps.values()) applyLiveOp(op);
  // ownerScope: element-claim sweeps — both the adoption sweep over the
  // SSR'd element (whose anchors never ran compiled creation) and later
  // streamed morphs — bind consumer cleanup to this boundary's owner (see
  // boundaryScope for the ambient-preserving rule).
  const owner = getOwner();
  const sc: any = sharedConfig;
  // The frame's error, announced to the address source below (`landing`).
  const [failed, onApply] = failing();
  frame = createFrame(el, {
    adopt: true,
    // Deferred hydration (see `deferFrame`): occurrences mount on demand.
    defer: true,
    host,
    id: address,
    slots: slotsFor(props, scope),
    ownerScope: boundaryScope(owner),
    reveal: revealSeam(owner),
    onApply,
    // Hydration-done follows non-SC Solid 2 (frames-rulings 3.1, ruled):
    // an adopted occurrence the frame has not claimed yet — waiting for
    // its record — is a pending boundary in everything but a resume, and
    // registers as one through the same registration a streamed
    // `<Loading>` takes (`sharedConfig.holdBoundary`), under this
    // component's owner so disposal releases it, keyed where no fragment
    // is. No parallel accounting, no second "done": `onHydrationEnd` and
    // `isHydrationInProgress()` mean the same thing with or without server
    // components. Only while hydration is in progress: a hold taken on a
    // page that never hydrated (a client render adopting server markup) or
    // after it settled is the frame's business, not the page's. Untracked:
    // the registration reads its trigger once, which is not a read of this
    // component's.
    hold: () =>
      sc.isHydrationInProgress?.()
        ? runWithOwner(owner, () => untrack(() => sc.holdBoundary("sc:" + siteId)))
        : () => {},
    // The identity split binds the frame to the call ADDRESS (id + args
    // hash), but the document producer stamped `_hk` keys and region fids
    // under the site scope — the bare function id for a single mount, a
    // distinct scope for each later site of that function (#3889).
    // Hydration-claim prefixes must derive from what the producer wrote, so
    // thread that scope down as the claim scope; without it every adopted
    // claim misses and the occurrence re-renders fresh clones that
    // cannibalize the server DOM.
    // Spread-cast: the published FrameOptions predates this seam.
    ...({ claimScope: siteId } as {})
  });
  // Follow the live address binding (see boundaryComponent and
  // followAddress): a kept resolution delivers the new call's address, or a
  // content token for the address shown, and the adopted frame re-binds
  // its pull or commits the content at the delivering transaction's commit.
  //
  // An address SWITCH is a new question on the address source (#2977,
  // adopted face — the notes-search shape: t=0 adopted sidebar, then a
  // search param changes the call). Unlike the call-driven mount, this
  // component's return value is the raw SSR'd element (hydration must
  // claim it in place), so no reader in the render graph would ever see
  // the source pend or ERROR — the effect below exists to BE that reader:
  // while its compute pends on the new address's landing, the transition
  // that delivered the switch stays open (no-op effect half: the pend IS
  // the point); when the source errors — the switch's response, or the
  // adopted frame's own `:error` later (the document face's escaped
  // server error, frames-rulings 3.3) — the throw reaches the enclosing
  // client `<Errored>` from here, and its `reset` re-asks through the
  // same node (`landing`). A mount placed without a binding has no such
  // reader: its frame's error stays a record (`frame.error`).
  if (binding) {
    followAddress(host, frame, binding);
    const source = createMemo(() => landing(host, contentAddress(binding()), true, failed));
    createRenderEffect(
      () => source()(),
      () => {}
    );
  }
  onCleanup(() => {
    frame.dispose();
    // Disown the element's placeholders (ownership by rendering, see
    // installRevealHook): the boundary and every region element inside it
    // — nothing can be revealed into a disposed element later, so what is
    // inside it now is all there will be.
    disposedFrames.add(el);
    el.querySelectorAll(FRAME_SELECTOR).forEach(e => disposedFrames.add(e));
  });
  // The boundary IS the element — hand hydration the single SSR'd node so it
  // claims it in place rather than re-rendering.
  return el as unknown as SolidElement;
}

// Deferred hydration. An adopted server component mounts none of its slot
// occurrences at hydration (frame-client.ts `deferDriver`): each is a root
// of its own — its props are the record's plain values, nothing above it is
// a component on the client — so it can mount alone, out of order, with
// the server's markup around it untouched. An occurrence mounts:
// - when an event lands in it: in the capture phase, outermost enclosing
//   occurrence first (its regions become frames, deferred in turn), so the
//   delegated handler is bound by the time the event bubbles;
// - before a write lands, while any is still unmounted: every signal or
//   store write runs the hook first, which mounts everything left, since an
//   unmounted component may read what is written (context, a shared
//   signal) and must exist to observe it;
// - otherwise in idle slices after first paint, until none is left.
// The page's hydration stays in progress until the last one mounts.
const DEFER_EVENTS = ["click", "input", "change", "keydown", "pointerdown", "submit", "focusin"];
const DEFER_BUDGET = 8;
let mounting = false;

const idleTick = () =>
  new Promise<void>(r =>
    typeof requestIdleCallback === "function"
      ? requestIdleCallback(() => r(), { timeout: 100 })
      : setTimeout(r, 0)
  );

function wakeAt(e: Event) {
  const target = e.target as Node | null;
  if (!target || mounting) return;
  mounting = true;
  try {
    for (let f; (f = liveFrameAt(target)) && f.mountEnclosing(target); );
  } finally {
    mounting = false;
  }
  deferDone();
}

function mountAllDeferred() {
  // A write inside a hydration pass is the framework re-running what it
  // hydrates (a boundary's resume trigger): the state is still the server's.
  if (mounting || (sharedConfig as any).hydrating) return;
  mounting = true;
  try {
    for (let frames; (frames = deferredFrames()).length; )
      for (const f of frames) f.mountDeferred();
  } finally {
    mounting = false;
  }
  deferDone();
}

// Dependency edges. The server ships, per document frame, which occurrences
// read which plain signals and plain stores they did not create
// (`sc:deps:<site>:<n>` batches, `sid -> "card#0-399 cart#0"`; `*`: wide
// names, whose readers it could not track; `!`: occurrences with reads it
// could not see). A store goes by its root's name: any read of it is a read
// of that name, any setter call on it a write. A write to a name mounts only
// the unmounted occurrences that read it — each with the occurrences
// enclosing it first, as an event would — before the write applies; a name
// no record lists mounts nothing (no unmounted occurrence read it).
// Everything the records cannot vouch for mounts everything left: a write
// with no name (a projection or optimistic store, a store named twice, a
// derived or optimistic signal, a signal or store of an owner without an
// id), a wide name, a write while the document still streams (records may
// not have arrived), or a deferred frame under a root that shipped no
// records.
const edgeRoots = new Map<string, Element>();
type EdgeIndex = {
  readers: Map<string, [site: string, occurrence: string][]>;
  wide: Set<string>;
  untracked: [site: string, occurrence: string][];
  sites: Set<string>;
  starts: Map<string, Map<string, Comment>>;
};
let edgeIndex: EdgeIndex | undefined;
const DEPS = "sc:deps:";
function buildEdgeIndex(): EdgeIndex | undefined {
  const r = (globalThis as any)._$HY?.r;
  if (!r) return undefined;
  const idx: EdgeIndex = {
    readers: new Map(),
    wide: new Set(),
    untracked: [],
    sites: new Set(),
    starts: new Map()
  };
  for (const site of edgeRoots.keys())
    for (let n = 0, batch; (batch = r[DEPS + site + ":" + n]); n++) {
      if (typeof batch !== "object") return undefined;
      idx.sites.add(site);
      for (const sid in batch) {
        const occs = unpackOccurrences(batch[sid]);
        if (sid === "*") occs.forEach(w => idx.wide.add(w));
        else if (sid === "!") occs.forEach(o => idx.untracked.push([site, o]));
        else {
          let list = idx.readers.get(sid);
          if (!list) idx.readers.set(sid, (list = []));
          for (const o of occs) list.push([site, o]);
        }
      }
    }
  return idx;
}
/** `card#0-2 cart#0` -> `card#0 card#1 card#2 cart#0` (the sink's `packOccurrences`). */
function unpackOccurrences(packed: string): string[] {
  const out: string[] = [];
  for (const part of packed.split(" ")) {
    const m = /^(.*)#(\d+)-(\d+)$/.exec(part);
    if (!m) part && out.push(part);
    else for (let i = +m[2]; i <= +m[3]; i++) out.push(m[1] + "#" + i);
  }
  return out;
}
/** An occurrence's start marker under its root (a nested one, found in the document). */
function startOf(idx: EdgeIndex, site: string, occ: string): Comment | undefined {
  let m = idx.starts.get(site);
  if (!m) {
    idx.starts.set(site, (m = new Map()));
    const root = edgeRoots.get(site);
    if (root) {
      const w = document.createTreeWalker(root, 128 /* SHOW_COMMENT */);
      for (let c = w.nextNode() as Comment | null; c; c = w.nextNode() as Comment | null) {
        const d = c.data;
        if (d.startsWith("slot:") && d.endsWith(":start")) m.set(d.slice(5, -6), c);
      }
    }
  }
  return m.get(occ);
}
/** Every deferred frame sits under a root whose records arrived. */
function edgesCover(idx: EdgeIndex): boolean {
  outer: for (const f of deferredFrames()) {
    for (const [site, root] of edgeRoots)
      if (idx.sites.has(site) && root.contains(f.el)) continue outer;
    return false;
  }
  return true;
}
function mountForWrite(node?: object) {
  if (mounting || (sharedConfig as any).hydrating) return;
  // A plain signal by its own name; a store setter by its store's.
  const sid = signalName(node) ?? storeName(node);
  if (sid === undefined || document.readyState === "loading") return mountAllDeferred();
  const idx = (edgeIndex ||= buildEdgeIndex());
  if (!idx || idx.wide.has(sid) || !edgesCover(idx)) return mountAllDeferred();
  const readers = idx.readers.get(sid);
  if (!readers && !idx.untracked.length) return;
  mounting = true;
  try {
    for (const list of [readers || [], idx.untracked])
      for (const [site, occ] of list) {
        // The occurrence's own deferred frame mounts it from its walk; one
        // inside an occurrence not mounted yet (a region's fill) is found in
        // the document and mounted with its enclosing ones first.
        const root = edgeRoots.get(site);
        if (root && deferredFrames().some(f => root.contains(f.el) && f.mountOccurrence(occ)))
          continue;
        const start = startOf(idx, site, occ);
        const target = start && (start.nextSibling || start);
        if (target) for (let f; (f = liveFrameAt(target)) && f.mountEnclosing(target); );
      }
  } finally {
    mounting = false;
  }
  deferDone();
}

/**
 * Dev: identity drift. A deferred occurrence mounting reads a named signal
 * it did not create that its record does not list: the client named that
 * signal differently from the server (a plain signal created on one side
 * only, under the same owner, ahead of it), so a write to it would mount
 * the wrong occurrences. Warned once per signal.
 */
let driftReads: Map<string, Set<string>> | undefined;
const driftWarned = new Set<string>();
function watchDeferredMount(site: string, occ: string, mount: () => void) {
  const reads = new Set<string>();
  setReadWatch(node => {
    const sid = signalName(node);
    if (sid !== undefined) reads.add(sid);
  });
  try {
    mount();
  } finally {
    setReadWatch(null);
  }
  const idx = (edgeIndex ||= buildEdgeIndex());
  if (!idx || !idx.sites.has(site) || idx.untracked.some(([s, o]) => s === site && o === occ))
    return;
  if (!driftReads) {
    driftReads = new Map();
    for (const [sid, list] of idx.readers)
      for (const [s, o] of list) {
        const key = s + " " + o;
        let set = driftReads.get(key);
        if (!set) driftReads.set(key, (set = new Set()));
        set.add(sid);
      }
  }
  const own = `sc-${site}-${occ}-`;
  const listed = driftReads.get(site + " " + occ);
  for (const sid of reads) {
    if (sid.startsWith(own) || listed?.has(sid) || driftWarned.has(sid)) continue;
    driftWarned.add(sid);
    console.warn(
      `[deferred hydration] The slot occurrence "${occ}" read the signal "${sid}" while mounting, ` +
        `but the server did not record that read. The client and the server name this signal ` +
        `differently: a plain signal is created on only one side, under the same component or ` +
        `owner, before it (code that branches on isServer, or a client-only helper). A write to ` +
        `it would mount the wrong occurrences. Create such signals after the shared ones, or ` +
        `under their own owner.`
    );
  }
}

let idlePass: Promise<void> | undefined;
function mountIdle() {
  return (idlePass ||= (async () => {
    // After the document has finished streaming (every segment it reveals is
    // in place, so one pass sees all of it; the first paint is behind us) and
    // after the tiers it announced — a mount needing one would only wait for
    // it, leaving its occurrence to the install's full sync. (The record is
    // read again: it may have streamed in after the install.)
    if (document.readyState !== "complete")
      await new Promise(r => addEventListener("load", r, { once: true }));
    (globalThis as any)._$HY?.r?.["sc:tiers"]?.forEach(prepareTier);
    await Promise.all(Object.values(tierLoads)).catch(() => {});
    for (let frames; (frames = deferredFrames()).length; ) {
      await idleTick();
      const deadline = performance.now() + DEFER_BUDGET;
      mounting = true;
      try {
        for (const f of frames)
          if (!f.mountDeferred(deadline) || performance.now() > deadline) break;
      } finally {
        mounting = false;
      }
    }
    idlePass = undefined;
    deferDone();
  })());
}

/** Nothing left to mount: drop the triggers and let hydration complete. */
function deferDone() {
  if (deferredFrames().length) return;
  if (deferring) {
    deferring = false;
    edgeIndex = driftReads = undefined;
    setWriteHook(null);
    DEFER_EVENTS.forEach(t => document.removeEventListener(t, wakeAt, true));
  }
  releaseDeferHolds();
}

let deferHydration = true;
/**
 * Turn deferred hydration off (or back on) for the frames this client
 * adopts from now on: off, an adopted occurrence mounts in the adoption
 * pass. A test seam for the specs that pin adoption-time ordering.
 * @internal
 */
export function setDeferredHydration(on: boolean): void {
  deferHydration = on;
  setDeferDriver(on && typeof document !== "undefined" ? deferFrame : null);
  setSignalIdentities(on && typeof document !== "undefined");
  if (IS_DEV) setDeferMountWatch(on ? watchDeferredMount : null);
}

let deferring = false;
function deferFrame(frame: any) {
  if (!deferring) {
    deferring = true;
    setWriteHook(mountForWrite);
    DEFER_EVENTS.forEach(t => document.addEventListener(t, wakeAt, true));
  }
  // An event that landed before the frame existed waits in hydration's
  // queue for its element to hydrate: mount its occurrence now, as the
  // adoption-time sync would have, so the replay finds the handler.
  const queued: [Element, Event][] | undefined = (sharedConfig as any).events;
  if (queued && queued.length)
    for (const [el, e] of queued)
      if (frame.el.contains(el)) wakeAt({ target: e.target ?? el } as any);
  // A frame deferring during the pass (a region of an occurrence it just
  // mounted) is the pass's to reach; otherwise start one.
  mountIdle();
}

/**
 * Options for `installServerComponents`.
 * @experimental
 */
export interface InstallOptions {
  /**
   * Frames-client tiers by name → loader. A tier's module's exports are its
   * appliers (the runtime dispatches to them once resident) and its
   * optional `install()` is called once the import resolves; every live
   * frame is then flushed so what the tier makes applicable applies (a held
   * occurrence mounts, a style-gated segment requests its sheets). A name
   * with no loader is resident (eager); `trace` (`@solidjs/web/frames/trace`),
   * `regions` (`@solidjs/web/frames/regions`) and `assets`
   * (`@solidjs/web/frames/assets`) have built-in loaders that an entry here
   * replaces. See `installServerComponents`.
   */
  tiers?: Record<string, () => Promise<TierModule>>;
}

/**
 * Installs the server-component transport policy on the server-function
 * client — the identity split (DR-1): CONTENT is keyed by the call's
 * intrinsic (function, arguments) address — per-args, exactly like the
 * query cache, so a cached resolution always names the content it was
 * cached for — while the MOUNT belongs to the call site. Every call of a
 * function resolves a binding wrapping the same per-function component
 * (the document placeholder), so `dynamic` keeps its instance across both
 * refetches AND argument changes; the instance follows delivered addresses
 * by re-binding its frame's pull, and a preload for unshown args only ever
 * warms that address's resident store.
 *
 * Call once in the client entry (an explicit call — the package is
 * `sideEffects: false`, so a bare import would be tree-shaken away);
 * call again to rebind to a custom host.
 *
 * `options.tiers` maps a frames-client tier's name to its loader (`() =>
 * import(...)`, the module whose exports are the tier's appliers, with an
 * optional `install()`): the client resolves tier chunks itself, so the
 * server announces NAMES only (`_$HY.r["sc:tiers"]`, `X-Frame-Tiers`) and
 * the loads start here from the document's record — the `modulepreload`
 * the document may also carry made the fetch warm. The built-in table
 * carries `trace` (the container tier's client half,
 * `@solidjs/web/frames/trace`), `regions` (nested server-content regions,
 * `@solidjs/web/frames/regions`) and `assets` (the head mirror and the
 * stylesheet gate, `@solidjs/web/frames/assets`); a loader given here for
 * a name replaces the built-in one (tests gate a tier's load this way).
 * @experimental
 */
export function installServerComponents(host: any = getFrameHost(), options?: InstallOptions) {
  const g = globalThis as any;
  // The tier seam (frames savings pass §2): the loaders, then the tiers
  // the document announced with its first server component's records —
  // their imports start now, ahead of the adopt-time syncs that need them.
  Object.assign(tierLoaders, options?.tiers);
  g._$HY?.r?.["sc:tiers"]?.forEach(prepareTier);
  // Upgrade the document shell's placeholder bootstrap (if present): the
  // hydration data scripts resolved server-component references to stable
  // per-id placeholders; installing `impl` makes them mount-adopting.
  if (!g._$SC) {
    // Mirror of the document bootstrap (frame-sink's
    // SERVER_COMPONENT_BOOTSTRAP_EXPR), for a page whose data scripts carried
    // no reference: an addressed read resolves to the call's binding, an
    // unaddressed one to the per-function placeholder.
    g._$SC = {
      c: {},
      a: {},
      b: {},
      r(i: string, a?: string) {
        const c = g._$SC.c[i] || (g._$SC.c[i] = (p: any, b?: () => string) => g._$SC.impl(i, p, b));
        if (!a) return c;
        g._$SC.a[a] = i;
        g._$SC.reg && g._$SC.reg(a, i);
        return (
          g._$SC.b[a] ||
          (g._$SC.b[a] = Object.assign((p: any) => c(p, () => a), {
            [COMPONENT_BINDING]: { component: c, address: a }
          }))
        );
      }
    };
  }
  g._$SC.impl = (id: string, props: any, binding?: () => string) =>
    documentBoundary(host, id, props, binding);
  // The server-component half of hydration (solid's and the DOM runtime's —
  // see installRevealHook), ahead of the page's `hydrate()` and its root
  // sweep, which this entry call precedes; and the reveal subscription, as
  // early as the page's `_$HY` allows (when this call precedes the page's
  // bootstrap, the first documentBoundary re-attempts).
  installRevealHook();
  if (typeof document !== "undefined" && deferHydration) {
    setDeferDriver(deferFrame);
    // Deferred hydration names plain signals, so a write reports which one
    // (dependency edges); before hydration creates any.
    setSignalIdentities(true);
    if (IS_DEV) setDeferMountWatch(watchDeferredMount);
  }
  const handler = createServerComponentHandler({
    host,
    // ONE mount component per function, and it IS the document placeholder:
    // hydration-data references, t=0 local answers, and post-load streams
    // all resolve bindings wrapping this same identity, so `dynamic`'s
    // equals-gate holds across every path. Its mounts adopt the SSR'd
    // boundary while one is unclaimed and mount fresh after — always bound
    // to the delivered call address.
    component: (fnId: string) => g._$SC.r(fnId),
    // The page IS the t=0 record: a call whose function has an unclaimed
    // SSR'd boundary in the document is answered locally — the source
    // re-runs during hydration per dynamic's contract, but no request
    // leaves the browser. The boundary is consumed on adoption, so
    // navigations fetch normally. A boundary the page may STILL deliver
    // (its content settled after the shell flush and is streaming in) is a
    // local answer that has not landed: a promise, settling at the reveal
    // — `true` (the mount adopts the element) or `false` (nothing is left
    // to deliver it; the caller fetches). Fetching instead would render on
    // the wire what the document is already streaming.
    intercept: ({ id }: { id: string }) => {
      if (findBoundaryElement(id)) return true;
      // A function that already adopted a site has nothing local left: a
      // further call fetches. One that has not appeared yet, while the page
      // can still deliver it, is a local answer that has not landed.
      if (claimedBoundaries.has(id) || !boundaryMayArrive()) return undefined;
      installRevealHook();
      return awaitBoundary(id);
    }
    // Single-flight delivery (the transport's `consumer`/`codec` defaults)
    // reads the server-function client's SHARED built instance: this
    // bundle resolves the transport's wire-layer imports to that external
    // entry (externalizeSharedTransport in rollup.config.js), so no getter
    // overrides are needed.
  } as ServerComponentHandlerOptions<any>);
  // Which calls the document is showing: hydration references carry their
  // call's address (`_$SC.r(id, address)`), and those records — never seen
  // by the transport, since hydration data seeds caches directly — are what
  // key a post-load refetch of the same call to the adopted content. Drain
  // what the bootstrap collected before this ran, then register live for
  // references still streaming in.
  const showing = (address: string, id: string) => handler.showing(address, id);
  const records = g._$SC.a || (g._$SC.a = {});
  for (const address in records) showing(address, records[address]);
  g._$SC.reg = showing;
  configureServerFunctionsClient({ responseHandler: handler });
}
