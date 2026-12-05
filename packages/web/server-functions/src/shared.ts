// @ts-nocheck
// Shared half of the server function transport: the pieces both peers must
// agree on byte-for-byte. Hoisted from SolidStart's fns/shared.ts and
// fns/serialization.ts with neutral header names.
//
// Two layers live here:
// - body negotiation: single arguments with a natural HTTP encoding (string,
//   FormData, Blob, ...) skip the serializer entirely, and JSON-safe values
//   ride plain JSON; everything else goes through the JSON codec from
//   ../serializer.js.
// - chunk framing: length-prefixed chunks so the receiver knows how much to
//   buffer before parsing, which lets async values (promises, streams)
//   arrive incrementally on one connection.

// The codec loads on demand, the moment a Serialized body actually has to
// be encoded or decoded — never at module scope. This module is in the
// eager graph of every bundle containing a server function reference (the
// transport imports it for headers and framing), and a static serializer
// import made every such bundle ship seroval + the web plugin set
// (~5.5 KB gz) even when all its calls carry JSON-safe data and the peer
// answers in kind (the server's JSON fast path in server.js). Plain-data
// apps never resolve the import; the first rich value — a Date result, a
// stream, a typed error — pulls the codec in one fetch and it stays
// (import() is cached per specifier, so there is deliberately no memo
// variable here — and the bare `await import` + immediate destructure at
// each use site is what lets the consumer's bundler tree-shake the lazy
// chunk down to the codec halves actually reached, instead of retaining
// the whole serializer surface behind an opaque namespace). Bundlers split
// the import into its own chunk; solid-web's packaging resolves it to the
// public `@solidjs/web/serialization` entry, the same instance custom
// codec plugins are authored against.

// The codec-free universal pieces moved out to their own layers so a
// router's eager graph can read them without this module (whose serializer
// import IS the codec): the declaration-metadata channel and the late-bound
// RPC seam live in registry.js, the flash cookie's isomorphic half beside
// the cookie codec in ../cookies.js. Re-exported here so every existing
// import site of the shared wire layer keeps working.
import { getServerFunctionMetadata, isServerFunction } from "./registry.js";
export {
  LIVE_LOCAL,
  LIVE_RESUME_FROM,
  LIVE_SOURCE,
  SERVER_FUNCTION_INVOKE,
  SERVER_FUNCTION_METADATA,
  getServerFunctionMetadata,
  getServerFunctionRPC,
  invoke,
  isServerFunction,
  provideServerFunctionRPC,
  withMeta
} from "./registry.js";
export {
  FLASH_COOKIE,
  clearFlashCookie,
  hasFlashCookie,
  matchFlashCookie
} from "../../src/cookies.js";
import { REVALIDATE_HEADER } from "../../src/response.js";

import { JSONCodecOptions } from "../../serialization/src/serializer-decode.js";

/**
 * The standardized body of a single-flight response (a response tagged with
 * `SINGLE_FLIGHT_HEADER`): the function's return `value` plus the
 * integration-produced `data` payload, folded into one round trip by the
 * HTTP handler. Integrations decoding passthrough responses themselves (no
 * registered consumer) see this shape from `decodeResponse`. The top level
 * is reserved for the protocol — integration payload lives entirely under
 * `data`, the envelope keyed by source id (the unnamed registration's
 * slice rides under the reserved id "true"); each slice can be any
 * codec-serializable value.
 */
export interface SingleFlightPayload<T = unknown, D = unknown> {
  /** The server function's return (or thrown) value. */
  value: T;
  /** The integration-produced data payload, keyed by source id. */
  data: D;
}

/**
 * Envelope context delivered alongside single-flight data: the transport
 * response, whose headers carry the integration metadata (the redirect
 * carrier for redirect-with-data, `X-Revalidate` keys) and status. The
 * body is already consumed — read `data` and `value` from the delivery,
 * not from here.
 */
export interface FlightDataContext {
  /** The HTTP response the data arrived on (metadata only). */
  response: Response;
}

/**
 * Consumer receiving single-flight data on the client: `data` is the
 * integration-produced payload (opaque to the protocol), `context` carries
 * the envelope metadata. `data` is `undefined` when the response carried
 * integration metadata (a redirect, revalidation keys) but the server
 * folded no slice for this source — the consumer still runs, to apply the
 * metadata. Async consumers are awaited before the function value is
 * returned to the caller, so caches are seeded first.
 */
export type FlightDataConsumer<D = unknown> = (
  data: D | undefined,
  context: FlightDataContext
) => void | Promise<void>;

/**
 * The public contract of a server function reference — what a `"use
 * server"` import is at runtime on either side: an async callable plus its
 * build-stable identity.
 */
export interface ServerFunction<A extends readonly any[] = any[], T = any> {
  (...args: A): Promise<T>;
  /** The build-stable function id (stable across the client and server builds). */
  readonly id: string;
  /**
   * The plain-HTTP address of this function — what a `<form action>` posts
   * to without the runtime (the integration behind `action={fn}` reads it).
   * Not where the reference's own call goes: that is `serverFunctionUrl(fn,
   * ...args)`, for a `GET()` reference — the url to preload or fetch.
   */
  readonly url: string;
}

/**
 * Per-call, invocation-scoped options for `invoke` — things that vary
 * between calls of the SAME function and cannot be declared (`GET`,
 * `withMeta`) or configured (`prepareRequest`). On the server the call is
 * in-process: `signal` still rejects the caller, the transport hints are
 * no-ops (they describe a wire that does not exist).
 */
export interface InvokeOptions {
  /**
   * The call's lifecycle. Aborting rejects the call with the signal's
   * reason and cancels the request (firing `request.signal` server-side);
   * a live source's iteration ends across reconnects. When provided, the
   * signal owns the wire — timeouts compose through it
   * (`AbortSignal.timeout`, `AbortSignal.any`).
   */
  signal?: AbortSignal;
  /**
   * Lets the request outlive the page — fire-and-forget calls during
   * unload (`pagehide`). Maps to fetch's `keepalive`, body-size caps
   * included.
   */
  keepalive?: boolean;
  /** Fetch priority hint — speculative prefetch vs. interaction fetch. */
  priority?: "high" | "low" | "auto";
}

/**
 * A reference's invocation channel, carried under `SERVER_FUNCTION_INVOKE`:
 * applies one call with per-call options. Declaration wrappers (`GET`,
 * `live`) forward it mechanically — they keep the call mapping 1:1. A
 * wrapper that shares calls (a deduping cache, a multicast channel) opts
 * in deliberately, deciding first what a caller's abort means for shared
 * work — or declines, leaving `invoke` to answer with a directed error.
 * Options arrive already validated — `invoke` admits only
 * invocation-scoped keys.
 */
export type ServerFunctionInvoker<A extends readonly any[] = any[], R = any> = (
  args: A,
  options?: InvokeOptions
) => R;

/**
 * Declaration-static metadata attached to a server function reference
 * through declaration wrappers (`GET`, `withMeta`). Read it with
 * `getServerFunctionMetadata`; routers and integrations detect capability
 * from here instead of property sniffing, and `prepareRequest` receives it
 * as `context.meta`. Write through `withMeta` — later writes shallow-merge
 * over earlier ones.
 */
export interface ServerFunctionMetadata {
  /** The declared HTTP method. Undeclared references call over POST. */
  readonly method?: "GET" | "POST";
  /**
   * A human-readable label for the function, seeded by development builds
   * from the compiled function's source name (dev tooling — inspectors,
   * logs). Dev-only: production builds emit no name. Not unique and not an
   * identity key — use `id` for identity. Seeded as a default: an explicit
   * `withMeta` write wins.
   */
  readonly name?: string;
  /**
   * This function's own send, client side: the transport calls it instead
   * of the configured `fetch` for every request the function makes, with
   * the configured send (the app's `fetch`, or the global) as `next`. For
   * an integration that answers a declared function's calls itself — a
   * prerendered build's static artifacts, a cache — while the app's
   * transport `fetch` stays the app's: pass on what you don't answer
   * through `next`. The contract is `fetch`'s (see
   * `ServerFunctionsClientConfig.fetch`); hydration adopts a
   * server-rendered read only if the send reaches the global `fetch` in the
   * same tick.
   *
   * ```ts
   * withMeta(getPosts, {
   *   fetch: (address, init, next) => cached(address) ?? next(address, init)
   * });
   * ```
   */
  readonly fetch?: (
    address: string,
    init: RequestInit,
    next: (address: string, init: RequestInit) => Response | Promise<Response>
  ) => Response | Promise<Response>;
  /** User-declared transport metadata attached with `withMeta`. */
  readonly [key: string]: unknown;
}

/**
 * The transport surface integrations consume through the late-bound RPC
 * seam (server-functions/registry.js) — filled by the transport halves when
 * the first server function reference is created (code that only exists in
 * a bundle when a `"use server"` function was actually compiled in), read
 * by routers so they never import the transport/codec statically.
 */
export interface ServerFunctionRPC {
  /**
   * The build's `GET` declaration wrapper (client fetch transport or
   * server in-process dispatch — see the respective entries).
   */
  GET<A extends readonly any[], R>(fn: (...args: A) => R): ServerFunction<A, Awaited<R>>;
  /**
   * `decodeResponse` bound to the configured codec: decodes a server
   * function response body the transport handed over whole (redirects,
   * revalidation). Resolves undefined for empty bodies and bodies without
   * a recognized encoding (e.g. a raw user Response).
   */
  decodeResponse<T = unknown>(response: Response): Promise<T | undefined>;
}

/**
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export type BodyFormatValue = (typeof BodyFormat)[keyof typeof BodyFormat];

// Codec options must match across peers, and decoding happens in more
// places than the fetch transport (routers decode integration responses
// themselves), so the config lives here in the universal layer — the
// client/server modules write through to it.
const codecConfig = { codec: undefined }; /**
 * Configures the codec options for the server function wire format (extra
 * Seroval plugins, feature policy, depth limit). Both peers must configure
 * identical options or payloads will not round-trip. The argument leg
 * (client → server) narrows the set on top of whatever is configured here:
 * arguments are client input and never decode `Response` or `Request`
 * values; results and hydration keep the full set. Usually called
 * indirectly through `configureServerFunctionsClient` /
 * `configureServerFunctionsServer` (their `codec` option writes through to
 * here); call it directly only from universal code configuring both sides
 * at once.
 */
export function configureServerFunctionsCodec(codec: JSONCodecOptions | undefined): void;

/** Configures the codec options (extra plugins etc. — must match the peer). */
export function configureServerFunctionsCodec(codec) {
  codecConfig.codec = codec;
} /**
 * The currently configured codec options (set through
 * `configureServerFunctionsCodec` or the client/server `codec` option), or
 * undefined when running on the defaults. Integrations pass this to
 * lower-level codec helpers so custom plugins configured by the app apply.
 *
 * Integration plumbing; not meant for hand-written application code.
 * @internal
 */
export function getServerFunctionsCodec(): JSONCodecOptions | undefined;

/** The currently configured codec options. */
export function getServerFunctionsCodec() {
  return codecConfig.codec;
}

// The single-flight consumers also live in the universal layer: routers are
// universal code, so the registration must be importable from any build
// (the server side simply never delivers to them). Consumers are keyed by
// source id — the id list travels on the wire in both directions (the
// request leg advertises what the client can consume, the response leg
// names what was folded) — and the unnamed registration (the bare
// consumer/hook signatures) rides under the reserved id "true".
const UNNAMED_FLIGHT_SOURCE = "true";
const flightConfig = { consumers: new Map() };

/**
 * Validates a flight data source id (both registration halves share the
 * rule): ids travel the `SINGLE_FLIGHT_HEADER` as a comma-separated list,
 * so they cannot be empty or contain commas, and "true" is reserved for
 * the unnamed registration.
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function assertFlightSource(source: string): void;

/** Validates a flight data source id. */
export function assertFlightSource(source) {
  if (source === UNNAMED_FLIGHT_SOURCE || source === "" || source.includes(",")) {
    throw new TypeError(
      `Invalid flight data source id "${source}": ids ride the ` +
        `${SINGLE_FLIGHT_HEADER} header as a comma-separated list, and "true" is ` +
        `reserved for the unnamed registration (the bare consumer/hook signatures).`
    );
  }
} /**
 * Registers the consumer the client transport delivers single-flight data
 * to. Subscribing is the single-flight opt-in: while any consumer is
 * registered the transport sends the request-leg `SINGLE_FLIGHT_HEADER` on
 * non-GET calls made while an action body runs (GET reads stay plain and
 * cacheable; other calls are not mutations, #4913), asking the server's
 * collection hooks to fold data into the response. When a single-flight
 * response arrives, the transport decodes the standardized
 * `{ value, data }` payload, delivers the data (with the response as
 * envelope context — redirect location, revalidation keys), and returns
 * `value` to the caller as if the call were plain. What to do with the
 * data (seed caches, navigate, ...) is entirely the consumer's business.
 *
 * Integration metadata is delivered whether or not data was folded: a
 * mutation response carrying the redirect carrier or `X-Revalidate` keys
 * (`redirect()`, `reload()`, `respond(value, { revalidate })`) reaches
 * every registered consumer, its `data` `undefined` where the server
 * folded no slice for that source. Subscribing is therefore the whole
 * opt-in for an integration that owns navigation or a cache: it applies
 * redirects and revalidation from the consumer, without wrapping the
 * call, and a redirect the server collected no data for (a cross-origin
 * target, no collector registered) still navigates. A successful mutation
 * that carries neither (nothing folded, no metadata) reaches every consumer
 * too, `data` `undefined`, when an action made it: a non-read call made while
 * an action body runs is a mutation, and the consumer applies its default —
 * a router revalidates everything (#4883). Only such a call sends the
 * request-leg header; one made outside an action (a query's fetcher, a
 * lookup) asks for no collection and gets no default, though its explicit
 * metadata still reaches the consumers (#4913).
 *
 * The one-argument form registers the unnamed consumer — the integration
 * that owns data production (a router), riding the keyed envelope under
 * the reserved id "true". The two-argument form
 * registers under a source id, pairing with the server's
 * `registerFlightDataSource(id, hook)`: each named consumer receives only
 * its own source's slice of the keyed envelope, so independent caches
 * (a router's and a query library's) coexist on one round trip without
 * displacing each other.
 *
 * One active consumer per source — a later registration replaces the
 * current one; returns an unsubscribe function. With no consumers
 * registered, no header is sent and the server does no collection work;
 * metadata-bearing responses, and ones an integration opted in manually,
 * pass through to the caller whole for the integration to decode itself.
 */
export function subscribeFlightData<D = unknown>(consumer: FlightDataConsumer<D>): () => void;
export function subscribeFlightData<D = unknown>(
  source: string,
  consumer: FlightDataConsumer<D>
): () => void;

/**
 * Registers a consumer the client transport delivers single-flight data
 * to: `consumer(data, { response })` — the source's own slice of the keyed
 * envelope (the unnamed one-argument form rides under the reserved id
 * "true") plus the response as envelope context (redirect carrier,
 * revalidation keys, status). One active consumer per source (a later
 * registration replaces the current one); returns an unsubscribe function.
 */
export function subscribeFlightData(sourceOrConsumer, maybeConsumer) {
  const named = typeof sourceOrConsumer === "string";
  if (named) assertFlightSource(sourceOrConsumer);
  const source = named ? sourceOrConsumer : UNNAMED_FLIGHT_SOURCE;
  const consumer = named ? maybeConsumer : sourceOrConsumer;
  flightConfig.consumers.set(source, consumer);
  return () => {
    if (flightConfig.consumers.get(source) === consumer) flightConfig.consumers.delete(source);
  };
} /**
 * The registered single-flight consumer for a source id ("true" — or no
 * argument — is the unnamed registration).
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function getFlightDataConsumer(source?: string): FlightDataConsumer | undefined;

/** The registered single-flight consumer for a source id. */
export function getFlightDataConsumer(source) {
  return flightConfig.consumers.get(source === undefined ? UNNAMED_FLIGHT_SOURCE : source);
} /**
 * The source ids with a registered consumer, in registration order — the
 * request-leg `SINGLE_FLIGHT_HEADER` value is exactly this list joined
 * with commas (the unnamed registration rides as "true").
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function getFlightDataSourceIds(): string[];

/** The source ids with a registered consumer. */
export function getFlightDataSourceIds() {
  return [...flightConfig.consumers.keys()];
}

/**
 * Whether a mutation response carries integration metadata — the redirect
 * carrier or `X-Revalidate` keys. Metadata is envelope-level (it describes
 * what the mutation did to every cache on the page), so a response carrying
 * it is delivered to every registered flight consumer, folded or not.
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function hasFlightMetadata(response: Response): boolean;

/** Whether a mutation response carries the redirect carrier or revalidation keys. */
export function hasFlightMetadata(response) {
  return response.headers.has(REDIRECT_HEADER) || response.headers.has(REVALIDATE_HEADER);
}

/**
 * Delivers a decoded single-flight envelope's `data` to the registered
 * consumers — THE delivery path, shared by every transport that can carry
 * the envelope (the plain server-function client and the frames client's
 * flight application), so a mutation reads identically whichever body
 * shape it arrived in.
 *
 * `data` is the keyed envelope, `{ [source]: slice }` (the unnamed
 * registration's slice under the reserved id "true"); `response` is the
 * envelope context, whose `SINGLE_FLIGHT_HEADER` names the folded sources.
 * Each registered consumer receives its own slice, in registration order,
 * awaited sequentially so caches are seeded before the caller sees the
 * value. Pending entries in the slices (values the collector folded while
 * still in flight, streamed after the response head) are settled before
 * any consumer runs. A consumer whose source was not folded is skipped —
 * unless the response carries integration metadata, or the server folded
 * nothing at all (a plain mutation, #4883), in which case it runs with
 * `data` `undefined` to apply the metadata or its default. Consumers are looked up
 * per delivery: an awaited consumer may unsubscribe another (a provider
 * tearing down under a navigation).
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function deliverFlightData(response: Response, data: unknown): Promise<void>;

/** Delivers each consumer its slice of a single-flight envelope's `data`. */
export async function deliverFlightData(response, data) {
  // The body decode resolves on the first chunk, while values a collector
  // folded still pending (the router's preload `query` promises) stream
  // after it. `allSettled`: a failed read belongs to the cache entry it
  // seeds, not to the mutation that carried it.
  if (data)
    await Promise.allSettled(
      Object.values(data).flatMap(s => (s && typeof s == "object" ? Object.values(s) : []))
    );
  // A response the server folded nothing into (no header) is envelope-level
  // like metadata: the mutation happened, and every consumer is told (#4883).
  const folded = response.headers.get(SINGLE_FLIGHT_HEADER)?.split(",");
  const metadata = !folded || hasFlightMetadata(response);
  for (const source of getFlightDataSourceIds()) {
    if (!metadata && !folded.includes(source)) continue;
    const consumer = getFlightDataConsumer(source);
    if (consumer) await consumer(data ? data[source] : undefined, { response });
  }
} /**
 * The intrinsic wire address of a server-component call: the function id,
 * suffixed with a realm-stable hash of the arguments when there are any.
 * Both peers derive it independently — the server names flight regions with
 * it, the client routes them by it — so it must stay deterministic across
 * realms and releases.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function frameAddress(id: string, args?: readonly unknown[]): string;

/**
 * The wire address of a server-component call: its function id and the
 * arguments it was called with.
 *
 * A mutation answering with fresh markup for something it invalidated has to
 * name the region it is replacing, and both peers have to arrive at the same
 * name independently — the client never told the server which boundaries it
 * is showing. A call's identity is the one thing they always share: the
 * client dispatched `(id, args)` and the server's collection pass calls
 * `(id, args)` again. So the protocol derives the address itself rather than
 * asking an integration to declare one, and a cache-backed router gets this
 * without writing anything.
 *
 * This is an ADDRESS, not a boundary identity: which DOM boundary is
 * currently showing a given call is a client-side lookup (see
 * `createServerComponentHandler`), so a call site whose arguments change
 * still morphs in place instead of remounting.
 */
export function frameAddress(id, args) {
  return args && args.length ? id + ":" + hashArguments(args) : id;
}

// A structural digest, stable across peers: key order is normalized so two
// equal argument lists always agree, and cycles degrade to a marker rather
// than throwing. The client keys a call's content, binding and version by
// this address, so two different argument lists must not share one
// (#5284): the text is unambiguous (strings quoted, primitives
// typed, a class instance tagged with its own string form) and the hash is
// FNV-1a, which spreads short inputs (`"Aa"` and `"BB"` folded together
// under the old `h * 31 + c`).
function hashArguments(args) {
  let hash = 0x811c9dc5;
  const text = stableString(args);
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

function stableString(value, seen) {
  if (value === null || typeof value !== "object") {
    return typeof value === "string"
      ? JSON.stringify(value)
      : typeof value === "bigint"
        ? value + "n"
        : String(value);
  }
  // Realm-stable forms for the codec's rich argument types: `String(value)`
  // for these is implementation-defined (a Date stringifies with the local
  // timezone, differently in Node and a browser) and the two peers hash
  // INDEPENDENTLY — the client from the args it dispatched, the server from
  // the args its collection pass calls with. A digest that diverges routes
  // the region nowhere, which degrades to a refetch invisibly.
  if (value instanceof Date) return "Date:" + value.getTime();
  seen || (seen = new Set());
  if (seen.has(value)) return "~";
  seen.add(value);
  if (value instanceof Map) {
    const entries = [];
    for (const [k, v] of value) {
      entries.push(stableString(k, seen) + "=>" + stableString(v, seen));
    }
    return "Map{" + entries.sort().join(",") + "}";
  }
  if (value instanceof Set) {
    const members = [];
    for (const v of value) members.push(stableString(v, seen));
    return "Set{" + members.sort().join(",") + "}";
  }
  if (Array.isArray(value)) {
    let out = "[";
    for (let i = 0; i < value.length; i++) out += (i ? "," : "") + stableString(value[i], seen);
    return out + "]";
  }
  // A class instance (a `URL`, `URLSearchParams`, typed array) carries its
  // state where `Object.keys` cannot see it: its own string form names it
  // (a plain object's is the same constant for all of them).
  let out = (typeof value.toString == "function" ? "" + value : "") + "{";
  const keys = Object.keys(value).sort();
  for (let i = 0; i < keys.length; i++) {
    out += (i ? "," : "") + JSON.stringify(keys[i]) + ":" + stableString(value[keys[i]], seen);
  }
  return out + "}";
} /**
 * The plain-HTTP address of a function: `<endpoint>/<id>`.
 *
 * The id lives in the path because the path is what per-function policy keys
 * on — edge rules, cache policies by path pattern, log aggregation, route
 * labels in traces — and because it leaves the URL with exactly one place to
 * carry it, so no header can disagree with what a cache stored the response
 * under. Arguments ride the query, which is keyed by standards-compliant
 * caches, scrubbed by ordinary log tooling, and inert under the path
 * normalization every proxy applies.
 *
 * This is the address rendered into documents (`<form action>`, a
 * reference's `.url`) and the one a scriptless or hand-driven caller hits:
 * answers at it are plain HTTP — raw `Response` values verbatim, real
 * redirect statuses, form-convention handling. The transport's own calls go
 * to `serverFunctionDataAddress`, whose answers are the codec's; splitting
 * the two shapes across two paths is what lets a shared cache store either
 * without one caller kind poisoning the other (#3094).
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function serverFunctionAddress(endpoint: string, id: string): string;

/** Builds the plain-HTTP address of a function: `<endpoint>/<id>`. */
export function serverFunctionAddress(endpoint, id) {
  const mount = endpoint.endsWith("/") ? endpoint.slice(0, -1) : endpoint;
  return `${mount}/${encodeURIComponent(id)}`;
} /**
 * The wire address of a scripted call: `<endpoint>/data/<id>`.
 *
 * Same address discipline as `serverFunctionAddress` — id in the path,
 * arguments in the query — at a path of its own, because the two caller
 * kinds receive differently shaped answers (codec encodings vs plain HTTP)
 * and a shared cache keys on the URL, not on request headers nothing tells
 * it to vary by. With each shape at its own path, a cached answer can only
 * ever be replayed to the caller kind it was made for (#3094).
 *
 * The literal `data` segment cannot collide with a function id: an id
 * occupies exactly one segment, so a two-segment path is only ever a data
 * address — a function id spelled `data` still parses at the bare address.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function serverFunctionDataAddress(endpoint: string, id: string): string;

/** Builds the wire address of a scripted call: `<endpoint>/data/<id>`. */
export function serverFunctionDataAddress(endpoint, id) {
  const mount = endpoint.endsWith("/") ? endpoint.slice(0, -1) : endpoint;
  return `${mount}/data/${encodeURIComponent(id)}`;
} /**
 * The wire address of a live call: `<endpoint>/live/<id>`.
 *
 * The third caller kind. A `live` loop reads the same codec stream a
 * scripted call would, framed as server-sent events so buffering
 * middleboxes pass it through unbuffered — a third answer shape, so a third
 * path, by the rule that gives the data address its own (#3094: caches key
 * on the url; #3406: a read carries no header of the transport's own that
 * could select the shape instead). Only the loop calls it, and the answer
 * is `no-store` — nothing preloads or caches a live address, which is what
 * lets the loop's position ride as a request header (`Last-Event-ID`)
 * rather than an argument.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function serverFunctionLiveAddress(endpoint: string, id: string): string;

/** Builds the wire address of a live call: `<endpoint>/live/<id>`. */
export function serverFunctionLiveAddress(endpoint, id) {
  const mount = endpoint.endsWith("/") ? endpoint.slice(0, -1) : endpoint;
  return `${mount}/live/${encodeURIComponent(id)}`;
} /**
 * Reads an address built by `serverFunctionAddress`,
 * `serverFunctionDataAddress` or `serverFunctionLiveAddress` back into its
 * id and caller kind (`data` and `live` name the shape the caller addressed,
 * and with it the shape of the answer; a live address is scripted too). A
 * path carrying more segments than the addresses give meaning to — or an id
 * segment whose percent-encoding does not decode — answers `null` rather
 * than matching on its prefix: an address the runtime does not fully
 * understand is a miss, not a call.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function parseServerFunctionAddress(
  pathname: string,
  endpoint: string
): { id: string; data: boolean; live: boolean } | null;

/** Reads an address back into its id and caller kind. */
export function parseServerFunctionAddress(pathname, endpoint) {
  const mount = endpoint.endsWith("/") ? endpoint.slice(0, -1) : endpoint;
  if (!pathname.startsWith(mount)) return null;
  const rest = pathname.slice(mount.length);
  if (!rest.startsWith("/")) return null;
  let segment = rest.slice(1);
  let data = false;
  let live = false;
  if (segment.startsWith("data/")) {
    segment = segment.slice(5);
    data = true;
  } else if (segment.startsWith("live/")) {
    segment = segment.slice(5);
    live = true;
  }
  if (!segment || segment.includes("/")) return null;
  try {
    return { id: decodeURIComponent(segment), data, live };
  } catch {
    // an id segment whose percent-encoding does not decode is not an address
    return null;
  }
}

/**
 * The longest url a `GET()` call goes out as. Longer, the call dispatches
 * over POST instead — a cache miss rather than a 414 from whichever proxy in
 * the chain draws the line first — so no url describes it (`serverFunctionUrl`
 * refuses to render one).
 * @internal
 */
export const MAX_GET_URL_LENGTH = 2000;

/** The id a url helper was handed: a reference's, or the id itself. */
function urlTargetId(target, helper) {
  if (typeof target === "string") return target;
  if (isServerFunction(target) && typeof target.id === "string") return target.id;
  throw new Error(`${helper} expects a server function reference (or its id).`);
}

/**
 * Body of both entries' `serverFunctionActionUrl`: the plain-HTTP address of
 * a function, `<endpoint>/<id>[?args=...]`.
 * @internal
 */
export function serverFunctionActionUrlFor(
  endpoint: string,
  target: ServerFunction | string,
  boundArgs: readonly unknown[]
): string;

export function serverFunctionActionUrlFor(endpoint, target, boundArgs) {
  const address = serverFunctionAddress(endpoint, urlTargetId(target, "serverFunctionActionUrl"));
  if (!boundArgs.length) return address;
  if (!isJSONSafe(boundArgs)) {
    throw new Error(
      "Bound arguments in an action url must be JSON-safe: the server reads them the way it " +
        "reads a form post's, and that convention has no codec. Pass the value through the " +
        "function's body, or call the reference instead of rendering a url for it."
    );
  }
  return `${address}?args=${encodeURIComponent(JSON.stringify(boundArgs))}`;
}

/**
 * Body of both entries' `serverFunctionUrl`: the url a `GET()` reference's
 * own call requests — `<endpoint>/data/<id>[?args=...]`, or for a live
 * reference `<endpoint>/live/<id>[?args=...]` — built the way the transport
 * builds it (JSON arguments in `args`; see `GET`'s client half) so a fetch
 * of it is the call. For a live reference that call is a standing event
 * stream: the url is for fetching by hand (`curl -N`), not for a preload
 * or prefetch, which would open a stream nothing reads. Refuses — rather
 * than answering with an address nothing would request — when the
 * reference is not a declared read (the default transport POSTs, and a
 * POST is not described by its url), when the arguments need the codec
 * (the transport encodes those asynchronously, and a url rendered as a
 * value cannot wait), and when the url would be long enough for the call
 * to fall back to POST.
 * @internal
 */
export function serverFunctionUrlFor(
  endpoint: string,
  fn: ServerFunction,
  args: readonly unknown[]
): string;

export function serverFunctionUrlFor(endpoint, fn, args) {
  if (!isServerFunction(fn) || typeof fn.id !== "string") {
    throw new Error("serverFunctionUrl expects a server function reference.");
  }
  const metadata = getServerFunctionMetadata(fn);
  if (!metadata || metadata.method !== "GET") {
    throw new Error(
      `serverFunctionUrl: "${fn.id}" is not a declared read. A call over the default ` +
        "transport is a POST — its arguments travel in the body, so no url describes it. " +
        "Declare the function with GET(fn) for a cacheable read that has a url, or start " +
        'the call itself: invoke(fn, { priority: "low" }, ...args).'
    );
  }
  // A live reference's own call connects at the live address (open
  // decision (d), Stage 8 B6): that is the url a fetch of which is the
  // call — a standing stream, so one to fetch by hand rather than preload.
  const address = metadata.live
    ? serverFunctionLiveAddress(endpoint, fn.id)
    : serverFunctionDataAddress(endpoint, fn.id);
  if (!args.length) return address;
  if (!isJSONSafe(args)) {
    throw new Error(
      "Arguments in a server function url must be JSON-safe: the transport encodes anything " +
        "else through the codec asynchronously, and a url rendered as a value cannot wait for " +
        "it. Pass JSON-safe arguments, or call the reference instead of rendering a url for it."
    );
  }
  const url = `${address}?args=${encodeURIComponent(JSON.stringify(args))}`;
  const length = new URL(url, globalThis.location?.href || "http://localhost").href.length;
  if (length > MAX_GET_URL_LENGTH) {
    throw new Error(
      `serverFunctionUrl: the url for "${fn.id}" with these arguments is ${length} characters; ` +
        `past ${MAX_GET_URL_LENGTH} the call dispatches over POST (a cache miss rather than a ` +
        "414), so no url describes it. Shorten the arguments, or call the reference instead."
    );
  }
  return url;
}

/**
 * Response header marking a thrown server-function error. The value is the
 * error's message (the structured error itself travels in the body); `"true"`
 * for thrown control-flow responses and non-Error values.
 */
export const ERROR_HEADER = "X-Server-Function-Error";

// HTTP header values are ByteStrings (latin1): Headers.set throws on code
// points above U+00FF (or corrupts them, per platform), which used to turn a
// thrown error with a CJK/emoji message into a bare 500 with nothing for the
// client to decode (solidjs/solid-start#1874). Messages that cannot ride a
// header verbatim travel percent-encoded behind this marker; verbatim
// messages that happen to start with the marker are encoded too, so
// `decodeErrorHeaderValue(encodeErrorHeaderValue(x)) === x` exactly —
// astral-plane characters included.
const ERROR_HEADER_MARKER = "=?1?";
// Anything outside printable latin1 (controls, DEL, > U+00FF) forces the
// encoded form; CR/LF never survive (header injection) and are stripped
// before the check, matching SolidStart's original `toHeaderValue` guard.
const NEEDS_ENCODING = /[^\x20-\x7e\xa0-\xff]/; /**
 * Encodes an error message for the `ERROR_HEADER` value. HTTP header values
 * are latin1 ByteStrings — `Headers.set` throws on code points above U+00FF
 * — so plain printable-latin1 messages ride verbatim (ASCII stays
 * byte-identical on the wire) and everything else (CJK, emoji, controls)
 * travels percent-encoded behind a marker. `decodeErrorHeaderValue`
 * round-trips the message exactly, astral-plane characters included (lone
 * surrogates are replaced with U+FFFD — they cannot survive UTF-8 anyway).
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function encodeErrorHeaderValue(value: string): string;

/**
 * Encodes an error message for the `ERROR_HEADER` value: plain printable
 * latin1 rides verbatim (the fast path — ASCII messages are byte-identical
 * on the wire), everything else is percent-encoded behind a marker.
 */
export function encodeErrorHeaderValue(value) {
  let stripped = String(value).replace(/[\r\n]+/g, "");
  // leading/trailing whitespace would be trimmed by Headers.set
  if (
    !NEEDS_ENCODING.test(stripped) &&
    !stripped.startsWith(ERROR_HEADER_MARKER) &&
    stripped === stripped.trim()
  ) {
    return stripped;
  }
  // encodeURIComponent throws on lone surrogates; well-form first (they
  // cannot round-trip through UTF-8 anywhere in the protocol anyway)
  if (typeof stripped.toWellFormed === "function") {
    stripped = stripped.toWellFormed();
  } else {
    stripped = stripped.replace(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
      "\uFFFD"
    );
  }
  return ERROR_HEADER_MARKER + encodeURIComponent(stripped);
} /**
 * Decodes an `ERROR_HEADER` value produced by `encodeErrorHeaderValue`:
 * marked values are percent-decoded, everything else (including values from
 * peers that never encode) passes through untouched.
 *
 * Integration plumbing for readers of `ERROR_HEADER`; not meant for
 * hand-written application code.
 * @internal
 */
export function decodeErrorHeaderValue(value: string): string;

/**
 * Decodes an `ERROR_HEADER` value produced by `encodeErrorHeaderValue`:
 * marked values are percent-decoded, everything else passes through
 * (including values from peers that never encode).
 */
export function decodeErrorHeaderValue(value) {
  if (typeof value !== "string" || !value.startsWith(ERROR_HEADER_MARKER)) {
    return value;
  }
  try {
    return decodeURIComponent(value.slice(ERROR_HEADER_MARKER.length));
  } catch {
    // not produced by our encoder after all — hand it over untouched
    return value;
  }
}

/** Header carrying the body format tag (a `BodyFormat` value). */
export const BODY_FORMAT_HEADER = "X-Server-Function-Format";

/**
 * The position a `live` loop reconnects from, on the request to a live
 * address — the header `EventSource` sends for the same purpose, so a cursor
 * source written against either reader reads one name. Its value is the
 * `id:` of the last event the loop received: a cursor the source named, or
 * the runtime's digest of a value-shaped yield (see `positionDigest`), which
 * lets the server skip re-sending a first emission the client already
 * holds. Rides only on the live address, which is `no-store` and never
 * preloaded — a position must never become an argument, where it would
 * change a read's url identity.
 * @internal
 */
export const LAST_EVENT_ID_HEADER = "Last-Event-ID";

/**
 * Per-iteration slot the `live` loop threads through its invoke options
 * (never a public option; process-local symbol): the reader records each
 * event's `id:` in `position`, the next connect sends it back as
 * `Last-Event-ID`, and the loop asks the reference for the LIVE address
 * when this is present. `open` builds the event-stream reader — installed
 * by `live()` itself, so a client that never imports `live` carries no
 * event-stream parser (the `provideRPC` pattern). `connection` is the slot
 * for the connection being made: the decoder sets `connection.ended`, a
 * promise for the body's end carrying how many deferreds were still open
 * (the lifetime signal — death or completion), the error the body ended
 * with, and the sweep the loop may run over the open ones.
 * @internal
 */
export const LIVE_WIRE = Symbol("solid.LiveWire");

/**
 * Header labelling the unknown-id 404: the address was well-formed but its
 * id is not registered in the deployment that answered (#3110). This is the
 * ordinary shape of version skew — a tab holding the previous build's ids
 * across a deploy — and the label is what lets an integration recover
 * (e.g. reload the document) instead of surfacing a generic failed call.
 * Nothing distinguishes it otherwise: a CDN 404 and a skew 404 look alike.
 */
export const UNKNOWN_HEADER = "X-Server-Function-Unknown";

/**
 * Header carrying a build id. The build integration adds it to calls
 * through `prepareRequest`; the client runtime never sends it. A server
 * configured with another `buildId` answers `409` with its own id under the
 * same header and the `UNKNOWN_HEADER` label, and does not run the function.
 * This catches the skew the unknown-id 404 cannot: a function whose id
 * survived the deploy but whose arguments or result changed shape.
 */
export const BUILD_HEADER = "X-Server-Function-Build";

/**
 * Header carrying a redirect to scripted callers. fetch FOLLOWS redirect
 * statuses before the transport can read them, so a scripted answer masks
 * the 3xx to 200 and this header carries what the mask erases: the author's
 * status and the target RESOLVED against the request url — exactly the
 * meaning HTTP assigns the `Location` a form post would have received.
 * Value: `<status> <absolute-url>`, decode with `decodeRedirectHeaderValue`.
 *
 * Carrying the resolved absolute form is the point (#3102, #3107): the
 * reader never guesses navigation strategy from how the author spelled the
 * target — `redirect("/")` and `redirect(new URL("/", url).href)` arrive
 * identical by construction, and same-origin vs cross-origin is a real URL
 * comparison, not a `startsWith("http")` coin toss. `Location` itself never
 * rides a masked answer: on a 200 it has no HTTP meaning, and it collided
 * with authored Locations on statuses that forward (a 201's created-at is
 * data, not navigation).
 */
export const REDIRECT_HEADER = "X-Server-Function-Redirect";

/**
 * Decodes a `REDIRECT_HEADER` value into the author's status and the
 * resolved absolute target. Integration plumbing for readers of the header
 * (routers); the wire format is the runtime's own, not a contract to parse
 * by hand.
 *
 * The documented output — a resolved ABSOLUTE http(s) target and a redirect
 * status — is enforced, not assumed (#3175): the absoluteness used to be a
 * property of the server having resolved it, and a hostile or buggy peer
 * could ride a `javascript:` target straight into the `location.href =
 * decoded.url` an integration reasonably writes. A value that does not
 * parse as an absolute http(s) url, or whose status is not one the runtime
 * masks, decodes to `undefined` — the same answer a missing header gives.
 */
export function decodeRedirectHeaderValue(
  value: string | null | undefined
): { status: number; url: string } | undefined {
  if (typeof value !== "string") return undefined;
  const at = value.indexOf(" ");
  if (at < 0) return undefined;
  const status = Number(value.slice(0, at));
  const url = value.slice(at + 1);
  if (!Number.isInteger(status) || !url) return undefined;
  if (status !== 301 && status !== 302 && status !== 303 && status !== 307 && status !== 308)
    return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
  return { status, url };
}

/**
 * Header driving the single-flight protocol on both legs: on the request it
 * opts the call into flight-data collection (the integration sends it on
 * calls whose response should fold in data), on the response it marks a
 * body carrying the standardized `{ value, data }` payload. How the data
 * is produced (and what it means) is entirely the integration's business —
 * core only owns the wire shape and the delivery.
 */
export const SINGLE_FLIGHT_HEADER = "X-Single-Flight";

/** FormData key used when a lone File is sent as the argument. */
export const FILE_FORM_KEY = "__server_function_file__";

export const BodyFormat = {
  Serialized: "0",
  String: "1",
  FormData: "2",
  URLSearchParams: "3",
  Blob: "4",
  File: "5",
  ArrayBuffer: "6",
  Uint8Array: "7",
  /**
   * Plain `JSON.stringify` — the fast path for JSON-safe payloads on both
   * legs: argument lists on the request, results (single-flight envelopes
   * included) on the response.
   */
  Json: "8",
  /**
   * No body at all — a function that returned nothing. It marks the response
   * as one the runtime encoded, which separates a void result with a status
   * on it from a refusal answered by something else. Decoding falls through
   * to `undefined`, which is what a peer predating the tag reads too.
   */
  Void: "9"
};

// Nesting deeper than this is not JSON-safe. The guard itself walks an
// explicit stack so any depth is CHECKABLE, but claiming safety means
// JSON.stringify must then deliver. Stringify is recursive and the cliff
// is engine-dependent: Node 24.19 (CI) overflows around 5900 nested
// objects on the default V8 stack; Node 26 still clears 10k. The ceiling
// sits below the Node 24 cliff with headroom for heavier frames / linux
// x64 CI. Past it the value goes to the codec, whose own depth limit
// produces a structured error instead of a RangeError that dispatch
// would misread as the function failing.
const JSON_SAFE_DEPTH_LIMIT = 4096;

// Sentinel frame on the traversal stack: "all children of the entry below
// are done — pop it from the ancestor path". Module-private, so it can
// never collide with user data.
const EXIT = {}; /**
 * Whether a value survives a `JSON.stringify` round trip faithfully: JSON
 * primitives (numbers `JSON.stringify` spells faithfully only), arrays,
 * and plain objects. Anything else — Dates, Maps, typed arrays, undefined
 * (bare or as a property), NaN, `-0`, class instances, cyclic structures —
 * needs the codec. Never throws: cycles and pathological depth answer
 * `false`. Both peers negotiate the wire format with this guard: the
 * client for argument lists, the server for results.
 */
export function isJSONSafe(value: unknown): boolean;

/**
 * Whether a value survives a `JSON.stringify` round trip faithfully: JSON
 * primitives (numbers `JSON.stringify` spells faithfully only), arrays,
 * and plain objects. Anything else — Dates, Maps, typed arrays, undefined
 * (bare or as a property), NaN, `-0`, class instances, cyclic structures —
 * needs the codec. Both peers negotiate with this same guard: the client
 * for argument lists (see client.js), the server for results (see
 * server.js encodeResult) — so the codec rides the wire exactly when a
 * value actually needs it.
 *
 * Traversal is iterative on an explicit stack with an ancestor set: the
 * old recursive walk overflowed on cycles (forever) and on deep nesting
 * stringify itself handles on a given engine, and that RangeError escaped
 * into dispatch's catch as a phantom function error. Cycle detection is
 * ancestor-based on purpose: a value referenced twice WITHOUT a cycle is
 * still JSON-safe (stringify duplicates it, as the fast path always has)
 * — a seen-forever set would start waking the codec for plain data that
 * merely aliases.
 */
export function isJSONSafe(value) {
  const stack = [value];
  const ancestors = new Set();
  while (stack.length) {
    const v = stack.pop();
    if (v === EXIT) {
      ancestors.delete(stack.pop());
      continue;
    }
    if (v === null) continue;
    const t = typeof v;
    if (t === "string" || t === "boolean") continue;
    if (t === "number") {
      // A signed zero belongs with NaN and the infinities, not with the
      // finite numbers: `JSON.stringify(-0)` is `"0"`, so the fast path
      // would carry it and silently flatten the sign — the same class of
      // quiet corruption the branches below refuse (`undefined` read back
      // as `null`, a sparse hole read back as `null`). The codec spells it
      // exactly (seroval has a constant for it), so `-0` rides the codec
      // like every other number stringify cannot spell (#3253).
      if (!Number.isFinite(v) || Object.is(v, -0)) return false;
      continue;
    }
    if (t !== "object") return false;
    // a value on its own ancestor path is a cycle — JSON.stringify throws
    if (ancestors.has(v) || ancestors.size >= JSON_SAFE_DEPTH_LIMIT) return false;
    ancestors.add(v);
    stack.push(v, EXIT);
    if (Array.isArray(v)) {
      // index iteration on purpose: a sparse array's holes read undefined
      // (unsafe — stringify corrupts them to null), which for-in would skip
      for (let i = 0; i < v.length; i++) stack.push(v[i]);
    } else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) return false;
      // A plain object carrying an iteration protocol is NOT its enumerable
      // keys: stringify would drop the symbol-keyed method and ship `{}`,
      // silently losing the stream (async generators dodge this branch only
      // by prototype). Such values must ride the codec.
      if (Symbol.asyncIterator in v || Symbol.iterator in v) return false;
      for (const k in v) {
        // Through the descriptor, never `v[k]`: reading a getter here MINTS
        // a value nobody guards — a rejecting promise from a getter took
        // the process down as an unhandled rejection before the codec ever
        // saw the object (#3176). Any accessor answers "not safe": the
        // codec path materializes it under guardFailures' protection.
        const descriptor = Object.getOwnPropertyDescriptor(v, k);
        if (descriptor === undefined || !("value" in descriptor)) return false;
        stack.push(descriptor.value);
      }
    }
  }
  return true;
} /**
 * Picks a direct HTTP encoding (headers + BodyInit) for values that have
 * one — strings, FormData, URLSearchParams, File, Blob, ArrayBuffer,
 * Uint8Array. Returns undefined when the value needs the serializer.
 *
 * Transport building block used by the fetch transport and the HTTP
 * handler; not meant for hand-written code.
 * @internal
 */
export function getHeadersAndBody(
  body: unknown
): { headers?: Record<string, string>; body: BodyInit } | undefined;

/**
 * Picks a direct HTTP encoding for values that have one. Returns undefined
 * when the value needs the serializer (the caller then uses the codec).
 */
export function getHeadersAndBody(body) {
  switch (true) {
    case typeof body === "string":
      return {
        headers: {
          "Content-Type": "text/plain",
          [BODY_FORMAT_HEADER]: BodyFormat.String
        },
        body
      };
    case body instanceof FormData:
      return {
        headers: {
          [BODY_FORMAT_HEADER]: BodyFormat.FormData
        },
        body
      };
    case body instanceof URLSearchParams:
      return {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          [BODY_FORMAT_HEADER]: BodyFormat.URLSearchParams
        },
        body
      };
    case typeof File !== "undefined" && body instanceof File: {
      const formData = new FormData();
      formData.append(FILE_FORM_KEY, body, body.name);
      return {
        headers: {
          [BODY_FORMAT_HEADER]: BodyFormat.File
        },
        body: formData
      };
    }
    case body instanceof Blob:
      return {
        headers: {
          [BODY_FORMAT_HEADER]: BodyFormat.Blob
        },
        body
      };
    case body instanceof ArrayBuffer:
      return {
        headers: {
          [BODY_FORMAT_HEADER]: BodyFormat.ArrayBuffer
        },
        body
      };
    case body instanceof Uint8Array:
      return {
        headers: {
          [BODY_FORMAT_HEADER]: BodyFormat.Uint8Array
        },
        body: new Uint8Array(body)
      };
    default:
      return undefined;
  }
} /**
 * Decodes a Request/Response body according to its `BODY_FORMAT_HEADER`
 * tag (falling back to content-type sniffing for form posts that never saw
 * the client runtime). The inverse of `getHeadersAndBody` + the serialized
 * stream. Resolves undefined for bodies without a recognized encoding.
 *
 * CONSUMES `source`: the body is read where it lies, not from a clone
 * (#3244). A tee branch nobody reads queues every byte that passes through
 * the branch somebody does — one abandoned clone costs the whole payload in
 * memory and defeats the backpressure/cancellation discipline of the read
 * that owns the real body. The caller that still needs its own copy hands
 * over one: that is exactly what `decodeResponse`, the integration-facing
 * entry, does.
 *
 * Transport building block; use `decodeResponse` from integration code.
 * @internal
 */
export function extractBody(
  source: Request | Response,
  codecOptions?: JSONCodecOptions,
  wire?: unknown
): Promise<unknown>;

/**
 * Decodes a Request/Response body according to its format tag (falling back
 * to content-type sniffing for form posts that never saw the client
 * runtime). The inverse of `getHeadersAndBody` + the serialized stream.
 * `wire` is the live loop's slot (see `LIVE_WIRE`), threaded through so a
 * Serialized body framed as an event stream reads through its reader.
 */
export async function extractBody(source, codecOptions, wire) {
  const contentType = source.headers.get("content-type");
  const format = source.headers.get(BODY_FORMAT_HEADER);

  switch (true) {
    case format === BodyFormat.Serialized:
      return await deserializeStream(source, codecOptions, wire);
    case format === BodyFormat.Json:
      return JSON.parse(await source.text());
    case format === BodyFormat.String:
      return await source.text();
    case format === BodyFormat.File: {
      const formData = await source.formData();
      return formData.get(FILE_FORM_KEY);
    }
    case format === BodyFormat.FormData:
    case contentType && contentType.startsWith("multipart/form-data"):
      return await source.formData();
    case format === BodyFormat.URLSearchParams:
    case contentType && contentType.startsWith("application/x-www-form-urlencoded"):
      return new URLSearchParams(await source.text());
    case format === BodyFormat.Blob:
      return await source.blob();
    case format === BodyFormat.ArrayBuffer:
      return await source.arrayBuffer();
    case format === BodyFormat.Uint8Array:
      return new Uint8Array(await source.arrayBuffer());
  }

  return undefined;
} /**
 * Frame one payload for the server-function wire: a `;0x<len32>;` length
 * prefix followed by the utf-8 data. Both transports (server-function
 * responses and frame streams) share this framing.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function createChunk(data: string): Uint8Array;

/*
 * Chunk framing (originally by Alexis):
 *
 * A "chunk" is a piece of data emitted by the streaming serializer.
 * Each chunk is a 12-byte header — `;0x` + 32-bit byte length in hex + `;` —
 * followed by the UTF-8 encoded payload. The length prefix tells the reader
 * how much data to buffer before parsing, so multiple chunks (async values
 * resolving over time) can share one connection.
 */
// Exported for other framed transports over the same wire convention (frame
// streams frame their chunks identically — see frame-transport.js) so there
// is exactly one framing implementation.
export function createChunk(data) {
  const encodeData = CHUNK_ENCODER.encode(data);
  const bytes = encodeData.length;
  // The header carries exactly 8 hex digits. A longer length would widen it
  // past 12 bytes and every reader would misframe the rest of the stream.
  if (bytes > MAX_CHUNK_BYTES) {
    throw new RangeError("Server function chunk is too large to frame.");
  }
  const chunk = new Uint8Array(12 + bytes);
  chunk.set(CHUNK_ENCODER.encode(`;0x${bytes.toString(16).padStart(8, "0")};`)); // 32-bit
  chunk.set(encodeData, 12);
  return chunk;
}

const CHUNK_ENCODER = /* @__PURE__ */ new TextEncoder();
// Fatal, so a payload that is not valid UTF-8 is refused instead of being
// decoded with U+FFFD substituted. `createChunk` always writes valid UTF-8,
// so only a corrupted or hand-built stream can trip it. Stateless use only:
// every call decodes one whole payload, so one instance serves every reader.
const CHUNK_DECODER = /* @__PURE__ */ new TextDecoder("utf-8", { fatal: true });
const MAX_CHUNK_BYTES = 0xffffffff;
// A store over this size is shrunk to its unread bytes after each frame (see
// the end of `ChunkReader.next`). A store at or under it is kept as is.
const RETAINED_STORE_BYTES = 64 * 1024;

const DONE = { done: true, value: undefined };

function malformedStream() {
  return new Error("Malformed server function stream.");
}

export class ChunkReader {
  constructor(stream) {
    this.reader = stream.getReader();
    // `buffer` is the view of not-yet-consumed bytes; `store` is its backing
    // allocation, kept separately so growth can be amortized (see readChunk).
    this.store = new Uint8Array(0);
    this.buffer = this.store;
    this.done = false;
    // Set by `cancel()`. A cancelled read ends cleanly even when it stops
    // partway through a frame.
    this.cancelled = false;
  }

  /** Reads once into the buffer; answers whether the reader was cancelled. */
  async readChunk() {
    const chunk = await this.reader.read();
    if (chunk.done) {
      this.done = true;
      return this.cancelled;
    }
    // Amortized growth (#3154). Reallocating the whole buffer per network
    // read made one frame O(reads²): a 1 MiB argument payload delivered at
    // the ~66 B reads a slow client actually produces cost ~200× the CPU of
    // the same payload at normal read sizes — all of it blocking the event
    // loop, inside bodySizeLimit on the server and unbounded on the client
    // leg, where the same reader decodes responses. Three tiers, cheapest
    // first: append in place while the store has tail room; compact the
    // consumed prefix (next() advances `buffer` past drained frames) when
    // reclaiming it makes room; reallocate at ≥2× only when the frame
    // genuinely outgrew the store. Same bytes, same framing, same failure
    // behavior — only the allocation strategy changes.
    const incoming = chunk.value;
    const store = this.store;
    const start = this.buffer.byteOffset;
    const end = start + this.buffer.length;
    const needed = this.buffer.length + incoming.length;
    if (end + incoming.length <= store.length) {
      store.set(incoming, end);
      this.buffer = store.subarray(start, end + incoming.length);
    } else if (needed <= store.length) {
      store.copyWithin(0, start, end);
      store.set(incoming, this.buffer.length);
      this.buffer = store.subarray(0, needed);
    } else {
      const grown = new Uint8Array(Math.max(needed, store.length * 2));
      grown.set(this.buffer);
      grown.set(incoming, this.buffer.length);
      this.store = grown;
      this.buffer = grown.subarray(0, needed);
    }
    return this.cancelled;
  }

  async next() {
    // A cancelled read is over. Frames still buffered are not delivered:
    // the caller asked to stop, and frames cancels a superseded response
    // precisely so its later chunks are not applied. The check repeats after
    // every read below, because `cancel()` can run while a read is pending,
    // or after one has already resolved with data.
    if (this.cancelled) return DONE;
    // A network read boundary can land anywhere — inside the 12-byte header
    // just as easily as inside a payload — so buffer until the whole header
    // is present before parsing it. Parsing a truncated header used to
    // mis-read the length (or throw) whenever a proxy/TLS record split a
    // frame, which no localhost test ever produces.
    while (this.buffer.length < 12) {
      if (this.done) {
        if (this.buffer.length === 0) return DONE;
        throw malformedStream();
      }
      if (await this.readChunk()) return DONE;
    }
    // `;0x00000000;`, exactly: the delimiters, the `0x`, then 8 hex digits
    // naming how many payload bytes to wait for. `parseInt` used to accept
    // any 10 bytes it could read a number from, so a header with the wrong
    // delimiters or trailing junk (`;0x5zzzzzzz;`) decoded as a real frame.
    const header = String.fromCharCode(...this.buffer.subarray(0, 12));
    if (!/^;0x[\dA-Fa-f]{8};$/.test(header)) throw malformedStream();
    const bytes = parseInt(header.slice(3, 11), 16);
    while (bytes > this.buffer.length - 12) {
      if (this.done) {
        throw malformedStream();
      }
      if (await this.readChunk()) return DONE;
    }
    let partial;
    try {
      partial = CHUNK_DECODER.decode(this.buffer.subarray(12, 12 + bytes));
    } catch {
      throw malformedStream();
    }
    this.buffer = this.buffer.subarray(12 + bytes);
    // Shrink an oversized store to the bytes still unread, after each frame.
    // Without this, the doubled allocation from one large frame was kept
    // until the stream ended. For a live source or a frames connection, that
    // can be as long as the page is open.
    //
    // The rule looks only at what is left to read, so a connection that goes
    // idle right after a large frame releases it at once. The cost is that a
    // steady stream of frames over 64 KiB regrows its store for each one.
    // That is a few doubling allocations per frame, small next to decoding
    // the frame. Frames under 64 KiB never trigger it, so the #3154 steady
    // state for small frames is unchanged. Unread bytes (the next frame's,
    // arriving with this one) are copied over only up to 64 KiB, which is
    // still far cheaper than keeping the large store.
    if (this.store.length > RETAINED_STORE_BYTES && this.buffer.length <= RETAINED_STORE_BYTES) {
      this.store = this.buffer = this.buffer.slice();
    }
    return { done: false, value: partial };
  }

  async drain(interpret) {
    try {
      while (true) {
        const result = await this.next();
        if (result.done) {
          break;
        }
        interpret(result.value);
      }
    } catch (error) {
      // Nothing will read the rest of the body, so release it instead of
      // leaving it locked and unread until it is collected.
      this.cancel(error).catch(() => {});
      throw error;
    }
  }

  /** End the read: the body is cancelled through the lock this reader
   *  holds, and a pending `next()` resolves done, even partway through a
   *  frame. */
  cancel(reason) {
    this.cancelled = true;
    return this.reader.cancel(reason);
  }
}

/**
 * Frame one payload as a server-sent event — the framing a live address
 * answers in. The same codec payloads `createChunk` frames ride one per
 * event so buffering middleboxes, trained on `text/event-stream`, pass them
 * through unbuffered; `id` (when given) rides as the event's `id:` field,
 * which is what a reconnecting loop echoes back as `Last-Event-ID`.
 *
 * Payloads are `JSON.stringify` output and so carry no raw CR/LF, but the
 * split is done regardless: a payload IS one `data:` line per line, and
 * the reader joins them back with `\n`, so the framing is correct for any
 * string rather than for the strings it happens to see.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function createEventChunk(data: string, id?: string): Uint8Array;

/** Frames one payload as a server-sent event (see the notes above). */
export function createEventChunk(data, id) {
  // An `id` may not carry U+0000 (the reader ignores one that does — the
  // spec's rule); nothing else needs escaping — a field value runs to the
  // end of its line, and the payload's lines were split above it.
  let event = id !== undefined && !id.includes("\0") ? `id: ${id}\n` : "";
  for (const line of data.split(/\r\n|\r|\n/)) event += `data: ${line}\n`;
  return CHUNK_ENCODER.encode(event + "\n");
}

/**
 * The heartbeat a live response writes while idle: an event-stream comment,
 * invisible to the reader, that keeps proxies with idle timeouts from
 * closing a connection that is merely waiting.
 * @internal
 */
export const EVENT_STREAM_HEARTBEAT = /* @__PURE__ */ new TextEncoder().encode(":\n\n");

/**
 * Whether a Request/Response body is framed as an event stream (by content
 * type — the framing a live address answers in).
 * @internal
 */
export function isEventStream(source: Request | Response): boolean;

/** Whether a Request/Response body is framed as an event stream. */
export function isEventStream(source) {
  const contentType = source.headers.get("content-type");
  return !!contentType && contentType.startsWith("text/event-stream");
}

/**
 * The reader for what `createEventChunk` writes — `ChunkReader`'s
 * counterpart for the event-stream framing, same `next()`/`drain()` shape
 * so `deserializeStream` runs unchanged over either. Only `data:` and `id:`
 * are read; `event:`, `retry:` and unknown fields are ignored (the
 * transport carries one kind of event and owns its own backoff), comments
 * are heartbeats. An event dispatches on its blank line; an event the body
 * ends inside is discarded, as the spec says, and the drain's end-of-body
 * sweep fails whatever it left open.
 *
 * Each dispatched event's `id:` is recorded on `wire.position` — the value
 * the loop sends as `Last-Event-ID` on its next connect.
 *
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export class EventStreamReader {
  constructor(stream, wire) {
    this.reader = stream.getReader();
    this.decoder = new TextDecoder();
    this.wire = wire;
    this.buffer = "";
    this.done = false;
    this.data = null; // lines of the event being assembled
    this.id = undefined;
  }

  async read() {
    const chunk = await this.reader.read();
    if (chunk.done) {
      this.done = true;
      this.buffer += this.decoder.decode();
    } else {
      this.buffer += this.decoder.decode(chunk.value, { stream: true });
    }
  }

  // The next complete line, or null when the buffer holds none. A line ends
  // at CRLF, LF or CR; a CR at the very end of the buffer may be half of a
  // CRLF split across network reads, so it waits for the next read (unless
  // the body is done, when it is a whole terminator).
  takeLine() {
    const buffer = this.buffer;
    const cr = buffer.indexOf("\r");
    const lf = buffer.indexOf("\n");
    const end = cr < 0 ? lf : lf < 0 ? cr : Math.min(cr, lf);
    if (end < 0) return null;
    let skip = 1;
    if (buffer[end] === "\r") {
      if (end + 1 === buffer.length) {
        if (!this.done) return null;
      } else if (buffer[end + 1] === "\n") skip = 2;
    }
    this.buffer = buffer.slice(end + skip);
    return buffer.slice(0, end);
  }

  async next() {
    while (true) {
      const line = this.takeLine();
      if (line === null) {
        if (this.done) return { done: true, value: undefined };
        await this.read();
        continue;
      }
      if (line === "") {
        // dispatch — an event with no data field is not an event
        const data = this.data;
        const id = this.id;
        this.data = null;
        this.id = undefined;
        if (data === null) continue;
        if (id !== undefined && this.wire) this.wire.position = id;
        return { done: false, value: data.join("\n") };
      }
      if (line[0] === ":") continue; // comment (heartbeat)
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      let value = colon < 0 ? "" : line.slice(colon + 1);
      if (value[0] === " ") value = value.slice(1);
      if (field === "data") (this.data ??= []).push(value);
      else if (field === "id" && !value.includes("\0")) this.id = value;
    }
  }

  async drain(interpret) {
    while (true) {
      const result = await this.next();
      if (result.done) {
        break;
      }
      interpret(result.value);
    }
  }

  /** End the read (see `ChunkReader.cancel`). */
  cancel(reason) {
    return this.reader.cancel(reason);
  }
}

/**
 * The runtime's position for a value-shaped yield: a digest of the value's
 * JSON form, carried as the event's `id:` and echoed back on reconnect so
 * the server can skip re-sending a first emission the client already holds
 * (the data-tier analog of a frame's hole digest). Over `JSON.stringify` of
 * the VALUE, not over the codec record that carries it — a record's
 * reference ids depend on what the stream sent before it, so the same value
 * encodes differently on a fresh connection. `undefined` for a yield that
 * is not JSON-safe: such a yield carries no id and is never skipped.
 *
 * FNV-1a in two 32-bit lanes (a second seed, not a 64-bit arithmetic that
 * JavaScript lacks) → 16 hex characters. Not a security boundary: an equal
 * digest only elides a re-send the client would have discarded as equal.
 * @internal
 */
export function positionDigest(value: unknown): string | undefined;

/** Digests a JSON-safe value for use as an event id (see the notes above). */
export function positionDigest(value) {
  if (value === undefined || !isJSONSafe(value)) return undefined;
  const text = JSON.stringify(value);
  if (typeof text !== "string") return undefined;
  return textDigest(text);
}

/**
 * The digest behind `positionDigest`, over a string as-is: the frame tier's
 * hole/fragment digest (RFC 11 §9.5, Hole hashes) — minted by the server
 * over the html it emits, stored by the client per hole, echoed back on a
 * resume as the have-list. Same lanes, same width, same non-goal (a
 * collision elides a re-send, nothing more).
 * @internal
 */
export function textDigest(text: string): string;

export function textDigest(text) {
  let a = 0x811c9dc5;
  let b = 0x050c5d1f;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

// A codec frame's payload is `JSON.stringify` of a SerovalNode — it always
// opens with `{` — so a payload opening with `!` is unambiguously not data.
// The error trailer rides that seam: when encoding fails AFTER the head is
// committed (status spent, no error tag possible), the failure travels in
// band as a terminal `!`-frame instead of a truncated body the peer would
// decode as `undefined` (#3117). The decoder throws it — as the response
// value when it is the first frame, and into every still-pending async
// value when it arrives mid-stream.
const ERROR_TRAILER_PREFIX = "!";

/**
 * Encodes a terminal error-trailer frame payload. The value is expected to
 * be already sanitized by the caller; only `name` and `message` travel.
 * Transport wire detail; not meant for hand-written code.
 * @internal
 */
export function encodeErrorTrailer(error: unknown): string;

/** Encodes a terminal error-trailer frame payload (see the notes above). */
export function encodeErrorTrailer(error) {
  const shaped = error instanceof Error ? error : new Error(String(error));
  return (
    ERROR_TRAILER_PREFIX +
    JSON.stringify(
      shaped.name && shaped.name !== "Error"
        ? { name: shaped.name, message: shaped.message }
        : { message: shaped.message }
    )
  );
}

function errorFromTrailer(payload) {
  let shape;
  try {
    shape = JSON.parse(payload.slice(1));
  } catch {
    shape = null;
  }
  const error = new Error(
    shape && typeof shape.message === "string"
      ? shape.message
      : "Server function result could not be delivered."
  );
  if (shape && typeof shape.name === "string") error.name = shape.name;
  return error;
} /**
 * Serializes a value as a stream of length-prefixed SerovalNode chunks.
 * Async values (promises, streams) keep the stream open until they settle,
 * so one connection carries incremental results. Codec options must match
 * the deserializing peer.
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function serializeStream(
  value: unknown,
  codecOptions?: JSONCodecOptions
): ReadableStream<Uint8Array>;

/**
 * Serializes a value as a stream of framed SerovalNode chunks. Async values
 * keep the stream open until they settle. Codec options (plugins, feature
 * policy, depth limit) must match the deserializing peer.
 *
 * Deliberately teardown-free: this half is re-exported into CLIENT bundles
 * (rich-args upload, serializeString), where request-lifetime plumbing is
 * dead weight. The server response path — the only place a consumer can
 * disconnect from a still-producing stream — uses the hardened variant in
 * server.js.
 */
export function serializeStream(value, codecOptions) {
  return new ReadableStream({
    // async on purpose: the codec is late-loaded (see the loading notes at
    // the top of this module), and a ReadableStream start may return a
    // promise — reads wait for it, so the stream's contract is unchanged
    async start(controller) {
      const { serializeJSON } = await import("../../serialization/src/serializer.js");
      serializeJSON(value, {
        ...codecOptions,
        onParse(node) {
          controller.enqueue(createChunk(JSON.stringify(node)));
        },
        onDone() {
          controller.close();
        },
        onError(error) {
          controller.error(error);
        }
      });
    }
  });
} /**
 * `serializeStream` drained to a string (async values fully awaited).
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function serializeString(value: unknown, codecOptions?: JSONCodecOptions): Promise<string>;

/** `serializeStream` drained to a string (async values fully awaited). */
export async function serializeString(value, codecOptions) {
  const response = new Response(serializeStream(value, codecOptions));
  return await response.text();
} /**
 * Decodes a framed chunk stream from a Request/Response body. Resolves with
 * the first chunk's value (the source value); later chunks settle the async
 * values referenced inside it as they arrive.
 *
 * Transport building block; use `decodeResponse` from integration code.
 * @internal
 */
export function deserializeStream<T = unknown>(
  source: Request | Response,
  codecOptions?: JSONCodecOptions,
  wire?: unknown
): Promise<T>;

/**
 * Decodes a framed stream from a Request/Response body. Resolves with the
 * first chunk's value (the source value); later chunks settle the async
 * values referenced inside it. The framing is the length-prefixed one
 * unless the caller is a live loop (`wire` present) and the body is an
 * event stream — then the loop's reader (see `LIVE_WIRE`), which also
 * records each event's position on the wire.
 */
export async function deserializeStream(source, codecOptions, wire) {
  if (!source.body) {
    throw new Error("missing body");
  }
  const reader =
    wire && isEventStream(source) ? wire.open(source.body) : new ChunkReader(source.body);
  // When the first frame fails, nothing will read the rest of the body, so
  // it is cancelled rather than left locked and unread. Once the drain below
  // is running, the same cancel also ends it.
  try {
    const result = await reader.next();
    if (!result.done) {
      // An error trailer as the FIRST frame is the whole answer: encoding
      // failed before any value was delivered, and the failure is the result
      // (#3117). Thrown here so the caller sees a failed call, never a void
      // success.
      if (result.value.startsWith(ERROR_TRAILER_PREFIX)) {
        throw errorFromTrailer(result.value);
      }
      // The codec's decode half loads here — when a Serialized body has
      // actually arrived — so a client whose responses all ride the JSON fast
      // path never pays for it (see the loading notes at the top). The
      // decode-only module: reading a payload never needs the encode half
      // (that loads separately, when rich arguments serialize).
      const { createJSONDeserializer } =
        await import("../../serialization/src/serializer-decode.js");
      // Cross-references between chunks resolve through state inside the
      // deserializer, so one instance handles the whole stream.
      const deserializeChunk = createJSONDeserializer(codecOptions);

      function interpretChunk(chunk) {
        // Mid-stream, the trailer means a LATER value's encoding failed: the
        // resolved head keeps its data, and the throw below rejects the drain,
        // whose abort sweep fails every still-pending async value with the
        // carried reason instead of a generic truncation error (#3117).
        if (chunk.startsWith(ERROR_TRAILER_PREFIX)) {
          throw errorFromTrailer(chunk);
        }
        return deserializeChunk(JSON.parse(chunk));
      }

      // Failure wiring for the drain: a network drop or malformed frame must
      // fail every value still waiting on later chunks — otherwise their
      // promises hang forever and open streams never terminate (and the drain
      // rejection itself goes unhandled). Normal completion runs the same
      // sweep: on a well-formed stream every value has already settled and the
      // sweep no-ops, while a truncation that lands exactly on a frame
      // boundary — indistinguishable from completion — leaves stranded values
      // that can never settle once the body is done.
      //
      // A live loop (`wire`) is told instead of swept: the body's end is the
      // connection's lifetime signal — a death when deferreds are still open,
      // a completion when none are — and the loop decides what happens to the
      // open ones. A death it will reconnect from leaves them pending (the
      // re-yielded answer supersedes them; throwing into them would surface
      // the death the loop exists to erase). An iteration ending for good
      // settles them by how it ended: `sweep` fails them (ended by error),
      // `close` completes the streams and leaves promises pending (ended by
      // the consumer or by completion) — see the loop's emitClosed.
      const connection = wire && wire.connection;
      let endConnection;
      if (connection) connection.ended = new Promise(resolve => (endConnection = resolve));
      const end = error => {
        const sweep = () => deserializeChunk.abort(error);
        if (connection) {
          const close = () => deserializeChunk.close();
          endConnection({ open: deserializeChunk.open(), error, sweep, close });
        } else sweep();
      };
      reader.drain(interpretChunk).then(
        () => end(new Error("Server function stream ended unexpectedly.")),
        error => end(error)
      );

      return interpretChunk(result.value);
    }
  } catch (error) {
    reader.cancel(error).catch(() => {});
    throw error;
  }
} /**
 * `deserializeStream` for an already-buffered string.
 *
 * Transport building block; not meant for hand-written code.
 * @internal
 */
export function deserializeString<T = unknown>(
  text: string,
  codecOptions?: JSONCodecOptions
): Promise<T>;

/** `deserializeStream` for an already-buffered string. */
export async function deserializeString(text, codecOptions) {
  return await deserializeStream(new Response(text), codecOptions);
} /**
 * Decodes a server function response body using the configured codec. This
 * is the integration-facing decoder: routers call it on responses the
 * transport hands over whole — redirects, revalidation, single-flight
 * payloads — to recover the structured value inside. Resolves undefined for
 * empty bodies and bodies without a recognized encoding (e.g. a raw user
 * Response). Renderer- and platform-neutral: safe to use from universal
 * code.
 *
 * @param response the transport response; its body is read from a clone,
 * so the original stays readable
 * @param codecOptions overrides the configured codec for this call
 */
export function decodeResponse<T = unknown>(
  response: Response,
  codecOptions?: JSONCodecOptions
): Promise<T | undefined>;

/**
 * Decodes a server function response body using the configured codec.
 * Integrations (routers) call this on responses the transport hands over
 * whole — redirects, revalidation, single-flight payloads. Renderer- and
 * platform-neutral: safe to use from universal code.
 */
export async function decodeResponse(response, codecOptions) {
  if (!response.body) return undefined;
  // The clone lives HERE, at the entry whose contract promises it: an
  // integration hands over a response it still owns, and this branch is
  // READ in full. The transport, which owns the body it opened, calls
  // `extractBody` directly — a clone there buys nothing and costs the whole
  // payload in a tee branch nobody reads (#3244).
  return await extractBody(
    response.clone(),
    codecOptions === undefined ? codecConfig.codec : codecOptions
  );
} /**
 * `decodeResponse` plus the single-flight envelope split: when the response
 * carries the single-flight header the decoded `{ value, data }` payload is
 * unwrapped into `{ value, flightData }`; otherwise the decoded body (or
 * undefined for body-less responses) rides as `{ value }`. Integrations
 * that apply response metadata themselves use this so the payload shape
 * stays core's own.
 *
 * Integration plumbing; not meant for hand-written application code.
 * @internal
 */
export function decodeResponsePayload<T = unknown, D = unknown>(
  response: Response,
  codecOptions?: JSONCodecOptions
): Promise<{ value: T | undefined; flightData?: D }>;

/**
 * `decodeResponse` plus the single-flight envelope split: when the response
 * carries the single-flight header the decoded `{ value, data }` payload is
 * unwrapped into `{ value, flightData }`; otherwise the decoded body (or
 * undefined for body-less responses) rides as `{ value }`. Integrations
 * that apply response metadata themselves use this so the payload shape
 * stays core's own.
 */
export async function decodeResponsePayload(response, codecOptions) {
  const decoded = await decodeResponse(response, codecOptions);
  if (decoded !== undefined && response.headers.has(SINGLE_FLIGHT_HEADER)) {
    return { value: decoded.value, flightData: decoded.data };
  }
  return { value: decoded };
}
