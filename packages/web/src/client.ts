// @ts-nocheck
import { ChildProperties, Namespaces, DelegatedEvents, $$SLOT, $$HOST } from "./constants.js";
import {
  getOwner,
  runWithOwner,
  createComponent,
  createOwner,
  createRoot as root,
  onCleanup,
  untrack,
  runRefCallback,
  merge as mergeProps,
  $PROXY,
  flatten,
  createMemo,
  flush,
  enableHydration,
  enforceLoadingBoundary,
  resetErrorHalt,
  ROOT_ERROR_HOOK,
  OBSERVE,
  strictReadTracked,
  setSwapHook,
  isHidden
} from "solid-js";
import type { ClientErrorHook, Owner } from "solid-js";
import {
  sharedConfig,
  heldRead,
  enableServerComponentHydration,
  viewOf,
  OmitView,
  sourceKeys,
  sourceHas,
  sourceGet,
  hasStaticKeys,
  resolvedTable,
  SOURCE_PLAIN,
  SOURCE_OMIT,
  SOURCE_PROXY,
  SOURCE_MEMO
} from "solid-js/internal";
import { effect, memo, setSpreadName, spreadLoc, spreadName, tagElement } from "./render.js";

import { JSX } from "../jsx/jsx.js";

import type {
  RequestEventLocals,
  HydrationWriter,
  HydrationValue,
  LinkClaimHandler
} from "./server.js";
import type { TraceContext } from "./trace.js";

type MountableElement = Element | Document | ShadowRoot | DocumentFragment | Node;

/**
 * A head tag descriptor. Props values may be getters (reactive on the
 * client); `children` is the text body. `key` overrides the built-in dedupe
 * identity (`title` is a hard singleton that `key` cannot fork).
 *
 * Getters must be plain reads: they evaluate inside registry-owned
 * computations here and at flush time on the server, so a getter that
 * allocates a reactive owner (`createMemo`, a `children()` helper) consumes
 * a hydration id slot on one side only and desyncs every id allocated after
 * the `useHead` call. Create such helpers eagerly at component position and
 * read them from the getter. See docs/head-management-rfc.md.
 */
export type HeadTag = {
  tag: "title" | "meta" | "link" | "style" | "script" | "base";
  props: Record<string, any>;
  key?: string | (() => string);
};

export type AssetDescriptor =
  | { type: "style"; href: string; attrs?: Record<string, string> }
  | { type: "inline-style"; id: string; content?: string; attrs?: Record<string, string> }
  | { type: "module"; href: string }
  | ExclusiveAssetDescriptor<any>;

export interface ExclusiveAssetDescriptor<T> {
  policy: "exclusive";
  key: string;
  value: T;
  get(): T;
  set(value: T): void;
}

/**
 * Registry entry returned by `warmAsset`. Stylesheet entries carry load
 * tracking for the client reveal gate (docs/client-css-reveal-gating.md):
 * `loadPromise` resolves on load OR error (never rejects) — an errored
 * sheet releases the gate, parity with the server gate.
 */
export interface AssetEntry {
  loadState?: "pending" | "loaded" | "errored";
  loadPromise?: Promise<void>;
}

/**
 * See the server entry's `ResponseStub` — the shape of the mutable response
 * head integrations expose as `event.response` via module augmentation.
 */
export interface ResponseStub {
  status?: number;
  statusText?: string;
  headers: Headers;
  /**
   * Set by the integration once the response head has been derived/sent
   * from this stub (status/headers can no longer change); consumers must
   * treat later writes and cleanup-time retractions as no-ops.
   */
  committed?: boolean;
}

/**
 * See the server entry's `RequestEventLocals` — the augmentable type of
 * `RequestEvent.locals`. Re-exported (not re-declared) so both entries
 * share ONE interface identity and a single augmentation reaches every
 * `locals`, whichever entry typed the event.
 */
export type { RequestEventLocals } from "./server.js";
export type { HydrationWriter, HydrationValue, LinkClaimHandler } from "./server.js";

export interface RequestEvent {
  request: Request;
  locals: RequestEventLocals;
}

export type { CookieOptions } from "./cookies.js";

// This runtime's records on `OBSERVE.records` (`"invocation"`, `"render"`,
// `"call"`, `"request"`, `"frame"`), and with them the `HostRecordTypes`
// augmentation that module declares: the published types resolve to this
// entry under every condition, so this re-export is what puts the
// augmentation in a consumer's program.
export type {
  CallEvent,
  CallListener,
  CallLive,
  CallRequestEvent,
  CallRequestListener,
  FrameAppliedEvent,
  FrameEvent,
  FrameListener,
  FrameLive,
  FrameProducedEvent,
  InvocationEvent,
  InvocationListener,
  InvocationLive,
  RenderEvent,
  RenderListener,
  RenderLive,
  RenderRoute
} from "./observe.js";
// The trace context's types (`getTraceContext()`, `OBSERVE.server.trace`),
// with the `ServerObserve.trace` augmentation, for the same reason.
export type { TraceContext, TraceProvider } from "./trace.js";

export type {
  ServerFunction,
  ServerFunctionMetadata,
  ServerFunctionRPC
} from "../server-functions/src/shared.js";

// Optional seam (docs/client-css-reveal-gating.md): throws the core's
// NotReadyError bound to the promise while it is unsettled so tracked
// contexts (transitions, boundary reveals) hold and retry on settle;
// no-op once settled.
const assetGates = new WeakMap();
export const waitAsset = (promise: Promise<unknown>): void => {
  let gate = assetGates.get(promise);
  if (!gate) {
    runWithOwner(null, () => {
      // NOT sync: the node must be async-aware (the promise is the value
      // being awaited; sync nodes reject thenable returns). Transparent: the
      // hydrating memo wrapper would otherwise peek an id off the null owner.
      gate = createMemo(() => promise, { transparent: true });
    });
    assetGates.set(promise, gate);
  }
  gate();
};

import reconcileArrays from "./reconcile.js";
import { DOMWithState } from "./constants.js";
import {
  HEAD_ELIGIBLE_TAGS,
  HEAD_ATTR_NAME,
  classifyHeadTag,
  evalHeadProps,
  evalHeadValue,
  headBodyText,
  resourceIdentity,
  replaceableIdentity,
  resolveHead,
  RESOURCE_QUALIFIERS,
  qualifierValue,
  STYLESHEET_FETCH_META
} from "./head.js";
import {
  checkStatefulWrite,
  devCheck,
  lowercaseEventAttribute,
  recordStatefulWrite,
  unscopedHoleAllocatedIds
} from "./diagnostics.js";
export {
  DOMWithState,
  ChildProperties,
  DOMElements,
  SVGElements,
  MathMLElements,
  VoidElements,
  RawTextElements,
  Namespaces,
  DelegatedEvents
} from "./constants.js";

// === Delegated-event wire contract ===
//
// Everything below is read off the DOM and the event object by whichever
// Solid runtime happens to be listening, so it is shared state between every
// Solid copy on a page: two bundles of the same major nested in each other,
// or a future major nested in this one. It is frozen. Changing any of it
// means choosing a new EVENT_KEY prefix so the runtimes stop seeing each
// other's handlers, not a new shape under the old one.
//
// - `node[EVENT_KEY + type]` is the delegated handler: a function or an
//   object with `handleEvent`. `node[EVENT_KEY + type + "Data"]` is the
//   optional bound data; when defined the handler is called `(data, e)`,
//   otherwise `(e)`. Skipped while `node.disabled`.
// - `e[$$EVENT_OWNER]` marks an event a root has already walked: the owner
//   node, or `true` for an unscoped container. A listener that sees a mark
//   skips unless the mark is a descendant of its own container, in which
//   case it resumes from the marked node's parent.
// - The walk climbs `_$host || parentNode || host`, stops on `cancelBubble`,
//   and stops at the listener's own boundary or its direct child.
//
// v1 (`solid-js@1`) used `$$` + type for the key and delegated from
// `document`, so its listener saw every element on the page and fired any
// matching key it found. The prefix here is deliberately not `$$` so a v1
// copy on the same page (an older widget, a devtools panel) cannot find
// these handlers, and this runtime cannot find v1's.
const EVENT_KEY = "_$$";
const $$EVENT_OWNER = "_$SOLID_EVENT_OWNER";
const $$EVENT_TUPLE = Symbol();
const hasOwn = Object.prototype.hasOwnProperty;
const INNER_OWNED = {};
const delegatedEvents = new Set();
const delegatedContainers = new Map();

function voidFn() {}

type CSPNonce = string | { script: string | false; style: string | false };

/** Client stub — hydration bootstrap is a server-only emit. */
export function generateHydrationScript(_options?: {
  eventNames?: string[];
  nonce?: CSPNonce;
}): string {
  return "";
}

/** Client stub — valid JSX component, renders nothing. */
export function HydrationScript(_props?: { nonce?: CSPNonce; eventNames?: string[] }): null {
  return null;
}

export { effect, memo, untrack, getOwner, createComponent };
/**
 * Compiled grouped effects read it after their values: a stateful DOM prop
 * (`value`, `checked`, …) whose value did not change is not written again
 * while the effect is a stale reader of an open hold (#4872). The hold's
 * landing re-runs the effect and writes the bound value.
 *
 * @internal Compiler output only.
 */
export { heldRead };
/**
 * Compiler-emitted prop-spread helper. The JSX transform emits
 * `mergeProps(...)` when compiling prop spreads on components — not a
 * user-facing API. Application code should import `merge` from `solid-js`.
 * @internal
 */
export { mergeProps };
export const getRequestEvent: () => RequestEvent | undefined = voidFn;
/** Client stub — values are written by the server render. See the server entry. */
export const getHydrationWriter: () => HydrationWriter | undefined = voidFn;

/**
 * Removes and returns the value the server render wrote under `key` with
 * `getHydrationWriter().write(key, value)`, or `undefined` when the page
 * carries none (or it was already taken). A written promise arrives as
 * `"pending"` until its settlement streams in, then as `"resolved"` or
 * `"rejected"`. Readable before `hydrate()` runs and after hydration has
 * ended. Server: `undefined`.
 *
 * The page's values live on `globalThis._$HY.r`; a test seeds them with
 * `globalThis._$HY = { r: { "sq:key": value } }`.
 */
export function takeHydrationValue<T = unknown>(key: string): HydrationValue<T> | undefined;

export function takeHydrationValue(key) {
  const registry = globalThis._$HY && globalThis._$HY.r;
  if (!registry || !(key in registry)) return;
  const v = registry[key];
  delete registry[key];
  if (v !== null && typeof v === "object" && typeof v.then === "function") {
    // Settled serialized promises are stamped `s`/`v` (see solid-js's
    // readHydratedValue).
    if (v.s === 1) return { status: "resolved", value: v.v };
    if (v.s === 2) {
      // The stamp is the consumption: observe the promise's own rejection.
      v.then(undefined, voidFn);
      return { status: "rejected", error: v.v };
    }
    return { status: "pending", promise: v };
  }
  return { status: "resolved", value: v };
}

/**
 * Client stub — a render's link handler is set during server rendering
 * (see the server entry's `setLinkClaim`). Always `false` here, so a router
 * can call it unguarded from isomorphic setup code.
 * @internal
 */
export function setLinkClaim(_handler: LinkClaimHandler | undefined): boolean {
  return false;
}

/**
 * Whether the server render that produced this document ran a link handler
 * (`setLinkClaim`), so its anchors carry the server's link state
 * (`aria-current="page"`, `data-active`) in the HTML. Reads the `links`
 * hydration record the render wrote once; non-destructive, readable before
 * and after hydration. `false` on a page rendered without the router — the
 * absence of link state on an anchor then means nothing, and a link
 * consumer must resolve it itself. Server: `false`.
 * @internal
 */
export function hasServerLinkState(): boolean {
  const registry = globalThis._$HY && globalThis._$HY.r;
  return !!registry && registry.links === 1;
}
/**
 * Client stub — the trace a request belongs to is a server-side reading
 * (the incoming `traceparent`, the render's origination); the browser SDK
 * that continues it reads the document's `<meta>`/`Server-Timing` instead.
 */
export const getTraceContext: () => TraceContext | undefined = voidFn;

// The cookie codec (the platform-gap primitives — see cookies.js): the
// REAL implementation, not a stub — a pure value transformer has
// legitimate browser uses (`document.cookie`), and a no-op returning fake
// values would be silent garbage. Nothing in the client runtime imports
// it, so it costs a bundle exactly what user code asks for and
// tree-shakes away otherwise (guarded in scripts/size-guard.mjs).
export { parseCookieHeader, serializeCookie } from "./cookies.js";
// The flash cookie's isomorphic half (name/detection/clearing — cookie
// utilities, see cookies.js) and the codec-free server-function layer
// (detection + the late-bound RPC seam, see server-functions/registry.js).
// Exported from the CORE entries so integrations consuming them eagerly
// (routers) never import the server-functions entry — whose client half is
// the transport + codec — from their eager graph. Everything here is a few
// lines over registered symbols; the transport tree-shakes away with the
// references that would register it (guarded in scripts/size-guard.mjs).
export { clearFlashCookie, hasFlashCookie } from "./cookies.js";
export {
  getServerFunctionMetadata,
  getServerFunctionRPC,
  isServerFunction
} from "../server-functions/src/registry.js";

/**
 * Renders a component tree into a DOM element. Returns a dispose function
 * that tears the tree down and cleans up reactive scopes when called.
 *
 * The top-level insert is queued via `{ schedule: true }` so its initial
 * DOM attach goes through the effect queue rather than executing inline.
 * This lets the mount participate in transitions: if an uncaught async
 * read surfaces during the initial render (no `Loading` ancestor absorbs
 * it), the mount is held by the transition and attaches atomically once
 * all pending settles. On the no-async happy path the tail `flush()`
 * drains the queued callback so the attach is synchronous by the time
 * `render()` returns. The dev enforcement window scopes
 * `ASYNC_OUTSIDE_LOADING_BOUNDARY` to the initial mount only.
 */
export function render(
  code: () => JSX.Element,
  element: MountableElement,
  init?: JSX.Element,
  options?: {
    owner?: unknown;
    renderId?: string;
    /**
     * This root's client error hook, ahead of `configureClientErrors`':
     * every failure an error boundary under it renders a fallback for —
     * the one event no global handler sees (an uncaught error halts the
     * reactive system and reaches `reportError` / `window.onerror`). Once
     * per error object; no return — the client has no wire to map for.
     */
    onError?: ClientErrorHook;
  }
): () => void;

export function render(code, element, init, options = {}) {
  if ("_SOLID_DEV_" && !element) {
    throw new Error(
      "The `element` passed to `render(..., element)` doesn't exist. Make sure `element` exists in the document."
    );
  }
  // A fresh mount is a new app instance: revive scheduling if an earlier
  // uncaught error halted the reactive system (REACTIVITY_HALTED). Dev-only —
  // playgrounds and HMR re-render into the same runtime without a page
  // reload; in production a halt stays a hard crash.
  if ("_SOLID_DEV_") resetErrorHalt();
  if ("_SOLID_DEV_") enforceLoadingBoundary(true);
  let disposer;
  registerDelegatedRoot(element);
  try {
    root(
      dispose => {
        disposer = dispose;
        // Parked on the root owner under the registered key: the hook
        // machinery is retained only by a boundary or the app's own
        // `configureClientErrors` import (see signals' error-hooks).
        if (options.onError) getOwner()[ROOT_ERROR_HOOK] = options.onError;
        const tree = code();
        if (element === document)
          effect(
            () => flatten(tree),
            () => {}
          );
        else
          insert(element, () => tree, element.firstChild ? null : undefined, init, {
            ...options.insertOptions,
            schedule: true
          });
      },
      { id: options.renderId }
    );
    flush();
  } catch (err) {
    if (disposer) disposer();
    unregisterDelegatedRoot(element);
    throw err;
  } finally {
    if ("_SOLID_DEV_") enforceLoadingBoundary(false);
  }
  return () => {
    disposer();
    unregisterDelegatedRoot(element);
    element.textContent = "";
  };
}

let policy;

/**
 * Sets the Trusted Types policy that HTML is parsed through.
 *
 * A page that enforces `require-trusted-types-for 'script'` rejects a plain
 * string assigned to `innerHTML`. With a policy set, the runtime assigns the
 * `TrustedHTML` that `policy.createHTML(html)` returns. It is asked for two
 * kinds of HTML: the static markup the compiler emitted for a template, and
 * the HTML a server component sends, which the frames client parses. The app
 * creates the policy, so its name and its checks stay under the app's
 * Content Security Policy:
 *
 * ```ts
 * setTrustedTypesPolicy(trustedTypes.createPolicy("my-app", { createHTML: html => html }));
 * ```
 *
 * Call it before the first render. `undefined` goes back to plain strings.
 */
export function setTrustedTypesPolicy(
  policy: { createHTML(html: string): unknown } | undefined
): void;

export function setTrustedTypesPolicy(value) {
  policy = value;
}

/**
 * What a parse assigns to `innerHTML` for `html`: the policy's `TrustedHTML`
 * when `setTrustedTypesPolicy` set one, otherwise the string. Integration
 * plumbing for the frames client, which parses outside this module.
 * @internal
 */
export function trustedHTML(html: string): string;

export function trustedHTML(html) {
  return policy ? policy.createHTML(html) : html;
}

function create(html, bypassGuard, flag) {
  if ("_SOLID_DEV_" && isHydrating() && !bypassGuard)
    throw new Error(
      "Failed attempt to create new DOM elements during hydration. Check that the libraries you are using support hydration."
    );
  // A document shell cannot be client-created: `<template>` contents parsing
  // ignores `<html>`/`<head>`/`<body>` start tags, so the markup would be
  // silently flattened and the emitted walk would bind the wrong nodes. The
  // validator deliberately accepts well-formed shells (#3259) because they
  // are legitimate under hydration — the failure belongs here, at the actual
  // broken act, not on every module that imports the component.
  if ("_SOLID_DEV_" && /^<(html|head|body)[\s>]/i.test(html))
    throw new Error(
      "Document shell templates (<html>, <head>, <body>) cannot be client-created: " +
        "a <template> parse strips those tags. Render this component through hydrate(), " +
        "where the document shell already exists."
    );
  const t = document.createElement("template");
  // Not `trustedHTML(html)`: inline, a bundle that sets no policy folds this
  // to the plain assignment.
  t.innerHTML = policy ? policy.createHTML(html) : html;
  const node = t.content.firstChild;
  return flag === 2 ? node.firstChild : node;
} /**
 * Compiler-emitted primitive; not for hand-written code.
 * @param flag
 * - `undefined` — clone the template as-is (uses `cloneNode`).
 * - `1` — use `document.importNode` instead of `cloneNode`.
 * - `2` — the template html is wrapped; the outer tag is stripped at clone time.
 * @internal
 */
export function template(html: string, flag?: 1 | 2): () => Element;

export function template(html, flag) {
  let node;
  const fn = bypassGuard => (
    node || (node = create(html, bypassGuard, flag)),
    flag === 1 ? document.importNode(node, true) : node.cloneNode(true)
  );

  if ("_SOLID_DEV_") fn._html = flag === 2 ? html.replace(/^<[^>]+>/, "") : html;
  return fn;
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function delegateEvents(eventNames: string[]): void;

export function delegateEvents(eventNames) {
  for (const name of eventNames) {
    if (!delegatedEvents.has(name)) {
      delegatedEvents.add(name);
      delegatedContainers.forEach((state, container) =>
        attachDelegatedEvent(name, container, state)
      );
    }
  }
} /** Event-delegation plumbing (Portal/custom-root wiring). Integration plumbing. @internal */
export function registerDelegatedRoot(root: MountableElement): void;

export function registerDelegatedRoot(root) {
  // A root is a container that owns itself: `getDelegatedRoot` reads that
  // off `owners` (which already counts the registrations), so a mount pays
  // for no second counter.
  registerDelegatedContainer(root, root);
} /** Event-delegation plumbing (Portal/custom-root wiring). Integration plumbing. @internal */
export function unregisterDelegatedRoot(root: MountableElement): void;

export function unregisterDelegatedRoot(root) {
  unregisterDelegatedContainer(root, root);
} /** Event-delegation plumbing (Portal/custom-root wiring). Integration plumbing. @internal */
export function registerDelegatedContainer(
  container: MountableElement,
  owner?: MountableElement
): void;

export function registerDelegatedContainer(container, owner = container) {
  if (!container || !owner) return;
  let state = delegatedContainers.get(container);
  if (!state)
    delegatedContainers.set(
      container,
      (state = {
        owners: new Map(),
        handlers: new Map()
      })
    );
  state.owners.set(owner, (state.owners.get(owner) || 0) + 1);
  delegatedEvents.forEach(name => attachDelegatedEvent(name, container, state));
} /** Event-delegation plumbing (Portal/custom-root wiring). Integration plumbing. @internal */
export function unregisterDelegatedContainer(
  container: MountableElement,
  owner?: MountableElement
): void;

export function unregisterDelegatedContainer(container, owner = container) {
  const state = delegatedContainers.get(container);
  if (!state) return;
  const count = state.owners.get(owner);
  if (count > 1) state.owners.set(owner, count - 1);
  else state.owners.delete(owner);
  if (state.owners.size) return;
  state.handlers.forEach((handler, name) => {
    container.removeEventListener(name, resetDelegatedEvent, true);
    container.removeEventListener(name, handler);
  });
  delegatedContainers.delete(container);
}

function resetDelegatedEvent(e) {
  // The owner mark belongs to one native dispatch, not the Event object.
  // All root capture listeners run before any delegated bubble listener.
  delete e[$$EVENT_OWNER];
}

function attachDelegatedEvent(name, container, state) {
  if (state.handlers.has(name)) return;
  const handler = "_SOLID_OBSERVE_"
    ? e => dispatchAsInteraction(e, () => eventHandler(e, container, state))
    : e => eventHandler(e, container, state);
  state.handlers.set(name, handler);
  container.addEventListener(name, resetDelegatedEvent, true);
  container.addEventListener(name, handler);
}

// === Interaction provenance (observe tier) ===
//
// Delegated events — every INP-relevant type: click, input, keydown,
// pointer*… — reach user code through the dispatch above, and runtime-attached
// direct handlers (spreads, non-literal handler expressions) through addEvent.
// Wrapping those two in the signals attribution engine's `withInteraction`
// stamps every root write a handler performs with the event that caused it
// (`click on button#next "Next →"`) — what turns a transition hold or a hot
// scope into a per-interaction number. Every listener of one event joins one
// frame (the event is the engine's join key), so a hand-written listener that
// wraps itself in `dispatchAsInteraction` lands on the same record. Not
// covered: non-delegated events whose handler is a literal function (the
// compiler emits a bare `addEventListener` for those) and hand-written
// listeners that do not wrap themselves.

/** `button#next "Next →"`, `input[name=q]`, `a "Docs"` — what the user hit. */
function describeEventTarget(target) {
  if (!target || typeof target.tagName !== "string") return undefined;
  const tag = target.tagName.toLowerCase();
  let out = tag;
  if (target.id) out += `#${target.id}`;
  else if (typeof target.name === "string" && target.name) out += `[name=${target.name}]`;
  if (tag !== "input" && tag !== "textarea" && tag !== "select") {
    const text = (target.textContent || "").trim().replace(/\s+/g, " ");
    if (text) out += ` "${text.length > 30 ? text.slice(0, 29) + "…" : text}"`;
  }
  return out;
}

/**
 * The interaction's start on the `performance.now()` clock: the event's own
 * `timeStamp` — when the browser created it, before any queued task ran —
 * not the moment the handler was reached, so the wait the record measures
 * begins where the user's does. It is also the join key to the browser's
 * Event Timing entry for the same interaction (`PerformanceEventTiming
 * .startTime` equals it), which is how a consumer lines an interaction
 * record up with INP without a time-window guess. Guarded: an environment
 * that still stamps events with epoch milliseconds (jsdom, pre-2016
 * browsers) puts the value far past `performance.now()`, and a value from
 * the wrong clock is worse than none — the engine then defaults to now.
 */
function interactionStart(e) {
  const at = e.timeStamp;
  return typeof at === "number" && at >= 0 && at <= performance.now() ? at : undefined;
}

/**
 * Runs `fn` as a handler of the DOM event `e`, inside the interaction frame
 * the runtime opens for `e` — the one its own listeners for `e` run in. A
 * listener the runtime did not attach (a router's `document` click handler,
 * analytics, drag-and-drop) wraps its body in this, so its work joins the
 * same interaction record as the component handlers for the same event
 * instead of running outside one. In production builds this is `fn()`.
 *
 * Use it for listeners that respond to the user (`click`, `submit`,
 * `keydown`), not for passive ones (`mousemove`, `focusin` preloads), which
 * would each record an interaction.
 *
 * @example
 * ```ts
 * document.addEventListener("click", e =>
 *   dispatchAsInteraction(e, () => handleAnchorClick(e))
 * );
 * ```
 */
export function dispatchAsInteraction<T>(e: Event, fn: () => T): T;

export function dispatchAsInteraction(e, fn) {
  return "_SOLID_OBSERVE_"
    ? OBSERVE.attribution.withInteraction(
        { type: e.type, target: describeEventTarget(e.target), at: interactionStart(e), event: e },
        fn
      )
    : fn();
} /** Event-delegation plumbing (Portal/custom-root wiring). Integration plumbing. @internal */
export function getDelegatedRoot(node: MountableElement): MountableElement | undefined;

export function getDelegatedRoot(node) {
  while (node) {
    if (delegatedContainers.get(node)?.owners.has(node)) return node;
    node = parentOf(node);
  }
}

// Only a shadow root's `host` is its host: a form's `host` can be a control
// named "host", and an anchor's `host` is a string (#5365).
const shadowHost = node => (node.nodeType === 11 ? node.host : undefined);

// The delegated walk's next hop: a portal's mount host, the DOM parent, or a
// shadow root's host.
const parentOf = node => node._$host || node.parentNode || shadowHost(node);

function findOwner(node, state) {
  let distance = 0;
  while (node) {
    if (state.owners.has(node)) return { owner: node, distance };
    distance++;
    node = parentOf(node);
  }
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function setProperty(node: Element, name: string, value: any): void;

export function setProperty(node, name, value) {
  if ("_SOLID_DEV_") tagElement(node);
  if (
    isHydrating(node) &&
    !(name === "value" && value != null && node.nodeName === "SELECT" && !node.length)
  )
    return;
  // Stateful DOM properties (DOMWithState) route through here in hydratable
  // builds so the claim pass adopts pre-hydration user state instead of
  // clobbering it (#3182). <select value> remembers the value and
  // reapplies it when options arrive (a microtask only covers the same
  // turn — #3928), and input/textarea value/defaultValue clear on nullish
  // instead of stringifying (#2957). Checkbox/radio inputs need the value
  // attribute removed to restore their default submission value of "on".
  // Non-hydratable inline bindings still coalesce nullish values to "".
  const nodeName = node.nodeName;
  if ("_SOLID_DEV_") checkStatefulWrite(node, name, value);
  if (name === "value" && nodeName === "SELECT") writeSelectValue(node, value);
  else if (
    (name === "value" || name === "defaultValue") &&
    (nodeName === "INPUT" || nodeName === "TEXTAREA")
  ) {
    if (value == null && /^(checkbox|radio)$/.test(node.type)) node.removeAttribute("value");
    else node[name] = value ?? "";
  } else node[name] = value;
  if ("_SOLID_DEV_") recordStatefulWrite(node, name, value);
  reclaimAttribute(node, name);
}

/**
 * A stateful DOM property write (`input.value`, `input.checked`,
 * `option.selected`, `video.muted`, ...) from dev-compiled, non-hydratable
 * DOM output: exactly `node[name] = value`, which is what production
 * output inlines. The dev runtime checks it first and warns
 * (`UNCOMMITTED_INPUT_OVERWRITTEN`) when it re-applies an unchanged bound
 * value over an edit the user never committed to the signal. Production
 * compile output never imports it, so it tree-shakes away.
 *
 * @internal Compiler output only.
 */
export function setStatefulProperty(node: Element, name: string, value: any): void;
export function setStatefulProperty(node, name, value) {
  if ("_SOLID_DEV_") checkStatefulWrite(node, name, value);
  node[name] = value;
  if ("_SOLID_DEV_") recordStatefulWrite(node, name, value);
}

/**
 * An event handler expression from dev-compiled DOM output (#1742):
 * `onClick={props.onClick}` compiles to `strictHandler(() => props.onClick)`
 * where production output inlines `props.onClick`. A handler is bound once,
 * where its element is created, so a reactive read in the expression is a
 * mistake: dev warns `STRICT_READ_UNTRACKED` (a pending async read throws
 * `PENDING_ASYNC_UNTRACKED_READ`). The read still tracks, so dev re-mounts
 * on a change exactly as production does. Production compile output never
 * imports it, so it tree-shakes away.
 *
 * @internal Compiler output only.
 */
export function strictHandler<T>(fn: () => T): T;
export function strictHandler(fn) {
  return "_SOLID_DEV_" ? strictReadTracked(fn) : fn();
}

// === Element claims ===
//
// Compiled DOM output claims navigation-relevant elements (`a[href]`,
// `form[action]`) once, at mount, via `claimElement` — AFTER the element's
// initial attributes are applied, so a handler sees the anchor it will
// manage (#3923): a fully static element is claimed as soon as it is
// created, an element with dynamic bindings at the tail of the render
// effect that applies them (its first run — synchronous at creation, or the
// landing's when the mount is held), an element carrying a spread after the
// spread's first application. Afterwards the write sites the compiler owns
// (binding effects and spread assigns — `setAttribute`, `setAttributeNS`,
// `setProperty`, the spread's property path) re-invoke the same handlers when
// an attribute a consumer declared (`registerElementClaim`'s `attributes`,
// `href`/`action` by default) is written — handlers must be idempotent.
// Writes before the mount claim never re-claim: the claim that follows sees
// them, so one mount is one claim. Dormant by design: with no handler
// registered every hook is a null check, so apps without a consumer (e.g. a
// router's link-state layer) pay nothing at runtime.
//
// Handlers run under the reactive owner the element was created with —
// consumers scope their per-element state and cleanup through their own
// reactive system (e.g. onCleanup), not through this hook. A claim that
// trails a render effect's first run receives that owner explicitly
// (compiled output captures it at creation), since the effect's callback
// runs ownerless when the mount lands from a held flush.
let claimHandlers = null;
// Per registered handler, the attribute names whose writes re-claim — the
// write sites consult their union (a handful of names across one or two
// consumers; scanned, not indexed).
const claimAttributeSets = [];

// The live handler list is mirrored onto a registered symbol so the frame
// runtime — deliberately importless in both directions, like the FRAME
// brand — sweeps serialized server content against the SAME registry, even
// when the two land in separately bundled copies of this module.
const CLAIM_SEAM = Symbol.for("solid.element-claims");

/**
 * Options for `registerElementClaim`.
 * @internal
 */
export type ElementClaimOptions = {
  /**
   * Attribute names whose compiler-owned writes re-claim an already claimed
   * element, as plain names: `href` covers the `href` attribute, the
   * `prop:href` property path and the `xlink:href` namespaced path alike.
   * Defaults to `["href", "action"]`. The write sites consult the union of
   * every registered consumer's set.
   */
  attributes?: readonly string[];
}; /**
 * Register a consumer for compiler-emitted element claims. Compiled DOM
 * output claims navigation-relevant elements (`a[href]`, `form[action]`)
 * once at mount, after their initial attributes are applied — so a handler
 * sees the element's final initial attributes and is told about one mount
 * exactly once. Afterwards compiler-owned writes to an attribute in the
 * consumer's declared set (`options.attributes`, default `href`/`action`;
 * `prop:href` and `xlink:href` map to `href`) re-invoke the handlers — so
 * handlers must be idempotent and must check the element's relevance
 * themselves. Handlers run under the reactive owner the element was created
 * with; scope per-element state and cleanup through your own reactive
 * system. Dormant until registered — without a handler the emitted claims
 * are null checks. Returns an unregister function.
 *
 * Integration plumbing (routers register the consumer); not meant for
 * application code.
 * @internal
 */
export function registerElementClaim(
  handler: (element: Element) => void,
  options?: ElementClaimOptions
): () => void;

/**
 * Register a consumer for compiler-emitted element claims. Returns an
 * unregister function.
 */
export function registerElementClaim(handler, options) {
  (claimHandlers || (claimHandlers = globalThis[CLAIM_SEAM] = [])).push(handler);
  claimAttributeSets.push(options?.attributes || ["href", "action"]);
  return () => {
    const index = claimHandlers.indexOf(handler);
    if (index > -1) {
      claimHandlers.splice(index, 1);
      claimAttributeSets.splice(index, 1);
    }
  };
}

/** Fire every handler in `handlers` on `node`. */
function runClaimHandlers(handlers, node) {
  for (let i = 0; i < handlers.length; i++) handlers[i](node);
}

// Compiler-owned attribute writes land here after the DOM write: once an
// element has had its mount claim (`_$claimed`), a write to a declared
// attribute re-claims it. `name` is the name as the write site has it —
// plain, `prop:` stripped on the property path, qualified on the namespaced
// path — and the declared names are plain, so a qualified name is looked up
// by its local part (`xlink:href` re-claims as `href`; a plain name slices
// from 0, which hands back the same string). The registry check comes first
// on purpose: `claimHandlers` is only ever assigned by `registerElementClaim`,
// so an app without a consumer (the registration tree-shaken) has the bundler
// fold this — and `claimElement` — to nothing; the dormant path costs no
// bytes and no reads.
function reclaimAttribute(node, name) {
  if (
    claimHandlers !== null &&
    node._$claimed &&
    claimAttributeSets.some(set => set.includes(name.slice(name.indexOf(":") + 1)))
  )
    runClaimHandlers(claimHandlers, node);
}

// Elements the claim contract covers, and the subtree sweep over them.
// Serialized server content (frame streams, adopted SSR ranges) becomes
// live DOM without per-element compiled creation code, so its producer
// claims whole subtrees at materialization instead. Claims fire
// indiscriminately per the attribute contract — filtering (external links,
// `download`, `target`, base paths) belongs to the consumer.
const CLAIMED_ELEMENTS = "a[href], form[action]"; /**
 * Sweep-claim every navigation-relevant element (`a[href]`, `form[action]`)
 * in `root` — the subtree equivalent of the per-element `claimElement`
 * compiled output emits, for content that becomes live DOM without compiled
 * creation code (frame streams, adopted SSR ranges). Dormant without a
 * registered consumer.
 *
 * Integration plumbing; not meant for application code.
 * @internal
 */
export function claimElementTree<T extends Node>(root: T): T;

/**
 * Sweep-claim every navigation-relevant element in `root` (an element or a
 * DocumentFragment) — the subtree equivalent of the per-element
 * `claimElement` compiled output emits. Dormant like every claim hook:
 * without a registered consumer this is one check and the selector never
 * runs.
 */
export function claimElementTree(root) {
  // Read through the seam (not the module-local) so a separately bundled
  // copy of this function still sees the registry consumers write to.
  const handlers = globalThis[CLAIM_SEAM];
  if (handlers === undefined || handlers.length === 0) return root;
  const isElement = root.nodeType === 1;
  if (!isElement && root.nodeType !== 11) return root;
  // A sweep is an explicit (re-)claim, never deduped against the mount mark —
  // it marks so later compiler-owned writes to a swept element re-claim.
  if (isElement && root.matches(CLAIMED_ELEMENTS)) {
    root._$claimed = true;
    runClaimHandlers(handlers, root);
  }
  const found = root.querySelectorAll(CLAIMED_ELEMENTS);
  for (let i = 0; i < found.length; i++) {
    found[i]._$claimed = true;
    runClaimHandlers(handlers, found[i]);
  }
  return root;
} /**
 * Claim `node` for registered consumers (see `registerElementClaim`): the
 * element's mount claim, once per element — a second call is a no-op.
 * Emitted by the compiler after the element's initial attributes are
 * applied: at creation for a static element, at the tail of its binding
 * effect otherwise, where `owner` is the reactive owner captured at
 * creation (the effect's callback runs ownerless when a held mount lands)
 * and the handlers run under it.
 * @internal
 */
export function claimElement<T extends Element>(node: T, owner?: Owner | null): T;

/**
 * Claim `node` for registered consumers, once. Emitted by the compiler
 * after the element's initial attributes are applied; the spread runtime
 * calls it after a spread's first application.
 */
export function claimElement(node, owner) {
  if (claimHandlers !== null && !node._$claimed) {
    node._$claimed = true;
    if (owner === undefined) runClaimHandlers(claimHandlers, node);
    else runWithOwner(owner, () => runClaimHandlers(claimHandlers, node));
  }
  return node;
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function setAttribute(node: Element, name: string, value: string): void;

export function setAttribute(node, name, value) {
  if ("_SOLID_DEV_") {
    tagElement(node);
    if (typeof value === "function" && name.startsWith("on")) lowercaseEventAttribute(name, node);
  }
  if (isHydrating(node)) return;
  const selectMultiple = name === "multiple" && node.localName === "select";
  if (value == null || value === false) node.removeAttribute(name);
  else {
    node.setAttribute(name, value === true ? "" : value);
    // A dynamic `multiple` reaches the select only after its options were
    // parsed under single-select rules, which keep just the last `selected`
    // option. On the first truthy write restore the parser's multi-select
    // selectedness from the options' defaults so an initially-true
    // expression matches the static attribute (#3179). Later toggles keep
    // the live selection state, exactly like toggling the attribute on
    // static markup.
    if (selectMultiple && !node._$multiple) {
      const options = node.options;
      for (let i = 0; i < options.length; i++) {
        if (options[i].defaultSelected) options[i].selected = true;
      }
    }
  }
  if (selectMultiple) node._$multiple = true;
  // Frozen contract with compiled output: a claimed element's attributes can
  // only change through compiler-owned write paths, which land here — so
  // one recheck at this site keeps claim consumers fresh with no observers.
  reclaimAttribute(node, name);
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function setAttributeNS(node: Element, namespace: string, name: string, value: string): void;

export function setAttributeNS(node, namespace, name, value) {
  if ("_SOLID_DEV_") tagElement(node);
  if (isHydrating(node)) return;
  // removeAttributeNS takes the local name; setAttributeNS accepts the qualified form.
  if (value == null || value === false)
    node.removeAttributeNS(namespace, name.indexOf(":") > -1 ? name.split(":").pop() : name);
  else node.setAttributeNS(namespace, name, value === true ? "" : value);
  // The qualified name: the declared set carries each name's namespaced
  // forms too (`xlink:href` re-claims as `href`), so this site stays as
  // cheap as the plain one.
  reclaimAttribute(node, name);
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function className(node: Element, value: JSX.ClassValue, prev?: JSX.ClassValue): void;

export function className(node, value, prev) {
  if ("_SOLID_DEV_") tagElement(node);
  // Numbers stringify like the compiler's static output (`class={1}`
  // inlines as `class="1"` in the template) so static and dynamic forms of
  // the same ClassValue behave identically (#3189).
  if (typeof value === "number") value = "" + value;
  if (typeof prev === "number") prev = "" + prev;
  if (isHydrating(node)) {
    // Seed applied state without touching the claimed DOM so later in-place
    // mutations can still be diffed after hydration completes.
    node._$classes = value && typeof value === "object" ? classListToObject(value) : undefined;
    return;
  }
  if (value == null || value === false) {
    if (prev || node._$classes) {
      node.removeAttribute("class");
      node._$classes = undefined;
    }
    return;
  }
  if (typeof value === "string") {
    if (node._$classes) node._$classes = undefined;
    value !== prev && node.setAttribute("class", value);
    return;
  }
  // Track classes applied by className() itself. value/prev are user-owned
  // and may be the same object on shared-effect reruns.
  let applied;
  if (typeof prev === "string") {
    applied = {};
    node.removeAttribute("class");
  } else applied = node._$classes || classListToObject(prev || {});
  value = classListToObject(value);
  const classKeys = Object.keys(value);
  const prevKeys = Object.keys(applied);
  let i, len;
  for (i = 0, len = prevKeys.length; i < len; i++) {
    const key = prevKeys[i];
    if (!key || key === "undefined" || hasOwn.call(value, key)) continue;
    node.classList.remove(key);
  }
  for (i = 0, len = classKeys.length; i < len; i++) {
    const key = classKeys[i],
      classValue = !!value[key];
    if (!key || key === "undefined" || applied[key] === classValue || !classValue) continue;
    node.classList.add(key);
  }
  node._$classes = value;
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function addEvent(
  node: Element,
  name: string,
  handler: EventListener | EventListenerObject | (EventListenerObject & AddEventListenerOptions),
  delegate: boolean
): EventListener | EventListenerObject | void;

export function addEvent(node, name, handler, delegate) {
  if (delegate) {
    const key = EVENT_KEY + name;
    let data;
    if (Array.isArray(handler)) {
      data = handler[1];
      node[key] = handler[0];
    } else node[key] = handler;
    node[`${key}Data`] = data;
    return;
  }
  if (Array.isArray(handler)) {
    const handlerFn = handler[0];
    const listener = "_SOLID_OBSERVE_"
      ? e => dispatchAsInteraction(e, () => handlerFn.call(node, handler[1], e))
      : e => handlerFn.call(node, handler[1], e);
    // Keep authored identity on this attachment's wrapper, never on the
    // shared element where another spread/root/direct listener could replace it.
    listener[$$EVENT_TUPLE] = handler;
    node.addEventListener(name, listener);
    return listener;
  }
  if ("_SOLID_OBSERVE_" && typeof handler === "function") {
    // Observe/dev wrap plain function listeners for provenance; the wrapper is
    // what the caller gets back, so removal by the returned identity still works.
    // Listener objects keep their identity (their options object rides along
    // on the attach call and must match on removal).
    const listener = e => dispatchAsInteraction(e, () => handler.call(node, e));
    node.addEventListener(name, listener);
    return listener;
  }
  node.addEventListener(name, handler, typeof handler !== "function" && handler);
  return handler;
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function style(
  node: Element,
  value: { [k: string]: string },
  prev?: { [k: string]: string }
): void;

export function style(node, value, prev) {
  if ("_SOLID_DEV_") tagElement(node);
  // Hydration is a claim pass: the server-rendered inline style stays
  // authoritative, consistent with class/attribute bindings (#3180). The
  // first post-hydration update diffs against the hydration-time value
  // (threaded through `prev` by the compiled effect / spread bookkeeping),
  // so properties that actually change apply and dropped ones are removed.
  if (isHydrating(node)) return;
  if (!value) {
    if (prev || node._$styles) {
      setAttribute(node, "style");
      node._$styles = undefined;
    }
    return;
  }
  const nodeStyle = node.style;
  if (typeof value === "string") {
    node._$styles = undefined;
    return (nodeStyle.cssText = value);
  }
  if (typeof prev === "string") {
    nodeStyle.cssText = "";
    prev = undefined;
  }
  // Track declarations applied by style() itself. value/prev are user-owned
  // and may be the same object on shared-effect reruns.
  let applied = node._$styles;
  if (!applied) {
    // seed from prev so direct callers that track their own previous value
    // still get removals on their first call here
    applied = node._$styles = prev ? { ...prev } : {};
  }
  let v, s;
  for (s in applied) {
    if (!hasOwn.call(value, s) || value[s] == null) {
      nodeStyle.removeProperty(s);
      delete applied[s];
    }
  }
  // Diff against applied state so in-place mutations are detected without
  // rewriting unchanged DOM styles.
  for (s in value) {
    if (!hasOwn.call(value, s)) continue;
    v = value[s];
    if (v != null && v !== applied[s]) {
      nodeStyle.setProperty(s, v);
      applied[s] = v;
    }
  }
}

/** Compiler-emitted primitive; not for hand-written code. @internal
 *
 * Read an object-valued `style` / `class` binding ONE layer deep, TRACKED, in
 * the compute half of its effect. (Not solid-js's `snapshot()`, which is a
 * deep, untracked structural copy.) `style()` and `className()` enumerate their object in the
 * effect's untracked commit phase, so a proxy-backed object (a store
 * sub-object, merged props) was identity-reactive only: in-place key
 * mutations never re-applied and every leaf read tripped
 * STRICT_READ_UNTRACKED in dev. The compiler wraps the compute value of a
 * non-inline `style={expr}` / `class={expr}` in this; spread() applies it to
 * those two keys as it copies. Inline literals never get here — they compile
 * per property. Identity passthrough for strings and plain objects (a fresh
 * literal is already the compute's own); a proxy is copied with ONE
 * `ownKeys` trap (its own trap keeps the key set tracked) plus one tracked
 * read per key; a clsx-style class array is re-mapped element-wise (className
 * allocates for an array anyway; measured at parity).
 *
 * The proxy's keys are read with `Reflect.ownKeys` directly — the keys
 * `sourceKeys(value, SOURCE_PROXY)` returns by definition (`leafOf` is
 * the identity for a proxy kind; `leafKeys` answers a proxy with one
 * `ownKeys` trap) — rather than through `sourceKeys`, whose kind argument is
 * a runtime value: calling it here retained the merge/omit view walkers
 * (`collectKeys`, `mergeKeysOf`, `hiddenByAny`, …, ≈ 1.1 KB minified) on
 * every compiled page with a dynamic `class`/`style`, reached by nothing
 * (hydration-split-measured.md, candidate (e)). `spread()` still reads its
 * sources through `sourceKeys`, so a page with an element spread keeps them. */
export function readShallow(value: unknown): unknown;
export function readShallow(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(readShallow);
  if (value[$PROXY] !== value) return value;
  const keys = Reflect.ownKeys(value);
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (typeof k === "string") out[k] = value[k];
  }
  return out;
}

/** Compiler-emitted primitive; not for hand-written code. @internal */
export function setStyleProperty(node: Element, name: string, value: any): void;

export function setStyleProperty(node, name, value) {
  if ("_SOLID_DEV_") tagElement(node);
  // Same hydration adoption contract as style() (#3180): the compiled
  // per-property effect dedupes against the previous compute value, so the
  // first actual change after hydration writes through.
  if (isHydrating(node)) return;
  value != null ? node.style.setProperty(name, value) : node.style.removeProperty(name);
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function spread(
  node: Element,
  sources: unknown[],
  skipChildren?: Boolean,
  skip?: (key: string) => boolean,
  name?: string,
  loc?: string
): void;
export function spread<T>(
  node: Element,
  accessor: T,
  skipChildren?: Boolean,
  skip?: (key: string) => boolean,
  name?: string,
  loc?: string
): void;

// At most TWO reactive nodes per element (#3388) — one when nothing flows
// through `children`:
//
// - The children `insert` effect stays separate. It OWNS the child subtree:
//   components, memos and effects created while the children getter runs are
//   disposed when it reruns, so folding it into the attribute effect would
//   tear the children down and rebuild them on every attribute change. When
//   the source is a plain object (no accessor, no proxy) whose `children` is
//   a data property, the value is inserted directly — `insert` with a
//   non-function creates no effect at all. Compiled JSX children are getters
//   and keep the effect path.
// - `ref` FOLDS into the attribute effect. It is collected with the other
//   props in the compute half and applied in the commit half only when its
//   identity differs from the last applied one (`prevProps.ref`, recorded by
//   assign()). `ref()` runs the callback as a render effect's callback runs
//   (`runRefCallback`, #4761 / #4767): untracked, owning nothing — creating a
//   primitive in it is an error in dev, and the commit half runs with no
//   owner — so the effect rerunning has nothing of the ref's to dispose;
//   that is what makes the fold safe. A born-held staged memo read there by a
//   ref born into that hold serves the staged value (#4767; A19 would throw
//   NotReadyError and park the hold). A ref outside the hold must not (F-7).
//
// Sources. A single source is an object, a merge() result or a bare
// accessor. A lone reactive spread compiles to its accessor directly: merging
// one source is pure overhead, and the mergeProps memo would consume a
// hydration id the server-side fast path never allocates (#3105). The
// accessor resolves inside each tracking scope instead. A nullish source
// (`{...props()}` where the optional props are absent, or no source at all)
// is an empty spread: attributes applied by the previous value are removed,
// nothing throws (#3297).
//
// An ARRAY of sources is the union of their own string keys, later sources
// winning per key (Object.assign / merge()'s contract); only the winning
// source's value is read, so a shadowed getter never runs. A function source
// is called inline in the compute half, tracked, once per run — NO memo and
// so NO hydration id, matching the server's `ssrElement` array form. Nullish
// sources are skipped. `skip(key)` → the key is never read nor applied.
//
// `name` is the element's tag as written, emitted by the compiler under
// `sourceNames.bindings`; the attribute effect is labelled `<tag>.spread`
// and the children insert `<tag>.children`, like a compiled hole's. Dev and
// observe runtimes carry the labels — through `spreadName` (render.ts),
// which `effect` and `insert` read while this body runs, so no call site
// below changes shape and production is byte-identical without them. `loc`
// (the `locations` kind, one more trailing argument) rides the same way.
export function spread(node, props, skipChildren, skip, name, loc) {
  if ("_SOLID_OBSERVE_" && name !== undefined) {
    const outer = spreadName;
    const outerLoc = spreadLoc;
    setSpreadName(name, loc);
    try {
      return spread(node, props, skipChildren, skip);
    } finally {
      setSpreadName(outer, outerLoc);
    }
  }
  const prevProps = {};
  // Claim contract: an `a`/`form` carrying a spread is a claim target (the
  // spread may carry its `href`/`action`), claimed after the first
  // application under the owner it is created with — `claimElement` is
  // once-per-element, so a rerun costs one check. The compiler emits no
  // claim for a spread element; this is its mount claim. Registry check
  // first so an app without a consumer folds this away (see
  // `reclaimAttribute`).
  const owner =
    claimHandlers !== null && (node.localName === "a" || node.localName === "form")
      ? getOwner()
      : undefined;
  // #4872: whether the run read past a held write (`heldRead`, after the
  // reads). A stateful prop skips an unchanged write then, as in a compiled
  // grouped effect; the hold's landing re-runs the spread.
  let held = 0;
  const apply = newProps => {
    const r = newProps.ref;
    if (r !== prevProps.ref && (typeof r === "function" || Array.isArray(r))) ref(() => r, node);
    spreadHeld = held;
    assign(node, newProps, true, prevProps, true);
    spreadHeld = 0;
    if (owner !== undefined) claimElement(node, owner);
  };
  const read = fn => () => {
    const p = fn();
    held = heldRead();
    return p;
  };
  if (Array.isArray(props)) {
    effect(
      read(() => collectSources({}, props, undefined, skip)),
      apply
    );
    if ("_SOLID_DEV_") unscopedByDesign = node;
    if (!skipChildren && !(skip !== undefined && skip("children")))
      insert(node, () => {
        for (let i = props.length - 1; i >= 0; i--) {
          const s = resolveSource(props[i]);
          if (s && entryHas(s, "children")) return entryGet(s, "children");
        }
      });
    if ("_SOLID_DEV_") unscopedByDesign = null;
    return prevProps;
  }
  const collect = () => {
    const source = resolveSource(props);
    const newProps = {};
    // A merge() proxy is read through its SOURCES, not through the proxy: a
    // spread mixed with other attributes compiles to
    // `spread(el, merge(statics, () => rest))`, and going through the proxy
    // costs merge's `keys()` (a Set plus an own-enumerable scan of every
    // source) and then, per key, a right-to-left `in` walk of the sources.
    // The union of own string keys with later sources overriding earlier
    // — Object.assign order, merge's own contract — is all a spread needs.
    // An omit() proxy likewise is read through its VIEW RECORD — its source
    // walked directly with the hidden keys filtered — never through its
    // traps (a descriptor trap per key, allocating, on every rerun).
    //
    // A view over plain objects only has a RESOLVED TABLE — key → owning
    // leaf, shadowing already applied — built once; on every rerun this
    // effect then does exactly what it did over an eager copy: one read per
    // key, no re-enumeration and no per-key walk of the later sources.
    const table = resolvedTable(source);
    if (table !== undefined) return collectTable(newProps, table, skip);
    if (source) {
      const view = viewOf(source);
      if (view instanceof OmitView) collectProps(newProps, view, SOURCE_OMIT, skip);
      else if (view !== undefined) collectSources(newProps, view.sources, view.kinds, skip);
      else collectProps(newProps, source, $PROXY in source ? SOURCE_PROXY : SOURCE_PLAIN, skip);
    }
    return newProps;
  };
  effect(read(collect), apply);
  if ("_SOLID_DEV_") unscopedByDesign = node;
  if (!skipChildren && !(skip !== undefined && skip("children")) && props) {
    if (typeof props !== "function" && hasStaticKeys(props)) {
      // A plain object's key set can't change reactively — nor can a
      // merge/omit view's over plain objects, and its descriptor trap tells
      // the truth about the owning leaf: no `children` key means nothing to
      // insert, a data property inserts its value with no effect, only a
      // getter needs the tracking scope. So `<Tag {...omit(props, "as")}>`
      // with static children costs no children effect either.
      const desc = Object.getOwnPropertyDescriptor(props, "children");
      if (desc !== undefined) {
        if (desc.get === undefined) insert(node, desc.value);
        else insert(node, () => props.children);
      }
    } else
      insert(node, () => {
        const source = resolveSource(props);
        return source && entryHas(source, "children") ? entryGet(source, "children") : undefined;
      });
  }
  if ("_SOLID_DEV_") unscopedByDesign = null;
  return prevProps;
}

// A resolved view table (see `resolvedTable`) into `out`: the owning leaf's
// value per key, children excluded, `skip` honored.
function collectTable(out, table, skip) {
  for (const [prop, leaf] of table) {
    if (typeof prop !== "string" || prop === "children") continue;
    if (skip !== undefined && skip(prop)) continue;
    const v = leaf[prop];
    out[prop] = prop === "style" || prop === "class" ? readShallow(v) : v;
  }
  return out;
}

function resolveSource(s) {
  return typeof s === "function" ? s() : s;
}

// `key in s` / `s[key]` for one resolved, non-null spread source: an omit()
// proxy answers from its view record (the filter, then its source), anything
// else — a plain object, a store, a merge() proxy — as itself.
function entryHas(s, key) {
  const view = viewOf(s);
  return view instanceof OmitView ? sourceHas(view, SOURCE_OMIT, key) : key in s;
}
function entryGet(s, key) {
  const view = viewOf(s);
  return view instanceof OmitView ? sourceGet(view, SOURCE_OMIT, key) : s[key];
}

// Layered sources into `out`. Every function source is resolved once, up
// front, and a merge() proxy among them contributes its flattened sources in
// place — each entry with its KIND (see `SourceKind`), so the per-key walk
// below asks nothing of a proxy but the read itself; keys are then collected
// left-to-right (Object.assign order — the order assign() applies them in,
// which `type`/`value`/`min`/`max` style pairs care about), and a key any
// LATER source has is skipped unread. `sourceHas` is merge()'s own
// resolution test, so a proxy source (store) answers through its `has` trap
// rather than a per-key descriptor trap, and an omit view answers from its
// filter.
function collectSources(out, sources, kinds, skip) {
  const resolved = [];
  const resolvedKinds = [];
  for (let i = 0; i < sources.length; i++)
    pushEntry(resolved, resolvedKinds, sources[i], kinds !== undefined ? kinds[i] : SOURCE_MEMO);
  for (let i = 0; i < resolved.length; i++)
    collectProps(out, resolved[i], resolvedKinds[i], skip, resolved, resolvedKinds, i + 1);
  return out;
}

// One source into the resolved entry lists. A known plain / omit-record /
// proxy entry (a merge's leaf) joins as is. Anything else — a function (the
// compiler's `() => rest`, merge's memo) resolved once — is classified: a
// merge() proxy contributes its leaves, an omit() proxy its record, a proxy
// is walked through its traps, and nothing nullish contributes at all.
function pushEntry(resolved, kinds, s, kind) {
  if (kind !== SOURCE_MEMO) {
    resolved.push(s);
    kinds.push(kind);
    return;
  }
  s = resolveSource(s);
  if (!s) return;
  const view = viewOf(s);
  if (view instanceof OmitView) {
    resolved.push(view);
    kinds.push(SOURCE_OMIT);
  } else if (view !== undefined) {
    const f = view.sources,
      k = view.kinds;
    for (let j = 0; j < f.length; j++) pushEntry(resolved, kinds, f[j], k[j]);
  } else {
    resolved.push(s);
    kinds.push($PROXY in s ? SOURCE_PROXY : SOURCE_PLAIN);
  }
}

// One layer of a spread source into `out`: own string keys, `children`
// excluded (it has its own insert), `ref` carried through for the commit
// half, object-valued style/class read HERE, tracked (see readShallow()).
// With `later` (the sources after this one, from index `from`), a key one of
// them defines is shadowed and never read here.
function collectProps(out, s, kind, skip, later?, laterKinds?, from?) {
  const keys = sourceKeys(s, kind);
  outer: for (let i = 0; i < keys.length; i++) {
    const prop = keys[i];
    if (typeof prop !== "string" || prop === "children") continue;
    if (skip !== undefined && skip(prop)) continue;
    if (later !== undefined)
      for (let j = from; j < later.length; j++)
        if (sourceHas(later[j], laterKinds[j], prop)) continue outer;
    const v = sourceGet(s, kind, prop);
    out[prop] = prop === "style" || prop === "class" ? readShallow(v) : v;
  }
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function dynamicProperty(props: unknown, key: string): unknown;

export function dynamicProperty(props, key) {
  const src = props[key];
  Object.defineProperty(props, key, {
    get() {
      return src();
    },
    enumerable: true
  });
  return props;
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function applyRef<T extends Element = Element>(
  r: ((element: NoInfer<T>) => void) | ((element: NoInfer<T>) => void)[],
  element: T
): void;

export function applyRef(r, element) {
  Array.isArray(r) ? r.flat(Infinity).forEach(f => f && f(element)) : r(element);
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function ref(
  fn: () => ((element: Element) => void) | ((element: Element) => void)[],
  element: Element
): void;

export function ref(fn, element) {
  const resolved = untrack(fn);
  if (resolved === undefined) return;
  // A render effect's callback at creation (#4761): untracked, in the
  // creating pass. Always through `runRefCallback` so a read of a born-held
  // staged memo by a ref born into that hold serves its staged value (#4767)
  // instead of throwing NotReadyError from the ownerless commit half. Dev
  // also stamps the effect-callback scope (primitive creation throws).
  runRefCallback(() => applyRef(resolved, element));
}

/** Compiler-emitted primitive; not for hand-written code. @internal */
export function scope<T extends () => any>(fn: T): T;

// Compiler tag for holes that can allocate hydration ids: the outer insert
// effect gets its own (non-transparent) id scope, mirroring the server's
// `scope()` owner. Keeps sibling ids stable no matter when the hole runs.
export function scope(fn) {
  fn.$s = true;
  return fn;
}

const SCOPE_OPTIONS = { scope: true };

// Dev CHECK: an unscoped hole built content on the enclosing id counter
// while hydrating, and that content missed its server-rendered keys —
// `UNSCOPED_HOLE_ALLOCATED_IDS` (diagnostics.ts; the server's `ssr()` hole
// loop runs its half). `insert`'s outer effect is transparent unless the
// compiler tagged the accessor (`$s`), so a bare function it was handed
// (`{renderHead}`) builds its content on the enclosing counter at statement
// time, where the server builds it in walk order — after the scoped holes
// that follow it reserved theirs. Allocation alone is not the finding (a
// function hole with nothing scoped after it lands on the same ids both
// sides); the client cannot see the server's template, so it reports the
// permutation it can observe: a key miss (`getNextElement`) inside the
// bracket. The snapshot is taken only while hydrating, for an untagged
// accessor, and outside a runtime children insert: `spread`'s is
// transparent BY DESIGN — the server's `ssrElement` evaluates the same
// children inline in the same position — and marks its element in
// `unscopedByDesign` for the duration of the (synchronous) first compute.
// Once per site: the owner labels, the element, the function name.
let unscopedByDesign = null;
let reportedHoleSites = null;
let hydrationKeyMisses = 0;
// Dev: whether any hydration walk asked for a key (claim or miss) since the
// last hydrate() — non-hydratable client code never does.
let hydrationWalked = false;
function unscopedHoleSnapshot(accessor, parent) {
  if (
    accessor.$s ||
    !sharedConfig.hydrating ||
    parent === unscopedByDesign ||
    sharedConfig.devPeekNextContextId === undefined
  )
    return undefined;
  return { next: sharedConfig.devPeekNextContextId(), misses: hydrationKeyMisses };
}
function checkUnscopedHole(snapshot, accessor, parent) {
  if (snapshot === undefined || hydrationKeyMisses === snapshot.misses) return;
  const after = sharedConfig.devPeekNextContextId();
  if (after === snapshot.next) return;
  let site = parent.nodeName + "|" + accessor.name;
  for (let o = getOwner(); o !== null; o = o._parent) if (o._name) site = o._name + "|" + site;
  if ((reportedHoleSites || (reportedHoleSites = new Set())).has(site)) return;
  reportedHoleSites.add(site);
  unscopedHoleAllocatedIds(snapshot.next, after, accessor.name ? { name: accessor.name } : {});
}

// Hydration-time behaviors reached from the hot insert/event paths, installed
// by hydrate() so client-only bundles shake the implementations. Call sites
// guard on the null slot; only hydrate() can assign it (#2883). Rollup folds
// the guards away entirely in CSR bundles; esbuild keeps the ~30-byte residue
// but drops these bodies once nothing else references them.
let hydrationRt = null;
// The `<select value>` reapply hook (`writeSelectValue`, below); declared
// ahead of its readers so a bundle with no select binding folds the guard.
let selectInsert = null;
// The `host` option's tagging (`tagHost`, below); only Portal installs it, so
// a bundle without a Portal folds the guards in `insert`.
let hostRt = null;
/** Integration plumbing for Portal. @internal */
export function installHostTagging() {
  hostRt = tagHost;
}
/**
 * Dev CHECK, hydration: an insert claims a server-rendered element that is
 * not its parent's child. The server wrote the element inside `parent`, as
 * the JSX nests it, but the nesting is invalid HTML and the browser's parser
 * rebuilt the tree: a `<div>` closes an open `<p>`, an `<a>` closes an open
 * `<a>`, a `<tr>` directly in a `<table>` gets an implied `<tbody>`. The
 * compiler rejects these inside one template; across a component boundary
 * only hydration sees them. The claimed node stays where the parser put it,
 * so the page differs from a client render, and an insert that owns
 * `parent`'s children cannot update a node that sits elsewhere (#4875).
 * Warns once per parent. Lives in the client entry: the server never
 * hydrates.
 */
function checkParserMoved(parent: Element, node: Element): void {
  const at = node.parentNode as Element | null;
  if (!at || at === parent || (parent as any).$$nest) return;
  (parent as any).$$nest = 1;
  // A wrapper the parser added carries no hydration key (the server never
  // wrote it): the implied <tbody>.
  const wrapped = at.parentNode === parent && !at.hasAttribute("_hk");
  const p = `<${parent.localName}>`,
    n = `<${node.localName}>`;
  devCheck({
    code: "INVALID_HTML_NESTING",
    kind: "render",
    severity: "warn",
    message:
      `[INVALID_HTML_NESTING] The server rendered ${n} inside ${p}, which HTML does not ` +
      `allow there, and the browser's parser ` +
      (wrapped
        ? `wrapped it in a <${at.localName}> it added`
        : `moved it: it now sits in <${at.localName}>`) +
      `. Hydration keeps the parser's tree, so the page differs from a client render and ` +
      `Solid cannot update ${n} through ${p} (a removed node stays, a new one lands ` +
      `elsewhere). The nesting usually spans a component boundary, which the compiler ` +
      `cannot check. ` +
      (wrapped
        ? `Write the <${at.localName}> yourself: \`${p}<${at.localName}>…</${at.localName}></${parent.localName}>\`.`
        : `Change the outer element (a <div> for a <p> that holds blocks), or move ${n} out ` +
          `of ${p}.`),
    data: { parent: parent.localName, child: node.localName, found: at.localName }
  });
}

export function installHydrationRuntime() {
  hydrationRt = {
    // insert(): claim the parent's childNodes as the initial current on
    // hydration, dropping server text-hole separators.
    claimInitial(parent, multi, initial) {
      if (isHydrating(parent)) {
        if (!multi && initial === undefined && parent)
          initial = collectClaimNodes(parent.childNodes, true);
        else if (Array.isArray(initial)) collectClaimNodes(initial);
      }
      return initial;
    },
    // A streamed `$df` fragment swap replaces a hole's region out from under
    // its bookkeeping (Loading fallback claimed during hydration, settled
    // content swapped in later). When the tracked nodes are gone
    // mid-hydration, re-claim the live region so the content pass can match
    // loose text positionally — elements recover through the registry, text
    // only has position. The region is `parent`'s children, or for
    // marker-bounded holes the nodes back to the matching `<!--$-->` start.
    // A sole primitive (text the claim kept raw: a `<Loading>`'s string or
    // number fallback, `0` included; only a markerless hole holds one)
    // tracks no node, so it cannot tell a swap happened: the region is
    // re-claimed (#4374).
    reclaimRegion(current, parent, marker) {
      if (!sharedConfig.hydrating || current == null || !parent.isConnected) return current;
      // A swap can take a middle node of the region, past a live head (#4807).
      if (Array.isArray(current) ? current.every(n => !n || n.isConnected) : current.isConnected)
        return current;
      let nodes;
      if (marker) {
        nodes = [];
        let node = marker.previousSibling,
          depth = 0;
        while (node) {
          if (node.nodeType === 8) {
            const v = node.nodeValue;
            if (v === "/") depth++;
            else if (v === "$") {
              if (depth === 0) break;
              depth--;
            }
          }
          nodes.unshift(node);
          node = node.previousSibling;
        }
      } else return collectClaimNodes(parent.childNodes, true);
      return collectClaimNodes(nodes);
    },
    // eventHandler(): replayed server events are deduped against the live
    // event queue during hydration.
    dedupEvent(e) {
      return !!(
        sharedConfig.registry &&
        sharedConfig.events &&
        sharedConfig.events.find(([el, ev]) => ev === e)
      );
    }
  };
}

// Drop the `<!--!$-->` text-hole separators the server emits so adjacent
// text nodes stay individually claimable. Compact captured arrays in place;
// copy live child nodes in one pass.
// A pending boundary's placeholder scaffolding — `<template id="pl-X">` and
// its `<!--pl-X-->` end marker — is excluded from the claim array but KEPT in
// the DOM (the $df swap still needs it). While the boundary is pending its
// fallback hydrates into the region between the two; counting the scaffolding
// shifted every positional text claim, so the fallback's reactive text never
// adopted the server node and updates appended beside it as permanent debris
// (solidjs/solid#2936).
function collectClaimNodes(nodes, live = false) {
  const out = live ? [] : nodes;
  let write = 0;
  for (let read = 0, length = nodes.length; read < length; read++) {
    const node = nodes[read];
    const type = node.nodeType;
    if (type === 8 && node.nodeValue === "!$") {
      node.remove();
      // The live list shifts, while a captured marker array stays fixed.
      if (live) {
        read--;
        length--;
      }
    } else if (!isPlaceholderScaffolding(node, type)) {
      out[write++] = node;
    }
  }
  out.length = write;
  return out;
}

// A pending boundary's placeholder scaffolding — `<template id="pl-X">` and
// its `<!--pl-X-->` end marker — is excluded from claim arrays but kept in
// the DOM (see collectClaimNodes).
function isPlaceholderScaffolding(node, t) {
  return t === 8
    ? node.nodeValue.startsWith("pl-")
    : t === 1 && node.localName === "template" && node.id.startsWith("pl-");
}

/**
 * Compiler-emitted primitive; not for hand-written code.
 * @internal
 */
export function insert<T>(
  parent: MountableElement,
  accessor: (() => T) | T,
  marker?: Node | null,
  init?: JSX.Element,
  options?: {
    /**
     * Live accessor for the slot's logical host in the source tree (portals).
     * Each top-level node the slot manages is tagged with a `_$host` getter
     * backed by this accessor so delegated events retarget correctly.
     */
    host?: () => Node | null;
    /** Defer the insert effect to the queue instead of running it inline. */
    schedule?: boolean;
    /**
     * Label for the hole's render effects (the outer and, for a nested
     * accessor, the inner unwrapping effect) — the compiler emits the parent
     * tag as written under `sourceNames.bindings` (`div.children`). Dev and
     * observe runtimes carry it on the node; production ignores it.
     */
    name?: string;
    /**
     * Source location of the hole (`src/App.tsx:14:7`, root-relative
     * `file:line:col`) — the compiler's `sourceNames` `locations` kind. Dev
     * and observe runtimes carry it on the node for console reports and
     * diagnostic events; production ignores it.
     */
    loc?: string;
  }
): JSX.Element;

export function insert(parent, accessor, marker, current, options) {
  // Inside a labelled `spread` (see there): the children insert is
  // `<tag>.children`, taken before `effect` would label it `<tag>.spread`.
  if (
    "_SOLID_OBSERVE_" &&
    spreadName !== undefined &&
    (options === undefined || options.name === undefined)
  )
    options = { ...options, name: spreadName + ".children", loc: spreadLoc };
  const multi = marker !== undefined;
  if (multi && !current) current = [];
  if (hydrationRt !== null) current = hydrationRt.claimInitial(parent, multi, current);
  if (typeof accessor !== "function") {
    accessor = normalize(accessor, current, multi, true);
    if (typeof accessor !== "function") {
      insertExpression(parent, accessor, current, marker);
      hostRt !== null && options && options.host && hostRt(accessor, options.host);
      return;
    }
  }
  if (multi && current.length === 0) {
    const placeholder = document.createTextNode("");
    parent.insertBefore(placeholder, marker);
    current = [placeholder];
  }
  // Whether a compute of this insert has produced a value before. Not read
  // off `prev`: a single-child hole's normalized value is `undefined` when it
  // rendered nothing, which looked like a first run, so content arriving
  // there later ran its inner effect inline — mid-compute, ahead of a hold.
  let ran = false;
  effect(
    () => {
      if (hydrationRt !== null) current = hydrationRt.reclaimRegion(current, parent, marker);
      // Dev: bracket an unscoped accessor's evaluation while hydrating — a
      // scoped one owns its ids; this effect is transparent, so anything an
      // unscoped one builds takes ids from the enclosing counter, and a key
      // miss inside the bracket is the permutation. Checked again after the
      // inner effect below, whose synchronous first compute unwraps an
      // accessor that returned a function (one report per site).
      const devNext = "_SOLID_DEV_" ? unscopedHoleSnapshot(accessor, parent) : undefined;
      const value = normalize(accessor(), current, multi, true);
      if ("_SOLID_DEV_") checkUnscopedHole(devNext, accessor, parent);
      const again = ran;
      ran = true;
      if (typeof value !== "function") return value;
      // The child-resolution pass must track every row's resolved child, so
      // its width is the list's, not a coarse read: dev marks it `_wide`
      // (exempt from WIDE_SCOPE_DEPS, never from HUGE_FAN_IN). Dev only, like
      // `_plumbing`: signals' observe artifact mangles `_` option names.
      // After the first compute, the inner effect's first run is scheduled
      // into the effect phase, where a held frame's runs wait for its commit.
      const innerOptions =
        again && !(options && options.schedule) ? { ...options, schedule: true } : options;
      effect(
        () => (
          hydrationRt !== null && (current = hydrationRt.reclaimRegion(current, parent, marker)),
          normalize(value, current, multi)
        ),
        inner => {
          current = insertExpression(parent, inner, current, marker);
          hostRt !== null && options && options.host && hostRt(current, options.host);
        },
        "_SOLID_DEV_" ? { ...innerOptions, _wide: true } : innerOptions
      );
      if ("_SOLID_DEV_") checkUnscopedHole(devNext, accessor, parent);
      return INNER_OWNED;
    },
    value => {
      if (value === INNER_OWNED) return;
      current = insertExpression(parent, value, current, marker);
      hostRt !== null && options && options.host && hostRt(current, options.host);
    },
    // Only the OUTER effect takes the scope — the inner unwrapping effect
    // stays transparent so content ids keep a fixed depth per hole.
    accessor.$s ? (options ? { ...options, scope: true } : SCOPE_OPTIONS) : options
  );
} /** Compiler-emitted primitive; not for hand-written code. @internal */
export function assign(
  node: Element,
  props: any,
  skipChildren?: Boolean,
  prevProps?: any,
  skipRef?: Boolean
): void;

export function assign(node, props, skipChildren, prevProps = {}, skipRef = false) {
  if ("_SOLID_DEV_") tagElement(node);
  const nodeName = node.nodeName;
  props || (props = {});
  for (const prop in prevProps) {
    if (!(prop in props)) {
      // A removed key is released once: its null stays in prevProps, so a
      // later run of the spread doesn't write it again (#5268). A stateful
      // prop would otherwise clear the user's input on every spread change.
      if (prop === "children" || prevProps[prop] === null) continue;
      prevProps[prop] = assignProp(node, prop, null, prevProps[prop], skipRef, nodeName);
    }
  }
  for (const prop in props) {
    if (prop === "children") {
      if (!skipChildren) insertExpression(node, normalize(props.children, undefined, false));
      continue;
    }
    prevProps[prop] = assignProp(node, prop, props[prop], prevProps[prop], skipRef, nodeName);
  }
}

// ---- Asset Registry ----
//
// Ref-counted client-side ownership of shared document assets. Consumers
// (routers, lazy wrappers, metadata components) acquire an asset when content
// that needs it mounts and release it on cleanup; the element is created — or
// an SSR/stream-emitted one adopted — on the first acquire and removed
// shortly after the last release. The removal grace period lets quick
// release/re-acquire cycles (route transitions sharing CSS) reuse the live
// element instead of flashing unstyled content while it reloads.
//
// Descriptor forms:
//   { type: "style", href, attrs? }               → <link rel="stylesheet">
//   { type: "inline-style", id, content?, attrs? } → <style data-asset={id}>
//   { type: "module", href }                       → <link rel="modulepreload">
//   { policy: "exclusive", key, value, get, set }  → singleton slot
//
// Exclusive slots implement last-writer-wins with restore-on-release (the
// title/meta ownership model): the newest acquire's value is applied via
// `set`; releasing it re-applies the previous writer's value, and the
// original document value (captured with `get` on first acquire) once every
// writer has released.

const ASSET_REMOVAL_GRACE = 100;
const assetRegistry = new Map();

function assetEntryKey(descriptor) {
  if (descriptor.policy === "exclusive") return "x|" + descriptor.key;
  return descriptor.type === "inline-style"
    ? "i|" + descriptor.id
    : descriptor.type + "|" + descriptor.href;
}

// Attribute-compared lookup (instead of an attribute selector) so href/id
// values never need selector escaping. The head is searched first so a hit
// never walks the body (hydration looks up every head resource); a miss
// falls back to the whole document, which also finds streamed body links.
// `qualifiers` narrows a match to the same request: two preloads sharing an
// href still differ if their destination, CORS mode or source set differ, so
// adopting across them would drop a link the server meant to emit. Both sides
// go through `qualifierValue`, the same canonicalization the identity uses —
// a server-emitted `crossorigin=""` and an authored `crossorigin="anonymous"`
// are one request, so adoption must see them as one.
function findAssetElement(selector, attr, value, qualifiers) {
  for (const root of [document.head || document, document]) {
    const nodes = root.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (
        el.getAttribute(attr) === value &&
        (!qualifiers ||
          RESOURCE_QUALIFIERS.every(
            name =>
              qualifierValue(name, qualifiers[name]) === qualifierValue(name, el.getAttribute(name))
          ))
      )
        return el;
    }
  }
}

function setAssetAttrs(el, attrs) {
  for (const name in attrs) el.setAttribute(name, attrs[name]);
}

function mountAssetElement(descriptor) {
  let el;
  if (descriptor.type === "inline-style") {
    el = findAssetElement("style[data-asset]", "data-asset", descriptor.id);
    if (!el) {
      el = document.createElement("style");
      el.setAttribute("data-asset", descriptor.id);
      el.textContent = descriptor.content || "";
    }
  } else {
    const rel = descriptor.type === "module" ? "modulepreload" : "stylesheet";
    el = findAssetElement(`link[rel="${rel}"]`, "href", descriptor.href);
    if (!el) {
      el = document.createElement("link");
      el.rel = rel;
      el.href = descriptor.href;
    }
  }
  if (descriptor.attrs) setAssetAttrs(el, descriptor.attrs);
  if (!el.isConnected) document.head.appendChild(el);
  return el;
}

// Load tracking for the reveal gate (docs/client-css-reveal-gating.md).
// `loadPromise` resolves on load OR error and never rejects — an errored
// sheet releases the gate, parity with the server gate's `error` listener;
// there is deliberately no timeout, same as the server. `adopted` elements
// (server-emitted or hand-authored, found in the document rather than
// created here) may have finished loading before we could listen: an applied
// stylesheet exposes `.sheet`, and a finished fetch — even a failed one —
// leaves a resource-timing entry. Both are checked before falling back to
// listeners. The resource-timing probe is restricted to adopted elements
// because a stale entry from an earlier fetch of the same URL would
// otherwise mislabel a fresh in-flight request as settled.
const assetLoadSettled = /*#__PURE__*/ Promise.resolve();
function trackAssetLoad(entry, adopted) {
  if (entry.loadPromise) return;
  const el = entry.element;
  let settled = el.sheet != null;
  if (!settled && adopted && typeof performance !== "undefined" && performance.getEntriesByName) {
    settled = performance.getEntriesByName(el.href).length > 0;
  }
  if (settled) {
    entry.loadState = "loaded";
    entry.loadPromise = assetLoadSettled;
    return;
  }
  entry.loadState = "pending";
  entry.loadPromise = new Promise(resolve => {
    const settle = (entry.settle = state => {
      entry.loadState = state;
      resolve();
    });
    el.addEventListener("load", () => settle("loaded"), { once: true });
    el.addEventListener("error", () => settle("errored"), { once: true });
  });
} /**
 * @internal Warm half of `acquireAsset`: idempotent and refcount-free,
 * callable from a compute phase so the fetch starts at discovery and
 * overlaps a transition's data wait. Stylesheets warm as
 * `rel="preload" as="style"` and are flipped live by `acquireAsset` at
 * commit — a branch superseded before it commits leaks only an inert
 * preload, never an applied sheet. Only link-backed descriptors warm;
 * inline styles and exclusive slots return `undefined`.
 */
export function warmAsset(descriptor: AssetDescriptor): AssetEntry | undefined;

// Warm half of `acquireAsset` (docs/client-css-reveal-gating.md): idempotent
// and refcount-free, callable from a compute phase so the fetch starts at
// discovery and overlaps a transition's data wait instead of serializing
// after it. Stylesheets warm as `rel="preload" as="style"` — a branch
// superseded before commit leaks only an inert preload (and a warm cache
// entry), never an applied sheet; `acquireAsset` adopts the element and
// flips the preload live. Fetch-identity qualifiers (crossorigin,
// integrity) ride `descriptor.attrs` onto the preload so the flip hits the
// preload cache instead of refetching. Returns the registry entry carrying
// `loadState`/`loadPromise` for the reveal gate. Only link-backed types
// warm: inline styles apply the moment they mount (warming would apply a
// branch's CSS before it commits) and exclusive slots have nothing to
// fetch.
export function warmAsset(descriptor) {
  if (descriptor.policy === "exclusive" || descriptor.type === "inline-style") return;
  const key = assetEntryKey(descriptor);
  let entry = assetRegistry.get(key);
  if (!entry) {
    entry = { count: 0, element: null, timer: null };
    assetRegistry.set(key, entry);
  }
  let adopted = true;
  if (!entry.element || !entry.element.isConnected) {
    const rel = descriptor.type === "module" ? "modulepreload" : "stylesheet";
    let el = findAssetElement(`link[rel="${rel}"]`, "href", descriptor.href);
    if (!el && descriptor.type === "style") {
      // A hand-authored preload for the same sheet (shell markup): the fetch
      // is already in flight or done — adopt it instead of double-mounting.
      el = findAssetElement('link[rel="preload"][as="style"]', "href", descriptor.href);
    }
    if (!el) {
      adopted = false;
      el = document.createElement("link");
      if (descriptor.type === "style") {
        el.setAttribute("rel", "preload");
        el.setAttribute("as", "style");
      } else {
        el.setAttribute("rel", "modulepreload");
      }
      el.setAttribute("href", descriptor.href);
      // Pre-paint (the document still allows render-blocking elements):
      // stamp the native attribute so the browser's paint-hold on the
      // in-flight sheet is contractual rather than heuristic — script-
      // inserted links are not formally render-blocking without it.
      if (!document.body) el.setAttribute("blocking", "render");
    }
    // Fetch-identity qualifiers must be set before the append starts the
    // fetch, or a crossorigin/integrity sheet fetches without them.
    if (descriptor.attrs) setAssetAttrs(el, descriptor.attrs);
    if (!el.isConnected) document.head.appendChild(el);
    entry.element = el;
    entry.loadState = undefined;
    entry.loadPromise = undefined;
  }
  if (descriptor.type === "style") trackAssetLoad(entry, adopted);
  return entry;
} /**
 * @internal Ref-counted client asset ownership: acquire adopts or mounts the
 * asset, the returned release follows the owner (with a grace period for
 * back-and-forth navigation). Internal machinery, not a public CSS-lifecycle
 * API — per the head-management RFC (docs/head-management-rfc.md), ambient
 * bundler-injected CSS is never lifecycle-managed, and the head registry
 * owns the lifecycle of directly-mounted stylesheets outright. This keeps
 * its non-head roles (exclusive slots, owner-following DOM ownership).
 */
export function acquireAsset(descriptor: AssetDescriptor): () => void;

export function acquireAsset(descriptor) {
  const key = assetEntryKey(descriptor);
  let entry = assetRegistry.get(key);
  if (descriptor.policy === "exclusive") {
    if (!entry) {
      entry = { original: descriptor.get(), set: descriptor.set, writers: [] };
      assetRegistry.set(key, entry);
    }
    const writer = { value: descriptor.value };
    entry.writers.push(writer);
    entry.set(writer.value);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const index = entry.writers.indexOf(writer);
      const wasTop = index === entry.writers.length - 1;
      entry.writers.splice(index, 1);
      if (!wasTop) return;
      if (entry.writers.length) {
        entry.set(entry.writers[entry.writers.length - 1].value);
      } else {
        entry.set(entry.original);
        assetRegistry.delete(key);
      }
    };
  }
  if (!entry) {
    entry = { count: 0, element: null, timer: null };
    assetRegistry.set(key, entry);
  }
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  entry.count++;
  if (!entry.element || !entry.element.isConnected) {
    entry.element = mountAssetElement(descriptor);
  } else if (descriptor.type === "style" && entry.element.getAttribute("rel") === "preload") {
    // Warmed (or adopted hand-authored) preload: flip it live. Set `rel` before
    // removing `as` so the link is never `rel="preload"` without `as`, and keep
    // fetch-identity qualifiers so the sheet applies from the preload cache.
    entry.element.setAttribute("rel", "stylesheet");
    entry.element.removeAttribute("as");
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--entry.count > 0) return;
    entry.timer = setTimeout(() => {
      assetRegistry.delete(key);
      entry.element && entry.element.remove();
      // A removed element fires neither load nor error, so a gate that
      // warmed this entry inside the grace would wait on it forever. Release
      // it the way an error does; its retry warms the sheet again, on a new
      // entry.
      if (entry.loadState === "pending") entry.settle("errored");
    }, ASSET_REMOVAL_GRACE);
  };
}

// ---- Head Registry (useHead) ----
//
// Client half of the head registry (design: docs/head-management-rfc.md).
// Registrations resolve by last-committed group per identity; the winning
// set is applied to document.head with ownership marking (`data-dh`) so
// static head content and third-party insertions are never clobbered.
//
// Server handoff: server-rendered winners carry the same ownership marker,
// so the DOM itself is the bootstrap state — the registry claims marked
// elements on its first post-hydration apply instead of recreating them.
// Streamed patches route through `_$HY.h` once the registry is live; before
// that the inline `$dh` runtime applies them directly (and marks them), so
// no patch is lost regardless of bundle timing. During hydration DOM writes
// are suppressed entirely — the server-flushed state stays authoritative
// until hydration completes, preventing revert/redo flicker.

let headRegistrations = null; // [{ seq, tags: [{ tag, props, identity }] }]
let headSeq = 0;
let headUid = 0;
let headOwned = null; // Map<identity, Element[]> — DOM the registry wrote/claimed
let headApplied = null; // Map<identity, signature> — skip no-op re-applies
let headFallbackTitle = null;
let headScheduled = false;
const headMountedResources = new Set(); // hint identities mounted this session

function initHeadRegistry() {
  if (headRegistrations) return;
  headRegistrations = [];
  headOwned = new Map();
  headApplied = new Map();
  // A boundary swapping between its fallback and its content changes which
  // registrations are on screen: content behind a fallback is not (F-3),
  // nor are its tags (#4873).
  setSwapHook(scheduleHeadApply);
  // A <title> without an ownership marker is user-authored shell markup: the
  // fallback restored when every title registration has disposed. A marked
  // one is server-registry output — but if the server's retitle overwrote a
  // static shell title, the original text was stashed on `data-dhf` (by the
  // shell title script or the inline $dha runtime) and is still the fallback.
  const t = document.querySelector("title");
  headFallbackTitle = t
    ? t.hasAttribute("data-dh")
      ? t.getAttribute("data-dhf")
      : t.textContent
    : null;
  if (globalThis._$HY) globalThis._$HY.h = applyServerHeadOps;
}

// Server patch ops arriving after the registry is live (a boundary streamed
// in post-bundle-load). Identities the client owns are skipped — client
// registrations are newer commits by definition; everything else applies
// with the same semantics as the inline $dha runtime.
function applyServerHeadOps(ops) {
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const identity = op[0] === "t" ? "title" : op[1];
    if (headOwned.has(identity)) continue;
    if (op[0] === "t") setHeadTitle(op[1]);
    else if (op[0] === "r") {
      const els = headMarkedElements(identity);
      for (let j = 0; j < els.length; j++) els[j].remove();
    } else {
      const el = document.createElement(op[2]);
      for (const name in op[3]) el.setAttribute(name, op[3][name]);
      if (op[4] != null) el.textContent = op[4];
      el.setAttribute("data-dh", identity);
      document.head.appendChild(el);
    }
  }
}

// Attribute-compared lookup, same reasoning as findAssetElement: identity
// values never need selector escaping.
function headMarkedElements(identity) {
  const nodes = document.head.querySelectorAll("[data-dh]");
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].getAttribute("data-dh") === identity) out.push(nodes[i]);
  }
  return out;
}

function setHeadTitle(text) {
  let el = document.querySelector("title");
  if (!el) {
    el = document.createElement("title");
    document.head.appendChild(el);
  }
  el.textContent = text;
  el.setAttribute("data-dh", "title");
  return el;
}

function scheduleHeadApply() {
  if (headScheduled) return;
  headScheduled = true;
  queueMicrotask(flushHeadRegistry);
}

function flushHeadRegistry() {
  if (sharedConfig.hydrating) {
    // Collect, don't touch: server state stays authoritative until hydration
    // completes. Macrotask (not microtask) retry so an async hydration path
    // (module preloads) can make progress.
    setTimeout(flushHeadRegistry, 0);
    return;
  }
  headScheduled = false;
  const winners = resolveHead(headRegistrations.filter(r => !isHidden(r.node)));
  // Retractions: identities the registry owns that no longer resolve.
  for (const [identity, els] of headOwned) {
    if (winners.has(identity)) continue;
    headOwned.delete(identity);
    headApplied.delete(identity);
    if (identity === "title") {
      if (headFallbackTitle != null) {
        const el = setHeadTitle(headFallbackTitle);
        el.removeAttribute("data-dh");
        el.removeAttribute("data-dhf");
      }
    } else {
      for (let i = 0; i < els.length; i++) els[i].remove();
    }
  }
  for (const [identity, winner] of winners) {
    let sig = "";
    for (let i = 0; i < winner.tags.length; i++)
      sig += winner.tags[i].tag + JSON.stringify(winner.tags[i].props) + "|";
    if (headApplied.get(identity) === sig) continue;
    headApplied.set(identity, sig);
    if (identity === "base" || identity === "charset") {
      // Shell-only identities: not client-manageable (a charset or base that
      // changes after load is incoherent). Server-rendered ones stand.
      if ("_SOLID_DEV_")
        console.warn(
          `useHead: <${winner.tags[0].tag}> (${identity}) is shell-only and ignored on the client`
        );
      continue;
    }
    if (identity === "title") {
      const children = winner.tags[0].props.children;
      setHeadTitle(children == null ? "" : String(children));
      headOwned.set(identity, []);
      continue;
    }
    // Remove-and-rerender per identity (no attribute diffing — N is
    // head-sized), except elements that match exactly are claimed in place:
    // that is how server-rendered winners adopt without churn on first apply.
    const existing = headMarkedElements(identity);
    const els = [];
    for (let i = 0; i < winner.tags.length; i++) {
      els.push(renderHeadElement(winner.tags[i], identity, existing));
    }
    for (let i = 0; i < existing.length; i++) {
      if (els.indexOf(existing[i]) === -1) existing[i].remove();
    }
    headOwned.set(identity, els);
  }
}

// Shared filtered create: skips children/ref/onXxx handlers and invalid
// names, drops null/false values, sets the text body. Used by the
// replaceable render and the resource mount.
function createHeadElement(tag, props) {
  const el = document.createElement(tag);
  for (const name in props) {
    if (name === "children" || name === "ref" || /^on[A-Z]/.test(name)) continue;
    if (!HEAD_ATTR_NAME.test(name)) {
      if ("_SOLID_DEV_") console.warn(`useHead: ignoring invalid attribute name "${name}"`);
      continue;
    }
    const v = props[name];
    if (v == null || v === false) continue;
    el.setAttribute(name, v === true ? "" : String(v));
  }
  if (props.children != null) el.textContent = headBodyText(tag, props, String(props.children));
  return el;
}

function renderHeadElement(t, identity, existing) {
  for (let i = 0; i < existing.length; i++) {
    if (headElementMatches(existing[i], t)) return existing.splice(i, 1)[0];
  }
  const el = createHeadElement(t.tag, t.props);
  el.setAttribute("data-dh", identity);
  document.head.appendChild(el);
  return el;
}

function headElementMatches(el, t) {
  if (el.tagName.toLowerCase() !== t.tag) return false;
  for (const name in t.props) {
    if (name === "children" || name === "ref" || /^on[A-Z]/.test(name)) continue;
    if (!HEAD_ATTR_NAME.test(name)) continue;
    const v = t.props[name];
    if (v == null || v === false) {
      if (el.hasAttribute(name)) return false;
    } else if (el.getAttribute(name) !== (v === true ? "" : String(v))) return false;
  }
  const children = t.props.children;
  return (
    (children == null ? "" : headBodyText(t.tag, t.props, String(children))) === el.textContent
  );
}

// Mount-once resources: hints (preload/preconnect/…) and scripts mount
// identity-deduped against server-emitted elements and are never removed on
// disposal — retracting a hint is pointless churn, and an executed script
// cannot be unexecuted.
function mountHeadResource(tag, props) {
  const identity = resourceIdentity(tag, props);
  if (headMountedResources.has(identity)) return;
  headMountedResources.add(identity);
  const url = props.href || props.src;
  let el = null;
  // Adopt a server-emitted element for the same resource. `rel` values are
  // constrained to the resource set, so embedding in a selector is safe.
  // A responsive image preload legitimately has no href — the source set is
  // the request — so it matches on a null href plus the identity qualifiers,
  // the same rule the frame client applies.
  if (tag === "link" && url == null && typeof props.imagesrcset === "string")
    el = findAssetElement(`link[rel="${props.rel}"]`, "href", null, props);
  else if (url != null) {
    if (tag === "link") el = findAssetElement(`link[rel="${props.rel}"]`, "href", url, props);
    else if (tag === "script") el = findAssetElement("script[src]", "src", url);
    else el = findAssetElement("style[href]", "href", url);
  }
  if (!el) document.head.appendChild(createHeadElement(tag, props));
}

// Stylesheet/modulepreload links ride the ref-counted asset registry —
// removal follows the owner with the same grace period as tracked boundary
// CSS — through a per-resource child computation (the client analog of the
// server's `$dfs` gate, docs/client-css-reveal-gating.md): the compute warms
// the asset so the fetch starts at discovery and overlaps a transition's
// data wait, then a gateable stylesheet reads as not-ready until it has
// loaded (or errored) — the transition/boundary machinery holds the reveal
// and retries on settle with no mechanism of its own here. Ownership is
// taken at commit, so a branch superseded before it commits never acquires
// (and never applies) the sheet. Kept out of the group compute so a
// registration's replaceable tags (title/meta) never wait on CSS.
//
// `warmAsset` mutates document.head from a compute phase — a deliberate
// exception to compute purity: it is idempotent, registry-keyed, and the
// document head is outside the reactive graph.
function gateHeadResource(props) {
  const descriptor = {
    type: props.rel === "stylesheet" ? "style" : "module",
    href: props.href
  };
  // Gateability (shared classification with the server): extra attributes —
  // valid or not — must all be pure fetch metadata. Condition-changing
  // attributes (media, title/alternate, disabled) exclude a sheet: holding
  // a reveal on a sheet that may never apply is worse than FOUC.
  let gateable = props.rel === "stylesheet" && props.href != null;
  let attrs = null;
  for (const name in props) {
    if (name === "rel" || name === "href") continue;
    if (!STYLESHEET_FETCH_META.has(name)) gateable = false;
    if (!HEAD_ATTR_NAME.test(name)) continue;
    const v = props[name];
    if (v == null || v === false) continue;
    (attrs || (attrs = {}))[name] = v === true ? "" : String(v);
  }
  if (attrs) descriptor.attrs = attrs;
  effect(
    () => {
      const entry = warmAsset(descriptor);
      // Settledness is checked here, not inside the seam: a loaded (or
      // errored) sheet must acquire synchronously — cached sheets add zero
      // wait, adopted server-emitted sheets never stall — and even a
      // settled promise costs a microtask through the async machinery.
      // Claimed content is already visible; the server gated its reveal. A
      // fresh render under hydration (a rejected fragment's) gates like any
      // client render.
      if (
        gateable &&
        !isHydrating() &&
        entry.loadState === "pending" &&
        typeof waitAsset === "function"
      )
        waitAsset(entry.loadPromise);
    },
    () => acquireAsset(descriptor)
  );
} /**
 * Registers head tags with the ambient head registry under the current
 * owner. An array is a group — one replacement set; a function is a
 * reactive group whose membership is tracked and re-read on change.
 * Resolution is last-committed group per identity (reactive updates keep
 * the registration's original commit position); disposal restores the
 * previous winner. During hydration the server-flushed head state stays
 * authoritative until hydration completes. Stylesheet reveal gating is
 * skipped while `sharedConfig.hydrating` is true: hydration claims DOM the
 * browser already painted, and the server gated that paint — no FOUC is
 * introduced. See docs/head-management-rfc.md.
 */
export function useHead(tag: HeadTag | HeadTag[] | (() => HeadTag | HeadTag[])): void;

/**
 * Registers head tags with the ambient head registry. An array is a group —
 * one replacement set; a function is a reactive group whose membership is
 * re-read in the tracking scope (component-level grouping composes its list
 * after registration). Props values may be getters (reactive); updates keep
 * the registration's original commit position. Disposal removes the
 * registration and re-resolves (previous committed winner is restored).
 * Stylesheet reveal gating is skipped while `sharedConfig.hydrating` is
 * true: hydration claims DOM the browser already painted, and the server
 * gated that paint — no FOUC is introduced. See docs/head-management-rfc.md.
 */
export function useHead(tags) {
  initHeadRegistry();
  const reg = { seq: -1, tags: null, node: null };
  const uid = ++headUid;
  effect(
    () => {
      // The registration's node: behind a fallback, its tags are withdrawn.
      reg.node = getOwner();
      let list = typeof tags === "function" ? tags() : tags;
      if (!Array.isArray(list)) list = [list];
      const replaceable = [];
      const resources = [];
      for (let i = 0; i < list.length; i++) {
        const desc = list[i];
        if (!desc || !HEAD_ELIGIBLE_TAGS.has(desc.tag)) {
          if ("_SOLID_DEV_") console.warn(`useHead: ignoring non-head tag`, desc);
          continue;
        }
        const cls = classifyHeadTag(desc);
        const props = evalHeadProps(
          desc.props || {},
          cls.rel !== undefined ? { rel: cls.rel } : undefined
        );
        if (cls.resource) {
          if (
            desc.tag === "link" &&
            (props.rel === "stylesheet" || props.rel === "modulepreload")
          ) {
            // Owner-followed + reveal-gated, in a per-resource child
            // computation (recreated on membership reruns; warm is
            // idempotent and ownership is refcounted with a grace period,
            // so recreation is cheap and correct).
            gateHeadResource(props);
          } else if (desc.tag === "link") {
            // Hints (preload/preconnect/…) are inert: mounting at discovery
            // *is* the warm — fetch earliness with no side effect for a
            // branch that never commits (a leaked hint retracts nothing).
            mountHeadResource(desc.tag, props);
          } else {
            // Scripts execute and inline styles apply the moment they mount
            // — commit-time only, never warmed.
            resources.push({ tag: desc.tag, props });
          }
        } else {
          const key = evalHeadValue(desc.key);
          replaceable.push({
            tag: desc.tag,
            props,
            // Stable unique fallback per registration slot so reactive reruns
            // update in place instead of forking identities.
            identity: replaceableIdentity(desc.tag, props, key, "u:c" + uid + ":" + i)
          });
        }
      }
      return { replaceable, resources };
    },
    evaluated => {
      for (let i = 0; i < evaluated.resources.length; i++) {
        mountHeadResource(evaluated.resources[i].tag, evaluated.resources[i].props);
      }
      reg.tags = evaluated.replaceable;
      // Commit order is assigned once; a reactive rerun re-enters at the same
      // position (the cleanup below runs first, then this re-adds).
      if (reg.seq < 0) reg.seq = ++headSeq;
      if (headRegistrations.indexOf(reg) === -1) headRegistrations.push(reg);
      scheduleHeadApply();
      return () => {
        const idx = headRegistrations.indexOf(reg);
        if (idx > -1) headRegistrations.splice(idx, 1);
        scheduleHeadApply();
      };
    }
  );
}

// Module asset loading for hydration. `mapping` pairs opaque keys with
// client-loadable entry URLs. Keys are chosen by the reactive library's
// server-side lazy() (e.g. hydration ids) and are never interpreted here —
// they only need to match what the client-side lazy() looks up in
// `_$HY.modules` after preload.
function loadModuleAssets(mapping) {
  const hy = globalThis._$HY;
  if (!hy) return;
  const pending = [];
  for (const key in mapping) {
    if (hy.modules[key]) continue;
    // Vite adds `?import` to opaque dynamic imports of source files. Absolute
    // URLs bypass that rewrite and retain the same identity as literal imports.
    const entryUrl = new URL(mapping[key], document.baseURI).href;
    if (!hy.loading[key]) {
      hy.loading[key] = import(/* @vite-ignore */ entryUrl).then(
        mod => {
          hy.modules[key] = mod;
        },
        err => {
          // drop the rejected entry so a later boundary/navigation can retry
          delete hy.loading[key];
          throw err;
        }
      );
    }
    pending.push(hy.loading[key]);
  }
  return pending.length ? Promise.all(pending).then(() => {}) : undefined;
}
/**
 * Resumes a server-rendered tree on the client, attaching event listeners
 * and reactive bindings without reconstructing the DOM. Returns a `dispose`
 * function that tears down reactive scopes (DOM nodes are left in place).
 *
 * Use this when the page HTML was produced by `renderToString` or
 * `renderToStream`. For client-only apps, use `render` instead.
 *
 * Pass `options.renderId` to hydrate one of multiple roots emitted by a
 * server render that used the same id.
 *
 * When the server renders a full document but the client hydrates only the
 * app subtree, the server must give that subtree its own id namespace: wrap
 * the document shell in `<NoHydration>` and re-enter with `<Hydration>`
 * around the app. Otherwise the app's hydration ids are allocated under the
 * document component's owner tree and this walk can never claim them.
 */
export function hydrate(
  fn: () => JSX.Element,
  node: MountableElement,
  options?: { renderId?: string; owner?: unknown; onError?: ClientErrorHook }
): () => void;

export function hydrate(code, element, options = {}) {
  enableHydration();
  installHydrationRuntime();
  const hy = globalThis._$HY;
  const id = options.renderId || "";
  // #3971: an `async` entry runs as soon as it loads, which can be while the
  // parser is still inside the server shell; the claim walk would gather only
  // the `_hk` nodes parsed so far and leave the rest of the shell dead beside
  // fresh client copies. The server ends each render's shell with a marker
  // script (`_$HY.s[renderId] = 1`, see withShellEnd); scripts run in parse
  // order, so once it has run every shell node is in the DOM. Without it yet
  // and mid-parse, park the start on the marker (or DOMContentLoaded, should
  // no marker come). Streamed fragments land after the shell and are claimed
  // on their own resume, so nothing waits for the stream. A root render's
  // marker ("") also releases ids re-entered inside it (<Hydration id>). `s`
  // is set by the server bootstrap only: a hand-built `_$HY` never parks.
  if (hy.s && !hy.s[id] && !hy.s[""] && !hy.done && document.readyState === "loading") {
    let started, disposer;
    // Re-entering hydrate() passes the gate: the marker has set its key, or
    // the parser is done.
    const start = () => started || ((started = true), (disposer = hydrate(code, element, options)));
    // The marker calls `_$HY.sw(renderId)`; starts ride a microtask so they
    // run once the marker script has finished, before parsing resumes. A
    // root render's ("") marker covers every id re-entered inside it.
    (hy.sp || (hy.sp = [])).push([id, start]);
    hy.sw = key => hy.sp.forEach(([k, f]) => (!key || k === key) && queueMicrotask(f));
    document.addEventListener("DOMContentLoaded", start, { once: true });
    return () => {
      started = true;
      disposer && disposer();
    };
  }
  const mount = () => render(code, element, [...element.childNodes], options);
  if (hy.done) return mount();
  // #3081: the server splices useHead's charset/base prelude immediately
  // after the <head> open tag — a byte-placement constraint (charset within
  // the first 1024 bytes, base before URL-bearing tags) the parser has
  // already consumed by now. The compiled walk reads head's children
  // positionally, so registry-INSERTED tags (data-dh without the data-dhf
  // in-place-rewrite stash) sitting ahead of the shell's authored children
  // shift every read by one. Move that leading run — inert metas in an
  // unrendered element — to the end of head before any claiming. For apps
  // without a prelude the loop exits on its first check. It walks a snapshot
  // of head's children: when the run is the whole head (no authored
  // children), a live walk would reach the moved tags again and rotate the
  // head forever.
  const head = (element.nodeType === 9 ? element : element.ownerDocument).head;
  if (head && element.contains(head)) {
    for (const n of [...head.childNodes] as Element[]) {
      if (n.nodeType !== 1 || !n.hasAttribute("data-dh") || n.hasAttribute("data-dhf")) break;
      head.appendChild(n);
    }
  }
  options.renderId ||= "";
  hy.modules ||= {};
  hy.loading ||= {};
  sharedConfig.completed = hy.completed;
  sharedConfig.events = hy.events;
  sharedConfig.load = id => globalThis._$HY.r[id];
  sharedConfig.has = id => id in globalThis._$HY.r;
  sharedConfig.gather = root => gatherHydratable(element, root);
  sharedConfig.loadModuleAssets = loadModuleAssets;
  // Removes the placeholder template and everything after it through its
  // `<!--pl-id-->` end marker.
  sharedConfig.cleanupFragment = id => {
    for (let node = document.getElementById("pl-" + id), next; node; node = next) {
      next = node.nextSibling;
      node.remove();
      if (node.nodeType === 8 && node.nodeValue === "pl-" + id) break;
    }
  };
  sharedConfig.registry = new Map();
  // Multiple hydrate() roots share one sharedConfig, but each call replaces
  // registry/gather. A boundary that resumes after another root has started
  // must claim against the root it registered under (solidjs/solid#2917), so
  // the reactive library calls captureBoundaryScope at boundary-registration
  // time — the pair is unambiguous there, keyed by the full boundary id (no
  // prefix parsing: root id and counter path have no delimiter). The resume
  // path reads and removes the entry, falling back to the live globals when
  // none exists. The map is shared across roots, so create it only once.
  if (!sharedConfig.boundaryScopes) sharedConfig.boundaryScopes = new Map();
  sharedConfig.captureBoundaryScope = id => {
    if (sharedConfig.registry)
      sharedConfig.boundaryScopes.set(id, {
        registry: sharedConfig.registry,
        gather: sharedConfig.gather
      });
  };
  sharedConfig.hydrating = true;
  if ("_SOLID_DEV_") {
    hydrationWalked = false;
    sharedConfig.verifyHydration = () => {
      // Hydration ended, the walk never asked for a key, and the root holds
      // server elements, none of them keyed (a server-component region,
      // `data-fid`, is claimed by its own path): neither side was compiled
      // hydratable (the Vite plugin without `ssr: true`), so nothing was
      // claimed and the page silently never hydrated. Checked at the end,
      // not the start: a streamed shell can be key-free until its fragments
      // land.
      if (
        !hydrationWalked &&
        (element.nodeType === 9 ? element.body : element)?.firstElementChild &&
        !element.querySelector("[_hk],[data-fid]")
      )
        console.warn(
          `hydrate() found server-rendered elements but no hydration keys, so nothing was ` +
            `claimed and the page did not hydrate. Compile the server build with hydratable ` +
            `output (\`solid({ ssr: true })\` with @solidjs/vite-plugin).`
        );
      if (sharedConfig.registry && sharedConfig.registry.size) {
        const orphaned = [...sharedConfig.registry.values()].filter(node => node.isConnected);
        sharedConfig.registry.clear();
        if (!orphaned.length) return;
        console.warn(
          `Hydration completed with ${orphaned.length} unclaimed server-rendered node(s):\n` +
            orphaned.map(node => `  ${node.outerHTML.slice(0, 100)}`).join("\n")
        );
      }
    };
  }
  // Root module maps serialize under a renderId-scoped name — island
  // integrations run one render per island into the same document, and a
  // single page-global "_assets" name would leave only the last island's map
  // alive. The bare name remains as fallback for the OTHER islands shape: a
  // single document render (renderId "") whose islands re-enter through
  // Hydration ids — every island's modules live in that one root map, and
  // each hydrate() root preloads it (loadModuleAssets dedupes the fetches).
  const hyr = hy.r;
  const rootMapping = hyr && (hyr[options.renderId + "_assets"] || hyr["_assets"]);
  if (rootMapping && typeof rootMapping === "object") {
    const p = loadModuleAssets(rootMapping);
    if (p) {
      gatherHydratable(element, options.renderId);
      // This root's render is deferred behind the preload, but sharedConfig
      // is shared and LIVE: another hydrate() root can run its synchronous
      // prologue before this .then fires — islands entry-clients start
      // several roots in one tick — replacing registry/gather, and the first
      // deferred root to finish clears `hydrating` for everyone after it.
      // Re-install this root's scope around its deferred render so it claims
      // exactly what it gathered (the same per-root pairing a late boundary
      // resume gets from captureBoundaryScope).
      const registry = sharedConfig.registry;
      const gather = sharedConfig.gather;
      // This root has claimed nothing yet; another root finishing must not
      // end hydration for the page (preload-hold.spec.tsx).
      const release = sharedConfig.holdHydration?.();
      let disposer, disposed, settled;
      p.then(
        () => {
          if (disposed) return;
          settled = 1;
          sharedConfig.registry = registry;
          sharedConfig.gather = gather;
          sharedConfig.hydrating = true;
          let d;
          try {
            d = mount();
          } finally {
            sharedConfig.hydrating = false;
            release?.();
          }
          if (disposed) d();
          else disposer = d;
        },
        err => {
          if (disposed) return;
          settled = 1;
          // A chunk failed to preload; hydration can't claim the server DOM
          // (lazy components have no module). Fall back to a fresh client
          // render replacing the server markup — lazy's own import() gets to
          // retry through normal channels — instead of a silently dead page.
          // A document root has no such fallback: the shell (<html>/<head>/
          // <body>) cannot be client-created, and rendering the document tree
          // fresh dies deep in the walk with an unrelated "Hydration Mismatch"
          // (#3338). Abandon hydration explicitly instead — the server markup
          // stays — and hand the failure to the platform's uncaught-error
          // channel (window.onerror / error monitoring) with its real cause,
          // the same way an uncaught reactive error is reported.
          sharedConfig.hydrating = false;
          sharedConfig.registry = undefined;
          release?.();
          if (element.nodeType === 9) {
            // The preload failure itself is what monitoring needs (which chunk,
            // why); the framing is dev-only so prod ships no wrapper Error.
            if ("_SOLID_DEV_")
              console.error(
                "Hydration module preload failed for a document root; a document shell cannot " +
                  "be client-rendered, so hydration was abandoned and the page is not interactive."
              );
            (globalThis.reportError || console.error)(err);
            return;
          }
          console.error("Hydration module preload failed, falling back to client render:", err);
          if (disposed) return;
          const d = mount();
          if (disposed) d();
          else disposer = d;
        }
      );
      // A root disposed while it waits must not render later (preload-hold.spec.tsx).
      return () => {
        if (disposed) return;
        disposed = 1;
        if (disposer) return disposer();
        if (settled) return;
        // Only dev's unclaimed-node check reads the registry after this.
        if ("_SOLID_DEV_") registry.clear();
        // Leave another root's running pass hydrating.
        if (sharedConfig.registry === registry) sharedConfig.hydrating = false;
        release?.();
      };
    }
  }
  try {
    gatherHydratable(element, options.renderId);
    return mount();
  } finally {
    sharedConfig.hydrating = false;
  }
} /** Hydration-walk primitive; not for hand-written code. @internal */
export function getNextElement(template?: () => Element): Element;

export function getNextElement(template) {
  // The key is consumed whenever hydration is on, claiming or not: a
  // rejected fragment's fresh render adopts its server answers by id, and
  // the server spent one on this element, so ids after it line up.
  if ("_SOLID_DEV_" && sharedConfig.hydrating) hydrationWalked = true;
  let key = sharedConfig.hydrating && getHydrationKey(),
    node = isHydrating() && sharedConfig.registry.get(key);
  if (!node) {
    if (!template) {
      throw new Error(`Hydration Mismatch. Unable to find DOM nodes for hydration key: ${key}`);
    }
    // A key miss during the hydration walk is a real mismatch: fresh renders
    // (portals, rejected fragments, post-hydration content) all run outside
    // the claim, so there is no legitimate way to get here. The
    // detached element returned below keeps the render alive but never lands
    // in the document — without a report that reads as a silently frozen
    // page (solidjs/solid#3000).
    if ("_SOLID_DEV_" && isHydrating()) {
      hydrationKeyMisses++;
      console.warn(
        `Hydration key miss for "${key}": no server-rendered element carries this key` +
          (template._html ? ` (template: ${template._html.slice(0, 60)})` : "") +
          `. A detached element was created instead; its subtree will not appear in the ` +
          `document or become interactive. This usually means the server and client ` +
          `hydration id namespaces are misaligned — when hydrating a subtree of a larger ` +
          `server render, wrap the document shell in <NoHydration> and re-enter with ` +
          `<Hydration> around the hydrated subtree (or pass hydrate() a renderId matching ` +
          `the server's <Hydration id>).` +
          // The parser drops a <form> start tag inside an open <form>: the
          // element never exists, so its key finds nothing (#4875).
          (template._html && template._html.startsWith("<form")
            ? ` If this <form> renders inside another <form> (through a component), the ` +
              `browser's HTML parser dropped it: forms cannot nest. Move it out of the outer form.`
            : "")
      );
    }
    return template(true);
  }
  if ("_SOLID_DEV_" && template && template._html) {
    const expected = template._html.match(/^<([^\s/>]+)/)?.[1];
    if (expected && node.localName !== expected) {
      console.warn(
        `Hydration tag mismatch for key "${key}": expected <${expected}> but found`,
        node
      );
    }
  }
  if (sharedConfig.completed) sharedConfig.completed.add(node);
  sharedConfig.registry.delete(key);
  return node;
} /** Hydration-walk primitive; not for hand-written code. @internal */
export function getNextMatch(start: Node, elementName: string): Element;

export function getNextMatch(el, nodeName) {
  while (el && el.localName !== nodeName) el = el.nextSibling;
  return el;
} /** Hydration-walk primitive; not for hand-written code. @internal */
export function getNextMarker(start: Node): [Node, Array<Node>];

export function getNextMarker(start) {
  let end = start,
    count = 0,
    current = [];
  if (isHydrating(start)) {
    const prev = start && start.previousSibling;
    if (prev && (prev.nodeType !== 8 || prev.nodeValue !== "$")) {
      // #5480: foreign nodes prepended before a hydration slot (such as browser
      // extensions injecting <style> into <head>) shift the positional walk so
      // `start` lands ahead of the opening `<!--$-->` marker instead of right
      // after it. Seek forward to that opening marker without collecting the
      // foreign nodes (or moving them, which would alter CSS cascade order),
      // stopping if a closing `<!--/-->` comes first.
      let probe = start;
      while (probe) {
        if (probe.nodeType === 8) {
          if (probe.nodeValue === "$") {
            end = probe.nextSibling;
            break;
          }
          if (probe.nodeValue === "/") break;
        }
        probe = probe.nextSibling;
      }
    }
    while (end) {
      if (end.nodeType === 8) {
        const v = end.nodeValue;
        if (v === "$") count++;
        else if (v === "/") {
          if (count === 0) return [end, current];
          count--;
        }
      }
      current.push(end);
      end = end.nextSibling;
    }
  }
  return [end, current];
}

export function getFirstChild(node, expectedTag) {
  const child = node.firstChild;
  if ("_SOLID_DEV_" && isHydrating() && expectedTag && child?.localName !== expectedTag) {
    const isMissing = !child || child.nodeType !== 1;
    console.warn(
      "Hydration structure mismatch: expected <" + expectedTag + "> as first child of",
      node,
      "\n  " + describeSiblings(node, child, expectedTag, isMissing)
    );
  }
  return child;
}

export function getNextSibling(node, expectedTag) {
  const sibling = node.nextSibling;
  if ("_SOLID_DEV_" && isHydrating() && expectedTag && sibling?.localName !== expectedTag) {
    const parent = node.parentNode;
    const isMissing = !sibling || sibling.nodeType !== 1;
    console.warn(
      "Hydration structure mismatch: expected <" + expectedTag + "> after",
      node,
      "in",
      parent,
      "\n  " + describeSiblings(parent, sibling, expectedTag, isMissing)
    );
  }
  return sibling;
}

function describeSiblings(parent, mismatchChild, expectedTag, isMissing) {
  if (!parent) return `<${expectedTag} \u2190 parent unavailable>`;
  const children = [];
  let child = parent.firstChild;
  while (child) {
    if (child.nodeType === 1) children.push(child);
    child = child.nextSibling;
  }
  const pTag = parent.localName || "#fragment";
  if (isMissing) {
    const tags = children.map(c => `<${c.localName}>`).join("");
    return `<${pTag}>${tags}<${expectedTag} \u2190 missing></${pTag}>`;
  }
  const idx = children.indexOf(mismatchChild);
  let start = 0,
    end = children.length;
  let prefix = "",
    suffix = "";
  if (children.length > 6) {
    start = Math.max(0, idx - 2);
    end = Math.min(children.length, idx + 3);
    if (start > 0) prefix = "...";
    if (end < children.length) suffix = "...";
  }
  const tags = children
    .slice(start, end)
    .map(c =>
      c === mismatchChild ? `<${c.localName} \u2190 expected ${expectedTag}>` : `<${c.localName}>`
    )
    .join("");
  return `<${pTag}>${prefix}${tags}${suffix}</${pTag}>`;
} /** Hydration-walk primitive; not for hand-written code. @internal */
export function runHydrationEvents(): void;

export function runHydrationEvents() {
  if (sharedConfig.events && !sharedConfig.events.queued) {
    queueMicrotask(() => {
      const { completed, events } = sharedConfig;
      if (!events) return;
      events.queued = false;
      while (events.length) {
        const [el, e, origin] = events[0];
        const claimed = completed.has(el);
        if (!claimed && el.isConnected) return;
        events.shift();
        if (!claimed) continue;
        // Once native dispatch ends, a shadow event's target is retargeted to
        // its host and composedPath() is empty. The bootstrap captured the
        // original target while the event was still in flight.
        // eventHandler deletes `target` when it finishes, so each replay
        // defines it again.
        const target = origin || e.target;
        const replay = (container, state) => (
          Object.defineProperty(e, "target", { configurable: true, value: target }),
          eventHandler(e, container, state)
        );
        let matchContainer, matchState, matchDistance, matches;
        for (const [container, state] of delegatedContainers) {
          if (!state.handlers.has(e.type)) continue;
          const entry = findOwner(target, state);
          if (!entry) continue;
          if (matchContainer) {
            if (!matches)
              matches = [
                {
                  container: matchContainer,
                  state: matchState,
                  distance: matchDistance
                }
              ];
            matches.push({ container, state, distance: entry.distance });
          } else {
            matchContainer = container;
            matchState = state;
            matchDistance = entry.distance;
          }
        }
        if (matches) {
          // Replay innermost-first so queued hydration events follow the same
          // root-boundary handoff as live native bubbling.
          matches.sort((a, b) => a.distance - b.distance);
          for (let i = 0; i < matches.length; i++) replay(matches[i].container, matches[i].state);
        } else if (matchContainer) replay(matchContainer, matchState);
        // A replay that stopped early leaves the defined target behind.
        delete e.target;
        // Each replayed event is its own instant, as live (#4285).
        flush();
      }
      if (sharedConfig.done) {
        const hy = globalThis._$HY;
        sharedConfig.events = sharedConfig.completed = null;
        if (hy) hy.events = hy.completed = null;
      }
    });
    sharedConfig.events.queued = true;
  }
}

// Internal Functions
function isHydrating(node) {
  if (!sharedConfig.hydrating) return false;
  // A streamed boundary's resume window claims only the subtree under that
  // boundary; the rest of the page hydrated in the root pass. A render the
  // window forces outside it — the resumed content's onSettled writing a
  // signal above the boundary, revealing a <Show> there (#3504) — is a
  // client render: fresh nodes, live inserts, no registry lookup.
  if (sharedConfig.isClaiming && !sharedConfig.isClaiming()) return false;
  if (!node || node.isConnected) return true;
  // Connectivity tells claimed SSR nodes apart from fresh template clones,
  // but a claimed tree isn't always IN the document — a server-component
  // integration's declared claim roots are as claimed as connected (see
  // enableServerComponentClaims). Without one, fresh clones is all a
  // detached node can be.
  return serverComponentClaims !== null && serverComponentClaims.claimed(node);
}

// The server-component half of hydration, installed by the integration that
// owns server markup wholesale (`@solidjs/web/frames`'
// `installServerComponents`) and reached by nothing else: a hydrating page
// without server components carries neither the claim-roots walk nor the
// frame-region exclusion of the root sweep below, nor solid's half
// (hydration-split-measured.md, candidate (g-sc)). Same slot shape as
// `installHydrationRuntime` above.
let serverComponentClaims = null;
/**
 * Installs the server-component half of hydration — solid's
 * (`enableServerComponentHydration`: the hold, the claim window, fragment
 * ownership, the ledger's published answer) and this runtime's two terms of
 * the claim walk:
 *
 * - `sharedConfig.claimRoots` (ruling 95): a claimed tree isn't always IN
 *   the document — a frame adoption whose slot fill resolved async claims
 *   its server-rendered range after a pending boundary displaced it
 *   (re-inserted on reveal). Such claim scopes declare their roots, and
 *   descent from one is as claimed as being connected; fresh clones
 *   descend from neither.
 * - The root sweep's frame exclusion (ruling 97): frame regions
 *   (`data-fid` — the frame runtime's element brand, an importless
 *   duplicate like FRAME_ID_ATTR in frame-client/frame-sink) are another
 *   layer's property. Their fills claim through their own windows on their
 *   own schedule (a lazy route module may adopt long after the root
 *   completes), so collecting them in the ambient sweep only sets up the
 *   completion sweep to report legitimately-late claims as unclaimed.
 *   Whether the root has frames is one question about the page, not one
 *   per keyed node: found once per sweep, containment-tested against the
 *   list rather than `closest("[data-fid]")` from every node.
 *
 * The same shape as `hydrate()` — solid's half, then this runtime's — one
 * call for the integration. Before `hydrate()` runs its root sweep (the
 * frames client calls it from `installServerComponents()`, which precedes
 * `hydrate()` in every entry) and again wherever it re-attempts its reveal
 * hook; idempotent. Cross-package wiring; not for application code.
 *
 * @internal
 */
export function installServerComponentHydration(): void;
export function installServerComponentHydration() {
  enableServerComponentHydration();
  if (serverComponentClaims !== null) return;
  serverComponentClaims = {
    claimed(node) {
      const roots = sharedConfig.claimRoots;
      if (roots) {
        for (let i = 0; i < roots.length; i++) {
          if (roots[i].contains(node)) return true;
        }
      }
      return false;
    },
    // The root sweep's exclusion test for `element`, or undefined when the
    // root has no frame region (the common page: no per-node test at all).
    inFrame(element) {
      const frames = element.querySelectorAll("[data-fid]");
      const frameCount = frames.length;
      if (frameCount === 0) return undefined;
      // `contains` is inclusive: a node that is itself a frame is skipped
      // too, as `closest` (which starts at the node) did before.
      return node => {
        for (let j = 0; j < frameCount; j++) if (frames[j].contains(node)) return true;
        return false;
      };
    }
  };
}

function classListToObject(classList) {
  if (Array.isArray(classList)) {
    const result = {};
    flattenClassList(classList, result);
    classList = result;
  }
  if (classList && typeof classList === "object") {
    const result = {},
      keys = Object.keys(classList);
    for (let i = 0, len = keys.length; i < len; i++) {
      const key = keys[i];
      if (!classList[key]) continue;
      const classNames = key.trim().split(/\s+/);
      for (let j = 0, nameLen = classNames.length; j < nameLen; j++)
        classNames[j] && (result[classNames[j]] = true);
    }
    return result;
  }
  return classList;
}

function flattenClassList(list, result) {
  for (let i = 0, len = list.length; i < len; i++) {
    const item = list[i];
    if (Array.isArray(item)) flattenClassList(item, result);
    else if (typeof item === "object" && item != null) Object.assign(result, item);
    // clsx-style composition: standalone booleans are ignored so guard
    // expressions like `cond && "active"` never emit a "true" class (#3189).
    else if (typeof item !== "boolean" && (item || item === 0)) result[item] = true;
  }
}

/** The running spread read past a held write (#4872, `spread`). */
let spreadHeld = 0;
function assignProp(node, prop, value, prev, skipRef, nodeName) {
  if (prop === "style") return (style(node, value, prev), value);
  if (prop === "class") return (className(node, value, prev), value);
  // dom with state may differs from reactive state
  // dom value derives from reactive state
  if (value === prev && (spreadHeld || DOMWithState[nodeName]?.[prop] !== 1)) return prev;
  if (prop === "ref") {
    if (!skipRef && value) ref(() => value, node);
    return value;
  }

  let c;
  const hasNamespace = prop.indexOf(":") > -1;

  // Only `on` + an uppercase letter is an event; a lowercase `onclick` is an
  // attribute. No regex on this per-prop path: a key not starting with `on`
  // pays one `startsWith`.
  if (!hasNamespace && prop.startsWith("on") && (c = prop.charCodeAt(2)) > 64 && c < 91) {
    const name = prop.slice(2).toLowerCase();
    const delegate = DelegatedEvents.has(name);
    if (!delegate && prev) {
      // prev is the exact attached listener. Tuple wrappers carry their
      // authored tuple so unrelated spread reruns retain that same listener.
      if (Array.isArray(value) && typeof prev === "function" && prev[$$EVENT_TUPLE] === value)
        return prev;
      node.removeEventListener(name, prev, typeof prev !== "function" && prev);
    }
    if (delegate || value) {
      const attached = addEvent(node, name, value, delegate);
      delegate && delegateEvents([name]);
      if (!delegate) return attached;
    }
  } else if (
    (hasNamespace && prop.slice(0, 5) === "prop:") ||
    ChildProperties.has(prop) ||
    DOMWithState[nodeName]?.[prop]
  ) {
    if (hasNamespace) prop = prop.slice(5);
    else if (
      isHydrating(node) &&
      !(prop === "value" && value != null && nodeName === "SELECT" && !node.length)
    )
      return value; // TODO IS this correct?
    if ("_SOLID_DEV_") checkStatefulWrite(node, prop, value);
    if (prop === "value" && nodeName === "SELECT") writeSelectValue(node, value);
    else if (
      (prop === "value" || prop === "defaultValue") &&
      (nodeName === "INPUT" || nodeName === "TEXTAREA")
    ) {
      // Text controls clear nullish values rather than stringifying them (#2957);
      // checkbox/radio inputs drop the attribute so they submit "on".
      if (value == null && /^(checkbox|radio)$/.test(node.type)) node.removeAttribute("value");
      else node[prop] = value ?? "";
    } else node[prop] = value;
    if ("_SOLID_DEV_") recordStatefulWrite(node, prop, value);
    // The claim contract is in plain names: `prop:href` re-claims as `href`.
    reclaimAttribute(node, prop);
  } else {
    const ns = hasNamespace && Namespaces[prop.split(":")[0]];
    if (ns) setAttributeNS(node, ns, prop, value);
    else setAttribute(node, prop, value);
  }
  return value;
}

function eventHandler(e, container, state) {
  if (hydrationRt !== null && hydrationRt.dedupEvent(e)) return;
  const prev = e[$$EVENT_OWNER];
  let resumeNode;
  if (prev) {
    // An inner root already walked its segment. Ancestor roots resume from
    // that boundary; unrelated/shared containers must not see the event as
    // theirs. Native stopPropagation still prevents this listener from running.
    if (prev === true || prev === container || !container.contains(prev)) return;
    resumeNode = prev;
  }
  // Every dispatch carries its container's state (`attachDelegatedEvent`,
  // hydration's replay), so a dispatch always has an owner — or stops here.
  const owner =
    state.owners.size === 1 && state.owners.has(container)
      ? container
      : findOwner(e.target, state)?.owner;
  if (!owner) return;
  // Same owner as the walk that already completed: nothing remains. This is a
  // portal container sharing its app root's ownership (registerDelegatedContainer
  // with the root as owner) seeing an event from inside the root — the resume
  // path below assumes the boundary is an ancestor of the resume point, which
  // only holds for nested roots, and climbing past #document crashes (#3008).
  if (owner === resumeNode) return;
  e[$$EVENT_OWNER] = owner;

  let node = resumeNode || e.target;
  const key = EVENT_KEY + e.type;
  const define = (name, value) =>
    Object.defineProperty(e, name, {
      configurable: true,
      value
    });
  const handleNode = () => {
    const handler = node[key];
    if (handler && !node.disabled) {
      // currentTarget as data: V8 can retain a per-event getter in the event type's shape
      define("currentTarget", node);
      const data = node[`${key}Data`];
      data !== undefined
        ? handler.call(node, data, e)
        : typeof handler === "function"
          ? handler.call(node, e)
          : handler.handleEvent(e);
      if (e.cancelBubble) return;
    }
    const host = shadowHost(node);
    host && !host._$host && node.contains(e.target) && define("target", host);
    return true;
  };
  // The walk ends at the owner, the boundary of event delegation.
  const atOwner = () => node === owner || node.parentNode === owner;
  const walkUpTree = () => {
    while (node && handleNode() && !atOwner()) node = parentOf(node);
  };

  if (resumeNode) {
    // If the boundary was the target, the inner walk already fired it.
    // Resume above it so boundary handlers do not run twice.
    if (resumeNode === e.target) node = parentOf(resumeNode);
    if (node && node !== owner) walkUpTree();
  } else if (e.composedPath) {
    const path = e.composedPath();
    if (path.length) {
      define("target", path[0]);
      for (let i = 0; i < path.length; i++) {
        node = path[i];
        if (!handleNode()) break;
        if (node._$host) {
          node = node._$host;
          // bubble up from portal mount instead of composedPath
          walkUpTree();
          break;
        }
        if (atOwner()) break; // don't bubble above root of event delegation
      }
    } else walkUpTree();
  }
  // fallback for browsers that don't support composedPath
  else walkUpTree();
  // Later native listeners (document, window, outer roots) see the real getters.
  delete e.target;
  delete e.currentTarget;
}

// A boundary still waiting to resume (on its module or its fragment) claims
// nothing in the root pass while its siblings claim in place: the claim pass
// keeps the whole region tracked and marks the nodes nobody claimed (`_$u`;
// text included: it has no key). A client pass before the boundary resumes
// renders nothing for it, so while any boundary waits it keeps the marked
// nodes it would drop, each right after the node it followed: in place for
// the boundary to claim, or for its fresh render to replace if it gives up
// (#5166). Its resume releases the wait first; a marked node that shows up
// among the items again is claimed.
function keepPending(value, current) {
  if (!sharedConfig.boundaryScopes?.size || !current?.forEach) return value;
  const items = [].concat(value ?? []);
  let kept;
  current.forEach((n, k) => {
    const at = items.indexOf(current[k - 1]) + 1;
    if (items.includes(n)) n._$u = 0;
    // The same text at its place is its boundary's own render: the text
    // adoption claims the node there. (An element has no `data`.)
    else if (n._$u && n.data != "" + items[at]) {
      items.splice(at, 0, n);
      kept = items;
    }
  });
  return kept || value;
}

function insertExpression(parent, value, current, marker) {
  if ("_SOLID_DEV_") tagElement(parent);
  if (hydrationRt !== null && isHydrating(parent)) {
    // A hydrating render is a claim pass, not a mutation pass — but the
    // caller's `current` bookkeeping must stay HONEST about what the DOM
    // holds. A render whose nodes never entered the DOM (a boundary's
    // client fallback while the range shows the server's settled content —
    // the adopted-fill shape: markup settled server-side, the slot arg
    // settles locally a beat later) must not displace the tracked range:
    // the next real insert would reconcile against nodes that were never
    // there and leave the server's beside the new content as permanent
    // residue. Claimed nodes are connected (or under a declared claim
    // root); phantom renders are neither, and keep `current` as-is.
    if (value && value !== current) {
      const arr = Array.isArray(value);
      for (const n of arr ? value : [value]) {
        if (n && n.nodeType) {
          if (!isHydrating(n)) return current;
          // Dev: a claimed element the parser moved out of `parent`.
          if ("_SOLID_DEV_" && n.nodeType === 1 && parent.nodeType === 1)
            checkParserMoved(parent, n);
        } else if (arr && (typeof n === "string" || typeof n === "number")) {
          // A raw primitive in an ARRAY during a claim pass is a text hole
          // whose claim failed (normalize adopts live text nodes while
          // hydrating). Materializing it would mutate DOM mid-claim, and
          // returning it would put a primitive into node bookkeeping — same
          // treatment as the phantom-node case above, which is exactly what
          // the fresh detached node this path used to allocate triggered.
          return current;
        }
      }
      // The claimed nodes are part of the region: a deferred boundary
      // claimed nothing beside them (see keepPending).
      if (arr && Array.isArray(current) && value.every(n => current.includes(n))) {
        current.forEach(n => value.includes(n) || (n._$u = 1));
        return current;
      }
    }
    return value;
  }
  if (value === current) return value;
  // A region can receive nodes that already sit in it: server nodes a
  // boundary claims on a late resume, after this insert's claim pass saw no
  // value for it (#3749). Re-inserting them would move connected nodes and
  // blur a focused input, so they stay put. Only while hydrating (the resume
  // window sets the flag): then claimed server nodes are the only nodes of
  // ours already in `parent`, and they arrive in server order. Every item
  // must be a node in `parent` (a raw primitive is a failed text claim and
  // still needs inserting); an empty array keeps its clear. The region may
  // already track the boundary's siblings in the same insert, claimed in the
  // root pass (#4049): reconciling against them re-inserts the boundary's
  // nodes, and reverses them when a sibling's `nextSibling` is the
  // boundary's first node. So the tracked nodes must all be among the items,
  // in the same order — a removal or a reorder still reconciles.
  if (hydrationRt !== null && sharedConfig.hydrating && value && value.length !== 0) {
    const tracked = [].concat(current ?? []);
    const items = [].concat(value);
    if (
      items.every(n => (n === tracked[0] && tracked.shift(), n?.parentNode === parent)) &&
      !tracked.length
    )
      return value;
  }
  const t = typeof value;

  if (t === "string" || t === "number") {
    const tc = typeof current;
    if (tc === "string" || tc === "number") {
      parent.firstChild.data = value;
    } else {
      if (ownsAllChildren(parent, current)) parent.textContent = value;
      else {
        // Foreign nodes present (e.g. stream-injected stylesheet links) —
        // replace only our own nodes, keeping text content leading.
        removeOwnedChildren(parent, current);
        parent.insertBefore(document.createTextNode(value), parent.firstChild);
      }
    }
  } else if (value === undefined) {
    cleanChildren(parent, current, marker);
  } else if (value.nodeType) {
    if (Array.isArray(current)) {
      cleanChildren(parent, current, marker ?? null, value);
    } else if (current != null && current.nodeType) {
      // `current` is a node we previously inserted but it may have been
      // moved out by user code (e.g. ref-driven migration, JSX wrapping)
      // since the last render. If it's still here, replace it in place;
      // otherwise append — never `replaceChild` a node that isn't ours.
      current.parentNode === parent
        ? parent.replaceChild(value, current)
        : parent.appendChild(value);
    } else if (current != null && parent.firstChild) {
      // A sole text child is the raw primitive, and `0` / `NaN` are falsy.
      // Truthiness would skip this replace and leave that text node beside
      // the new element (#3571).
      parent.replaceChild(value, parent.firstChild);
    } else {
      parent.appendChild(value);
    }
    if (marker || value[$$SLOT]) value[$$SLOT] = marker || parent;
  } else if (Array.isArray(value)) {
    const currentArray = Array.isArray(current);
    // Commit-time text materialization (normalize left primitives raw): a
    // primitive slot adopts the positional text node with a `.data` write
    // when one is there, and allocates only otherwise. The adopted node's
    // identity makes the reconcile below a no-op for that slot — the common
    // "dynamic text beside an element" update becomes one data write instead
    // of a node allocation plus a swap.
    for (let i = 0, len = value.length; i < len; i++) {
      const item = value[i],
        t = typeof item;
      if (t === "string" || t === "number") {
        const prev = currentArray ? current[i] : undefined;
        if (prev && prev.nodeType === 3) {
          // `_$d` is the last value written here: reading `.data` cost half of a text update.
          const last = prev._$d;
          if (last !== item && (last !== undefined || prev.data !== "" + item))
            prev.data = prev._$d = item;
          value[i] = prev;
        } else value[i] = document.createTextNode(item);
      }
    }
    if (value.length === 0) {
      cleanChildren(parent, current, marker);
    } else if (currentArray) {
      reconcileArrays(parent, current, value, marker);
    } else {
      // Same sole-primitive case: `0` / `NaN` still own a text node (#3571).
      if (current != null) cleanChildren(parent, current);
      reconcileArrays(parent, [], value);
    }
  } else if ("_SOLID_DEV_")
    // The server renderer's code for the same rule (`UNRECOGNIZED_INSERT_VALUE`
    // in server.ts); the finding locates to the owner whose binding inserted.
    devCheck({
      code: "UNRECOGNIZED_INSERT_VALUE",
      kind: "render",
      severity: "warn",
      message: `[UNRECOGNIZED_INSERT_VALUE] Unrecognized value. Skipped inserting (${typeof value}).`,
      data: { type: typeof value, value }
    });
  // Installed by `writeSelectValue` (#3928). Absent until a select value
  // misses, so apps that never bind one keep a null check here.
  selectInsert && selectInsert(parent);
  return value;
}

// Pending `<select value>` (#3928). `_$v` holds a scalar or a multi-select
// array until the matching option(s) are selected. Assigning an array to
// `.value` stringifies it and selects one option, so arrays select by walking
// `options` (`option.value == entry`, so `"1"` matches `1`). One `parentNode`
// step covers an optgroup. The array stays pending until every entry is
// selected; a capture `change` listener clears it first so a later insert
// cannot restore a selection the user changed. The microtask covers
// `<option value={expr}>`, assigned later in the same turn with no insert.
// Nullish values still go through the historical `.value` write.
function selectChange(e) {
  (e = e.currentTarget || e)._$v = null;
  e.removeEventListener("change", selectChange, true);
}
function writeSelectValue(node, value) {
  // `.map` is only on arrays — strings and numbers fall through to the scalar path.
  const had = node._$v && node._$v.map,
    has = value != null && value.map;
  if (has) had || node.addEventListener("change", selectChange, true);
  else had && node.removeEventListener("change", selectChange, true);
  const write = (node._$n = (node._$n || 0) + 1);
  if (value == null) {
    node._$v = null;
    return queueMicrotask(() => node._$n === write && (node.value = value)) || (node.value = value);
  }
  node._$v = value;
  (selectInsert ||= applySelectValue)(node);
  queueMicrotask(() => selectInsert(node));
}
// Keep the shared hook outside a per-select closure context.
function applySelectValue(p) {
  p && p._$v == null && (p = p.parentNode);
  const v = p && p._$v;
  if (v == null) return;
  if (v.map) {
    const o = [...p.options];
    for (let i = 0; i < o.length; i++) o[i].selected = v.some(x => x == o[i].value);
    v.every(x => o.some(el => el.value == x)) && selectChange(p);
  } else ((p.value = v), p.selectedIndex > -1 && p.value == v && (p._$v = null));
}

function normalize(value, current, multi, doNotUnwrap) {
  value = flatten(value, { skipNonRendered: true, doNotUnwrap });
  if (doNotUnwrap && typeof value === "function") return value;
  if (multi && !Array.isArray(value)) value = [value != null ? value : ""];
  // Before the text adoption below, so a waiting boundary's kept nodes hold
  // their positions (see keepPending).
  if (hydrationRt !== null) value = keepPending(value, current);
  // Primitives pass through RAW: normalize runs in the compute phase, where
  // a transition fork must not touch the live DOM (and must not pay a text
  // node allocation per changed value only for reconcile to swap it in).
  // insertExpression materializes them at commit, adopting the positional
  // text node with a `.data` write when one is there. The exception is
  // hydration claiming: adopting the already-live server text node here is
  // position bookkeeping, not a mutation, and insertExpression's claim pass
  // needs the node (a raw primitive there means the claim FAILED).
  // Only ACTUAL hydrating nodes (connected or under a declared claim root)
  // adopt: a detached subtree rendering while hydration is globally active —
  // eager JSX whose template claim missed because a falsy server conditional
  // never rendered it (#3163) — is a client render, and adopting its empty
  // placeholder here would swallow the primitive so the initial fill never
  // lands.
  // Only hydrate() raises `hydrating`, and it installs the runtime first: the
  // guard folds away in client-only bundles with the claim it gates.
  if (hydrationRt !== null && sharedConfig.hydrating && Array.isArray(value)) {
    for (let i = 0, len = value.length; i < len; i++) {
      const item = value[i],
        prev = current && current[i],
        t = typeof item;
      if ((t === "string" || t === "number") && prev && prev.nodeType === 3 && isHydrating(prev))
        value[i] = prev;
    }
  }
  return value;
}

// Applied after each `insert` update when the `host` option is present (e.g.
// portals): the slot's top-level nodes get a live `_$host` getter so event
// retargeting can route back to the slot's logical position in the source
// tree. Tagging here — rather than intercepting individual DOM calls — covers
// every insertion path (append, replaceChild, reconcile, hydration claim)
// without touching the hot reconcile loops. `$$HOST` holds the slot's
// accessor and short-circuits nodes already tagged for this host on
// subsequent updates. Every node shares one getter that reads it: V8 keeps an
// accessor in a descriptor array that other nodes of the same shape share,
// so a per-portal getter (the slot's closure, with its content) stayed
// reachable from any live node of that shape after the portal was disposed
// (#4852).
function hostGetter(this: any) {
  return this[$$HOST]();
}
function tagHost(value, host) {
  if (Array.isArray(value)) {
    for (let i = 0, len = value.length; i < len; i++) tagHost(value[i], host);
  } else if (value && value.nodeType && value[$$HOST] !== host) {
    value[$$HOST] = host;
    Object.defineProperty(value, "_$host", { get: hostGetter, configurable: true });
  }
}

// Whether the tracked `current` value accounts for all of the parent's
// children, using only O(1) boundary pointer reads — `childNodes.length`
// re-counts the child list after every mutation, which is O(n) on exactly
// the hot markerless clear path this guards. Foreign nodes appended after
// our content (late-flushed stylesheet <link>s at the end of <body>) break
// the `lastChild` identity. `current == null` (initial render / untracked
// content) reports true, preserving the designed clear-on-first-render
// behavior.
function ownsAllChildren(parent, current) {
  if (current == null) return true;
  if (Array.isArray(current)) {
    return current.length
      ? parent.firstChild === current[0] && parent.lastChild === current[current.length - 1]
      : parent.firstChild === null;
  }
  if (current === "") return parent.firstChild === null; // `textContent = ""` left no node behind
  if (current.nodeType) return parent.firstChild === current && parent.lastChild === current;
  // string/number content lives in a single leading text node
  const first = parent.firstChild;
  return first !== null && first.nodeType === 3 && parent.lastChild === first;
}

// Remove only the nodes tracked by `current` from a root-level (markerless)
// region, leaving foreign siblings in place.
function removeOwnedChildren(parent, current) {
  if (Array.isArray(current)) {
    for (let i = 0; i < current.length; i++) {
      const el = current[i];
      if (el.parentNode === parent) el.remove();
    }
  } else if (current.nodeType) {
    if (current.parentNode === parent) current.remove();
  } else {
    // string/number content lives in a leading text node (set via
    // `textContent = value`, before any foreign node was appended).
    const first = parent.firstChild;
    if (first && first.nodeType === 3) first.remove();
  }
}

function cleanChildren(parent, current, marker, replacement) {
  if (marker === undefined) {
    // Root-level clear (no marker). `textContent = ""` wipes every child,
    // which is only safe when the nodes we track are the parent's only
    // children. Streaming can append foreign nodes to the root (late-flushed
    // stylesheet <link>s land at the end of <body>) and those must survive a
    // re-render — wiping them drops loaded CSS.
    if (ownsAllChildren(parent, current)) return (parent.textContent = "");
    return removeOwnedChildren(parent, current);
  }
  if (current.length) {
    let inserted = false;
    for (let i = current.length - 1; i >= 0; i--) {
      const el = current[i];
      if (replacement !== el) {
        const tag = el[$$SLOT];
        const owns = el.parentNode === parent && (!tag || tag === (marker || parent));
        if (replacement && !inserted && !i)
          owns ? parent.replaceChild(replacement, el) : parent.insertBefore(replacement, marker);
        else if (owns) el.remove();
      } else inserted = true;
    }
  } else if (replacement) parent.insertBefore(replacement, marker);
  if (replacement && (marker || replacement[$$SLOT])) replacement[$$SLOT] = marker || parent;
}

function gatherHydratable(element, root) {
  // A prefix-scoped gather (a streamed boundary's late resume) names exactly
  // what it owns — collect wherever the keys sit, frame interiors included:
  // keys are namespaced by their producer chain, so a nested frame's content
  // can never match a foreign prefix. Selected natively: it runs once per
  // resume, and a full `_hk` sweep filtered in JS each time is a cost per
  // resume on the whole page. An adopted frame's occurrences do NOT gather
  // here: a scan of the root per occurrence is a cost per occurrence on the
  // whole page (37 ms on a 652-occurrence thread), so the frames client
  // indexes its element's keys once at adoption and serves its windows from
  // that (`claimScope` in frames/src/client.ts) — only a window a frame
  // opens with no root gathered yet falls through to this gather.
  const templates = element.querySelectorAll(
    root ? `[_hk^="${root.replace(/["\\]/g, "\\$&")}"]` : `*[_hk]`
  );
  // The ambient sweep claims only what this hydration root itself walks:
  // with a server-component integration installed, the frame regions it
  // owns are excluded (see enableServerComponentClaims); without one there
  // is nothing on the page to exclude.
  const inFrame =
    root || serverComponentClaims === null ? undefined : serverComponentClaims.inFrame(element);
  const registry = sharedConfig.registry;
  for (let i = 0; i < templates.length; i++) {
    const node = templates[i];
    if (inFrame !== undefined && inFrame(node)) continue;
    const key = node.getAttribute("_hk");
    // Live node wins over a detached fallback gathered earlier (#5411).
    if (!registry.get(key)?.isConnected) registry.set(key, node);
  }
} /** Hydration-walk primitive; not for hand-written code. @internal */
export function getHydrationKey(): string | undefined;

export function getHydrationKey() {
  return sharedConfig.getNextContextId();
}

// experimental
export const RequestContext: unique symbol = Symbol() as any;
