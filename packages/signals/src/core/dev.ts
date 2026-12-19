import {
  attrHooks,
  currentOrigin,
  withInteraction,
  withOrigin,
  type InteractionRef,
  type NavigationRef
} from "./attribution-hooks.js";
import type {
  ChangeOrigin,
  CreateEvent,
  EffectRunEvent,
  FallbackEvent,
  FlightEvent,
  FlushEvent,
  FlushLive,
  GraphEvent,
  HoldEvent,
  InteractionEvent,
  NavigationEvent,
  RerunEvent
} from "./attribution.js";
// Cycle note: core.ts imports this module; we read its live `context` binding
// only at call time (emitDiagnostic's default subject), never during module
// evaluation, so the cycle is inert — same shape as the attribution.ts edge.
import {
  callbackDepth,
  context,
  disposalDepth,
  resetDisposalDepth,
  runWithOwner,
  setSignal as writeSignal,
  untrack
} from "./core.js";
import {
  CONFIG_OVERRIDE,
  CONFIG_SLOT_NODE,
  REACTIVE_REASK,
  STATUS_PENDING,
  STATUS_UNINITIALIZED,
  EVENT_HANDLER_READ
} from "./constants.js";
import { NotReadyError } from "./error.js";
import type { Computed, Link, Owner, Root, Signal } from "./types.js";

export interface DevHooks {
  onOwner?: (owner: Owner) => void;
  onGraph?: (value: any, owner: Owner | null) => void;
  onUpdate?: () => void;
  onStoreNodeUpdate?: (state: any, property: PropertyKey, value: any, prev: any) => void;
  /** @internal Every node read (the frames client's identity-drift check; `setReadWatch`). */
  onRead?: (node: object) => void;
}

/**
 * `info` is the advisory tier: a structural fact worth surfacing that is not
 * presumptively a bug (e.g. a 2-deep sequential fetch chain, which may be an
 * intrinsic data dependency). Budget/assertion consumers should treat only
 * `warn`/`error` as failures unless they opt in to `info`.
 */
export type DiagnosticSeverity = "info" | "warn" | "error";

export type DiagnosticCode =
  | "STRICT_READ_UNTRACKED"
  | "PENDING_ASYNC_UNTRACKED_READ"
  | "PENDING_ASYNC_FORBIDDEN_SCOPE"
  | "REACTIVE_WRITE_IN_OWNED_SCOPE"
  | "ASYNC_STORE_SETTER"
  | "STORE_WRITE_OUTSIDE_SETTER"
  | "STORE_WRITE_THROUGH_LOADING"
  | "ACTION_CALLED_IN_OWNED_SCOPE"
  | "RUN_WITH_DISPOSED_OWNER"
  | "RUN_WITH_ANCESTOR_OWNER"
  | "NO_OWNER_CLEANUP"
  | "CLEANUP_IN_FORBIDDEN_SCOPE"
  | "SETTLED_CLEANUP_UNOWNED"
  | "ON_FLUSH_IN_OWNED_SCOPE"
  | "SETTLE_WALK_UNINITIALIZED_SOURCE"
  | "FLUSH_IN_EFFECT_CALLBACK"
  | "PRIMITIVE_IN_FORBIDDEN_SCOPE"
  | "PRIMITIVE_IN_EFFECT_CALLBACK"
  | "NO_OWNER_EFFECT"
  | "NO_OWNER_BOUNDARY"
  | "ASYNC_OUTSIDE_LOADING_BOUNDARY"
  | "LOADING_ON_OUTSIDE_HOLD"
  | "LOADING_ON_ACCESSOR"
  | "INVALID_REFRESH_TARGET"
  | "INVALID_AFFECTS_TARGET"
  | "MISSING_EFFECT_FN"
  | "SYNC_NODE_RECEIVED_ASYNC"
  | "UNTRACKED_READ_AFTER_AWAIT"
  | "CAUGHT_REACTIVE_READ"
  | "REACTIVITY_HALTED"
  | "INVARIANT_VIOLATION"
  | "HUGE_FAN_OUT"
  | "HUGE_FAN_IN"
  | "GRAPH_GROWTH"
  | "HOT_SCOPE_RERUNS"
  | "HOT_SCOPE_TIME"
  | "WIDE_SCOPE_DEPS"
  | "UNSTABLE_MEMO_OUTPUT"
  | "WASTED_RECOMPUTE"
  | "ASYNC_WATERFALL"
  | "HOT_SCOPE_FANOUT"
  | "SILENT_HOLD"
  | "LONG_HOLD"
  | "UNTRACKED_ASYNC_HANDLER"
  | "ABANDONED_FLIGHTS"
  | "FALLBACK_FLASH"
  | "STACKED_HOLDS"
  | "OPTIMISTIC_REVERTED"
  | "OPTIMISTIC_WRITE_BEFORE_LOAD"
  | "OPTIMISTIC_WRITE_WHILE_LOADING"
  | "EFFECT_WRITES_OWN_SOURCE"
  | "EFFECT_RELAY_TEAR"
  | "IMMUTABLE_UPDATE_IN_STORE"
  | "UNSTABLE_LIST_IDENTITY"
  // Server / SSR — emitted by the server runtimes (`solid-js`'s server
  // facade, `@solidjs/web`'s server entries) through `OBSERVE.diagnostics.emit`.
  | "SSR_RENDER_ERROR_CONTAINED"
  | "SSR_SUBTREE_ABANDONED"
  | "SSR_STREAM_ABANDONED"
  | "SSR_CLIENT_CONTENT_MASKED"
  | "LATE_HEADER_WRITE"
  | "SERVER_ERROR_SANITIZED"
  | "SSR_BOUNDARY_WATERFALL"
  | "SSR_UNDECLARED_LIVE_SOURCE"
  | "SSR_LIVE_HOLE_LATCHED"
  | "SERVER_WRITE"
  | "REVEAL_IN_RENDER_TO_STRING"
  | "LAZY_ASSET_UNMAPPED"
  | "PRELOAD_DESCRIPTOR_INVALID"
  | "HEAD_TAG_INVALID"
  | "UNRECOGNIZED_INSERT_VALUE"
  | "UNSCOPED_HOLE_ALLOCATED_IDS"
  | "LOWERCASE_EVENT_ATTRIBUTE"
  | "UNCOMMITTED_INPUT_OVERWRITTEN"
  | "INVALID_HTML_NESTING"
  | "FRAME_MARKER_CORRUPTED"
  | "DYNAMIC_ASYNC_COMPONENT"
  | "ASYNC_MEMO_ELEMENT";

export type DiagnosticKind =
  | "strict-read"
  | "async"
  | "write"
  | "lifecycle"
  | "owner"
  | "error"
  | "perf"
  | "graph"
  /** Perceived responsiveness: the runtime behaved correctly but the user saw no feedback. */
  | "responsiveness"
  /** Server rendering: boundaries, fragments, the stream, the server-function wire. */
  | "ssr"
  /** The response head: `<head>` tags, preload descriptors, HTTP headers. */
  | "head"
  /** The renderer's insert and attribute positions: a value it has no rendering for, or one it renders other than intended. */
  | "render";

/** First warning when a change reaches (or a pass tracks) this many edges. */
export const GRAPH_SIZE_WARN_AT = 2000;
/** Re-warn once the count has grown by this much since the last warning. */
export const GRAPH_SIZE_WARN_EVERY = 500;

export interface DiagnosticEvent {
  sequence: number;
  code: DiagnosticCode;
  kind: DiagnosticKind;
  severity: DiagnosticSeverity;
  message: string;
  ownerId?: string;
  ownerName?: string;
  nodeName?: string;
  /**
   * Root-first chain of named owners enclosing the subject of the event —
   * component roots as `<Name>`, computations by their `name` option (or
   * the `effect`/`computed` default) — e.g. `["<App>", "<TodoRow>", "effect"]`.
   * Unnamed owners (plain roots) are skipped. Absent when the subject has no
   * named owner at all (a top-level scope, or an unowned primitive — which
   * is usually the finding itself).
   */
  ownerPath?: string[];
  /**
   * Source location of the innermost located node enclosing the subject
   * (`file:line:col`, root-relative — the compiler's `sourceNames`
   * `locations` kind): the subject's own `loc`, else the nearest owner's up
   * the chain (a component root carries its JSX site). Absent when nothing
   * on the chain was compiled with locations. A host event that sets it
   * keeps it.
   */
  loc?: string;
  data?: Record<string, unknown>;
}

/**
 * A findings listener. `subject` is the live node the event is about, when
 * the emitter located one — passed BESIDE the serializable event, the way
 * the records channel passes `live` — for an in-process consumer that goes
 * from a finding to the scope (devtools, a console task lookup);
 * `undefined` for an event with no location, or a host event whose owners
 * are not signals' owners.
 */
export type DiagnosticListener = (
  event: DiagnosticEvent,
  subject: DiagnosticSubject | undefined
) => void;

export interface DiagnosticCapture {
  readonly events: readonly DiagnosticEvent[];
  clear(): void;
  stop(): DiagnosticEvent[];
}

export interface Diagnostics {
  subscribe(listener: DiagnosticListener): () => void;
  capture(): DiagnosticCapture;
  /**
   * Records an event on the channel from outside the reactive core — a host
   * runtime reporting its own findings (hydration mismatches, server render
   * faults) so consumers see one stream. `subject` locates it like the
   * internal sites do; a host whose owners are not signals' owners passes
   * `ownerPath` on the event instead and it is used as-is.
   */
  emit(
    event: Omit<DiagnosticEvent, "sequence">,
    subject?: DiagnosticSubject | null
  ): DiagnosticEvent;
}

/**
 * The core's side of attribution: the slot the engine installs into, and
 * the interaction frame the rendering runtime opens around event dispatch.
 * The engine itself — "why did this run", costs, holds, feedback — is
 * `@solidjs/signals/attribution`, a separate entry so an observe build pays
 * for it only when something imports it; enabling it is what installs.
 */
export interface AttributionSlot {
  /**
   * The installed engine, or `null` when none is enabled — the one fact a
   * runtime reads off the slot (`solid-js` opens a `console.createTask` per
   * component only while an engine is there to attribute to it). The
   * object is the engine's hook table, opaque here: the hook contract is
   * between the core and its engine, not public surface.
   */
  readonly installed: object | null;
  /**
   * Run `fn` as a user interaction's handler: root writes inside stamp it as
   * their origin, and actions/effects/flights it causes carry it. The web
   * runtime wraps every event dispatch in this; custom renderers and test
   * harnesses call it themselves. `fn()` when no engine is installed.
   */
  withInteraction<T>(ref: InteractionRef, fn: () => T): T;
  /**
   * Run `fn` as a declared unit of work — a router's navigation, described
   * by the parametrized route it matched: root writes inside are attributed
   * to it (under the enclosing interaction, if any), so the hold behind the
   * route's data, the re-runs and the verdicts carry the route's name. Any
   * router calls this around its location write; nothing else is
   * router-specific. `fn()` when no engine is installed.
   */
  withOrigin<T>(ref: NavigationRef, fn: () => T): T;
  /**
   * The provenance a root write performed now would be stamped with — the
   * interaction whose handler is running, the navigation or effect or action
   * frame open, or inside a recompute the origin of the change that caused
   * it — as the installed engine sees it; `undefined` with no engine, or when
   * nothing is in effect (external). For a runtime recording a fact of its
   * own beside the engine's records: `@solidjs/web` stamps its `"call"`
   * record with this, so a server-function call joins the interaction or
   * navigation it ran for by the identity of the object, not by time.
   */
  currentOrigin(): ChangeOrigin | undefined;
  /**
   * Stamps a flight (a promise or async iterable a computation will await)
   * with when its work really started, before anything reads it. A route
   * preloader, query cache or `lazy()` calls this on what it hands out (on
   * the wrapper it mints, with the original kickoff time), so a reader that
   * meets it later is judged against the real start: work already running
   * when the previous wait landed is parallel, not a waterfall link. The
   * client engine's `ASYNC_WATERFALL` and the server's
   * `SSR_BOUNDARY_WATERFALL` both read these stamps. Earliest wins. Works
   * with no engine installed. `startedAt` is on the `performance.now()`
   * clock and defaults to now.
   */
  markFlight(flight: object, startedAt?: number): void;
  /** The earliest start `markFlight` declared for `flight`, if any. */
  flightOrigin(flight: object): number | undefined;
}

/**
 * The records delivered on `OBSERVE.records`, by type — each entry
 * `{ event, live }`: the serializable record and the live handle (the node
 * that ran, a thrown error, a request) an in-process consumer may want
 * beside it. This package declares the attribution engine's records here —
 * the engine ships in this package, behind its own entry, and emits on the
 * same channel as every runtime — and the runtimes that emit declare theirs
 * by augmentation, so the union of record types is whatever loaded.
 * `solid-js` augments THIS interface (its `"boundary"` and `"recovery"`
 * records); the runtimes above it — `@solidjs/web`'s `"invocation"`,
 * `"frame"` and `"call"`, a router's — augment `HostRecordTypes`, reached
 * through the `solid-js` re-export, which this interface extends so the
 * channel sees one catalogue.
 *
 * Two interfaces, one augmenter each, by design: TypeScript merges an
 * augmentation into a re-exported interface by following the alias, and
 * two augmentations reaching the same interface through DIFFERENT aliases
 * (`"@solidjs/signals"` from solid-js, `"solid-js"` from web) merge
 * order-dependently — one set is lost. So each layer augments an interface
 * of its own, through one module name.
 *
 * The engine's records (`@solidjs/signals/attribution`; none is emitted
 * until `attribution.enable()`): `live` is the computation the record is
 * about where there is one — the node that ran for `rerun`, `create` and
 * `effect`, the async node for `flight`, the boundary's subtree for
 * `fallback` (when the boundary reported one), the first held root signal
 * for `hold` (the subject the SILENT_HOLD finding names), the changed
 * nodes for `flush` (`FlushLive`, with their values under `bodies`) — and
 * `undefined` for the records with no single subject (`interaction`,
 * `navigation`, `graph`). The records are the same objects the engine's
 * ring buffers hold (`attribution.history(type)`), delivered synchronously
 * the moment each is complete — a re-run at recompute end, a hold, a
 * navigation, an interaction when it settles, bottom-up — so a listener
 * runs inside the engine and must not write signals. The timeline records
 * (`create`, `effect`, `flush`, `flight`, `fallback`) and `graph` enter no
 * ring buffer and are built only while `observed(type)`: subscribing is
 * what turns them on. `rerun` is built while something wants it — a
 * listener, an imported fold (`costs`/`feedback`) or the console log; the
 * engine's own checks read the facts, not the record.
 */
export interface RecordTypes extends HostRecordTypes {
  rerun: { event: RerunEvent; live: Computed<any> };
  create: { event: CreateEvent; live: Computed<any> };
  effect: { event: EffectRunEvent; live: Computed<any> };
  flush: { event: FlushEvent; live: FlushLive };
  flight: { event: FlightEvent; live: Computed<any> };
  fallback: { event: FallbackEvent; live: Computed<any> | undefined };
  interaction: { event: InteractionEvent; live: undefined };
  hold: { event: HoldEvent; live: Signal<any> };
  navigation: { event: NavigationEvent; live: undefined };
  graph: { event: GraphEvent; live: undefined };
}

/** The record types host runtimes declare — see `RecordTypes`. */
export interface HostRecordTypes {}

export type RecordType = keyof RecordTypes & string;
export type RecordEvent<K extends RecordType> = RecordTypes[K] extends { event: infer E }
  ? E
  : never;
export type RecordLive<K extends RecordType> = RecordTypes[K] extends { live: infer L } ? L : never;
export type RecordListener<K extends RecordType> = (
  event: RecordEvent<K>,
  live: RecordLive<K>
) => void;

/**
 * What a `Records.subscribe` asks of the emitter beyond the record itself.
 */
export interface RecordSubscribeOptions {
  /**
   * Ask for the record's BODIES: the live handles that cost the emitter
   * something per record to take, and are taken only while a listener of
   * the type has asked — so a consumer that reads ids, statuses and
   * timings (an APM adapter, the performance tracks) never pays for what a
   * body viewer (devtools' network panel) reads. Accepted for any type, the
   * channel being generic; meaningful today for `"call"`, whose
   * `live.request` (a reconstruction of the dispatched request) and
   * `live.response` (an unread clone, a transient double-buffer of the
   * payload) are taken only under it — without it, the transport's own
   * objects. An emitter asks with `observed(type, "bodies")`.
   */
  bodies?: boolean;
}

/**
 * The records channel — `OBSERVE.records`, on either platform: one place a
 * consumer (an APM adapter's `init()`, devtools, the diagnostics harness)
 * subscribes to the completed, serializable summaries of the things the
 * runtimes did — a `<Loading>` boundary that waited on the server, a
 * server-function execution or call, a frame stream produced or applied,
 * and the attribution engine's: a re-run, a hold, an interaction — each
 * delivered synchronously the moment it is complete, with its live handle
 * passed BESIDE it. Any number of listeners; none can alter what it
 * observes; one that throws is reported and the rest run. The engine's
 * records are declared here and emitted only while the engine
 * (`@solidjs/signals/attribution`, a separate entry the observe build pays
 * for only when imported) is enabled; `observed(type)` is the one gate an
 * emitter of either kind checks before building a record.
 *
 * The object is created once per PROCESS under a registered symbol, so a
 * subscription made before the emitting runtime has loaded, or from a
 * second bundled copy of the core, reaches the same listener set. Absent in
 * prod with the rest of `OBSERVE`.
 */
export interface Records {
  /**
   * Deliver `type` records as they complete; returns the unsubscribe. The
   * subscription is the channel's, not any emitter's: it outlives the
   * attribution engine's `enable()`/`disable()` cycles and is dropped only
   * by its own unsubscribe. `options` asks the emitter for more than the
   * record — see `RecordSubscribeOptions`. One entry per listener function:
   * its options are read at its first subscription to the type, a repeat
   * subscription of the same function changes nothing, and either disposer
   * removes it. What an emitter takes is decided once per record from the
   * union of the type's subscribers, so a listener without `bodies` that
   * shares a call with one that asked receives the same `live` — the clone.
   */
  subscribe<K extends RecordType>(
    type: K,
    listener: RecordListener<K>,
    options?: RecordSubscribeOptions
  ): () => void;
  /**
   * Whether anything is subscribed to `type` — an emitter's pre-check, so
   * a record nobody will hear costs nothing to not build (no clock read).
   */
  observed(type: RecordType): boolean;
  /**
   * Whether a listener of `type` asked for its bodies
   * (`subscribe(type, listener, { bodies: true })`) — the emitter's
   * pre-check for the live handles that cost something per record to take.
   * `false` while every listener of the type is a plain one, and once the
   * last body-wanting one unsubscribed.
   */
  observed(type: RecordType, facet: "bodies"): boolean;
  /**
   * Delivers a completed record to `type`'s listeners, synchronously: how a
   * runtime publishes. Snapshot semantics without a snapshot — the listener
   * list is replaced, never mutated, on subscribe/unsubscribe — so a
   * listener unsubscribing mid-delivery neither skips nor double-calls
   * anyone this round, and delivery allocates nothing.
   */
  emit<K extends RecordType>(type: K, event: RecordEvent<K>, live: RecordLive<K>): void;
}

/**
 * The server runtime's observe surface — where a server-side consumer
 * installs what only the server has: the trace-context provider slot.
 * Declared EMPTY here and typed by the runtime that owns the surface:
 * `solid-js`'s server entry augments this interface with `trace:
 * ServerTrace`, an interface of its own that `@solidjs/web`'s server
 * entries fill in (`provide`) — so the core never learns that shape and
 * the consumer still finds it on the one `OBSERVE`. One augmenter per
 * interface: see `RecordTypes` for why.
 *
 * The OBJECT behind it is not the core's either: the core has one artifact
 * per tier for both platforms, and the client would carry it for nothing.
 * `solid-js`'s server entry replaces this empty literal with the
 * process-wide slot the moment it evaluates (see `serverSlots` in
 * solid-js/src/server/observe.ts), so a consumer that imports only
 * `solid-js` can provide before the web runtime that reads it has loaded,
 * and from a second copy when a host bundles one. On the client this stays
 * `{}`.
 */
export interface ServerObserve {}

/**
 * The observe tier: the structured channel and the attribution wiring —
 * everything a production observability consumer needs, and nothing that
 * assumes a developer at a console. Present in dev and observe builds
 * (`__OBSERVE__`); `undefined` in prod.
 */
export interface Observe {
  diagnostics: Diagnostics;
  /** Completed records from the runtimes, by type — see `Records`. */
  records: Records;
  /** The attribution hook slot and interaction frame — see `AttributionSlot`. */
  attribution: AttributionSlot;
  /** The server runtime's surface — see `ServerObserve`. */
  server: ServerObserve;
  /**
   * Marks `owner`'s subtree as the observer's own. A consumer that renders
   * inside the app it watches — an APM adapter's panel, devtools — would
   * otherwise see its own effects, stores and holds reported as findings about
   * the app. Under an excluded owner: diagnostics whose subject sits in the
   * subtree are neither delivered nor reported (the entry is still built, so
   * a site that throws its message still throws), and the attribution engine
   * records no runs for its computations. Mark the root as it is created
   * (`createRoot(() => { OBSERVE.exclude(getOwner()!); … })`); the signals
   * and stores created under it are excluded subjects wherever their writes
   * come from (a click handler, an adapter callback), so writes need no
   * `runWithOwner` — and must not use one: a write under an owner is a write
   * in an owned scope (REACTIVE_WRITE_IN_OWNED_SCOPE). One mark per owner:
   * a later `exclude` or `include` on the same owner replaces it, and
   * `include` re-admits a subtree beneath it.
   */
  exclude(owner: Owner): void;
  /**
   * Marks `owner`'s subtree as the app's again, beneath an excluded owner.
   * The verdict for a subject is the NEAREST marked ancestor's (the subject
   * itself included): an `include` under an `exclude` re-admits that
   * subtree, an `exclude` under an `include` excludes it again, and the
   * markers nest to any depth. For an observer that WRAPS the app it
   * watches — a toolbar rendering `<DevToolbar><App/></DevToolbar>` — so
   * the toolbar's own root is excluded and the app's root, created under
   * it, is included back. Mark the root as it is created, as with
   * `exclude`: the attribution engine caches each node's verdict the first
   * time it asks and keeps it for the node's life, so a mark set after a
   * node was judged does not reach it. Alone — with no excluded ancestor —
   * an included owner is what it already was. One mark per owner: a later
   * `exclude` or `include` on the same owner replaces it.
   */
  include(owner: Owner): void;
  /**
   * Whether `subject` sits under an excluded owner (itself included) — the
   * nearest marked ancestor on its owner chain answers, with the one mark
   * (the latest `exclude`/`include`) that owner carries.
   */
  isExcluded(subject: DiagnosticSubject | null | undefined): boolean;
  /**
   * Root-first names of the owners enclosing `subject` (inclusive when the
   * subject is itself a named owner) — component roots as `<Name>`,
   * computations by their `name` option — the labels every finding and
   * record carries as `ownerPath` (`["<App>", "<TodoRow>", "label"]`), from
   * the one walk that stamps them, so a consumer locating a live node it
   * was handed (`live`, a diagnostic's `subject`) reads the same path.
   * Signals hop to their registering owner; unnamed owners are skipped;
   * `undefined` when nothing on the chain is named. Names exist only in the
   * observing tiers, which is why the walk lives here and not on the prod
   * surface.
   */
  ownerPath(subject: DiagnosticSubject | null | undefined): string[] | undefined;
}

/**
 * The dev tier: devtools hooks, graph traversal, and the console face of the
 * diagnostics channel. Present only in dev builds (`__DEV__`).
 */
export interface Dev {
  hooks: DevHooks;
  getChildren: typeof getChildren;
  getSignals: typeof getSignals;
  getParent: typeof getParent;
  getSources: typeof getSources;
  getObservers: typeof getObservers;
  /**
   * Write a signal or store-slot node from outside the app's setters —
   * for example from a devtools state editor that only holds the node from
   * `getSignals` / `getSources`. Runs as an unowned write (devtools UI
   * events are not owned scopes). Store property slots go through the
   * store setter path so `onStoreNodeUpdate` and backing state stay in sync.
   *
   * @see https://github.com/solidjs/solid/issues/4679
   */
  setSignal: typeof setDevSignal;
  /** Console face of an emitted event — see `reportDiagnostic`. */
  report(entry: DiagnosticEvent): void;
  /**
   * The URL of `code`'s page in the docs — what the finding means and how
   * to fix it, one page per code
   * (`https://docs.solidjs.com/reference/solid-js/diagnostics/<slug>`, slug =
   * the code lowercased with `-` for `_`). The one place the URL is built:
   * the console footer prints it and the performance tracks' Insights link
   * (`learnMoreUrl`) reads it, so both name the same page. Dev-tier: it is
   * guidance for a developer, and a URL string on a retained object is a
   * cost every observe build would pay.
   */
  guideUrl(code: DiagnosticCode): string;
}

type DevStoreSlotWriter = (node: Signal<any>, value: unknown) => void;
let writeDevStoreSlot: DevStoreSlotWriter | undefined;

/**
 * @internal The store package registers the slot-write path so this module
 * does not import the store (avoids a core ↔ store cycle).
 */
export function registerDevStoreSlotWriter(fn: DevStoreSlotWriter): void {
  writeDevStoreSlot = fn;
}

/**
 * Devtools write entry for a reactive node. Prefer the app's own setters in
 * application code; this exists for tools that only have the node.
 */
export function setDevSignal(node: Signal<any>, value: unknown): void {
  if (!__DEV__) return;
  runWithOwner(null, () => {
    if (node._config & CONFIG_SLOT_NODE && writeDevStoreSlot) {
      writeDevStoreSlot(node, value);
      return;
    }
    writeSignal(node, value as any);
  });
}

// A dev build without the wiring is a build whose checks emit into a channel
// nobody can subscribe to. Fail at module init rather than at the first
// silently dropped finding.
if (__DEV__ && !__OBSERVE__)
  throw new Error("@solidjs/signals: __DEV__ requires __OBSERVE__ (dev is a superset of observe)");

const hooks: DevHooks = {};
const diagnosticListeners = new Set<DiagnosticListener>();
const diagnosticCaptures = new Set<DiagnosticEvent[]>();
let diagnosticSequence = 0;
let consoleFooter: ((event: DiagnosticEvent) => string | undefined) | undefined;
const footeredCodes = new Set<DiagnosticCode>();

/**
 * Registers the console footer appended to the first console report of
 * each diagnostic code — a discovery pointer to deeper guidance. Reported
 * events carry it as trailing lines of the same console entry; events that
 * surface as a thrown error instead get it as a follow-up line. Returning
 * undefined for an event suppresses the footer. Passing undefined
 * unregisters and resets the once-per-code memory.
 *
 * @internal A seam for `solid-js`, which owns the repair skill the footer
 * names and installs it from both of its entries; not part of `DEV`. No-op
 * outside dev builds, where nothing reports to the console.
 */
export function setConsoleFooter(
  footer: ((event: DiagnosticEvent) => string | undefined) | undefined
): void {
  if (!__DEV__) return;
  consoleFooter = footer;
  footeredCodes.clear();
}

const diagnostics: Diagnostics = {
  subscribe(listener) {
    diagnosticListeners.add(listener);
    return () => diagnosticListeners.delete(listener);
  },
  emit(event, subject = null) {
    return emitDiagnostic(event, subject);
  },
  capture() {
    const events: DiagnosticEvent[] = [];
    diagnosticCaptures.add(events);
    return {
      get events() {
        return events;
      },
      clear() {
        events.length = 0;
      },
      stop() {
        diagnosticCaptures.delete(events);
        return [...events];
      }
    };
  }
};

// Flight identity → earliest declared start (see `AttributionSlot.markFlight`).
// Weak: a stamp must not keep a settled promise alive.
const flightOrigins = new WeakMap<object, number>();

const attributionSlot: AttributionSlot = {
  get installed() {
    return attrHooks;
  },
  withInteraction,
  withOrigin,
  currentOrigin,
  markFlight(flight, startedAt = performance.now()) {
    // Earliest wins (`undefined <= n` is false: the first mark always lands).
    if (!(flightOrigins.get(flight)! <= startedAt)) flightOrigins.set(flight, startedAt);
  },
  flightOrigin: flight => flightOrigins.get(flight)
};

// The records channel is process-wide (see `Records`): a host that bundles
// the core into its server build beside an instrumented `--import`ed copy
// holds two of this module, and a listener installed through one must hear
// the records the render emits through the other. The registered key makes
// every copy find the one listener set; the object is generic — a Map of
// type to listener list — and carries no knowledge of the records. It is
// created by whichever copy touches the key first, and its capabilities are
// that copy's: the packages version together, so no version stamp — with
// two copies at different versions the channel behaves as the older one
// (a pre-`bodies` copy reached first knows no bodies set, and takes bodies
// for every `"call"` listener).
//
// Delivery is the hot path: the attribution engine emits a `rerun` record
// per recompute through here, so `emit` must allocate nothing. The listener
// list per type is COPY-ON-WRITE — `subscribe`/unsubscribe replace the
// array, never mutate it — so the array `emit` picked up is a snapshot by
// construction: a listener unsubscribing (itself or another) mid-delivery
// is still delivered to this round and skipped from the next, one
// subscribing mid-delivery hears the next record, and no copy is made per
// record. Subscriptions are rare; a copy there is free. A type with no
// listener has no entry, so `observed` is one `has` — and the same for the
// `"bodies"` facet: the listeners that asked for bodies are kept per type
// in a second map, a type present only while one is installed, so the
// facet's count is the set's size and its gate one `has`. The set is a
// subset of the type's list by construction (entered when the listener is
// added, left when it is removed), so a second unsubscribe of the same
// listener finds it in neither.
type AnyRecordListener = (event: unknown, live: unknown) => void;
const RECORDS = Symbol.for("@solidjs/signals/observe/records");
function recordsChannel(): Records {
  const g = globalThis as { [RECORDS]?: Records };
  if (g[RECORDS]) return g[RECORDS];
  const listeners = new Map<string, readonly AnyRecordListener[]>();
  const bodyListeners = new Map<string, Set<AnyRecordListener>>();
  return (g[RECORDS] = {
    subscribe(type: string, listener: AnyRecordListener, options?: RecordSubscribeOptions) {
      const current = listeners.get(type);
      // Set semantics: one entry per function, however often it is passed —
      // the first subscription's options stand for it.
      if (current === undefined || !current.includes(listener)) {
        listeners.set(type, current === undefined ? [listener] : [...current, listener]);
        if (options !== undefined && options.bodies) {
          let wanting = bodyListeners.get(type);
          if (wanting === undefined) bodyListeners.set(type, (wanting = new Set()));
          wanting.add(listener);
        }
      }
      return () => {
        const list = listeners.get(type);
        if (list === undefined || !list.includes(listener)) return;
        const next = list.filter(l => l !== listener);
        if (next.length > 0) listeners.set(type, next);
        else listeners.delete(type);
        const wanting = bodyListeners.get(type);
        if (wanting !== undefined && wanting.delete(listener) && wanting.size === 0)
          bodyListeners.delete(type);
      };
    },
    observed(type: string, facet?: "bodies") {
      return facet === "bodies" ? bodyListeners.has(type) : listeners.has(type);
    },
    emit(type: string, event: unknown, live: unknown) {
      const list = listeners.get(type);
      if (list === undefined) return;
      // A throwing listener is reported and the rest still hear the record.
      // The try/catch per call allocates nothing unless something throws.
      for (let i = 0; i < list.length; i++) {
        try {
          list[i](event, live);
        } catch (error) {
          console.error(error);
        }
      }
    }
  } as Records);
}

export const OBSERVE: Observe = __OBSERVE__
  ? {
      diagnostics,
      records: recordsChannel(),
      attribution: attributionSlot,
      // Replaced by solid-js's server entry (see `ServerObserve`); on the
      // client the slot stays this placeholder. The cast: the interface is
      // empty HERE and gains its members by augmentation downstream.
      server: {} as ServerObserve,
      exclude(owner) {
        markedOwners.set(owner, true);
        hasExclusions = true;
      },
      include(owner) {
        // No flag flip: with nothing excluded there is nothing to re-admit,
        // and the walk stays short-circuited.
        markedOwners.set(owner, false);
      },
      isExcluded,
      ownerPath
    }
  : (undefined as unknown as Observe);

// --- Excluded owners ---------------------------------------------------------------
//
// An observer that lives inside the observed app (an adapter's panel,
// devtools) marks its root; both channels check the subject's owner chain —
// the same walk `ownerPath` already makes — and stay silent under it. An
// observer that WRAPS the app (a toolbar around it) excludes its own root
// and includes the app's back: one map, `true` excluded / `false` included,
// and the nearest marker up the chain decides. The flag short-circuits the
// walk for the common case of no exclusions (an include with nothing
// excluded changes no verdict, so it does not flip it).
const markedOwners = new WeakMap<Owner, boolean>();
let hasExclusions = false;
/** Events built for an excluded subject: never delivered, never reported. */
const suppressedEvents = new WeakSet<DiagnosticEvent>();

export function isExcluded(subject: DiagnosticSubject | null | undefined): boolean {
  if (!hasExclusions || !subject) return false;
  let owner: Owner | null =
    "_parent" in subject ? (subject as Owner) : (((subject as any)._owner as Owner | null) ?? null);
  for (; owner !== null; owner = owner._parent) {
    const marked = markedOwners.get(owner);
    if (marked !== undefined) return marked;
  }
  return false;
}

/** For engines that cache the verdict per node: is anything excluded at all? */
export function anyExcluded(): boolean {
  return hasExclusions;
}

/** Was `entry` built for an excluded subject? Once-per-key reporters must not spend their slot on it. */
export function isSuppressed(entry: DiagnosticEvent): boolean {
  return suppressedEvents.has(entry);
}

// The repair guide: the `reactivity-diagnostics` skill `solid-js` ships,
// one page per code on the docs site. The slug is the code lowercased with
// `_` → `-` (`STRICT_READ_UNTRACKED` → `strict-read-untracked`).
const GUIDE_URL = "https://docs.solidjs.com/reference/solid-js/diagnostics/";

export const DEV: Dev = __DEV__
  ? {
      hooks,
      getChildren,
      getSignals,
      getParent,
      getSources,
      getObservers,
      setSignal: setDevSignal,
      report: reportDiagnostic,
      guideUrl(code) {
        return GUIDE_URL + code.toLowerCase().replace(/_/g, "-");
      }
    }
  : (undefined as unknown as Dev);

/**
 * Dev-mode internal consistency check. A failure means the reactive system
 * contradicted itself (not that user code misbehaved) — see
 * INTERNALS-ASYNC-STATE.md for the invariant catalog. Throws under __TEST__
 * so the suite (and fuzzing) treats any violation as a hard failure; logs in
 * dev builds so user apps degrade instead of crashing.
 */
export function assertInvariant(condition: boolean, name: string, message: string): void {
  if (!__DEV__ || condition) return;
  const full = `[INVARIANT_VIOLATION] ${name}: ${message}`;
  const entry = emitDiagnostic({
    code: "INVARIANT_VIOLATION",
    kind: "error",
    severity: "error",
    message: full,
    data: { invariant: name }
  });
  if (typeof __TEST__ !== "undefined" && __TEST__) throw new Error(full);
  reportDiagnostic(entry);
}

/** Anything a diagnostic can be about: an owner (root, computed, effect) or a signal. */
export type DiagnosticSubject = Owner | Signal<any> | Computed<any>;

/**
 * Root-first names of the owners enclosing `subject` (inclusive when the
 * subject is itself a named owner). Signals hop to their registering owner
 * (`_owner`, set by registerGraph). Unnamed owners are skipped so the path
 * reads as the component tree plus the scope: `<App> › <TodoRow> › effect`.
 * Public as `OBSERVE.ownerPath`; the core's own sites import it directly.
 */
export function ownerPath(subject: DiagnosticSubject | null | undefined): string[] | undefined {
  if (!subject) return undefined;
  let owner: Owner | null =
    "_parent" in subject ? (subject as Owner) : (((subject as any)._owner as Owner | null) ?? null);
  const path: string[] = [];
  for (; owner !== null; owner = owner._parent) {
    const name = (owner as any)._name;
    if (typeof name === "string" && name.length) path.push(name);
  }
  return path.length ? path.reverse() : undefined;
}

/**
 * The innermost source location on the subject's chain: the subject's own
 * `_loc` (a signal or computation created with `{ loc }`), else the first
 * `_loc` up the owners — a signal hops to its registering owner, then
 * `_parent` upward (a component root carries its JSX site). The same walk
 * `ownerPath` makes; `undefined` when nothing on the chain was located.
 */
function locationOf(subject: DiagnosticSubject | null | undefined): string | undefined {
  // Owners have a `_parent` key (null on a root); a signal has none and hops
  // to its registering `_owner` instead.
  for (
    let node: any = subject;
    node;
    node = node._parent !== undefined ? node._parent : node._owner
  )
    if (node._loc) return node._loc;
  return undefined;
}

/**
 * Records a diagnostic on the structured channel (listeners, captures) and
 * returns the entry. `subject` locates it: the current reactive `context` by
 * default (right for the synchronous rule checks — they fire inside the
 * scope that misbehaved); pass the node for scheduler-time findings whose
 * ambient context is the flush, or `null` for events that have no location
 * by nature. An `ownerPath` (or `loc`) already on the event wins over the
 * subject walk (hosts whose owners are not signals' owners compute their
 * own). Console output is a separate, dev-tier step — see `reportDiagnostic`.
 */
const OPTIMISTIC_WRITE_BEFORE_LOAD_MESSAGE =
  "[OPTIMISTIC_WRITE_BEFORE_LOAD] Optimistic write to a source that has not loaded yet. " +
  "Before its first answer the source is loading, not showing a value to be optimistic over. " +
  "Keep the pending items in a separate list (an outbox) until the source loads, " +
  "or disable the action until the source has loaded.";

/** DEV (#4656): an optimistic write to a derived optimistic store whose
 * first answer has not landed (`source`: the store's derive). An optimistic
 * memo does not guard (S-56); the store form keeps the guard until the store
 * engine can show such a guess: its screen stays loading while an untracked
 * read sees the guess. Called under `__DEV__` only. */
export function devGuardOptimisticBeforeLoad(source: Computed<any> | null | undefined): void {
  if (source && source._statusFlags & STATUS_UNINITIALIZED) {
    emitDiagnostic({
      code: "OPTIMISTIC_WRITE_BEFORE_LOAD",
      kind: "write",
      severity: "error",
      message: OPTIMISTIC_WRITE_BEFORE_LOAD_MESSAGE,
      data: { operation: "optimistic" }
    });
    throw new Error(OPTIMISTIC_WRITE_BEFORE_LOAD_MESSAGE);
  }
}

const OPTIMISTIC_WRITE_WHILE_LOADING_MESSAGE =
  "[OPTIMISTIC_WRITE_WHILE_LOADING] Optimistic write to a source that is loading a new question. " +
  "The guess is an edit of the previous answer, and the new answer replaces it (D-34). " +
  "Keep the control unavailable until the source has loaded (inside its `Loading`, or disabled " +
  "while it is pending), or keep the pending change in a separate list until it lands.";

/** A `refresh()` re-ask is the same question (D-34): its own, or every
 * source the node waits on re-asked. */
const reasked = (n: any): boolean =>
  !!(n._flags & REACTIVE_REASK || n._x?._reask) ||
  (!!n._x?._pendingSources?.size &&
    [...n._x._pendingSources].every(
      (s: any) => s !== n && (s._flags & REACTIVE_REASK || s._x?._reask)
    ));
const warnedWhileLoading = new WeakSet<object>();

/** DEV (#4795): an optimistic write to a source that has
 * answered before and is loading a new question (an input changed): the
 * setter composes on the previous answer, and the new one replaces the
 * guess (D-34). Not before the first answer (S-56: the setter gets
 * `undefined`), not over a `refresh()` (the same question), not a node
 * already carrying a guess. Once per source. Called under `__DEV__` only. */
export function devWarnOptimisticWhileLoading(n: Computed<any> | null | undefined): void {
  if (
    n &&
    (n._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) === STATUS_PENDING &&
    !(n._config & CONFIG_OVERRIDE) &&
    !reasked(n) &&
    !warnedWhileLoading.has(n)
  ) {
    warnedWhileLoading.add(n);
    reportDiagnostic(
      emitDiagnostic(
        {
          code: "OPTIMISTIC_WRITE_WHILE_LOADING",
          kind: "write",
          severity: "warn",
          message: OPTIMISTIC_WRITE_WHILE_LOADING_MESSAGE,
          nodeName: (n as any)._name,
          data: { operation: "optimistic" }
        },
        n
      )
    );
  }
}

export function emitDiagnostic(
  event: Omit<DiagnosticEvent, "sequence">,
  subject: DiagnosticSubject | null | undefined = context
): DiagnosticEvent {
  const entry: DiagnosticEvent = {
    sequence: ++diagnosticSequence,
    ...event
  };
  // The observer's own subtree: build the entry (the caller may throw its
  // message) but tell nobody.
  if (isExcluded(subject)) {
    suppressedEvents.add(entry);
    return entry;
  }
  if (entry.ownerPath === undefined) {
    const path = ownerPath(subject);
    if (path) entry.ownerPath = path;
  }
  if (entry.loc === undefined) {
    const loc = locationOf(subject);
    if (loc !== undefined) entry.loc = loc;
  }
  const live = subject ?? undefined;
  if (live !== undefined) eventSubjects.set(entry, live);
  for (const listener of diagnosticListeners) listener(entry, live);
  for (const capture of diagnosticCaptures) capture.push(entry);
  // Footer for events that never reach reportDiagnostic because the call site
  // throws the message instead (every such site is severity "error"): a
  // microtask lands it below the thrown error. Sites that DO report consume
  // the once-per-code slot synchronously first, so this finds it taken and
  // stays silent — one console entry per finding. Advisory (`info`) events
  // are structured-channel only and get no footer: nothing on the console
  // for it to follow. Dev-tier: the footer is console guidance.
  if (__DEV__ && entry.severity === "error" && consoleFooter && !footeredCodes.has(entry.code)) {
    queueMicrotask(() => {
      const footer = takeFooter(entry);
      if (footer) console.warn(footer);
    });
  }
  return entry;
}

/** The once-per-code footer text, consuming the slot. Undefined if taken or unregistered. */
function takeFooter(entry: DiagnosticEvent): string | undefined {
  if (!consoleFooter || footeredCodes.has(entry.code)) return undefined;
  footeredCodes.add(entry.code);
  return consoleFooter(entry);
}

/**
 * The subject each emitted event was about, for the console step, which
 * runs after `emitDiagnostic` returned and can show what the node knows: a
 * rendering runtime may stamp a binding effect with the DOM element it
 * writes (`_devElement`), and a live element reference beside the message
 * is the most addressable pointer a console can print. Listeners get the
 * subject as their second argument instead; the map exists only to carry
 * it from `emitDiagnostic` to `reportDiagnostic` across the call site's
 * `reportDiagnostic(emitDiagnostic(…))`. Weak, keyed by the entry.
 */
const eventSubjects = new WeakMap<DiagnosticEvent, DiagnosticSubject>();

/**
 * The `at` line of a console report: the event's `loc` as the compiler wrote
 * it (`src/App.tsx:18:3`), or — in a browser, where a dev server serves the
 * project root at `location.origin` — `http://localhost:5173/src/App.tsx:18:3`,
 * which Chrome and Firefox link to the Sources panel. A path that leaves the
 * root (`../`) or is absolute is not under the origin and prints as-is.
 */
function locationLine(loc: string): string {
  if (
    typeof document !== "undefined" &&
    typeof location !== "undefined" &&
    !loc.startsWith("..") &&
    !loc.startsWith("/")
  )
    return `${location.origin}/${loc}`;
  return loc;
}

/**
 * The locating lines of a console report: `\n  in <App> › <TodoRow> › effect`
 * (the owner path) and `\n  at src/App.tsx:18:3` (see `locationLine`), each
 * when the entry carries it; `""` when it carries neither. Shared by
 * `reportDiagnostic` and the sites that print their own console entry (the
 * halt, which logs its cause beside the message).
 */
export function locationLines(entry: DiagnosticEvent): string {
  let text = "";
  if (entry.ownerPath) text += `\n  in ${entry.ownerPath.join(" › ")}`;
  if (entry.loc) text += `\n  at ${locationLine(entry.loc)}`;
  return text;
}

/**
 * The console face of a diagnostic — ONE entry per finding: the message, the
 * owner path (`in <App> › <TodoRow> › effect`) so a human can locate it, the
 * source location (`at src/App.tsx:18:3` — see `locationLine`) when a node on
 * the chain was compiled with one, the once-per-code footer as trailing
 * lines, and — when the subject is a binding effect the rendering runtime
 * tagged — the element it writes, as a second console argument (hover
 * highlights it, click jumps to Elements).
 * Severity picks the console method. Call sites report the entry
 * `emitDiagnostic` returned so the structured and console channels never
 * disagree. Dev-tier: in an observe build this is a no-op, so wiring paths
 * that both emit and report (graph-size warnings) reach the channel only —
 * production observability never writes to the console.
 */
export function reportDiagnostic(entry: DiagnosticEvent): void {
  if (!__DEV__ || suppressedEvents.has(entry)) return;
  let text = entry.message + locationLines(entry);
  const footer = takeFooter(entry);
  if (footer) text += `\n${footer}`;
  const element = (eventSubjects.get(entry) as { _devElement?: object } | undefined)?._devElement;
  const args = element !== undefined ? [text, element] : [text];
  entry.severity === "error" ? console.error(...args) : console.warn(...args);
}

/**
 * Shared strict-read diagnostics for core read() and the store proxy traps.
 * Single source for the message text — the #2897 safeguard parity between
 * memos and stores is exactly these firing identically from both paths.
 */
export function throwPendingUntrackedRead(
  strictReadLabel: string,
  fields?: Partial<Omit<DiagnosticEvent, "sequence" | "data" | "ownerPath">>
): never {
  const message =
    `[PENDING_ASYNC_UNTRACKED_READ] Reading a pending async value directly in ${strictReadLabel}. ` +
    (strictReadLabel === EVENT_HANDLER_READ
      ? `Event handlers are not reactive: read the value inside the handler function instead.`
      : `Async values must be read within a tracking scope (JSX, a memo, or an effect's compute function).`);
  emitDiagnostic({
    code: "PENDING_ASYNC_UNTRACKED_READ",
    kind: "async",
    severity: "error",
    message,
    ...fields,
    data: { strictRead: strictReadLabel }
  });
  throw new Error(message);
}

/**
 * Dev: a computation returned a promise or an async iterable while the app
 * built with `__SOLID_ASYNC__: false`. The value would be stored as is, so
 * fail with the fix instead.
 */
export function checkAsyncDisabled(value: unknown): void {
  if (
    typeof value === "object" &&
    value !== null &&
    (typeof (value as PromiseLike<unknown>).then === "function" || Symbol.asyncIterator in value)
  )
    throw new Error(
      "A computation returned a promise or an async iterable, but async support is off " +
        "(__SOLID_ASYNC__ is false). Remove the __SOLID_ASYNC__ define to use async values."
    );
}

export function warnStrictReadUntracked(
  strictReadLabel: string,
  fields?: Partial<Omit<DiagnosticEvent, "sequence" | "ownerPath">>
): void {
  // Name the value when the name says something — a `name` option or a store
  // key (#3675). The constructors' defaults ("signal", "computed") would only
  // restate what "reactive value" already says.
  const nodeName = fields?.nodeName;
  const named = nodeName !== undefined && nodeName !== "signal" && nodeName !== "computed";
  const value = `[STRICT_READ_UNTRACKED] Reactive value${named ? ` "${nodeName}"` : ""} read `;
  const message =
    strictReadLabel === EVENT_HANDLER_READ
      ? // #1742: the read is tracked (the element re-mounts when it changes),
        // but a handler is bound once: the repair is to read inside it.
        value +
        `in ${strictReadLabel}. Event handlers are not reactive: ` +
        `read the value inside the handler function instead.`
      : value +
        `directly in ${strictReadLabel} will not update. ` +
        `Move it into a tracking scope (JSX, a memo, or an effect's compute function).`;
  reportDiagnostic(
    emitDiagnostic({
      code: "STRICT_READ_UNTRACKED",
      kind: "strict-read",
      severity: "warn",
      message,
      data: { strictRead: strictReadLabel },
      ...fields
    })
  );
}

/**
 * Observe-tier: stamp a signal with its creating owner so `ownerPath` can
 * locate signal subjects. The per-owner `_signals` list and the devtools
 * `onGraph` hook are dev-tier — the observe build pays one property write.
 */
export function registerGraph(value: any, owner: Owner | null): void {
  (value as any)._owner = owner;
  if (__DEV__) {
    if (owner) {
      if (!(owner as any)._signals) (owner as any)._signals = [];
      (owner as any)._signals.push(value);
    }
    DEV.hooks.onGraph?.(value, owner);
  }
}

export function clearSignals(node: Owner): void {
  (node as any)._signals = undefined;
}

/**
 * Observe-tier: the live top-level roots — owners created with no parent
 * (`render()`'s root, a `createRoot()` at module scope, a devtools panel).
 * Held weakly so an undisposed root nothing references still collects; a
 * root a subscription keeps alive is exactly the leak `graphSize()` exists
 * to count. Registered by `createOwner` and released by its disposal, so
 * the cost is one Set write per top-level root, never per node.
 */
const liveRoots = new Set<WeakRef<Owner>>();
const rootRefs = new WeakMap<Owner, WeakRef<Owner>>();
const rootReaper =
  __OBSERVE__ && typeof FinalizationRegistry === "function"
    ? new FinalizationRegistry<WeakRef<Owner>>(ref => liveRoots.delete(ref))
    : null;

export function registerRoot(owner: Owner): void {
  // Observe-tier bodies: folded to a bare return in prod so the mangler and
  // the bundle never see the walk.
  if (!__OBSERVE__ || typeof WeakRef !== "function") return;
  const ref = new WeakRef(owner);
  rootRefs.set(owner, ref);
  liveRoots.add(ref);
  rootReaper?.register(owner, ref, ref);
}

export function unregisterRoot(owner: Owner): void {
  if (!__OBSERVE__) return;
  const ref = rootRefs.get(owner);
  if (ref === undefined) return;
  rootRefs.delete(owner);
  liveRoots.delete(ref);
  rootReaper?.unregister(ref);
}

/**
 * The live top-level roots, for a walk of the owner tree (the engine's
 * `graphSize`): dead refs are dropped as they are met. Empty in prod.
 */
export function liveRootOwners(): Owner[] {
  const out: Owner[] = [];
  if (!__OBSERVE__) return out;
  for (const ref of liveRoots) {
    const root = ref.deref();
    if (root === undefined) liveRoots.delete(ref);
    else out.push(root);
  }
  return out;
}

// Graph traversal helpers

export function getChildren(owner: Owner): Owner[] {
  const children: Owner[] = [];
  let child = owner._firstChild;
  while (child) {
    children.push(child);
    child = child._nextSibling;
  }
  return children;
}

export function getSignals(owner: Owner): any[] {
  return (owner as any)._signals ? [...(owner as any)._signals] : [];
}

export function getParent(owner: Owner): Owner | null {
  return owner._parent;
}

export function getSources(computation: Computed<any>): (Signal<any> | Computed<any>)[] {
  const sources: (Signal<any> | Computed<any>)[] = [];
  let link: Link | null = computation._deps;
  while (link) {
    sources.push(link._dep);
    link = link._nextDep;
  }
  return sources;
}

export function getObservers(node: Signal<any> | Computed<any>): Computed<any>[] {
  const observers: Computed<any>[] = [];
  let link: Link | null = node._subs;
  while (link) {
    observers.push(link._sub);
    link = link._nextSub;
  }
  return observers;
}

/**
 * Graph-size warnings are once per node, re-warning only when the count has
 * grown by GRAPH_SIZE_WARN_EVERY since the last one — off-node, so the
 * pathological handful of nodes that ever reach the threshold are the only
 * ones that cost anything, and no node carries a bookkeeping field for it.
 */
const graphSizeWarnedAt = new WeakMap<object, number>();

function shouldWarnGraphSize(node: object, count: number): boolean {
  const last = graphSizeWarnedAt.get(node);
  if (last !== undefined && count < last + GRAPH_SIZE_WARN_EVERY) return false;
  graphSizeWarnedAt.set(node, count);
  return true;
}

/**
 * The root invalidation a HUGE_FAN_OUT finding was priced on, when the
 * attribution engine is the one reporting it: a signal/store write, a
 * `refresh()`, or an async landing. The always-on core check counts the
 * notify walk of any change and cannot tell — it reports no `write`.
 */
export type FanOutWrite = "write" | "refresh" | "async";

/**
 * Observe-tier: a committed change on `node` is about to re-run `count`
 * subscribers. Two reporters, one finding, one dedupe: the core counts the
 * notify walk in `insertSubs` as it goes (fan-out costs exactly one local
 * increment in a loop that already visits every edge, and nothing at link
 * time) and fires from GRAPH_SIZE_WARN_AT up, always-on wherever the
 * channel exists — a graph-size pathology should surface without asking.
 * The attribution engine, while enabled, reports the same code from its
 * lower `fanOut` threshold (default 250) on the root writes it stamps, with
 * the write kind it knows, and hands over to the core at
 * GRAPH_SIZE_WARN_AT so one change never carries two findings. Both fire on
 * the write rather than the link: a fan-out that is never written costs
 * nothing, and one that is re-runs every subscriber this flush. Once per
 * node, re-warning only once the count has grown by GRAPH_SIZE_WARN_EVERY.
 */
export function noteFanOut(
  node: Signal<any> | Computed<any>,
  count: number,
  write?: FanOutWrite
): void {
  if (!shouldWarnGraphSize(node, count)) return;
  const name = node._name;
  const message =
    `[HUGE_FAN_OUT] ${name ? `Signal "${name}"` : "A signal"} changed with ${count} subscribers — ` +
    `every one re-runs this flush. If many independent computations read the same value ` +
    `(for example every row of a list comparing against one selected id), prefer a per-key ` +
    `store or projection so only the items whose result flipped update.`;
  reportDiagnostic(
    emitDiagnostic(
      {
        code: "HUGE_FAN_OUT",
        kind: "graph",
        severity: "warn",
        message,
        nodeName: name,
        ownerId: (node as Computed<any>).id,
        ownerName: name,
        data: write === undefined ? { count } : { count, write }
      },
      node
    )
  );
}

/**
 * Observe-tier: a recompute pass of `node` tracked `count` distinct sources
 * (its trimmed dep list, walked once at the end of the pass — see recompute;
 * no per-link work, no pass bracket). Fires from GRAPH_SIZE_WARN_AT up.
 */
export function noteFanIn(node: Computed<any>, count: number): void {
  if (!shouldWarnGraphSize(node, count)) return;
  const name = node._name;
  const message =
    `[HUGE_FAN_IN] ${name ? `Computation "${name}"` : "A computation"} tracked ${count} sources. ` +
    `It will re-run when any of them change. Narrow the read or split the derivation so each ` +
    `computation tracks only what it needs.`;
  reportDiagnostic(
    emitDiagnostic(
      {
        code: "HUGE_FAN_IN",
        kind: "graph",
        severity: "warn",
        message,
        nodeName: name,
        ownerId: node.id,
        ownerName: name,
        data: { count }
      },
      node
    )
  );
}

/**
 * Dev-only: attribute reads that run after an `await` inside an async compute.
 * JS has no async context, so a native-promise flight is consumed by a uniquely
 * named async function instead of `.then`; V8's async stack traces then carry a
 * `__solidAsyncCompute_<id>` frame on every read in the compute's continuation.
 * `await` on a native promise settles on the same tick as `.then`, so dev and
 * prod timing match. Other thenables, and engines without async frames
 * (Firefox, Safari), are left alone and never warn.
 */
export let asyncTailFlights = 0;
// Weak so a flight that never settles cannot pin its computation (the promise's
// reactions close over it); dead or superseded entries are swept as the registry grows.
const tailFlights = new Map<number, { el: WeakRef<Computed<any>>; flight: WeakRef<object> }>();
const warnedTailReads = new WeakMap<object, WeakMap<object, Set<PropertyKey | undefined>>>();
let tailFlightId = 0;
const TAIL_FRAME = /^__solidAsyncCompute_(\d+)$/;

export function watchAsyncTail<T>(el: Computed<T>, flight: PromiseLike<T>): PromiseLike<T> {
  if (!(flight instanceof Promise) || flight.constructor !== Promise) return flight;
  return {
    then(onFulfilled: (value: T) => void, onRejected: (error: unknown) => void) {
      const id = ++tailFlightId;
      const name = `__solidAsyncCompute_${id}`;
      // Retire the entry before settling so reads made by the landing itself stay quiet.
      const done = () => {
        if (tailFlights.delete(id)) asyncTailFlights--;
      };
      if (tailFlights.size >= nextTailSweep) sweepTailFlights();
      asyncTailFlights++;
      tailFlights.set(id, { el: new WeakRef(el), flight: new WeakRef(flight) });
      ({
        async [name]() {
          let value: T;
          try {
            value = await flight;
          } catch (error) {
            done();
            return onRejected(error);
          }
          done();
          onFulfilled(value);
        }
      })[name]();
      return undefined as any;
    }
  } as PromiseLike<T>;
}

/**
 * `dep` is the node a tracked read would have linked (undefined when a store key
 * was never tracked); `holder`/`key` identify the read for once-only reporting.
 */
export function checkPostAwaitRead(
  dep: object | undefined,
  holder: object,
  key: PropertyKey | undefined,
  nodeName: string | undefined,
  throwsPending: boolean
): void {
  // Continuations resume with no owner; mount, flush, and effect reads always have one.
  if (context !== null) return;
  // Code Solid itself runs synchronously on the continuation's stack also has
  // no owner: effect callbacks (the continuation called flush()), cleanups (it
  // called dispose()), and an action's body (it invoked the action). Their
  // reads are imperative by design, and the async frame below them belongs to
  // the caller, not to them.
  if (callbackDepth !== 0) return;
  if (disposalDepth !== 0) {
    // Teardown is synchronous, so a depth still raised on the next microtask
    // was left behind by a throw that escaped it (owner.ts brackets it
    // without try/finally, which would survive into prod; a cleanup's own
    // throw is caught there). Clear it then, or every later check would stay
    // silent.
    if (!disposalHealQueued) {
      disposalHealQueued = true;
      queueMicrotask(healDisposalDepth);
    }
    return;
  }
  // One capture per microtask window answers "no flight on the stack" for
  // every read until the queue turns: the common case — untracked reads
  // elsewhere while a flight is open — costs one capture. A positive answer is
  // never reused: one drain resumes every sibling continuation whose promise
  // settled (N memos awaiting one fetch), so the flight on the stack changes
  // between reads inside the same window. Each read inside a flight captures
  // afresh, which is what makes the attribution causal rather than "some
  // flight is open". The reset can land a few jobs late, so a window that
  // opened on an unowned read hides a continuation queued before the reset
  // (pinned as a known false negative); it can never invent a warning.
  let id = windowFlight;
  if (id === undefined) {
    id = windowFlight = attributedFlight();
    queueMicrotask(resetWindowFlight);
  } else if (id !== 0) id = attributedFlight();
  if (id === 0) return;
  const entry = tailFlights.get(id!);
  const el = entry?.el.deref();
  // A never-resolved pending read throws, and async.ts reports it on rejection.
  // A refetching source serves its old value instead, so that read still warns.
  if (!el || throwsPending || el === dep) return;
  const flight = entry!.flight.deref();
  if (!flight || el._x?._inFlight !== flight) return;
  if (dep !== undefined)
    for (let d: Link | null = el._deps; d !== null; d = d._nextDep) if (d._dep === dep) return;
  let byHolder = warnedTailReads.get(el);
  if (!byHolder) warnedTailReads.set(el, (byHolder = new WeakMap()));
  let keys = byHolder.get(holder);
  if (!keys) byHolder.set(holder, (keys = new Set()));
  if (keys.has(key)) return;
  keys.add(key);
  reportDiagnostic(
    emitDiagnostic(
      {
        code: "UNTRACKED_READ_AFTER_AWAIT",
        kind: "async",
        severity: "warn",
        message:
          `[UNTRACKED_READ_AFTER_AWAIT] ${nodeName ? `"${nodeName}"` : "A reactive value"} was ` +
          `first read after an \`await\` in an async computation, so it is not a dependency: ` +
          `the computation will not re-run when it changes. Read it before the first \`await\`, ` +
          `or wrap the read in untrack() if a one-time value is intended.`,
        ownerId: el.id,
        ownerName: (el as any)._name,
        nodeName
      },
      el
    )
  );
}

// ---------------------------------------------------------------------------
// CAUGHT_REACTIVE_READ (D-42 / S-47): a reactive read's throw — `NotReadyError`
// or a source's error — is addressed to the graph, not to the code around the
// read. A dependent of a source that goes pending or errored is MARKED, not
// run (`propagateStatus`), so a `try/catch` around the read is bypassed on
// the change and fires only on a pass that happens to run while the source
// is already in that state; when it does fire it masks the first load, hides
// the error from `<Errored>`, and on a server build (no subscription graph)
// the substitute is the answer. The detectable half: a pass whose `_fn`
// RETURNED after a read threw into it — the catch ran and swallowed. The
// bypass has nothing to detect, so this under-reports by design.
//
// Mechanism: `read()`'s throw sites record the throw against the running
// pass (`noteThrownRead`); `recompute` clears the slot at the pass's head
// (`clearThrownRead`) and inspects it when `_fn` returns (`checkCaughtRead`).
// A body that returned a FLIGHT (a thenable or an async iterable) is judged
// when the flight settles instead (`caughtReadFlightSettled`): an `async`
// function turns the synchronous throw of a read before its first `await`
// into its rejection, so the body returning is not the catch having run —
// a rejection is the throw continuing (a wrapped rethrow included, as a sync
// body's rethrow never reaches the check), a landed value is the catch. The
// runtime's own sanctioned catches — a `<Loading>` boundary's output and its
// `on` computed, `isPending`'s probe, `watch`'s error arm, a comparator
// throw, a cleanup's, an effect callback's escalation, solid-js's hydration
// trace — forget the slot (`forgetThrownRead`) before completing.
// Module-level and weak: no node field, nothing outlives the node.
// ---------------------------------------------------------------------------

interface ThrownRead {
  error: unknown;
  source: Signal<any> | Computed<any>;
  /** The flight whose settle judges this record, else undefined. */
  flight: object | undefined;
}
const thrownReads = new WeakMap<Computed<any>, ThrownRead>();
const caughtReadReported = new WeakSet<Computed<any>>();

/** The pass a read's throw lands in: `context`, through a root to the
 * computed that created it (as `read()` resolves `c`). `untrack` does not
 * null it: an untracked read inside a pass still throws into that pass. */
function runningPass(): Computed<any> | null {
  const c = context;
  return ((c as Root)?._root ? (c as Root)._parentComputed : c) as Computed<any> | null;
}

/** A reactive read threw `error` (NotReady or `source`'s error) into the
 * running pass. Called at `read()`'s throw sites, dev only. */
export function noteThrownRead(source: Signal<any> | Computed<any>, error: unknown): void {
  const c = runningPass();
  if (c !== null) thrownReads.set(c, { error, source, flight: undefined });
}

/** The runtime's own catch swallowed (or re-routed) the last throw into the
 * running pass: it is the mechanism, not a user catch. Dev only.
 * @internal Also solid-js's: its hydration trace runs a compute whose
 * throws the tracer, not user code, observes. */
export function forgetThrownRead(): void {
  if (!__DEV__) return;
  const c = runningPass();
  if (c !== null) thrownReads.delete(c);
}

/** The head of `el`'s pass: whatever an earlier pass left is not this one's. */
export function clearThrownRead(el: Computed<any>): void {
  thrownReads.delete(el);
}

/** Flight shape, as `handleAsync` probes it (untracked: a store proxy's
 * `then` is a read). */
function isFlight(result: unknown): result is object {
  if (typeof result !== "object" || result === null) return false;
  return untrack(
    () => !!(result as any)[Symbol.asyncIterator] || typeof (result as any).then === "function"
  );
}

/** `el`'s `_fn` returned `result`. A throw still recorded against the pass
 * was caught inside the body — unless `result` is the flight the body
 * became (an `async` function's rejected promise where a sync body would
 * have thrown): then the flight's settle judges it (`caughtReadFlightSettled`).
 * Called before `handleAsync` sees the result: a pending flight throws
 * NotReady out of it, and the verdict must already be pinned to the flight. */
export function checkCaughtRead(el: Computed<any>, result: unknown): void {
  const thrown = thrownReads.get(el);
  if (thrown === undefined) return;
  if (thrown.flight === undefined && isFlight(result)) {
    thrown.flight = result;
    return;
  }
  if (thrown.flight !== undefined) return;
  thrownReads.delete(el);
  reportCaughtRead(el, thrown);
}

/** The flight `el`'s body became settled (async.ts; the caller has checked
 * it is still `el`'s registered flight). `landed`: a value — the body
 * swallowed the read's throw and answered. A rejection is the throw
 * continuing: forgotten. A record never pinned is this flight's too: the
 * pass registered it after the throw and then threw out (a projection's
 * self-registration suspending, an async iterable's live first pull) — a
 * later pass would have cleared the record at its head. */
export function caughtReadFlightSettled(el: Computed<any>, flight: object, landed: boolean): void {
  const thrown = thrownReads.get(el);
  if (thrown === undefined || (thrown.flight !== undefined && thrown.flight !== flight)) return;
  thrownReads.delete(el);
  if (landed) reportCaughtRead(el, thrown);
}

function reportCaughtRead(el: Computed<any>, thrown: ThrownRead): void {
  if (caughtReadReported.has(el)) return;
  caughtReadReported.add(el);
  const ownerName = (el as any)._name as string | undefined;
  const nodeName = (thrown.source as any)._name as string | undefined;
  const owner = ownerName ? `"${ownerName}"` : "A computation";
  const source = nodeName ? `"${nodeName}"` : "a reactive value";
  const message =
    thrown.error instanceof NotReadyError
      ? `[CAUGHT_REACTIVE_READ] ${owner} caught the not-ready throw of ${source} and completed with a value. ` +
        `A reactive read is not an await: the throw is how the read suspends to a <Loading> boundary or holds the change, ` +
        `and when the source changes later this computation is marked pending and not re-run, so the catch will not fire again. ` +
        `Branch on readiness with isPending(), show ahead with latest(), or let the read suspend.`
      : `[CAUGHT_REACTIVE_READ] ${owner} caught the error of ${source} and completed with a value. ` +
        `An error is the source's status, not a throw this computation owns: the computation is errored with it regardless, ` +
        `and today's runtime may complete with the caught value until the source is retried, ` +
        `when the error reaches <Errored> (or halts) and the catch does not fire again. ` +
        `Handle errors with <Errored> or createEffect's error option.`;
  reportDiagnostic(
    emitDiagnostic(
      {
        code: "CAUGHT_REACTIVE_READ",
        kind: "async",
        severity: "warn",
        message,
        ownerId: el.id,
        ownerName,
        nodeName
      },
      el
    )
  );
}

// Sweeping only when the registry doubles keeps registration O(1) amortized.
let nextTailSweep = 64;
function sweepTailFlights(): void {
  for (const [id, { el, flight }] of tailFlights) {
    const node = el.deref();
    const current = flight.deref();
    if (!node || !current || node._x?._inFlight !== current) {
      tailFlights.delete(id);
      asyncTailFlights--;
    }
  }
  nextTailSweep = Math.max(64, tailFlights.size * 2);
}

let windowFlight: number | undefined;
function resetWindowFlight(): void {
  windowFlight = undefined;
}

let disposalHealQueued = false;
function healDisposalDepth(): void {
  disposalHealQueued = false;
  if (disposalDepth !== 0) resetDisposalDepth();
}

/** The innermost tail flight on the async stack, or 0. Reads V8 call sites, skipping `.stack` formatting. */
function attributedFlight(): number {
  const V8Error = Error as {
    stackTraceLimit?: number;
    prepareStackTrace?: unknown;
    captureStackTrace?: (target: object, fn?: Function) => void;
  };
  if (!V8Error.captureStackTrace) return 0;
  const prevPrepare = V8Error.prepareStackTrace;
  const prevLimit = V8Error.stackTraceLimit;
  const target: { stack?: unknown } = {};
  let sites: unknown;
  V8Error.prepareStackTrace = (_: unknown, callSites: unknown) => callSites;
  // The tail frame sits BELOW every synchronous frame between the read and
  // the continuation (helpers, array callbacks, the store trap, read() and
  // this function itself), plus one async frame per awaited helper on the way
  // back to the compute. Node's default of 10 loses it behind a modest helper
  // chain; 50 covers a deep one without paying for the frame walk in the
  // common case, where the stack is far shorter and the limit is never
  // reached. A read more than ~40 synchronous frames deep is a false negative.
  V8Error.stackTraceLimit = 50;
  try {
    V8Error.captureStackTrace(target, attributedFlight);
    sites = target.stack;
  } finally {
    V8Error.prepareStackTrace = prevPrepare;
    V8Error.stackTraceLimit = prevLimit;
  }
  if (!Array.isArray(sites)) return 0;
  for (const site of sites) {
    const match = TAIL_FRAME.exec(site.getFunctionName?.() ?? "");
    if (match) return +match[1];
  }
  return 0;
}
